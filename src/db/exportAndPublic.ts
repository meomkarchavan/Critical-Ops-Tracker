import { and, desc, eq, inArray } from 'drizzle-orm';
import { db } from './index.ts';
import {
  matches,
  matchPlayers,
  playerMatchRatings,
  registeredPlayers,
  weaponSnapshots,
} from './schema.ts';
import { getClanScoutingReport } from './clans.ts';
import { getGameModeName, getMapName, getRankLabel } from '../lib/constants.ts';
import { buildCsvDocument, sanitizeDownloadFilename } from '../lib/phase3bHelpers.ts';

// Strictly PostgreSQL + in-memory cache ONLY — zero C-Ops Public API calls!

interface CachedEntry<T> {
  value: T;
  expiresAt: number;
}
const publicCache = new Map<string, CachedEntry<unknown>>();
const PUBLIC_CACHE_TTL_MS = 120_000; // 2 minutes

function getPubCache<T>(key: string): T | null {
  const hit = publicCache.get(key);
  if (!hit || hit.expiresAt < Date.now()) {
    if (hit) publicCache.delete(key);
    return null;
  }
  return hit.value as T;
}

function setPubCache<T>(key: string, value: T, ttlMs = PUBLIC_CACHE_TTL_MS): void {
  publicCache.set(key, { value, expiresAt: Date.now() + ttlMs });
  if (publicCache.size > 1500) {
    const oldest = publicCache.keys().next().value;
    if (oldest) publicCache.delete(oldest);
  }
}

// ============================================================================
// 1. Player History Data Export (CSV / JSON, max 1,000 matches)
// ============================================================================

export async function buildPlayerHistoryExport(
  copsUserId: number,
  viewerUid: string | null,
  isAdmin: boolean
) {
  const [player] = await db
    .select()
    .from(registeredPlayers)
    .where(eq(registeredPlayers.copsUserId, copsUserId))
    .limit(1);

  if (!player) {
    const err = new Error('Player archive not found in C-Ops Tracker.') as Error & { statusCode?: number };
    err.statusCode = 404;
    throw err;
  }

  const isOwner = Boolean(viewerUid && player.ownerUid === viewerUid);
  if (player.isHidden && !isOwner && !isAdmin) {
    const err = new Error('This player profile is hidden from public exports.') as Error & {
      statusCode?: number;
    };
    err.statusCode = 403;
    throw err;
  }

  const matchRows = await db
    .select({
      matchId: matches.id,
      endedAt: matches.endedAt,
      startedAt: matches.startedAt,
      gameType: matches.gameType,
      gameModeId: matches.gameModeId,
      mapId: matches.mapId,
      serverId: matches.serverId,
      scoreTeam0: matches.scoreTeam0,
      scoreTeam1: matches.scoreTeam1,
      lobbyAvgMmr: matches.lobbyAvgMmr,
      team: matchPlayers.team,
      won: matchPlayers.won,
      kills: matchPlayers.kills,
      deaths: matchPlayers.deaths,
      assists: matchPlayers.assists,
      damageDealt: matchPlayers.damageDealt,
    })
    .from(matchPlayers)
    .innerJoin(matches, eq(matchPlayers.matchId, matches.id))
    .where(eq(matchPlayers.copsUserId, copsUserId))
    .orderBy(desc(matches.endedAt))
    .limit(1000);

  const matchIds = matchRows.map((m) => m.matchId);
  const ratingByMatch = new Map<string, { finalRating: number; adr: number }>();

  if (matchIds.length > 0) {
    const ratingRows = await db
      .select({
        matchId: playerMatchRatings.matchId,
        finalRating: playerMatchRatings.finalRating,
        adr: playerMatchRatings.adr,
      })
      .from(playerMatchRatings)
      .where(
        and(
          eq(playerMatchRatings.copsUserId, copsUserId),
          inArray(playerMatchRatings.matchId, matchIds)
        )
      );
    for (const r of ratingRows) {
      ratingByMatch.set(r.matchId, {
        finalRating: r.finalRating,
        adr: r.adr,
      });
    }
  }

  const weaponRows = await db
    .select({
      snapshotDate: weaponSnapshots.snapshotDate,
      gameType: weaponSnapshots.gameType,
      totalKills: weaponSnapshots.totalKills,
      totalHeadshots: weaponSnapshots.totalHeadshots,
      weaponsJson: weaponSnapshots.weaponsJson,
    })
    .from(weaponSnapshots)
    .where(eq(weaponSnapshots.copsUserId, copsUserId))
    .orderBy(desc(weaponSnapshots.snapshotDate))
    .limit(60);

  const parsedWeaponSnapshots = weaponRows.map((w) => {
    let weapons: unknown = [];
    try {
      weapons = JSON.parse(w.weaponsJson);
    } catch {
      weapons = [];
    }
    return {
      snapshotDate: w.snapshotDate,
      gameType: w.gameType,
      totalKills: w.totalKills,
      totalHeadshots: w.totalHeadshots,
      weapons,
    };
  });

  const formattedMatches = matchRows.map((m) => {
    const rating = ratingByMatch.get(m.matchId);
    const myScore = m.team === 0 ? m.scoreTeam0 : m.scoreTeam1;
    const oppScore = m.team === 0 ? m.scoreTeam1 : m.scoreTeam0;
    const kd = m.deaths > 0 ? Number((m.kills / m.deaths).toFixed(2)) : m.kills;
    return {
      matchId: m.matchId,
      endedAtIso: new Date(m.endedAt * 1000).toISOString(),
      gameType: m.gameType === 1 ? 'Ranked' : m.gameType === 2 ? 'Casual' : `Type ${m.gameType}`,
      mode: getGameModeName(m.gameModeId),
      map: getMapName(m.mapId),
      result: m.won ? 'WIN' : 'LOSS',
      score: `${myScore}-${oppScore}`,
      kills: m.kills,
      deaths: m.deaths,
      assists: m.assists,
      kd,
      damageDealt: m.damageDealt,
      adr: rating ? Math.round(rating.adr) : null,
      copsRating: rating ? Number(rating.finalRating.toFixed(2)) : null,
      lobbyAvgMmr: m.lobbyAvgMmr ?? null,
    };
  });

  const safeSlug = sanitizeDownloadFilename(player.username, `player-${copsUserId}`);

  const csv = buildCsvDocument(
    [
      'Match ID',
      'Date (UTC)',
      'Queue',
      'Mode',
      'Map',
      'Result',
      'Score',
      'Kills',
      'Deaths',
      'Assists',
      'K/D',
      'Damage',
      'ADR',
      'C-Ops Rating',
      'Lobby Avg MMR',
    ],
    formattedMatches.map((m) => [
      m.matchId,
      m.endedAtIso,
      m.gameType,
      m.mode,
      m.map,
      m.result,
      m.score,
      m.kills,
      m.deaths,
      m.assists,
      m.kd,
      m.damageDealt,
      m.adr ?? '',
      m.copsRating ?? '',
      m.lobbyAvgMmr ?? '',
    ])
  );

  const jsonPayload = {
    exportedAt: new Date().toISOString(),
    source: 'C-Ops Tracker',
    player: {
      copsUserId: player.copsUserId,
      username: player.username,
      clanTag: player.clanTag,
      clanName: player.clanName,
      region: player.regionTag,
      rank: getRankLabel(player.currentRank),
      currentMmr: player.currentMmr,
      avgCopsRating: player.avgCopsRating,
      consistencyScore: player.consistencyScore,
      consistencyTier: player.consistencyTier,
      rankedWins: player.rankedWins,
      rankedLosses: player.rankedLosses,
      rankedKills: player.rankedKills,
      rankedDeaths: player.rankedDeaths,
      bestWeaponName: player.bestWeaponName,
    },
    matchCount: formattedMatches.length,
    matches: formattedMatches,
    weaponSnapshots: parsedWeaponSnapshots,
  };

  return {
    filenameBase: `cops-${safeSlug}-history`,
    csv,
    json: jsonPayload,
  };
}

// ============================================================================
// 2. Public Read-Only Cached API (/api/v1/public/*)
// ============================================================================

export async function getPublicPlayerApiPayload(copsUserId: number) {
  const cacheKey = `pub:player:${copsUserId}`;
  const cached = getPubCache<Record<string, unknown>>(cacheKey);
  if (cached) return cached;

  const [player] = await db
    .select()
    .from(registeredPlayers)
    .where(and(eq(registeredPlayers.copsUserId, copsUserId), eq(registeredPlayers.isHidden, false)))
    .limit(1);

  if (!player) return null;

  const recentMatches = await db
    .select({
      matchId: matches.id,
      endedAt: matches.endedAt,
      mapId: matches.mapId,
      gameType: matches.gameType,
      scoreTeam0: matches.scoreTeam0,
      scoreTeam1: matches.scoreTeam1,
      team: matchPlayers.team,
      won: matchPlayers.won,
      kills: matchPlayers.kills,
      deaths: matchPlayers.deaths,
      assists: matchPlayers.assists,
    })
    .from(matchPlayers)
    .innerJoin(matches, eq(matchPlayers.matchId, matches.id))
    .where(eq(matchPlayers.copsUserId, copsUserId))
    .orderBy(desc(matches.endedAt))
    .limit(10);

  // Compute current win/loss streak from recent ranked/all matches
  let streakType: 'win' | 'loss' | null = null;
  let streakCount = 0;
  for (const m of recentMatches) {
    const kind = m.won ? 'win' : 'loss';
    if (streakType === null) {
      streakType = kind;
      streakCount = 1;
    } else if (streakType === kind) {
      streakCount += 1;
    } else {
      break;
    }
  }

  const matchIds = recentMatches.map((m) => m.matchId);
  const ratingMap = new Map<string, number>();
  if (matchIds.length > 0) {
    const rRows = await db
      .select({
        matchId: playerMatchRatings.matchId,
        finalRating: playerMatchRatings.finalRating,
      })
      .from(playerMatchRatings)
      .where(
        and(
          eq(playerMatchRatings.copsUserId, copsUserId),
          inArray(playerMatchRatings.matchId, matchIds)
        )
      );
    for (const r of rRows) ratingMap.set(r.matchId, Number(r.finalRating.toFixed(2)));
  }

  const totalRanked = player.rankedWins + player.rankedLosses;
  const winRatePct = totalRanked > 0 ? Number(((player.rankedWins / totalRanked) * 100).toFixed(1)) : 0;
  const kd =
    player.rankedDeaths > 0
      ? Number((player.rankedKills / player.rankedDeaths).toFixed(2))
      : player.rankedKills;

  const payload = {
    copsUserId: player.copsUserId,
    username: player.username,
    clanId: player.clanId,
    clanTag: player.clanTag,
    clanName: player.clanName,
    region: player.regionTag,
    isVerified: player.isVerified,
    rank: player.currentRank,
    rankLabel: getRankLabel(player.currentRank),
    mmr: player.currentMmr,
    globalPosition: player.globalPosition,
    avgCopsRating:
      typeof player.avgCopsRating === 'number' ? Number(player.avgCopsRating.toFixed(2)) : null,
    consistencyScore: player.consistencyScore,
    consistencyTier: player.consistencyTier,
    rankedWins: player.rankedWins,
    rankedLosses: player.rankedLosses,
    winRatePct,
    kd,
    bestWeaponName: player.bestWeaponName,
    streak: streakType ? { type: streakType, count: streakCount } : null,
    recentMatches: recentMatches.map((m) => ({
      matchId: m.matchId,
      mapName: getMapName(m.mapId),
      gameType: m.gameType === 1 ? 'ranked' : 'casual',
      won: m.won,
      score:
        m.team === 0
          ? `${m.scoreTeam0}-${m.scoreTeam1}`
          : `${m.scoreTeam1}-${m.scoreTeam0}`,
      kills: m.kills,
      deaths: m.deaths,
      assists: m.assists,
      copsRating: ratingMap.get(m.matchId) ?? null,
      endedAt: m.endedAt,
    })),
    cachedAt: new Date().toISOString(),
  };

  setPubCache(cacheKey, payload);
  return payload;
}

export async function getPublicClanApiPayload(clanId: string) {
  const cacheKey = `pub:clan:${clanId}`;
  const cached = getPubCache<Record<string, unknown>>(cacheKey);
  if (cached) return cached;

  const report = await getClanScoutingReport(clanId);
  if (!report) return null;

  const payload = {
    clan: {
      id: report.clan.id,
      tag: report.clan.tag,
      name: report.clan.name,
      region: report.clan.region,
      memberCount: report.overview.memberCount,
      avgMmr: report.overview.avgMmr,
      totalKills: 0,
      totalWins: report.overview.combinedWins,
      totalLosses: report.overview.combinedLosses,
      avgCopsRating: report.overview.avgCopsRating,
    },
    topMembers: report.roster.slice(0, 10).map((m) => ({
      copsUserId: m.copsUserId,
      username: m.username,
      currentMmr: m.currentMmr,
      currentRank: m.currentRank,
      avgCopsRating: m.avgCopsRating,
    })),
    mapPool: report.scouting.mapPool.slice(0, 8).map((m) => ({
      mapId: m.mapId,
      mapName: m.mapName,
      matches: m.games,
      wins: m.wins,
      winRatePct: m.winRate,
    })),
    bestMap: report.scouting.bestMap
      ? {
          mapName: report.scouting.bestMap.mapName,
          winRatePct: report.scouting.bestMap.winRate,
          matches: report.scouting.bestMap.games,
        }
      : null,
    banWorthyMap: report.scouting.banWorthyMap
      ? {
          mapName: report.scouting.banWorthyMap.mapName,
          winRatePct: report.scouting.banWorthyMap.winRate,
          matches: report.scouting.banWorthyMap.games,
        }
      : null,
    inputSplit: report.scouting.inputSplit,
    cachedAt: new Date().toISOString(),
  };

  setPubCache(cacheKey, payload);
  return payload;
}

export async function getPublicLeaderboardApiPayload(region?: string, rawLimit = 25) {
  const cleanRegion = (region ?? '').trim().toUpperCase();
  const limit = Math.min(Math.max(Math.round(rawLimit) || 25, 1), 50);
  const cacheKey = `pub:lb:${cleanRegion || 'ALL'}:${limit}`;
  const cached = getPubCache<Record<string, unknown>>(cacheKey);
  if (cached) return cached;

  const conditions = [eq(registeredPlayers.isHidden, false)];
  if (cleanRegion && cleanRegion !== 'ALL') {
    conditions.push(eq(registeredPlayers.regionTag, cleanRegion));
  }

  const rows = await db
    .select({
      copsUserId: registeredPlayers.copsUserId,
      username: registeredPlayers.username,
      clanTag: registeredPlayers.clanTag,
      regionTag: registeredPlayers.regionTag,
      currentRank: registeredPlayers.currentRank,
      currentMmr: registeredPlayers.currentMmr,
      avgCopsRating: registeredPlayers.avgCopsRating,
      rankedWins: registeredPlayers.rankedWins,
      rankedLosses: registeredPlayers.rankedLosses,
      isVerified: registeredPlayers.isVerified,
    })
    .from(registeredPlayers)
    .where(and(...conditions))
    .orderBy(desc(registeredPlayers.currentMmr))
    .limit(limit);

  const payload = {
    region: cleanRegion || 'ALL',
    limit,
    entries: rows.map((r, idx) => ({
      position: idx + 1,
      copsUserId: r.copsUserId,
      username: r.username,
      clanTag: r.clanTag,
      region: r.regionTag,
      rank: r.currentRank,
      rankLabel: getRankLabel(r.currentRank),
      mmr: r.currentMmr,
      avgCopsRating:
        typeof r.avgCopsRating === 'number' ? Number(r.avgCopsRating.toFixed(2)) : null,
      rankedWins: r.rankedWins,
      rankedLosses: r.rankedLosses,
      isVerified: r.isVerified,
    })),
    cachedAt: new Date().toISOString(),
  };

  setPubCache(cacheKey, payload);
  return payload;
}
