import crypto from 'crypto';
import { and, desc, eq, gte, inArray } from 'drizzle-orm';
import { db } from './index.ts';
import {
  matchPlayers,
  matches,
  playerMatchRatings,
  profileSnapshots,
  registeredPlayers,
  squadMembers,
  squads,
} from './schema.ts';
import { roundTo } from '../lib/ratingFormula.ts';

function slugifySquadName(name: string): string {
  const base =
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 32) || 'squad';
  const suffix = crypto.randomBytes(2).toString('hex');
  return `${base}-${suffix}`;
}

function generateInviteCode(): string {
  return crypto.randomBytes(4).toString('hex').toUpperCase();
}

export async function getVerifiedPlayerForUid(
  userUid: string,
  preferredCopsUserId?: number | null
) {
  const rows = await db
    .select()
    .from(registeredPlayers)
    .where(and(eq(registeredPlayers.ownerUid, userUid), eq(registeredPlayers.isVerified, true)))
    .orderBy(desc(registeredPlayers.id));

  if (preferredCopsUserId) {
    const exact = rows.find((r) => r.copsUserId === preferredCopsUserId);
    if (exact) return exact;
  }
  return rows[0] ?? null;
}

export async function createSquad(options: {
  ownerUid: string;
  name: string;
  copsUserId?: number | null;
}) {
  const cleanName = options.name.trim().slice(0, 40);
  if (cleanName.length < 2) {
    throw new Error('Squad name must be at least 2 characters.');
  }

  const verifiedPlayer = await getVerifiedPlayerForUid(options.ownerUid, options.copsUserId);
  if (!verifiedPlayer) {
    throw new Error('Claim and verify your Critical Ops IGN first to create a Squad.');
  }

  const slug = slugifySquadName(cleanName);
  const inviteCode = generateInviteCode();

  const [created] = await db
    .insert(squads)
    .values({
      name: cleanName,
      slug,
      inviteCode,
      ownerUid: options.ownerUid,
      maxMembers: 20,
    })
    .returning();

  await db.insert(squadMembers).values({
    squadId: created.id,
    userUid: options.ownerUid,
    copsUserId: verifiedPlayer.copsUserId,
    role: 'owner',
  });

  return created;
}

export async function joinSquadByInviteCode(options: {
  userUid: string;
  inviteCode: string;
  copsUserId?: number | null;
}) {
  const code = options.inviteCode.trim().toUpperCase();
  const squad = (
    await db.select().from(squads).where(eq(squads.inviteCode, code)).limit(1)
  )[0];
  if (!squad) {
    throw new Error('Invalid or expired squad invite code.');
  }

  const verifiedPlayer = await getVerifiedPlayerForUid(options.userUid, options.copsUserId);
  if (!verifiedPlayer) {
    throw new Error('Claim and verify your Critical Ops IGN first to join a Squad.');
  }

  const currentMembers = await db
    .select()
    .from(squadMembers)
    .where(eq(squadMembers.squadId, squad.id));

  if (currentMembers.some((m) => m.copsUserId === verifiedPlayer.copsUserId)) {
    return { squad, alreadyMember: true };
  }
  if (currentMembers.length >= squad.maxMembers) {
    throw new Error(`This squad is full (max ${squad.maxMembers} members).`);
  }

  await db.insert(squadMembers).values({
    squadId: squad.id,
    userUid: options.userUid,
    copsUserId: verifiedPlayer.copsUserId,
    role: 'member',
  });

  return { squad, alreadyMember: false };
}

export async function removeSquadMember(options: {
  requesterUid: string;
  squadId: number;
  targetUserUid: string;
}) {
  const squad = (
    await db.select().from(squads).where(eq(squads.id, options.squadId)).limit(1)
  )[0];
  if (!squad) throw new Error('Squad not found.');

  const isOwner = squad.ownerUid === options.requesterUid;
  const isSelf = options.requesterUid === options.targetUserUid;
  if (!isOwner && !isSelf) {
    throw new Error('Only the squad owner can remove other members.');
  }
  if (isOwner && options.targetUserUid === squad.ownerUid) {
    throw new Error('Squad owner cannot remove themselves.');
  }

  await db
    .delete(squadMembers)
    .where(
      and(
        eq(squadMembers.squadId, options.squadId),
        eq(squadMembers.userUid, options.targetUserUid)
      )
    );

  return { removed: true };
}

export async function regenerateSquadInvite(requesterUid: string, squadId: number) {
  const squad = (await db.select().from(squads).where(eq(squads.id, squadId)).limit(1))[0];
  if (!squad || squad.ownerUid !== requesterUid) {
    throw new Error('Only the squad owner can regenerate the invite code.');
  }
  const nextCode = generateInviteCode();
  const [updated] = await db
    .update(squads)
    .set({ inviteCode: nextCode })
    .where(eq(squads.id, squadId))
    .returning();
  return updated;
}

export async function listUserSquads(userUid: string) {
  const memberships = await db
    .select({ squadId: squadMembers.squadId, role: squadMembers.role })
    .from(squadMembers)
    .where(eq(squadMembers.userUid, userUid));

  if (memberships.length === 0) return [];
  const ids = memberships.map((m) => m.squadId);

  const [squadRows, allMembers] = await Promise.all([
    db.select().from(squads).where(inArray(squads.id, ids)).orderBy(desc(squads.id)),
    db.select().from(squadMembers).where(inArray(squadMembers.squadId, ids)),
  ]);

  const countBySquad = new Map<number, number>();
  for (const m of allMembers) {
    countBySquad.set(m.squadId, (countBySquad.get(m.squadId) ?? 0) + 1);
  }
  const roleBySquad = new Map(memberships.map((m) => [m.squadId, m.role]));

  return squadRows.map((s) => ({
    ...s,
    memberCount: countBySquad.get(s.id) ?? 0,
    myRole: roleBySquad.get(s.id) ?? 'member',
  }));
}

export async function getSquadDetailBySlug(
  slug: string,
  period: 'daily' | 'weekly' | 'season' = 'weekly'
) {
  const squad = (await db.select().from(squads).where(eq(squads.slug, slug)).limit(1))[0];
  if (!squad) return null;

  const members = await db
    .select()
    .from(squadMembers)
    .where(eq(squadMembers.squadId, squad.id))
    .orderBy(squadMembers.joinedAt);

  const memberCopsIds = members.map((m) => m.copsUserId);
  if (memberCopsIds.length === 0) {
    return { squad, period, members: [], frequentTeammates: [] };
  }

  const daysBack = period === 'daily' ? 1 : period === 'weekly' ? 7 : 90;
  const cutoffDate = new Date(Date.now() - daysBack * 86_400_000).toISOString().slice(0, 10);
  const cutoffSec = Math.floor(Date.now() / 1000) - daysBack * 86_400;

  const [players, snaps, matchStats, ratingRows] = await Promise.all([
    db
      .select()
      .from(registeredPlayers)
      .where(inArray(registeredPlayers.copsUserId, memberCopsIds)),
    db
      .select()
      .from(profileSnapshots)
      .where(
        and(
          inArray(profileSnapshots.copsUserId, memberCopsIds),
          gte(profileSnapshots.snapshotDate, cutoffDate)
        )
      )
      .orderBy(profileSnapshots.id),
    db
      .select({
        matchId: matches.id,
        copsUserId: matchPlayers.copsUserId,
        won: matchPlayers.won,
        kills: matchPlayers.kills,
        deaths: matchPlayers.deaths,
        team: matchPlayers.team,
        partyKey: matchPlayers.partyKey,
      })
      .from(matchPlayers)
      .innerJoin(matches, eq(matchPlayers.matchId, matches.id))
      .where(
        and(
          inArray(matchPlayers.copsUserId, memberCopsIds),
          gte(matches.endedAt, cutoffSec)
        )
      ),
    db
      .select({
        copsUserId: playerMatchRatings.copsUserId,
        finalRating: playerMatchRatings.finalRating,
        isIncomplete: playerMatchRatings.isIncomplete,
      })
      .from(playerMatchRatings)
      .innerJoin(matches, eq(playerMatchRatings.matchId, matches.id))
      .where(
        and(
          inArray(playerMatchRatings.copsUserId, memberCopsIds),
          eq(playerMatchRatings.isIncomplete, false),
          gte(matches.endedAt, cutoffSec)
        )
      ),
  ]);

  const playerByCopsId = new Map(players.map((p) => [p.copsUserId, p]));
  const earliestSnap = new Map<number, typeof snaps[number]>();
  for (const s of snaps) {
    if (!earliestSnap.has(s.copsUserId)) earliestSnap.set(s.copsUserId, s);
  }

  const leaderboard = members
    .map((m) => {
      const p = playerByCopsId.get(m.copsUserId);
      const base = earliestSnap.get(m.copsUserId);
      const pMatches = matchStats.filter((x) => x.copsUserId === m.copsUserId);
      const pRatings = ratingRows.filter((x) => x.copsUserId === m.copsUserId);

      const matchesPlayed = pMatches.length;
      const wins = pMatches.filter((x) => x.won).length;
      const kills =
        period === 'season' && p
          ? p.seasonRankedKills || p.rankedKills
          : pMatches.reduce((s, x) => s + x.kills, 0);
      const winRate =
        matchesPlayed > 0
          ? roundTo((wins / matchesPlayed) * 100, 1)
          : p && p.rankedWins + p.rankedLosses > 0
            ? roundTo((p.rankedWins / (p.rankedWins + p.rankedLosses)) * 100, 1)
            : 0;
      const mmrGained = p && base ? p.currentMmr - base.mmr : 0;
      const avgCopsRating =
        pRatings.length > 0
          ? roundTo(pRatings.reduce((s, r) => s + r.finalRating, 0) / pRatings.length, 2)
          : p?.avgCopsRating ?? null;

      return {
        userUid: m.userUid,
        copsUserId: m.copsUserId,
        role: m.role,
        joinedAt: m.joinedAt,
        username: p?.username ?? `Player #${m.copsUserId}`,
        clanTag: p?.clanTag ?? null,
        currentRank: p?.currentRank ?? 0,
        currentMmr: p?.currentMmr ?? 0,
        mmrGained,
        kills,
        winRate,
        avgCopsRating,
        matchesPlayed,
      };
    })
    .sort(
      (a, b) =>
        b.mmrGained - a.mmrGained ||
        (b.avgCopsRating ?? 0) - (a.avgCopsRating ?? 0) ||
        b.currentMmr - a.currentMmr
    );

  // Bonus: Frequent Teammates suggestions (co-occurring partyKey teammates not yet in squad)
  const memberSet = new Set(memberCopsIds);
  const recentMatchIds = Array.from(new Set(matchStats.map((m) => m.matchId))).slice(0, 40);
  const teammateCounts = new Map<
    number,
    { copsUserId: number; username: string; gamesTogether: number; partyGames: number }
  >();

  if (recentMatchIds.length > 0) {
    const memberInfoByMatch = new Map<string, Array<{ team: number; partyKey: string | null }>>();
    for (const ms of matchStats) {
      const list = memberInfoByMatch.get(ms.matchId) ?? [];
      list.push({ team: ms.team, partyKey: ms.partyKey });
      memberInfoByMatch.set(ms.matchId, list);
    }

    const peerRows = await db
      .select({
        matchId: matchPlayers.matchId,
        copsUserId: matchPlayers.copsUserId,
        username: matchPlayers.username,
        team: matchPlayers.team,
        partyKey: matchPlayers.partyKey,
      })
      .from(matchPlayers)
      .where(inArray(matchPlayers.matchId, recentMatchIds));

    for (const peer of peerRows) {
      if (memberSet.has(peer.copsUserId)) continue;
      const squadRowsInMatch = memberInfoByMatch.get(peer.matchId);
      if (!squadRowsInMatch) continue;
      const sameTeam = squadRowsInMatch.some((s) => s.team === peer.team);
      if (!sameTeam) continue;
      const sameParty = squadRowsInMatch.some(
        (s) => s.team === peer.team && s.partyKey && peer.partyKey && s.partyKey === peer.partyKey
      );

      const cur = teammateCounts.get(peer.copsUserId) ?? {
        copsUserId: peer.copsUserId,
        username: peer.username || `Player #${peer.copsUserId}`,
        gamesTogether: 0,
        partyGames: 0,
      };
      cur.gamesTogether += 1;
      if (sameParty) cur.partyGames += 1;
      if (peer.username && cur.username.startsWith('Player #')) {
        cur.username = peer.username;
      }
      teammateCounts.set(peer.copsUserId, cur);
    }
  }

  const frequentTeammates = Array.from(teammateCounts.values())
    .filter((t) => t.partyGames >= 1 || t.gamesTogether >= 2)
    .sort((a, b) => b.partyGames - a.partyGames || b.gamesTogether - a.gamesTogether)
    .slice(0, 6);

  return {
    squad,
    period,
    members: leaderboard,
    frequentTeammates,
  };
}
