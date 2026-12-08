import { and, desc, eq, inArray, isNotNull, lte } from 'drizzle-orm';
import { db } from './index.ts';
import {
  matchPlayers,
  matches,
  playerMatchRatings,
  profileSnapshots,
  registeredPlayers,
  streamSessions,
} from './schema.ts';
import {
  computeConsistencyScore,
  computeLobbyAvgMmr,
  computePlayerMatchRating,
  getLobbyAdvantageLabel,
  roundTo,
} from '../lib/ratingFormula.ts';
import { buildMatchVodLink, findOverlappingVodSession } from '../lib/vodClipSync.ts';
import { copsQueue } from '../worker/copsQueue.ts';
import type { MatchInfo } from '../lib/types.ts';

/**
 * Resolve cached MMRs from PostgreSQL (registered_players + latest profile_snapshots)
 * without making any external API calls.
 */
async function loadCachedMmrs(userIds: number[]): Promise<Map<number, number>> {
  const unique = Array.from(new Set(userIds.filter((id) => Number.isInteger(id) && id > 0)));
  const mmrMap = new Map<number, number>();
  if (unique.length === 0) return mmrMap;

  const regRows = await db
    .select({ copsUserId: registeredPlayers.copsUserId, currentMmr: registeredPlayers.currentMmr })
    .from(registeredPlayers)
    .where(inArray(registeredPlayers.copsUserId, unique));

  for (const r of regRows) {
    if (r.currentMmr > 0) mmrMap.set(r.copsUserId, r.currentMmr);
  }

  const missing = unique.filter((id) => !mmrMap.has(id));
  if (missing.length > 0) {
    const snapRows = await db
      .select({
        copsUserId: profileSnapshots.copsUserId,
        mmr: profileSnapshots.mmr,
        id: profileSnapshots.id,
      })
      .from(profileSnapshots)
      .where(inArray(profileSnapshots.copsUserId, missing))
      .orderBy(desc(profileSnapshots.id));

    for (const s of snapRows) {
      if (!mmrMap.has(s.copsUserId) && s.mmr > 0) {
        mmrMap.set(s.copsUserId, s.mmr);
      }
    }
  }

  return mmrMap;
}

/**
 * Compute and persist C-Ops Rating + Lobby Difficulty for every player in an archived match.
 * Safe to call multiple times (idempotent upsert).
 */
export async function computeAndPersistMatchRatings(matchId: string): Promise<number> {
  const matchRows = await db
    .select()
    .from(matches)
    .where(eq(matches.id, matchId))
    .limit(1);
  const match = matchRows[0];
  if (!match) return 0;

  const participants = await db
    .select()
    .from(matchPlayers)
    .where(eq(matchPlayers.matchId, matchId));
  if (participants.length === 0) return 0;

  const participantIds = participants.map((p) => p.copsUserId);
  const mmrMap = await loadCachedMmrs(participantIds);
  const mmrSamples = participantIds.map((id) => mmrMap.get(id) ?? null);
  const validCount = mmrSamples.filter((v) => typeof v === 'number' && v > 0).length;
  const lobbyAvgMmr = computeLobbyAvgMmr(mmrSamples);

  await db
    .update(matches)
    .set({
      lobbyAvgMmr,
      lobbyMmrSampleCount: validCount,
    })
    .where(eq(matches.id, matchId));

  let computedCount = 0;
  for (const p of participants) {
    const calc = computePlayerMatchRating({
      kills: p.kills,
      deaths: p.deaths,
      assists: p.assists,
      damageDealt: p.damageDealt,
      scoreTeam0: match.scoreTeam0,
      scoreTeam1: match.scoreTeam1,
      won: p.won,
      leftMatch: p.leftMatch,
      lobbyAvgMmr,
      playerMmr: mmrMap.get(p.copsUserId) ?? null,
    });

    await db
      .insert(playerMatchRatings)
      .values({
        matchId,
        copsUserId: p.copsUserId,
        rounds: calc.rounds,
        kpr: calc.kpr,
        dpr: calc.dpr,
        apr: calc.apr,
        adr: calc.adr,
        rawRating: calc.rawRating,
        lobbyAvgMmr: calc.lobbyAvgMmr,
        lobbyMultiplier: calc.lobbyMultiplier,
        finalRating: calc.finalRating,
        isIncomplete: calc.isIncomplete,
        computedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [playerMatchRatings.matchId, playerMatchRatings.copsUserId],
        set: {
          rounds: calc.rounds,
          kpr: calc.kpr,
          dpr: calc.dpr,
          apr: calc.apr,
          adr: calc.adr,
          rawRating: calc.rawRating,
          lobbyAvgMmr: calc.lobbyAvgMmr,
          lobbyMultiplier: calc.lobbyMultiplier,
          finalRating: calc.finalRating,
          isIncomplete: calc.isIncomplete,
          computedAt: new Date(),
        },
      });
    computedCount += 1;
  }

  return computedCount;
}

/**
 * Recompute rolling avg C-Ops Rating and Consistency Score (last 20 completed ranked matches)
 * and cache summary columns onto registered_players.
 */
export async function refreshPlayerRatingSummary(copsUserId: number): Promise<{
  avgCopsRating: number | null;
  consistencyScore: number | null;
  consistencyTier: string | null;
  ratedMatchesCount: number;
}> {
  // Prefer completed ranked matches; fall back to completed any-mode matches if player has < 3 ranked
  const rankedRows = await db
    .select({
      finalRating: playerMatchRatings.finalRating,
      isIncomplete: playerMatchRatings.isIncomplete,
      gameType: matches.gameType,
      endedAt: matches.endedAt,
    })
    .from(playerMatchRatings)
    .innerJoin(matches, eq(playerMatchRatings.matchId, matches.id))
    .where(
      and(
        eq(playerMatchRatings.copsUserId, copsUserId),
        eq(playerMatchRatings.isIncomplete, false),
        eq(matches.gameType, 1)
      )
    )
    .orderBy(desc(matches.endedAt))
    .limit(20);

  let sample = rankedRows;
  if (sample.length === 0) {
    sample = await db
      .select({
        finalRating: playerMatchRatings.finalRating,
        isIncomplete: playerMatchRatings.isIncomplete,
        gameType: matches.gameType,
        endedAt: matches.endedAt,
      })
      .from(playerMatchRatings)
      .innerJoin(matches, eq(playerMatchRatings.matchId, matches.id))
      .where(
        and(
          eq(playerMatchRatings.copsUserId, copsUserId),
          eq(playerMatchRatings.isIncomplete, false)
        )
      )
      .orderBy(desc(matches.endedAt))
      .limit(20);
  }

  if (sample.length === 0) {
    return {
      avgCopsRating: null,
      consistencyScore: null,
      consistencyTier: null,
      ratedMatchesCount: 0,
    };
  }

  const ratings = sample.map((r) => r.finalRating);
  const avgCopsRating = roundTo(ratings.reduce((s, n) => s + n, 0) / ratings.length, 2);
  const consistency = computeConsistencyScore(ratings);

  await db
    .update(registeredPlayers)
    .set({
      avgCopsRating,
      consistencyScore: consistency?.score ?? null,
      consistencyTier: consistency?.tier ?? null,
      ratedMatchesCount: ratings.length,
    })
    .where(eq(registeredPlayers.copsUserId, copsUserId));

  return {
    avgCopsRating,
    consistencyScore: consistency?.score ?? null,
    consistencyTier: consistency?.tier ?? null,
    ratedMatchesCount: ratings.length,
  };
}

export async function getPlayerRatingOverview(copsUserId: number) {
  const rows = await db
    .select({
      matchId: playerMatchRatings.matchId,
      rounds: playerMatchRatings.rounds,
      adr: playerMatchRatings.adr,
      kpr: playerMatchRatings.kpr,
      dpr: playerMatchRatings.dpr,
      apr: playerMatchRatings.apr,
      lobbyAvgMmr: playerMatchRatings.lobbyAvgMmr,
      lobbyMultiplier: playerMatchRatings.lobbyMultiplier,
      finalRating: playerMatchRatings.finalRating,
      isIncomplete: playerMatchRatings.isIncomplete,
      mapId: matches.mapId,
      gameType: matches.gameType,
      endedAt: matches.endedAt,
      won: matchPlayers.won,
      kills: matchPlayers.kills,
      deaths: matchPlayers.deaths,
    })
    .from(playerMatchRatings)
    .innerJoin(matches, eq(playerMatchRatings.matchId, matches.id))
    .innerJoin(
      matchPlayers,
      and(
        eq(matchPlayers.matchId, playerMatchRatings.matchId),
        eq(matchPlayers.copsUserId, playerMatchRatings.copsUserId)
      )
    )
    .where(eq(playerMatchRatings.copsUserId, copsUserId))
    .orderBy(desc(matches.endedAt))
    .limit(30);

  const completedRanked = rows.filter((r) => !r.isIncomplete && r.gameType === 1).slice(0, 20);
  const completedAny = rows.filter((r) => !r.isIncomplete).slice(0, 20);
  const source = completedRanked.length > 0 ? completedRanked : completedAny;

  const avgRating =
    source.length > 0
      ? roundTo(source.reduce((s, r) => s + r.finalRating, 0) / source.length, 2)
      : null;
  const avgAdr =
    source.length > 0
      ? roundTo(source.reduce((s, r) => s + r.adr, 0) / source.length, 1)
      : null;
  const consistency = computeConsistencyScore(source.map((r) => r.finalRating));

  // Chronological sparkline (oldest -> newest)
  const sparkline = [...source]
    .reverse()
    .map((r) => ({
      matchId: r.matchId,
      rating: r.finalRating,
      adr: r.adr,
      won: r.won,
      endedAt: r.endedAt,
    }));

  const byMatchId: Record<
    string,
    {
      finalRating: number;
      adr: number;
      rounds: number;
      lobbyAvgMmr: number | null;
      lobbyMultiplier: number;
      isIncomplete: boolean;
    }
  > = {};
  for (const r of rows) {
    byMatchId[r.matchId] = {
      finalRating: r.finalRating,
      adr: r.adr,
      rounds: r.rounds,
      lobbyAvgMmr: r.lobbyAvgMmr,
      lobbyMultiplier: r.lobbyMultiplier,
      isIncomplete: r.isIncomplete,
    };
  }

  return {
    avgRating,
    avgAdr,
    consistency,
    sampleSize: source.length,
    rankedOnlySample: completedRanked.length > 0,
    sparkline,
    byMatchId,
  };
}

export async function getMatchRatingsDetail(matchId: string, viewerCopsUserId?: number | null) {
  const matchRows = await db.select().from(matches).where(eq(matches.id, matchId)).limit(1);
  const match = matchRows[0];
  if (!match) return null;

  let ratingRows = await db
    .select()
    .from(playerMatchRatings)
    .where(eq(playerMatchRatings.matchId, matchId));

  // Lazy compute if match was archived prior to rating backfill
  if (ratingRows.length === 0) {
    await computeAndPersistMatchRatings(matchId);
    ratingRows = await db
      .select()
      .from(playerMatchRatings)
      .where(eq(playerMatchRatings.matchId, matchId));
  }

  let viewerMmr: number | null = null;
  if (viewerCopsUserId) {
    const mMap = await loadCachedMmrs([viewerCopsUserId]);
    viewerMmr = mMap.get(viewerCopsUserId) ?? null;
  }

  const refreshedMatch =
    (await db.select().from(matches).where(eq(matches.id, matchId)).limit(1))[0] ?? match;

  const playersByUserId: Record<
    number,
    {
      finalRating: number;
      rawRating: number;
      adr: number;
      kpr: number;
      dpr: number;
      apr: number;
      rounds: number;
      lobbyMultiplier: number;
      isIncomplete: boolean;
    }
  > = {};
  for (const r of ratingRows) {
    playersByUserId[r.copsUserId] = {
      finalRating: r.finalRating,
      rawRating: r.rawRating,
      adr: r.adr,
      kpr: r.kpr,
      dpr: r.dpr,
      apr: r.apr,
      rounds: r.rounds,
      lobbyMultiplier: r.lobbyMultiplier,
      isIncomplete: r.isIncomplete,
    };
  }

  return {
    matchId,
    lobbyAvgMmr: refreshedMatch.lobbyAvgMmr,
    lobbyMmrSampleCount: refreshedMatch.lobbyMmrSampleCount,
    advantageLabel: getLobbyAdvantageLabel(refreshedMatch.lobbyAvgMmr, viewerMmr),
    playersByUserId,
  };
}

/**
 * Idempotent one-time (or repeatable) backfill for all archived matches.
 */
export async function backfillAllMatchRatings(): Promise<{
  matchesProcessed: number;
  ratingsUpserted: number;
  playersRefreshed: number;
}> {
  const allMatches = await db.select({ id: matches.id }).from(matches);
  let ratingsUpserted = 0;

  for (const m of allMatches) {
    ratingsUpserted += await computeAndPersistMatchRatings(m.id);
  }

  const allPlayers = await db
    .select({ copsUserId: registeredPlayers.copsUserId })
    .from(registeredPlayers);

  for (const p of allPlayers) {
    await refreshPlayerRatingSummary(p.copsUserId);
  }

  return {
    matchesProcessed: allMatches.length,
    ratingsUpserted,
    playersRefreshed: allPlayers.length,
  };
}

export interface FullMatchPlayerEntry {
  copsUserId: number;
  username: string;
  team: number;
  won: boolean;
  kills: number;
  deaths: number;
  assists: number;
  damageDealt: number;
  inputDeviceFlags: number;
  leftMatch: boolean;
  leaveReason: string | null;
  level: number;
  partyKey: string | null;
  rating: {
    finalRating: number;
    rawRating: number;
    adr: number;
    kpr: number;
    dpr: number;
    apr: number;
    rounds: number;
    lobbyMultiplier: number;
    isIncomplete: boolean;
  } | null;
}

export interface FullMatchDetailResponse {
  archived: boolean;
  match: {
    id: string;
    gameType: number;
    gameModeId: number;
    serverId: number;
    mapId: number;
    winningTeam: number;
    winCondition: string;
    scoreTeam0: number;
    scoreTeam1: number;
    factionTeam0: number;
    factionTeam1: number;
    startedAt: number;
    endedAt: number;
    replayId: string | null;
    lobbyAvgMmr: number | null;
    lobbyMmrSampleCount: number;
    advantageLabel: 'Underdog' | 'Even' | 'Favored' | null;
  };
  players: FullMatchPlayerEntry[];
  vodLink: {
    sessionId: number;
    streamerName: string;
    copsUserId: number;
    platform: string;
    streamTitle: string;
    vodUrl: string;
    deepLink: string;
    offsetFormatted: string;
  } | null;
}

async function findVodLinkForMatchParticipants(
  participantIds: number[],
  matchStartedAt: number,
  matchEndedAt: number
): Promise<FullMatchDetailResponse['vodLink']> {
  if (participantIds.length === 0) return null;
  const sessions = await db
    .select()
    .from(streamSessions)
    .where(
      and(
        inArray(streamSessions.copsUserId, participantIds),
        isNotNull(streamSessions.vodUrl),
        lte(streamSessions.startedAt, matchStartedAt + 300)
      )
    )
    .orderBy(desc(streamSessions.startedAt))
    .limit(20);

  for (const s of sessions) {
    if (!s.vodUrl) continue;
    const window = findOverlappingVodSession(matchStartedAt, [
      {
        id: s.id,
        platform: s.platform,
        streamTitle: s.streamTitle || `${s.streamerName} Stream`,
        vodUrl: s.vodUrl,
        startedAt: s.startedAt,
        endedAt: s.endedAt ?? (s.isLive ? null : s.startedAt + 6 * 3600),
      },
    ]);
    if (window) {
      const link = buildMatchVodLink(window, matchStartedAt, matchEndedAt);
      return {
        sessionId: s.id,
        streamerName: s.streamerName,
        copsUserId: s.copsUserId,
        platform: s.platform,
        streamTitle: link.streamTitle,
        vodUrl: link.vodUrl,
        deepLink: link.deepLinkUrl,
        offsetFormatted: link.startTimestamp,
      };
    }
  }
  return null;
}

/**
 * Fetch complete Match Detail for `/match/:matchId`:
 * - Serves directly from PostgreSQL when archived (zero C-Ops API quota)
 * - Falls back to fetching live via centralized `copsQueue` if not yet archived
 */
export async function getFullMatchDetail(
  matchId: string,
  viewerCopsUserId?: number | null
): Promise<FullMatchDetailResponse | null> {
  const matchRows = await db.select().from(matches).where(eq(matches.id, matchId)).limit(1);
  const archivedMatch = matchRows[0];

  if (archivedMatch) {
    const participants = await db
      .select()
      .from(matchPlayers)
      .where(eq(matchPlayers.matchId, matchId));

    let ratingRows = await db
      .select()
      .from(playerMatchRatings)
      .where(eq(playerMatchRatings.matchId, matchId));

    if (ratingRows.length === 0 && participants.length > 0) {
      await computeAndPersistMatchRatings(matchId);
      ratingRows = await db
        .select()
        .from(playerMatchRatings)
        .where(eq(playerMatchRatings.matchId, matchId));
    }

    const refreshed =
      (await db.select().from(matches).where(eq(matches.id, matchId)).limit(1))[0] ?? archivedMatch;

    const ratingByUid = new Map(ratingRows.map((r) => [r.copsUserId, r]));
    const participantIds = participants.map((p) => p.copsUserId);

    // Resolve any missing usernames from registered_players
    const missingNameIds = participants
      .filter((p) => !p.username || p.username.startsWith('Player #'))
      .map((p) => p.copsUserId);
    const regNames = new Map<number, string>();
    if (missingNameIds.length > 0) {
      const regRows = await db
        .select({ copsUserId: registeredPlayers.copsUserId, username: registeredPlayers.username })
        .from(registeredPlayers)
        .where(inArray(registeredPlayers.copsUserId, missingNameIds));
      for (const r of regRows) regNames.set(r.copsUserId, r.username);
    }

    let viewerMmr: number | null = null;
    if (viewerCopsUserId) {
      const mmrMap = await loadCachedMmrs([viewerCopsUserId]);
      viewerMmr = mmrMap.get(viewerCopsUserId) ?? null;
    }

    const vodLink = await findVodLinkForMatchParticipants(
      participantIds,
      refreshed.startedAt,
      refreshed.endedAt
    ).catch(() => null);

    const players: FullMatchPlayerEntry[] = participants.map((p) => {
      const r = ratingByUid.get(p.copsUserId);
      const resolvedName =
        (p.username && !p.username.startsWith('Player #') ? p.username : regNames.get(p.copsUserId)) ??
        `Player #${p.copsUserId}`;
      return {
        copsUserId: p.copsUserId,
        username: resolvedName,
        team: p.team,
        won: p.won,
        kills: p.kills,
        deaths: p.deaths,
        assists: p.assists,
        damageDealt: p.damageDealt,
        inputDeviceFlags: p.inputDeviceFlags,
        leftMatch: p.leftMatch,
        leaveReason: p.leaveReason,
        level: p.level,
        partyKey: p.partyKey,
        rating: r
          ? {
              finalRating: r.finalRating,
              rawRating: r.rawRating,
              adr: r.adr,
              kpr: r.kpr,
              dpr: r.dpr,
              apr: r.apr,
              rounds: r.rounds,
              lobbyMultiplier: r.lobbyMultiplier,
              isIncomplete: r.isIncomplete,
            }
          : null,
      };
    });

    return {
      archived: true,
      match: {
        id: refreshed.id,
        gameType: refreshed.gameType,
        gameModeId: refreshed.gameModeId,
        serverId: refreshed.serverId,
        mapId: refreshed.mapId,
        winningTeam: refreshed.winningTeam,
        winCondition: refreshed.winCondition,
        scoreTeam0: refreshed.scoreTeam0,
        scoreTeam1: refreshed.scoreTeam1,
        factionTeam0: refreshed.factionTeam0,
        factionTeam1: refreshed.factionTeam1,
        startedAt: refreshed.startedAt,
        endedAt: refreshed.endedAt,
        replayId: refreshed.replayId,
        lobbyAvgMmr: refreshed.lobbyAvgMmr,
        lobbyMmrSampleCount: refreshed.lobbyMmrSampleCount,
        advantageLabel: getLobbyAdvantageLabel(refreshed.lobbyAvgMmr, viewerMmr),
      },
      players,
      vodLink,
    };
  }

  // Fallback: fetch live from C-Ops API via centralized rate-limited queue
  const res = await copsQueue.enqueue({
    endpointPath: '/matches/fetch',
    query: new URLSearchParams({ ids: matchId }),
    priority: 'high',
    cacheTtlMs: 30_000,
  });
  if (!res.ok || !res.data) return null;

  const rawData = res.data as MatchInfo[] | Record<string, MatchInfo>;
  const list: MatchInfo[] = Array.isArray(rawData) ? rawData : Object.values(rawData);
  const liveMatch = list.find((m) => m && m.id === matchId) ?? list[0];
  if (!liveMatch) return null;

  const rawPlayers = liveMatch.players ?? [];
  const participantIds = rawPlayers.map((p) => p.user_id).filter((id) => id > 0);
  const mmrMap = await loadCachedMmrs(participantIds);
  const mmrSamples = participantIds.map((id) => mmrMap.get(id) ?? null);
  const validCount = mmrSamples.filter((v) => typeof v === 'number' && v > 0).length;
  const lobbyAvgMmr = computeLobbyAvgMmr(mmrSamples);

  const regNames = new Map<number, string>();
  if (participantIds.length > 0) {
    const regRows = await db
      .select({ copsUserId: registeredPlayers.copsUserId, username: registeredPlayers.username })
      .from(registeredPlayers)
      .where(inArray(registeredPlayers.copsUserId, participantIds));
    for (const r of regRows) regNames.set(r.copsUserId, r.username);
  }

  const score0 = liveMatch.scores?.[0] ?? 0;
  const score1 = liveMatch.scores?.[1] ?? 0;
  const viewerMmr = viewerCopsUserId ? (mmrMap.get(viewerCopsUserId) ?? null) : null;

  const vodLink = await findVodLinkForMatchParticipants(
    participantIds,
    liveMatch.started_at,
    liveMatch.ended_at
  ).catch(() => null);

  const players: FullMatchPlayerEntry[] = rawPlayers.map((p) => {
    const won = p.team === liveMatch.winning_team;
    const calc = computePlayerMatchRating({
      kills: p.kills,
      deaths: p.deaths,
      assists: p.assists,
      damageDealt: p.damage_dealt,
      scoreTeam0: score0,
      scoreTeam1: score1,
      won,
      leftMatch: Boolean(p.left_match),
      lobbyAvgMmr,
      playerMmr: mmrMap.get(p.user_id) ?? null,
    });
    return {
      copsUserId: p.user_id,
      username: regNames.get(p.user_id) ?? `Player #${p.user_id}`,
      team: p.team,
      won,
      kills: p.kills,
      deaths: p.deaths,
      assists: p.assists,
      damageDealt: p.damage_dealt,
      inputDeviceFlags: p.input_device_flags ?? 0,
      leftMatch: Boolean(p.left_match),
      leaveReason: p.leave_reason ?? null,
      level: p.level ?? 1,
      partyKey: p.party_info?.party_id ? String(p.party_info.party_id) : null,
      rating: {
        finalRating: calc.finalRating,
        rawRating: calc.rawRating,
        adr: calc.adr,
        kpr: calc.kpr,
        dpr: calc.dpr,
        apr: calc.apr,
        rounds: calc.rounds,
        lobbyMultiplier: calc.lobbyMultiplier,
        isIncomplete: calc.isIncomplete,
      },
    };
  });

  return {
    archived: false,
    match: {
      id: liveMatch.id,
      gameType: liveMatch.game_type,
      gameModeId: liveMatch.game_mode_id,
      serverId: liveMatch.server_id ?? 0,
      mapId: liveMatch.map_id,
      winningTeam: liveMatch.winning_team,
      winCondition: liveMatch.win_condition ?? '',
      scoreTeam0: score0,
      scoreTeam1: score1,
      factionTeam0: liveMatch.team_factions?.[0] ?? 0,
      factionTeam1: liveMatch.team_factions?.[1] ?? 1,
      startedAt: liveMatch.started_at,
      endedAt: liveMatch.ended_at,
      replayId: liveMatch.replay_id ?? null,
      lobbyAvgMmr,
      lobbyMmrSampleCount: validCount,
      advantageLabel: getLobbyAdvantageLabel(lobbyAvgMmr, viewerMmr),
    },
    players,
    vodLink,
  };
}
