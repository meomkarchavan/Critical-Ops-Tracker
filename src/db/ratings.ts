import { and, desc, eq, inArray } from 'drizzle-orm';
import { db } from './index.ts';
import {
  matchPlayers,
  matches,
  playerMatchRatings,
  profileSnapshots,
  registeredPlayers,
} from './schema.ts';
import {
  computeConsistencyScore,
  computeLobbyAvgMmr,
  computePlayerMatchRating,
  getLobbyAdvantageLabel,
  roundTo,
} from '../lib/ratingFormula.ts';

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
