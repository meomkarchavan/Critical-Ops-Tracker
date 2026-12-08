import { and, desc, eq, gte, ilike, inArray, ne } from 'drizzle-orm';
import { db } from './index.ts';
import {
  clanMembersIndex,
  clans,
  matches,
  matchPlayers,
  playerMatchRatings,
  profileSnapshots,
  registeredPlayers,
} from './schema.ts';
import { MAPS_BY_ID } from '../lib/constants.ts';
import { decodeInputDevice } from './community.ts';

export interface IndexPlayerClanInput {
  copsUserId: number;
  username: string;
  clanId?: string | number | null;
  clanTag?: string | null;
  clanName?: string | null;
  currentMmr?: number | null;
  currentRank?: number | null;
  avgCopsRating?: number | null;
  region?: string | null;
}

/**
 * Passive PostgreSQL Clan Roster Indexer (zero C-Ops API calls).
 * Upserts clan & member whenever profile/leaderboard data is synced or proxied,
 * and cleans up stale clan membership if the player switched or left clans.
 */
export async function indexPlayerClan(input: IndexPlayerClanInput): Promise<void> {
  const copsUidStr = String(input.copsUserId);
  if (!Number.isInteger(input.copsUserId) || input.copsUserId <= 0) return;

  const tag = (input.clanTag ?? '').trim();
  const name = (input.clanName ?? '').trim() || tag;
  const numericId =
    input.clanId !== undefined && input.clanId !== null && String(input.clanId).trim() !== ''
      ? String(input.clanId).trim()
      : null;

  // Player is not in a clan -> clear any stale membership rows
  if (!tag && !numericId) {
    await db.delete(clanMembersIndex).where(eq(clanMembersIndex.copsUserId, copsUidStr));
    return;
  }

  const resolvedClanId = numericId ?? `tag:${tag.toUpperCase()}`;
  const resolvedTag = tag || resolvedClanId;
  const resolvedName = name || resolvedTag;
  const resolvedRegion = (input.region ?? 'GLOBAL').trim().toUpperCase() || 'GLOBAL';

  // Upsert clan header
  await db
    .insert(clans)
    .values({
      id: resolvedClanId,
      tag: resolvedTag,
      name: resolvedName,
      region: resolvedRegion,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: clans.id,
      set: {
        tag: resolvedTag,
        name: resolvedName,
        updatedAt: new Date(),
      },
    });

  // If numeric ID arrived and a legacy `tag:TAG` synthetic clan exists, migrate its members over cleanly
  if (numericId && tag) {
    const legacyId = `tag:${tag.toUpperCase()}`;
    if (legacyId !== resolvedClanId) {
      const legacyMembers = await db
        .select()
        .from(clanMembersIndex)
        .where(eq(clanMembersIndex.clanId, legacyId));
      for (const lm of legacyMembers) {
        await db
          .insert(clanMembersIndex)
          .values({
            clanId: resolvedClanId,
            copsUserId: lm.copsUserId,
            username: lm.username,
            currentMmr: lm.currentMmr,
            currentRank: lm.currentRank,
            avgCopsRating: lm.avgCopsRating,
            lastSeenAt: lm.lastSeenAt,
          })
          .onConflictDoNothing();
      }
      if (legacyMembers.length > 0) {
        await db.delete(clans).where(eq(clans.id, legacyId));
      }
    }
  }

  // Remove stale memberships in any other clan for this player
  await db
    .delete(clanMembersIndex)
    .where(
      and(
        eq(clanMembersIndex.copsUserId, copsUidStr),
        ne(clanMembersIndex.clanId, resolvedClanId)
      )
    );

  // Upsert current clan membership
  const mmrVal = typeof input.currentMmr === 'number' && Number.isFinite(input.currentMmr) ? Math.round(input.currentMmr) : 0;
  const rankVal = typeof input.currentRank === 'number' && Number.isFinite(input.currentRank) ? Math.round(input.currentRank) : 0;

  await db
    .insert(clanMembersIndex)
    .values({
      clanId: resolvedClanId,
      copsUserId: copsUidStr,
      username: input.username || `Player #${input.copsUserId}`,
      currentMmr: mmrVal,
      currentRank: rankVal,
      avgCopsRating: input.avgCopsRating ?? null,
      lastSeenAt: new Date(),
    })
    .onConflictDoUpdate({
      target: [clanMembersIndex.clanId, clanMembersIndex.copsUserId],
      set: {
        username: input.username || `Player #${input.copsUserId}`,
        currentMmr: mmrVal > 0 ? mmrVal : undefined,
        currentRank: rankVal > 0 ? rankVal : undefined,
        avgCopsRating: input.avgCopsRating ?? undefined,
        lastSeenAt: new Date(),
      },
    });
}

/**
 * One-time / idempotent backfill seeding `clans` & `clan_members_index` from `registered_players`.
 */
export async function backfillClansFromRegisteredPlayers(): Promise<{
  clansIndexed: number;
  membersIndexed: number;
}> {
  const players = await db
    .select()
    .from(registeredPlayers)
    .where(eq(registeredPlayers.isHidden, false));

  const seenClans = new Set<string>();
  let membersIndexed = 0;

  for (const p of players) {
    const tag = (p.clanTag ?? '').trim();
    if (!tag && !p.clanId) continue;

    const resolvedId = p.clanId?.trim() || `tag:${tag.toUpperCase()}`;
    await indexPlayerClan({
      copsUserId: p.copsUserId,
      username: p.username,
      clanId: resolvedId,
      clanTag: tag,
      clanName: p.clanName || tag,
      currentMmr: p.currentMmr,
      currentRank: p.currentRank,
      region: p.regionTag,
    });

    if (!p.clanId) {
      await db
        .update(registeredPlayers)
        .set({ clanId: resolvedId })
        .where(eq(registeredPlayers.copsUserId, p.copsUserId));
    }

    seenClans.add(resolvedId);
    membersIndexed += 1;
  }

  return {
    clansIndexed: seenClans.size,
    membersIndexed,
  };
}

export interface ClanLeaderboardEntry {
  clanId: string;
  tag: string;
  name: string;
  region: string;
  memberCount: number;
  avgMmr: number;
  topMmr: number;
  avgCopsRating: number | null;
  weeklyWins: number;
  weeklyMatches: number;
  weeklyMmrGained: number;
  seasonWins: number;
  seasonLosses: number;
  winRate: number;
  topPlayers: Array<{ copsUserId: number; username: string; mmr: number; rank: number }>;
}

export async function getClanLeaderboard(
  period: 'weekly' | 'season' = 'weekly'
): Promise<ClanLeaderboardEntry[]> {
  const allClans = await db.select().from(clans);
  if (allClans.length === 0) return [];

  const allMembers = await db.select().from(clanMembersIndex);
  if (allMembers.length === 0) return [];

  const memberIds = Array.from(
    new Set(
      allMembers
        .map((m) => Number(m.copsUserId))
        .filter((id) => Number.isInteger(id) && id > 0)
    )
  );

  // Load registered_players stats
  const regMap = new Map<number, typeof registeredPlayers.$inferSelect>();
  if (memberIds.length > 0) {
    const regRows = await db
      .select()
      .from(registeredPlayers)
      .where(inArray(registeredPlayers.copsUserId, memberIds));
    for (const r of regRows) regMap.set(r.copsUserId, r);
  }

  // Weekly baseline snapshots (7 days ago)
  const cutoffDate = new Date(Date.now() - 7 * 86400 * 1000).toISOString().slice(0, 10);
  const snaps =
    memberIds.length > 0
      ? await db
          .select({
            copsUserId: profileSnapshots.copsUserId,
            mmr: profileSnapshots.mmr,
            wins: profileSnapshots.wins,
            id: profileSnapshots.id,
          })
          .from(profileSnapshots)
          .where(
            and(
              inArray(profileSnapshots.copsUserId, memberIds),
              gte(profileSnapshots.snapshotDate, cutoffDate)
            )
          )
          .orderBy(profileSnapshots.id)
      : [];

  const earliestSnapByUser = new Map<number, { mmr: number; wins: number }>();
  for (const s of snaps) {
    if (!earliestSnapByUser.has(s.copsUserId)) {
      earliestSnapByUser.set(s.copsUserId, { mmr: s.mmr, wins: s.wins });
    }
  }

  // Weekly match wins/games from archived matches (last 7 days)
  const cutoffUnix = Math.floor(Date.now() / 1000) - 7 * 86400;
  const recentMpRows =
    memberIds.length > 0
      ? await db
          .select({
            copsUserId: matchPlayers.copsUserId,
            matchId: matchPlayers.matchId,
            won: matchPlayers.won,
          })
          .from(matchPlayers)
          .innerJoin(matches, eq(matches.id, matchPlayers.matchId))
          .where(
            and(
              inArray(matchPlayers.copsUserId, memberIds),
              gte(matches.startedAt, cutoffUnix)
            )
          )
      : [];

  // Rating averages per player
  const ratingRows =
    memberIds.length > 0
      ? await db
          .select({
            copsUserId: playerMatchRatings.copsUserId,
            finalRating: playerMatchRatings.finalRating,
          })
          .from(playerMatchRatings)
          .where(inArray(playerMatchRatings.copsUserId, memberIds))
      : [];

  const ratingSumByUser = new Map<number, { sum: number; count: number }>();
  for (const rr of ratingRows) {
    const cur = ratingSumByUser.get(rr.copsUserId) ?? { sum: 0, count: 0 };
    cur.sum += rr.finalRating;
    cur.count += 1;
    ratingSumByUser.set(rr.copsUserId, cur);
  }

  const membersByClan = new Map<string, typeof allMembers>();
  const clanByMemberId = new Map<number, string>();
  for (const m of allMembers) {
    const list = membersByClan.get(m.clanId) ?? [];
    list.push(m);
    membersByClan.set(m.clanId, list);
    const numId = Number(m.copsUserId);
    if (Number.isInteger(numId)) clanByMemberId.set(numId, m.clanId);
  }

  // Deduplicate weekly matches per clan so 5-stack matches count once as a clan win/match
  const weeklyClanMatches = new Map<string, Map<string, boolean>>();
  for (const mp of recentMpRows) {
    const cId = clanByMemberId.get(mp.copsUserId);
    if (!cId) continue;
    let mMap = weeklyClanMatches.get(cId);
    if (!mMap) {
      mMap = new Map<string, boolean>();
      weeklyClanMatches.set(cId, mMap);
    }
    if (!mMap.has(mp.matchId)) {
      mMap.set(mp.matchId, mp.won);
    }
  }

  const entries: ClanLeaderboardEntry[] = [];

  for (const clan of allClans) {
    const roster = membersByClan.get(clan.id) ?? [];
    if (roster.length === 0) continue;

    let mmrSum = 0;
    let mmrCount = 0;
    let topMmr = 0;
    let seasonWins = 0;
    let seasonLosses = 0;
    let weeklyMmrGained = 0;
    let snapshotWeeklyWins = 0;
    let ratingSum = 0;
    let ratingCount = 0;

    const topPlayers = roster
      .map((m) => {
        const uid = Number(m.copsUserId);
        const reg = regMap.get(uid);
        const mmr = Math.max(m.currentMmr, reg?.currentMmr ?? 0);
        const rank = Math.max(m.currentRank, reg?.currentRank ?? 0);

        if (mmr > 0) {
          mmrSum += mmr;
          mmrCount += 1;
          if (mmr > topMmr) topMmr = mmr;
        }
        if (reg) {
          seasonWins += reg.rankedWins;
          seasonLosses += reg.rankedLosses;
          const snap = earliestSnapByUser.get(uid);
          if (snap) {
            weeklyMmrGained += reg.currentMmr - snap.mmr;
            snapshotWeeklyWins += Math.max(0, reg.rankedWins - snap.wins);
          }
        }
        const rStat = ratingSumByUser.get(uid);
        if (rStat && rStat.count > 0) {
          ratingSum += rStat.sum / rStat.count;
          ratingCount += 1;
        } else if (typeof m.avgCopsRating === 'number' && m.avgCopsRating > 0) {
          ratingSum += m.avgCopsRating;
          ratingCount += 1;
        }

        return {
          copsUserId: uid,
          username: reg?.username ?? m.username,
          mmr,
          rank,
        };
      })
      .sort((a, b) => b.mmr - a.mmr);

    const matchMap = weeklyClanMatches.get(clan.id);
    const archivedWeeklyMatches = matchMap?.size ?? 0;
    let archivedWeeklyWins = 0;
    if (matchMap) {
      for (const won of matchMap.values()) {
        if (won) archivedWeeklyWins += 1;
      }
    }

    const weeklyWins = Math.max(archivedWeeklyWins, snapshotWeeklyWins);
    const weeklyMatches = Math.max(archivedWeeklyMatches, weeklyWins);
    const totalSeasonGames = seasonWins + seasonLosses;

    entries.push({
      clanId: clan.id,
      tag: clan.tag,
      name: clan.name,
      region: clan.region,
      memberCount: roster.length,
      avgMmr: mmrCount > 0 ? Math.round(mmrSum / mmrCount) : 0,
      topMmr,
      avgCopsRating: ratingCount > 0 ? Number((ratingSum / ratingCount).toFixed(2)) : null,
      weeklyWins,
      weeklyMatches,
      weeklyMmrGained,
      seasonWins,
      seasonLosses,
      winRate: totalSeasonGames > 0 ? Number(((seasonWins / totalSeasonGames) * 100).toFixed(1)) : 0,
      topPlayers: topPlayers.slice(0, 5),
    });
  }

  entries.sort((a, b) => {
    if (period === 'weekly') {
      return (
        b.weeklyMmrGained - a.weeklyMmrGained ||
        b.weeklyWins - a.weeklyWins ||
        b.avgMmr - a.avgMmr
      );
    }
    return b.avgMmr - a.avgMmr || b.topMmr - a.topMmr || b.memberCount - a.memberCount;
  });

  return entries.slice(0, 100);
}

export interface ClanScoutingReport {
  clan: {
    id: string;
    tag: string;
    name: string;
    description: string;
    region: string;
    updatedAt: string;
  };
  overview: {
    memberCount: number;
    avgMmr: number;
    topMmr: number;
    avgCopsRating: number | null;
    combinedWins: number;
    combinedLosses: number;
    combinedWinRate: number;
    archivedMatchesAnalyzed: number;
  };
  roster: Array<{
    copsUserId: number;
    username: string;
    currentMmr: number;
    currentRank: number;
    avgCopsRating: number | null;
    rankedWins: number;
    rankedLosses: number;
    isVerifiedOwner: boolean;
    lastSeenAt: string;
  }>;
  scouting: {
    mapPool: Array<{
      mapId: number;
      mapName: string;
      games: number;
      wins: number;
      winRate: number;
      avgKills: number;
    }>;
    bestMap: { mapId: number; mapName: string; games: number; winRate: number } | null;
    banWorthyMap: { mapId: number; mapName: string; games: number; winRate: number } | null;
    inputSplit: {
      touchPct: number;
      gamepadPct: number;
      kbmPct: number;
      samples: number;
    };
    stackTendency: {
      avgStackSize: number;
      multiStackMatchPct: number;
      corePairs: Array<{
        playerAId: number;
        playerAName: string;
        playerBId: number;
        playerBName: string;
        gamesTogether: number;
        winRate: number;
      }>;
    };
    recentForm: Array<{
      matchId: string;
      mapId: number;
      mapName: string;
      won: boolean;
      scoreTeam0: number;
      scoreTeam1: number;
      clanMembersInMatch: number;
      endedAt: number;
    }>;
  };
}

export async function getClanScoutingReport(clanIdOrTag: string): Promise<ClanScoutingReport | null> {
  const key = clanIdOrTag.trim();
  if (!key) return null;

  let [clan] = await db.select().from(clans).where(eq(clans.id, key)).limit(1);
  if (!clan) {
    [clan] = await db.select().from(clans).where(ilike(clans.tag, key)).limit(1);
  }
  if (!clan) return null;

  const members = await db
    .select()
    .from(clanMembersIndex)
    .where(eq(clanMembersIndex.clanId, clan.id))
    .orderBy(desc(clanMembersIndex.currentMmr));

  const memberIds = members
    .map((m) => Number(m.copsUserId))
    .filter((id) => Number.isInteger(id) && id > 0);

  const regMap = new Map<number, typeof registeredPlayers.$inferSelect>();
  const ratingMap = new Map<number, { sum: number; count: number }>();

  if (memberIds.length > 0) {
    const regRows = await db
      .select()
      .from(registeredPlayers)
      .where(inArray(registeredPlayers.copsUserId, memberIds));
    for (const r of regRows) regMap.set(r.copsUserId, r);

    const ratingRows = await db
      .select({
        copsUserId: playerMatchRatings.copsUserId,
        finalRating: playerMatchRatings.finalRating,
      })
      .from(playerMatchRatings)
      .where(inArray(playerMatchRatings.copsUserId, memberIds));
    for (const r of ratingRows) {
      const cur = ratingMap.get(r.copsUserId) ?? { sum: 0, count: 0 };
      cur.sum += r.finalRating;
      cur.count += 1;
      ratingMap.set(r.copsUserId, cur);
    }
  }

  let mmrSum = 0;
  let mmrCount = 0;
  let topMmr = 0;
  let combinedWins = 0;
  let combinedLosses = 0;
  let ratingSum = 0;
  let ratingCount = 0;

  const nameById = new Map<number, string>();

  const roster = members
    .map((m) => {
      const uid = Number(m.copsUserId);
      const reg = regMap.get(uid);
      const mmr = Math.max(m.currentMmr, reg?.currentMmr ?? 0);
      const rank = Math.max(m.currentRank, reg?.currentRank ?? 0);
      const rStat = ratingMap.get(uid);
      const avgRating =
        rStat && rStat.count > 0
          ? Number((rStat.sum / rStat.count).toFixed(2))
          : m.avgCopsRating != null
            ? Number(m.avgCopsRating.toFixed(2))
            : null;
      const username = reg?.username ?? m.username;
      nameById.set(uid, username);

      if (mmr > 0) {
        mmrSum += mmr;
        mmrCount += 1;
        if (mmr > topMmr) topMmr = mmr;
      }
      if (reg) {
        combinedWins += reg.rankedWins;
        combinedLosses += reg.rankedLosses;
      }
      if (avgRating !== null) {
        ratingSum += avgRating;
        ratingCount += 1;
      }

      return {
        copsUserId: uid,
        username,
        currentMmr: mmr,
        currentRank: rank,
        avgCopsRating: avgRating,
        rankedWins: reg?.rankedWins ?? 0,
        rankedLosses: reg?.rankedLosses ?? 0,
        isVerifiedOwner: reg?.isVerified ?? false,
        lastSeenAt: m.lastSeenAt.toISOString(),
      };
    })
    .sort((a, b) => b.currentMmr - a.currentMmr);

  // Pull up to 300 recent match appearances across clan members
  const mpRows =
    memberIds.length > 0
      ? await db
          .select({
            matchId: matchPlayers.matchId,
            copsUserId: matchPlayers.copsUserId,
            team: matchPlayers.team,
            won: matchPlayers.won,
            kills: matchPlayers.kills,
            inputDeviceFlags: matchPlayers.inputDeviceFlags,
            partyKey: matchPlayers.partyKey,
            mapId: matches.mapId,
            scoreTeam0: matches.scoreTeam0,
            scoreTeam1: matches.scoreTeam1,
            endedAt: matches.endedAt,
          })
          .from(matchPlayers)
          .innerJoin(matches, eq(matches.id, matchPlayers.matchId))
          .where(inArray(matchPlayers.copsUserId, memberIds))
          .orderBy(desc(matches.endedAt))
          .limit(300)
      : [];

  // Input device split
  let touchCount = 0;
  let gamepadCount = 0;
  let kbmCount = 0;
  for (const row of mpRows) {
    const dev = decodeInputDevice(row.inputDeviceFlags);
    if (dev === 'Keyboard & Mouse') kbmCount += 1;
    else if (dev === 'Gamepad') gamepadCount += 1;
    else touchCount += 1;
  }
  const inputSamples = touchCount + gamepadCount + kbmCount;

  // Group appearances by (matchId, team) to evaluate clan team matches & stack cohesion
  const teamMatches = new Map<
    string,
    {
      matchId: string;
      mapId: number;
      won: boolean;
      scoreTeam0: number;
      scoreTeam1: number;
      endedAt: number;
      members: Array<{ copsUserId: number; kills: number; partyKey: string | null }>;
    }
  >();

  for (const row of mpRows) {
    const keySlot = `${row.matchId}:${row.team}`;
    const existing = teamMatches.get(keySlot) ?? {
      matchId: row.matchId,
      mapId: row.mapId,
      won: row.won,
      scoreTeam0: row.scoreTeam0,
      scoreTeam1: row.scoreTeam1,
      endedAt: row.endedAt,
      members: [],
    };
    if (!existing.members.some((m) => m.copsUserId === row.copsUserId)) {
      existing.members.push({
        copsUserId: row.copsUserId,
        kills: row.kills,
        partyKey: row.partyKey,
      });
    }
    teamMatches.set(keySlot, existing);
  }

  const teamMatchList = Array.from(teamMatches.values()).sort((a, b) => b.endedAt - a.endedAt);

  // Map pool & win rates
  const mapAgg = new Map<number, { games: number; wins: number; totalKills: number }>();
  let totalStackSize = 0;
  let multiStackMatches = 0;
  const pairAgg = new Map<
    string,
    { a: number; b: number; games: number; wins: number }
  >();

  for (const tm of teamMatchList) {
    const mEntry = mapAgg.get(tm.mapId) ?? { games: 0, wins: 0, totalKills: 0 };
    mEntry.games += 1;
    if (tm.won) mEntry.wins += 1;
    mEntry.totalKills += tm.members.reduce((s, x) => s + x.kills, 0) / Math.max(1, tm.members.length);
    mapAgg.set(tm.mapId, mEntry);

    const stackSize = tm.members.length;
    totalStackSize += stackSize;
    if (stackSize >= 2) {
      multiStackMatches += 1;
      for (let i = 0; i < tm.members.length; i++) {
        for (let j = i + 1; j < tm.members.length; j++) {
          const mA = tm.members[i];
          const mB = tm.members[j];
          // Prioritize same partyKey or same team clanmates
          const sameParty = !mA.partyKey || !mB.partyKey || mA.partyKey === mB.partyKey;
          if (!sameParty) continue;
          const low = Math.min(mA.copsUserId, mB.copsUserId);
          const high = Math.max(mA.copsUserId, mB.copsUserId);
          const pKey = `${low}:${high}`;
          const pCur = pairAgg.get(pKey) ?? { a: low, b: high, games: 0, wins: 0 };
          pCur.games += 1;
          if (tm.won) pCur.wins += 1;
          pairAgg.set(pKey, pCur);
        }
      }
    }
  }

  const mapPool = Array.from(mapAgg.entries())
    .map(([mapId, m]) => ({
      mapId,
      mapName: MAPS_BY_ID[mapId] ?? `Map #${mapId}`,
      games: m.games,
      wins: m.wins,
      winRate: m.games > 0 ? Number(((m.wins / m.games) * 100).toFixed(1)) : 0,
      avgKills: m.games > 0 ? Number((m.totalKills / m.games).toFixed(1)) : 0,
    }))
    .sort((a, b) => b.games - a.games || b.winRate - a.winRate);

  const eligibleMaps = mapPool.filter((m) => m.games >= 2);
  const candidateMaps = eligibleMaps.length > 0 ? eligibleMaps : mapPool;

  const bestMap =
    candidateMaps.length > 0
      ? [...candidateMaps].sort((a, b) => b.winRate - a.winRate || b.games - a.games)[0]
      : null;

  // Ban-worthy map = opponent's strongest high-confidence comfort map (weighted by WR * log(games+1))
  const banWorthyMap =
    candidateMaps.length > 0
      ? [...candidateMaps].sort(
          (a, b) =>
            b.winRate * Math.log2(b.games + 1) - a.winRate * Math.log2(a.games + 1)
        )[0]
      : null;

  const corePairs = Array.from(pairAgg.values())
    .sort((a, b) => b.games - a.games || b.wins - a.wins)
    .slice(0, 6)
    .map((p) => ({
      playerAId: p.a,
      playerAName: nameById.get(p.a) ?? `Player #${p.a}`,
      playerBId: p.b,
      playerBName: nameById.get(p.b) ?? `Player #${p.b}`,
      gamesTogether: p.games,
      winRate: p.games > 0 ? Number(((p.wins / p.games) * 100).toFixed(1)) : 0,
    }));

  const recentForm = teamMatchList.slice(0, 10).map((tm) => ({
    matchId: tm.matchId,
    mapId: tm.mapId,
    mapName: MAPS_BY_ID[tm.mapId] ?? `Map #${tm.mapId}`,
    won: tm.won,
    scoreTeam0: tm.scoreTeam0,
    scoreTeam1: tm.scoreTeam1,
    clanMembersInMatch: tm.members.length,
    endedAt: tm.endedAt,
  }));

  const totalCombined = combinedWins + combinedLosses;

  return {
    clan: {
      id: clan.id,
      tag: clan.tag,
      name: clan.name,
      description: clan.description,
      region: clan.region,
      updatedAt: clan.updatedAt.toISOString(),
    },
    overview: {
      memberCount: roster.length,
      avgMmr: mmrCount > 0 ? Math.round(mmrSum / mmrCount) : 0,
      topMmr,
      avgCopsRating: ratingCount > 0 ? Number((ratingSum / ratingCount).toFixed(2)) : null,
      combinedWins,
      combinedLosses,
      combinedWinRate:
        totalCombined > 0 ? Number(((combinedWins / totalCombined) * 100).toFixed(1)) : 0,
      archivedMatchesAnalyzed: teamMatchList.length,
    },
    roster,
    scouting: {
      mapPool,
      bestMap: bestMap
        ? {
            mapId: bestMap.mapId,
            mapName: bestMap.mapName,
            games: bestMap.games,
            winRate: bestMap.winRate,
          }
        : null,
      banWorthyMap: banWorthyMap
        ? {
            mapId: banWorthyMap.mapId,
            mapName: banWorthyMap.mapName,
            games: banWorthyMap.games,
            winRate: banWorthyMap.winRate,
          }
        : null,
      inputSplit: {
        touchPct: inputSamples > 0 ? Number(((touchCount / inputSamples) * 100).toFixed(1)) : 0,
        gamepadPct: inputSamples > 0 ? Number(((gamepadCount / inputSamples) * 100).toFixed(1)) : 0,
        kbmPct: inputSamples > 0 ? Number(((kbmCount / inputSamples) * 100).toFixed(1)) : 0,
        samples: inputSamples,
      },
      stackTendency: {
        avgStackSize:
          teamMatchList.length > 0
            ? Number((totalStackSize / teamMatchList.length).toFixed(2))
            : 0,
        multiStackMatchPct:
          teamMatchList.length > 0
            ? Number(((multiStackMatches / teamMatchList.length) * 100).toFixed(1))
            : 0,
        corePairs,
      },
      recentForm,
    },
  };
}
