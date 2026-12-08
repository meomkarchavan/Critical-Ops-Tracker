import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  clanMembersIndex,
  matches,
  matchPlayers,
  registeredPlayers,
  tournamentMatches,
  tournamentPickems,
  tournaments,
  tournamentTeams,
  users,
} from './schema.ts';
import { copsQueue } from '../worker/copsQueue.ts';
import { computeAndPersistMatchRatings } from './ratings.ts';
import type { MatchInfo } from '../lib/types.ts';
import {
  generateSingleElimBracket,
  getNextBracketSlot,
  sanitizeText,
  verifyTournamentMatchRoster,
} from '../lib/phase3Helpers.ts';

function slugifyTitle(title: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 42);
  const rand = Math.random().toString(36).slice(2, 6);
  return `${base || 'cup'}-${rand}`;
}

async function assertVerifiedIgn(userUid: string): Promise<{ copsUserId: number; username: string }> {
  const [row] = await db
    .select({
      copsUserId: registeredPlayers.copsUserId,
      username: registeredPlayers.username,
    })
    .from(registeredPlayers)
    .where(
      and(
        eq(registeredPlayers.ownerUid, userUid),
        eq(registeredPlayers.isVerified, true)
      )
    )
    .limit(1);

  if (!row) {
    throw new Error('A verified Critical Ops IGN is required for this tournament action.');
  }
  return row;
}

export interface TournamentSummaryDTO {
  id: number;
  slug: string;
  title: string;
  description: string;
  organizerUid: string;
  format: string;
  maxTeams: number;
  teamSize: number;
  status: string;
  pickemRewardPoints: number;
  startsAt: string;
  createdAt: string;
  teamCount: number;
  pickemCount: number;
}

export async function listTournaments(statusFilter?: string): Promise<TournamentSummaryDTO[]> {
  const rows = statusFilter && statusFilter !== 'all'
    ? await db
        .select()
        .from(tournaments)
        .where(eq(tournaments.status, statusFilter))
        .orderBy(desc(tournaments.startsAt))
        .limit(50)
    : await db
        .select()
        .from(tournaments)
        .orderBy(desc(tournaments.startsAt))
        .limit(50);

  if (rows.length === 0) return [];
  const tIds = rows.map((r) => r.id);

  const teamRows = await db
    .select({ tournamentId: tournamentTeams.tournamentId })
    .from(tournamentTeams)
    .where(inArray(tournamentTeams.tournamentId, tIds));
  const pickRows = await db
    .select({ tournamentId: tournamentPickems.tournamentId })
    .from(tournamentPickems)
    .where(inArray(tournamentPickems.tournamentId, tIds));

  const teamCounts = new Map<number, number>();
  for (const tr of teamRows) {
    teamCounts.set(tr.tournamentId, (teamCounts.get(tr.tournamentId) ?? 0) + 1);
  }
  const pickCounts = new Map<number, number>();
  for (const pr of pickRows) {
    pickCounts.set(pr.tournamentId, (pickCounts.get(pr.tournamentId) ?? 0) + 1);
  }

  return rows.map((r) => ({
    id: r.id,
    slug: r.slug,
    title: r.title,
    description: r.description,
    organizerUid: r.organizerUid,
    format: r.format,
    maxTeams: r.maxTeams,
    teamSize: r.teamSize,
    status: r.status,
    pickemRewardPoints: r.pickemRewardPoints,
    startsAt: r.startsAt.toISOString(),
    createdAt: r.createdAt.toISOString(),
    teamCount: teamCounts.get(r.id) ?? 0,
    pickemCount: pickCounts.get(r.id) ?? 0,
  }));
}

export async function createTournament(
  organizerUid: string,
  isAdmin: boolean,
  input: {
    title: string;
    description?: string;
    maxTeams?: number;
    teamSize?: number;
    pickemRewardPoints?: number;
    startsAt?: string;
  }
): Promise<TournamentSummaryDTO> {
  if (!isAdmin) {
    await assertVerifiedIgn(organizerUid);
  }

  const title = sanitizeText(input.title, 90);
  if (title.length < 3) {
    throw new Error('Tournament title must be at least 3 characters.');
  }
  const description = sanitizeText(input.description ?? '', 600);
  const rawMax = Number(input.maxTeams ?? 8);
  const maxTeams = rawMax <= 4 ? 4 : rawMax <= 8 ? 8 : 16;
  const teamSize = Math.min(Math.max(Math.round(Number(input.teamSize ?? 5)), 1), 5);
  const pickemRewardPoints = Math.min(
    Math.max(Math.round(Number(input.pickemRewardPoints ?? 300)), 50),
    2000
  );

  const startsDate = input.startsAt ? new Date(input.startsAt) : new Date(Date.now() + 86400_000);
  if (Number.isNaN(startsDate.getTime())) {
    throw new Error('Invalid start date.');
  }

  const slug = slugifyTitle(title);

  const [created] = await db
    .insert(tournaments)
    .values({
      slug,
      title,
      description,
      organizerUid,
      format: 'single_elim',
      maxTeams,
      teamSize,
      status: 'registration',
      pickemRewardPoints,
      startsAt: startsDate,
    })
    .returning();

  return {
    id: created.id,
    slug: created.slug,
    title: created.title,
    description: created.description,
    organizerUid: created.organizerUid,
    format: created.format,
    maxTeams: created.maxTeams,
    teamSize: created.teamSize,
    status: created.status,
    pickemRewardPoints: created.pickemRewardPoints,
    startsAt: created.startsAt.toISOString(),
    createdAt: created.createdAt.toISOString(),
    teamCount: 0,
    pickemCount: 0,
  };
}

export async function registerTournamentTeam(
  slug: string,
  captainUid: string,
  input: {
    name: string;
    tag: string;
    rosterCopsIds: number[];
  }
) {
  const verifiedCaptain = await assertVerifiedIgn(captainUid);

  const [t] = await db
    .select()
    .from(tournaments)
    .where(eq(tournaments.slug, slug))
    .limit(1);
  if (!t) throw new Error('Tournament not found.');
  if (t.status !== 'registration') {
    throw new Error('Team registration is closed for this tournament.');
  }

  const existingTeams = await db
    .select({ id: tournamentTeams.id, captainUid: tournamentTeams.captainUid })
    .from(tournamentTeams)
    .where(eq(tournamentTeams.tournamentId, t.id));

  if (existingTeams.some((et) => et.captainUid === captainUid)) {
    throw new Error('You have already registered a team in this tournament.');
  }
  if (existingTeams.length >= t.maxTeams) {
    throw new Error(`Tournament is full (${t.maxTeams}/${t.maxTeams} teams).`);
  }

  const name = sanitizeText(input.name, 48);
  const tag = sanitizeText(input.tag, 8).toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  if (name.length < 2) throw new Error('Team name must be at least 2 characters.');
  if (tag.length < 2) throw new Error('Team tag must be 2–8 alphanumeric characters.');

  // Normalize roster IDs and always ensure captain's verified ID is included
  const rawIds = Array.isArray(input.rosterCopsIds) ? input.rosterCopsIds : [];
  const cleanSet = new Set<number>([verifiedCaptain.copsUserId]);
  for (const id of rawIds) {
    const n = Number(id);
    if (Number.isInteger(n) && n > 0) cleanSet.add(n);
  }
  const rosterIds = Array.from(cleanSet).slice(0, Math.max(t.teamSize + 2, 7));

  // Compute Avg MMR from PostgreSQL (registered_players + clan_members_index) — zero C-Ops API calls!
  const regRows = await db
    .select({
      copsUserId: registeredPlayers.copsUserId,
      currentMmr: registeredPlayers.currentMmr,
    })
    .from(registeredPlayers)
    .where(inArray(registeredPlayers.copsUserId, rosterIds));

  const mmrById = new Map<number, number>();
  for (const r of regRows) {
    if (r.currentMmr > 0) mmrById.set(r.copsUserId, r.currentMmr);
  }

  const missingIds = rosterIds.filter((id) => !mmrById.has(id)).map(String);
  if (missingIds.length > 0) {
    const cmRows = await db
      .select({
        copsUserId: clanMembersIndex.copsUserId,
        currentMmr: clanMembersIndex.currentMmr,
      })
      .from(clanMembersIndex)
      .where(inArray(clanMembersIndex.copsUserId, missingIds));
    for (const cm of cmRows) {
      const uid = Number(cm.copsUserId);
      if (cm.currentMmr > 0 && !mmrById.has(uid)) {
        mmrById.set(uid, cm.currentMmr);
      }
    }
  }

  const mmrSamples = Array.from(mmrById.values());
  const avgMmr =
    mmrSamples.length > 0
      ? Math.round(mmrSamples.reduce((s, v) => s + v, 0) / mmrSamples.length)
      : 0;

  const [created] = await db
    .insert(tournamentTeams)
    .values({
      tournamentId: t.id,
      name,
      tag,
      captainUid,
      rosterCopsIdsJson: JSON.stringify(rosterIds),
      avgMmr,
    })
    .returning();

  return {
    id: created.id,
    tournamentId: created.tournamentId,
    name: created.name,
    tag: created.tag,
    captainUid: created.captainUid,
    rosterCopsIds: rosterIds,
    avgMmr: created.avgMmr,
    seed: created.seed,
  };
}

export async function advanceTournamentStage(
  slug: string,
  actorUid: string,
  isAdmin: boolean,
  nextStatus: 'pickems_open' | 'in_progress'
) {
  const [t] = await db
    .select()
    .from(tournaments)
    .where(eq(tournaments.slug, slug))
    .limit(1);
  if (!t) throw new Error('Tournament not found.');
  if (!isAdmin && t.organizerUid !== actorUid) {
    throw new Error('Only the tournament organizer or an admin can advance stages.');
  }
  if (t.status === 'completed') {
    throw new Error('Tournament is already completed.');
  }

  const teams = await db
    .select()
    .from(tournamentTeams)
    .where(eq(tournamentTeams.tournamentId, t.id));

  if (teams.length < 2) {
    throw new Error('At least 2 registered teams are required to seed the bracket.');
  }

  const existingMatches = await db
    .select({ id: tournamentMatches.id })
    .from(tournamentMatches)
    .where(eq(tournamentMatches.tournamentId, t.id));

  await db.transaction(async (tx) => {
    if (existingMatches.length === 0) {
      const generated = generateSingleElimBracket(
        teams.map((tm) => ({ id: tm.id, avgMmr: tm.avgMmr })),
        t.maxTeams
      );

      for (const st of generated.seededTeams) {
        await tx
          .update(tournamentTeams)
          .set({ seed: st.seed })
          .where(eq(tournamentTeams.id, st.id));
      }

      for (const gm of generated.matches) {
        await tx.insert(tournamentMatches).values({
          tournamentId: t.id,
          roundNumber: gm.roundNumber,
          matchIndex: gm.matchIndex,
          teamAId: gm.teamAId,
          teamBId: gm.teamBId,
          winnerTeamId: gm.winnerTeamId,
          status: gm.status,
          verifiedAt: gm.status === 'verified' ? new Date() : null,
        });
      }
    }

    await tx
      .update(tournaments)
      .set({ status: nextStatus })
      .where(eq(tournaments.id, t.id));
  });

  return { slug, status: nextStatus };
}

export async function submitTournamentPickem(
  slug: string,
  userUid: string,
  pickedWinnerTeamId: number
) {
  const [t] = await db
    .select()
    .from(tournaments)
    .where(eq(tournaments.slug, slug))
    .limit(1);
  if (!t) throw new Error('Tournament not found.');
  if (t.status !== 'registration' && t.status !== 'pickems_open') {
    throw new Error('Pick\'ems are locked once the tournament starts.');
  }

  const [team] = await db
    .select({ id: tournamentTeams.id })
    .from(tournamentTeams)
    .where(
      and(
        eq(tournamentTeams.id, pickedWinnerTeamId),
        eq(tournamentTeams.tournamentId, t.id)
      )
    )
    .limit(1);

  if (!team) {
    throw new Error('Selected team does not belong to this tournament.');
  }

  const [saved] = await db
    .insert(tournamentPickems)
    .values({
      tournamentId: t.id,
      userUid,
      pickedWinnerTeamId,
    })
    .onConflictDoUpdate({
      target: [tournamentPickems.tournamentId, tournamentPickems.userUid],
      set: {
        pickedWinnerTeamId,
      },
    })
    .returning();

  return saved;
}

async function fetchAndPersistCopsMatchIfNeeded(copsMatchId: string): Promise<{
  match: {
    id: string;
    scoreTeam0: number;
    scoreTeam1: number;
    winningTeam: number;
  };
  players: Array<{ copsUserId: number; team: number }>;
} | null> {
  // 1. Check local PostgreSQL `matches` first (zero C-Ops API calls when already archived)
  const [existing] = await db
    .select({
      id: matches.id,
      scoreTeam0: matches.scoreTeam0,
      scoreTeam1: matches.scoreTeam1,
      winningTeam: matches.winningTeam,
    })
    .from(matches)
    .where(eq(matches.id, copsMatchId))
    .limit(1);

  if (existing) {
    const existingPlayers = await db
      .select({
        copsUserId: matchPlayers.copsUserId,
        team: matchPlayers.team,
      })
      .from(matchPlayers)
      .where(eq(matchPlayers.matchId, copsMatchId));
    if (existingPlayers.length > 0) {
      return { match: existing, players: existingPlayers };
    }
  }

  // 2. On-demand fetch through centralized rate-limited copsQueue.ts
  const res = await copsQueue.enqueue({
    endpointPath: '/matches/fetch',
    query: new URLSearchParams({ ids: copsMatchId }),
    priority: 'high',
    cacheTtlMs: 30_000,
  });

  if (!res.ok || !res.data) return null;
  const rawData = res.data as MatchInfo[] | Record<string, MatchInfo>;
  const list: MatchInfo[] = Array.isArray(rawData) ? rawData : Object.values(rawData);
  const liveMatch = list.find((m) => m && m.id === copsMatchId) ?? list[0];
  if (!liveMatch || !liveMatch.id) return null;

  const score0 = liveMatch.scores?.[0] ?? 0;
  const score1 = liveMatch.scores?.[1] ?? 0;

  await db
    .insert(matches)
    .values({
      id: liveMatch.id,
      gameType: liveMatch.game_type ?? 0,
      gameModeId: liveMatch.game_mode_id ?? 0,
      serverId: liveMatch.server_id ?? 0,
      mapId: liveMatch.map_id ?? 0,
      winningTeam: liveMatch.winning_team ?? 0,
      winCondition: liveMatch.win_condition ?? '',
      scoreTeam0: score0,
      scoreTeam1: score1,
      factionTeam0: liveMatch.team_factions?.[0] ?? 0,
      factionTeam1: liveMatch.team_factions?.[1] ?? 1,
      startedAt: liveMatch.started_at ?? Math.floor(Date.now() / 1000),
      endedAt: liveMatch.ended_at ?? Math.floor(Date.now() / 1000),
      replayId: liveMatch.replay_id ?? null,
    })
    .onConflictDoNothing();

  const players: Array<{ copsUserId: number; team: number }> = [];
  for (const p of liveMatch.players ?? []) {
    if (!p || !Number.isInteger(p.user_id)) continue;
    players.push({ copsUserId: p.user_id, team: p.team });
    await db
      .insert(matchPlayers)
      .values({
        matchId: liveMatch.id,
        copsUserId: p.user_id,
        username: null,
        team: p.team,
        won: p.team === liveMatch.winning_team,
        kills: p.kills ?? 0,
        deaths: p.deaths ?? 0,
        assists: p.assists ?? 0,
        damageDealt: p.damage_dealt ?? 0,
        inputDeviceFlags: p.input_device_flags ?? 0,
        leftMatch: Boolean(p.left_match),
        leaveReason: p.leave_reason ?? null,
        level: p.level ?? 1,
        matchPresence: p.match_presence ?? 1,
        partyKey: p.party_info?.party_id ? String(p.party_info.party_id) : null,
      })
      .onConflictDoNothing();
  }

  void computeAndPersistMatchRatings(liveMatch.id).catch(() => {});

  return {
    match: {
      id: liveMatch.id,
      scoreTeam0: score0,
      scoreTeam1: score1,
      winningTeam: liveMatch.winning_team ?? 0,
    },
    players,
  };
}

export async function verifyTournamentMatch(input: {
  slug: string;
  tournamentMatchId: number;
  actorUid: string;
  isAdmin: boolean;
  copsMatchId?: string | null;
  organizerOverrideWinnerTeamId?: number | null;
  scoreAOverride?: number | null;
  scoreBOverride?: number | null;
}): Promise<{
  verified: boolean;
  disputed?: boolean;
  reason?: string;
  winnerTeamId?: number;
  scoreA?: number;
  scoreB?: number;
  tournamentCompleted?: boolean;
  pickemWinnersPaid?: number;
  awardedUids?: string[];
}> {
  const [t] = await db
    .select()
    .from(tournaments)
    .where(eq(tournaments.slug, input.slug))
    .limit(1);
  if (!t) throw new Error('Tournament not found.');

  const [tm] = await db
    .select()
    .from(tournamentMatches)
    .where(
      and(
        eq(tournamentMatches.id, input.tournamentMatchId),
        eq(tournamentMatches.tournamentId, t.id)
      )
    )
    .limit(1);

  if (!tm) throw new Error('Bracket match not found.');
  if (!tm.teamAId || !tm.teamBId) {
    throw new Error('Both teams must be determined before verifying this match.');
  }

  const teams = await db
    .select()
    .from(tournamentTeams)
    .where(inArray(tournamentTeams.id, [tm.teamAId, tm.teamBId]));

  const teamA = teams.find((x) => x.id === tm.teamAId);
  const teamB = teams.find((x) => x.id === tm.teamBId);
  if (!teamA || !teamB) throw new Error('Bracket teams could not be loaded.');

  const isOrganizerOrAdmin = input.isAdmin || t.organizerUid === input.actorUid;
  const isCaptain = teamA.captainUid === input.actorUid || teamB.captainUid === input.actorUid;
  if (!isOrganizerOrAdmin && !isCaptain) {
    throw new Error('Only a participating team captain, the organizer, or an admin can verify matches.');
  }

  if (tm.status === 'verified' && !isOrganizerOrAdmin) {
    throw new Error('This match is already verified.');
  }

  let scoreA = 0;
  let scoreB = 0;
  let winnerTeamId = 0;
  const cleanMatchId = input.copsMatchId?.trim() || null;

  if (input.organizerOverrideWinnerTeamId) {
    if (!isOrganizerOrAdmin) {
      throw new Error('Only the tournament organizer or an admin can apply a manual override.');
    }
    if (
      input.organizerOverrideWinnerTeamId !== teamA.id &&
      input.organizerOverrideWinnerTeamId !== teamB.id
    ) {
      throw new Error('Override winner must be one of the two teams in this bracket slot.');
    }
    winnerTeamId = input.organizerOverrideWinnerTeamId;
    scoreA = typeof input.scoreAOverride === 'number' ? input.scoreAOverride : winnerTeamId === teamA.id ? 1 : 0;
    scoreB = typeof input.scoreBOverride === 'number' ? input.scoreBOverride : winnerTeamId === teamB.id ? 1 : 0;
  } else {
    if (!cleanMatchId) {
      throw new Error('Please enter the Critical Ops Match ID to verify this result.');
    }

    const fetched = await fetchAndPersistCopsMatchIfNeeded(cleanMatchId);
    if (!fetched) {
      throw new Error('Match ID could not be found in the archive or Critical Ops API.');
    }

    const rosterA = JSON.parse(teamA.rosterCopsIdsJson || '[]') as number[];
    const rosterB = JSON.parse(teamB.rosterCopsIdsJson || '[]') as number[];

    const check = verifyTournamentMatchRoster({
      teamAId: teamA.id,
      teamBId: teamB.id,
      rosterA,
      rosterB,
      teamSize: t.teamSize,
      matchPlayers: fetched.players,
      scoreTeam0: fetched.match.scoreTeam0,
      scoreTeam1: fetched.match.scoreTeam1,
      winningTeam: fetched.match.winningTeam,
    });

    if (!check.ok) {
      await db
        .update(tournamentMatches)
        .set({
          status: 'disputed',
          verifiedCopsMatchId: cleanMatchId,
        })
        .where(eq(tournamentMatches.id, tm.id));

      return {
        verified: false,
        disputed: true,
        reason: check.reason,
      };
    }

    scoreA = check.scoreA;
    scoreB = check.scoreB;
    winnerTeamId = check.winnerTeamId;
  }

  // Determine total rounds for this tournament
  const allMatches = await db
    .select({
      id: tournamentMatches.id,
      roundNumber: tournamentMatches.roundNumber,
      matchIndex: tournamentMatches.matchIndex,
    })
    .from(tournamentMatches)
    .where(eq(tournamentMatches.tournamentId, t.id));

  const maxRound = allMatches.reduce((m, r) => Math.max(m, r.roundNumber), 1);
  const isFinals = tm.roundNumber === maxRound;

  const txOutcome = await db.transaction(async (tx) => {
    await tx
      .update(tournamentMatches)
      .set({
        scoreA,
        scoreB,
        winnerTeamId,
        verifiedCopsMatchId: cleanMatchId ?? tm.verifiedCopsMatchId,
        status: 'verified',
        verifiedAt: new Date(),
      })
      .where(eq(tournamentMatches.id, tm.id));

    if (t.status !== 'in_progress' && !isFinals) {
      await tx
        .update(tournaments)
        .set({ status: 'in_progress' })
        .where(eq(tournaments.id, t.id));
    }

    if (!isFinals) {
      const next = getNextBracketSlot(tm.roundNumber, tm.matchIndex);
      const patch = next.slot === 'teamA' ? { teamAId: winnerTeamId } : { teamBId: winnerTeamId };
      await tx
        .update(tournamentMatches)
        .set(patch)
        .where(
          and(
            eq(tournamentMatches.tournamentId, t.id),
            eq(tournamentMatches.roundNumber, next.nextRound),
            eq(tournamentMatches.matchIndex, next.nextMatchIndex)
          )
        );

      return { tournamentCompleted: false, pickemWinnersPaid: 0, awardedUids: [] as string[] };
    }

    // Finals completed -> mark tournament completed and atomically pay out winning Pick'ems
    await tx
      .update(tournaments)
      .set({ status: 'completed' })
      .where(eq(tournaments.id, t.id));

    // Double-payout guard: only update rows where points_awarded = 0
    const winningPickems = await tx
      .update(tournamentPickems)
      .set({ pointsAwarded: t.pickemRewardPoints })
      .where(
        and(
          eq(tournamentPickems.tournamentId, t.id),
          eq(tournamentPickems.pickedWinnerTeamId, winnerTeamId),
          eq(tournamentPickems.pointsAwarded, 0)
        )
      )
      .returning({ userUid: tournamentPickems.userUid });

    const awardedUids = winningPickems.map((p) => p.userUid);
    if (awardedUids.length > 0) {
      await tx
        .update(users)
        .set({
          points: sql`${users.points} + ${t.pickemRewardPoints}`,
        })
        .where(inArray(users.uid, awardedUids));
    }

    return {
      tournamentCompleted: true,
      pickemWinnersPaid: awardedUids.length,
      awardedUids,
    };
  });

  return {
    verified: true,
    winnerTeamId,
    scoreA,
    scoreB,
    tournamentCompleted: txOutcome.tournamentCompleted,
    pickemWinnersPaid: txOutcome.pickemWinnersPaid,
    awardedUids: txOutcome.awardedUids,
  };
}

export async function getTournamentDetail(slug: string, viewerUid?: string | null) {
  const [t] = await db
    .select()
    .from(tournaments)
    .where(eq(tournaments.slug, slug))
    .limit(1);
  if (!t) return null;

  const teams = await db
    .select()
    .from(tournamentTeams)
    .where(eq(tournamentTeams.tournamentId, t.id))
    .orderBy(asc(tournamentTeams.seed), desc(tournamentTeams.avgMmr));

  const bracketMatches = await db
    .select()
    .from(tournamentMatches)
    .where(eq(tournamentMatches.tournamentId, t.id))
    .orderBy(asc(tournamentMatches.roundNumber), asc(tournamentMatches.matchIndex));

  const pickems = await db
    .select({
      userUid: tournamentPickems.userUid,
      pickedWinnerTeamId: tournamentPickems.pickedWinnerTeamId,
      pointsAwarded: tournamentPickems.pointsAwarded,
    })
    .from(tournamentPickems)
    .where(eq(tournamentPickems.tournamentId, t.id));

  // Resolve roster player names from DB
  const allRosterIds = new Set<number>();
  for (const team of teams) {
    try {
      const ids = JSON.parse(team.rosterCopsIdsJson || '[]') as number[];
      for (const id of ids) {
        if (Number.isInteger(id) && id > 0) allRosterIds.add(id);
      }
    } catch {
      // ignore
    }
  }

  const playerLookup = new Map<number, { username: string; mmr: number; rank: number }>();
  if (allRosterIds.size > 0) {
    const regRows = await db
      .select({
        copsUserId: registeredPlayers.copsUserId,
        username: registeredPlayers.username,
        currentMmr: registeredPlayers.currentMmr,
        currentRank: registeredPlayers.currentRank,
      })
      .from(registeredPlayers)
      .where(inArray(registeredPlayers.copsUserId, Array.from(allRosterIds)));
    for (const r of regRows) {
      playerLookup.set(r.copsUserId, {
        username: r.username,
        mmr: r.currentMmr,
        rank: r.currentRank,
      });
    }
  }

  const pickVotesByTeam = new Map<number, number>();
  let viewerPickem: { pickedWinnerTeamId: number; pointsAwarded: number } | null = null;
  for (const p of pickems) {
    pickVotesByTeam.set(
      p.pickedWinnerTeamId,
      (pickVotesByTeam.get(p.pickedWinnerTeamId) ?? 0) + 1
    );
    if (viewerUid && p.userUid === viewerUid) {
      viewerPickem = {
        pickedWinnerTeamId: p.pickedWinnerTeamId,
        pointsAwarded: p.pointsAwarded,
      };
    }
  }

  const hydratedTeams = teams.map((team) => {
    let rosterIds: number[] = [];
    try {
      rosterIds = JSON.parse(team.rosterCopsIdsJson || '[]') as number[];
    } catch {
      rosterIds = [];
    }
    return {
      id: team.id,
      name: team.name,
      tag: team.tag,
      captainUid: team.captainUid,
      avgMmr: team.avgMmr,
      seed: team.seed,
      pickemVotes: pickVotesByTeam.get(team.id) ?? 0,
      roster: rosterIds.map((id) => ({
        copsUserId: id,
        username: playerLookup.get(id)?.username ?? `Player #${id}`,
        mmr: playerLookup.get(id)?.mmr ?? 0,
        rank: playerLookup.get(id)?.rank ?? 0,
      })),
    };
  });

  const maxRound = bracketMatches.reduce((m, r) => Math.max(m, r.roundNumber), 0);
  const finalsMatch = bracketMatches.find((m) => m.roundNumber === maxRound && m.winnerTeamId);
  const championTeamId = t.status === 'completed' ? (finalsMatch?.winnerTeamId ?? null) : null;

  return {
    tournament: {
      id: t.id,
      slug: t.slug,
      title: t.title,
      description: t.description,
      organizerUid: t.organizerUid,
      format: t.format,
      maxTeams: t.maxTeams,
      teamSize: t.teamSize,
      status: t.status,
      pickemRewardPoints: t.pickemRewardPoints,
      startsAt: t.startsAt.toISOString(),
      createdAt: t.createdAt.toISOString(),
      championTeamId,
    },
    teams: hydratedTeams,
    matches: bracketMatches.map((m) => ({
      id: m.id,
      roundNumber: m.roundNumber,
      matchIndex: m.matchIndex,
      teamAId: m.teamAId,
      teamBId: m.teamBId,
      winnerTeamId: m.winnerTeamId,
      scoreA: m.scoreA,
      scoreB: m.scoreB,
      verifiedCopsMatchId: m.verifiedCopsMatchId,
      status: m.status as 'pending' | 'disputed' | 'verified',
      verifiedAt: m.verifiedAt ? m.verifiedAt.toISOString() : null,
    })),
    pickemTotalVotes: pickems.length,
    viewerPickem,
    viewerIsOrganizer: Boolean(viewerUid && viewerUid === t.organizerUid),
    viewerCaptainTeamId:
      viewerUid ? (teams.find((tm) => tm.captainUid === viewerUid)?.id ?? null) : null,
  };
}
