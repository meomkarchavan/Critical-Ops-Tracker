import { desc, eq, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  clans,
  matches,
  playerMatchRatings,
  registeredPlayers,
  seasonRecaps,
} from './schema.ts';
import { getClanLeaderboard } from './clans.ts';
import { getMetaOverview } from './meta.ts';
import { sanitizeText } from '../lib/phase3Helpers.ts';

export interface SeasonRecapSummary {
  seasonNumber: number;
  title: string;
  generatedAt: string;
  totals: {
    trackedPlayers: number;
    archivedMatches: number;
    indexedClans: number;
  };
  topMmr: Array<{
    copsUserId: number;
    username: string;
    clanTag: string | null;
    clanId: string | null;
    currentMmr: number;
    currentRank: number;
    rankedWins: number;
    rankedLosses: number;
  }>;
  highestRating: {
    minMatchesUsed: number;
    players: Array<{
      copsUserId: number;
      username: string;
      clanTag: string | null;
      clanId: string | null;
      avgRating: number;
      matchesRated: number;
      currentMmr: number;
    }>;
  };
  mostWins: Array<{
    copsUserId: number;
    username: string;
    clanTag: string | null;
    clanId: string | null;
    rankedWins: number;
    rankedLosses: number;
    winRate: number;
    currentMmr: number;
  }>;
  topClans: Array<{
    clanId: string;
    tag: string;
    name: string;
    memberCount: number;
    avgMmr: number;
    avgCopsRating: number | null;
    seasonWins: number;
  }>;
  mapMeta: Array<{
    mapId: number;
    mapName: string;
    matches: number;
    pickRatePct: number;
    coalitionWinRatePct: number;
    breachWinRatePct: number;
  }>;
  weaponMeta: Array<{
    name: string;
    kills: number;
    killSharePct: number;
    avgHsPct: number;
  }>;
}

export async function generateSeasonRecap(
  seasonNumber: number,
  adminUid: string,
  customTitle?: string
): Promise<SeasonRecapSummary> {
  if (!Number.isInteger(seasonNumber) || seasonNumber < 1 || seasonNumber > 999) {
    throw new Error('Season number must be a positive integer.');
  }

  const title =
    sanitizeText(customTitle ?? '', 90) || `Critical Ops Season ${seasonNumber} Finale Recap`;

  // 1. Totals
  const [playerCountRow] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(registeredPlayers);
  const [matchCountRow] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(matches);
  const [clanCountRow] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(clans);

  // 2. Top 10 MMR players
  const topMmrRows = await db
    .select()
    .from(registeredPlayers)
    .where(eq(registeredPlayers.isHidden, false))
    .orderBy(desc(registeredPlayers.currentMmr))
    .limit(10);

  const topMmr = topMmrRows.map((p) => ({
    copsUserId: p.copsUserId,
    username: p.username,
    clanTag: p.clanTag,
    clanId: p.clanId,
    currentMmr: p.currentMmr,
    currentRank: p.currentRank,
    rankedWins: p.rankedWins,
    rankedLosses: p.rankedLosses,
  }));

  // 3. Most Wins
  const mostWinsRows = await db
    .select()
    .from(registeredPlayers)
    .where(eq(registeredPlayers.isHidden, false))
    .orderBy(desc(registeredPlayers.rankedWins), desc(registeredPlayers.currentMmr))
    .limit(10);

  const mostWins = mostWinsRows.map((p) => {
    const total = p.rankedWins + p.rankedLosses;
    return {
      copsUserId: p.copsUserId,
      username: p.username,
      clanTag: p.clanTag,
      clanId: p.clanId,
      rankedWins: p.rankedWins,
      rankedLosses: p.rankedLosses,
      winRate: total > 0 ? Number(((p.rankedWins / total) * 100).toFixed(1)) : 0,
      currentMmr: p.currentMmr,
    };
  });

  // 4. Highest Avg C-Ops Rating (min 15 rated matches; graceful fallback to 3 if archive is young)
  const ratingAgg = await db
    .select({
      copsUserId: playerMatchRatings.copsUserId,
      avgRating: sql<number>`AVG(${playerMatchRatings.finalRating})::real`,
      matchesRated: sql<number>`COUNT(*)::int`,
    })
    .from(playerMatchRatings)
    .groupBy(playerMatchRatings.copsUserId);

  const allVisiblePlayers = await db
    .select({
      copsUserId: registeredPlayers.copsUserId,
      username: registeredPlayers.username,
      clanTag: registeredPlayers.clanTag,
      clanId: registeredPlayers.clanId,
      currentMmr: registeredPlayers.currentMmr,
    })
    .from(registeredPlayers)
    .where(eq(registeredPlayers.isHidden, false));

  const visibleById = new Map(allVisiblePlayers.map((p) => [p.copsUserId, p]));

  let minMatchesUsed = 15;
  let eligibleRatings = ratingAgg.filter(
    (r) => r.matchesRated >= 15 && visibleById.has(r.copsUserId)
  );
  if (eligibleRatings.length === 0) {
    minMatchesUsed = 3;
    eligibleRatings = ratingAgg.filter(
      (r) => r.matchesRated >= 3 && visibleById.has(r.copsUserId)
    );
  }
  if (eligibleRatings.length === 0) {
    minMatchesUsed = 1;
    eligibleRatings = ratingAgg.filter((r) => visibleById.has(r.copsUserId));
  }

  eligibleRatings.sort((a, b) => b.avgRating - a.avgRating || b.matchesRated - a.matchesRated);
  const highestRatingPlayers = eligibleRatings.slice(0, 10).map((r) => {
    const p = visibleById.get(r.copsUserId)!;
    return {
      copsUserId: r.copsUserId,
      username: p.username,
      clanTag: p.clanTag,
      clanId: p.clanId,
      avgRating: Number(r.avgRating.toFixed(2)),
      matchesRated: r.matchesRated,
      currentMmr: p.currentMmr,
    };
  });

  // 5. Top Clans + Season Meta snapshot
  const topClansRaw = await getClanLeaderboard('season');
  const meta = await getMetaOverview();

  const generatedAt = new Date();
  const summary: SeasonRecapSummary = {
    seasonNumber,
    title,
    generatedAt: generatedAt.toISOString(),
    totals: {
      trackedPlayers: playerCountRow?.count ?? 0,
      archivedMatches: matchCountRow?.count ?? 0,
      indexedClans: clanCountRow?.count ?? 0,
    },
    topMmr,
    highestRating: {
      minMatchesUsed,
      players: highestRatingPlayers,
    },
    mostWins,
    topClans: topClansRaw.slice(0, 5).map((c) => ({
      clanId: c.clanId,
      tag: c.tag,
      name: c.name,
      memberCount: c.memberCount,
      avgMmr: c.avgMmr,
      avgCopsRating: c.avgCopsRating,
      seasonWins: c.seasonWins,
    })),
    mapMeta: meta.mapMeta.slice(0, 8).map((m) => ({
      mapId: m.mapId,
      mapName: m.mapName,
      matches: m.matches,
      pickRatePct: m.pickRatePct,
      coalitionWinRatePct: m.coalitionWinRatePct,
      breachWinRatePct: m.breachWinRatePct,
    })),
    weaponMeta: meta.weaponMeta.slice(0, 8).map((w) => ({
      name: w.name,
      kills: w.kills,
      killSharePct: w.killSharePct,
      avgHsPct: w.avgHsPct,
    })),
  };

  await db
    .insert(seasonRecaps)
    .values({
      seasonNumber,
      title,
      summaryJson: JSON.stringify(summary),
      generatedByUid: adminUid,
      generatedAt,
    })
    .onConflictDoUpdate({
      target: seasonRecaps.seasonNumber,
      set: {
        title,
        summaryJson: JSON.stringify(summary),
        generatedByUid: adminUid,
        generatedAt,
      },
    });

  return summary;
}

export async function listSeasonRecaps(): Promise<
  Array<{ seasonNumber: number; title: string; generatedAt: string }>
> {
  const rows = await db
    .select({
      seasonNumber: seasonRecaps.seasonNumber,
      title: seasonRecaps.title,
      generatedAt: seasonRecaps.generatedAt,
    })
    .from(seasonRecaps)
    .orderBy(desc(seasonRecaps.seasonNumber));

  return rows.map((r) => ({
    seasonNumber: r.seasonNumber,
    title: r.title,
    generatedAt: r.generatedAt.toISOString(),
  }));
}

export async function getSeasonRecap(seasonNumber: number): Promise<SeasonRecapSummary | null> {
  const [row] = await db
    .select()
    .from(seasonRecaps)
    .where(eq(seasonRecaps.seasonNumber, seasonNumber))
    .limit(1);

  if (!row) return null;
  try {
    return JSON.parse(row.summaryJson) as SeasonRecapSummary;
  } catch {
    return null;
  }
}
