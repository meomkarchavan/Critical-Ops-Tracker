import { and, desc, eq, inArray, isNotNull, isNull, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  matchPlayers,
  matches,
  playerMatchRatings,
  playerStreaks,
  predictionBets,
  predictions,
  profileSnapshots,
  registeredPlayers,
  squadMembers,
  squads,
  streamerLiveState,
  streamerProfiles,
  users,
  weaponSnapshots,
} from '../db/schema.ts';
import { emitAlertEvent } from '../db/alerts.ts';
import { computeAndPersistMatchRatings, refreshPlayerRatingSummary } from '../db/ratings.ts';
import { refreshPlayerStreaksAndMilestones } from '../db/goals.ts';
import { syncPlayerPeriodicQuests } from '../db/quests.ts';
import { indexPlayerClan } from '../db/clans.ts';
import {
  evaluateLiveEventsAfterSync,
  type SyncedMatchRecapContext,
} from '../db/liveEvents.ts';
import { MAPS_BY_ID, getRankLabel } from '../lib/constants.ts';
import { copsQueue, type QueuePriority } from './copsQueue.ts';

export const copsRateState = copsQueue.rateLimit;

// Lightweight in-memory TTL cache so public views, OBS overlays, and chat bots stay within quota
const memoryCache = new Map<string, { value: unknown; expiresAt: number }>();

export function getCached<T>(key: string): T | null {
  const item = memoryCache.get(key);
  if (!item) return null;
  if (Date.now() > item.expiresAt) {
    memoryCache.delete(key);
    return null;
  }
  return item.value as T;
}

export function setCached<T>(key: string, value: T, ttlMs: number): void {
  memoryCache.set(key, { value, expiresAt: Date.now() + ttlMs });
}

export function invalidateCachePrefix(prefix: string): void {
  for (const key of memoryCache.keys()) {
    if (key.startsWith(prefix)) {
      memoryCache.delete(key);
    }
  }
}

export async function fetchCopsApiJson<T>(
  endpointPath: string,
  query?: URLSearchParams,
  options: { priority?: QueuePriority; copsUserId?: number | null; cacheTtlMs?: number } = {}
): Promise<T> {
  const result = await copsQueue.enqueue({
    endpointPath,
    method: 'GET',
    query,
    priority: options.priority ?? 'normal',
    copsUserId: options.copsUserId ?? null,
    cacheTtlMs: options.cacheTtlMs ?? 5_000,
  });

  if (!result.ok) {
    const errObj =
      result.data && typeof result.data === 'object' && 'error' in result.data
        ? (result.data as { error?: { message?: string } }).error
        : null;
    throw new Error(errObj?.message || `Critical Ops API error (${result.status})`);
  }

  return result.data as T;
}

interface RawProfile {
  basic_info: {
    user_id: number;
    name: string;
    player_level: { level: number };
  };
  blocked_friend_requests?: boolean;
  blocked_clan_requests?: boolean;
  stats: {
    ranked: {
      rank: number;
      highest_rank: number;
      mmr: number;
      wins: number;
      losses: number;
      global_position: number;
    };
    seasonal_stats?: Array<{
      season: number;
      ranked: { k: number; d: number; a: number; w: number; l: number };
      casual?: { k: number; d: number; a: number; w: number; l: number };
      custom?: { k: number; d: number; a: number; w: number; l: number };
    }>;
  };
  clan?: {
    basic_info?: { id?: number; name: string; tag: string };
  } | null;
}

interface RawWeapon {
  weapon_id: number;
  name: string;
  k: number;
  a: number;
  h: number;
}

interface RawMatchHistory {
  id: string;
  ended_at: number | null;
}

interface RawMatchInfo {
  id: string;
  game_type: number;
  game_mode_id: number;
  server_id: number;
  map_id: number;
  team_factions?: number[];
  winning_team: number;
  win_condition?: string;
  scores?: number[];
  started_at: number;
  ended_at: number;
  replay_id?: string | null;
  players: Array<{
    user_id: number;
    team: number;
    kills: number;
    deaths: number;
    assists: number;
    damage_dealt: number;
    input_device_flags: number;
    left_match: boolean;
    leave_reason: string | null;
    level: number;
    match_presence: number;
    party_info?: Record<string, unknown> | null;
  }>;
}

function getTodayDateString(): string {
  return new Date().toISOString().slice(0, 10);
}

function extractPartyKey(partyInfo: Record<string, unknown> | null | undefined): string | null {
  if (!partyInfo || typeof partyInfo !== 'object') return null;
  const candidate =
    partyInfo.id ?? partyInfo.party_id ?? partyInfo.leader_id ?? partyInfo.members;
  if (candidate === undefined || candidate === null) return null;
  if (Array.isArray(candidate)) {
    return candidate.map(String).sort().join('-').slice(0, 64) || null;
  }
  return String(candidate).slice(0, 64) || null;
}

/**
 * Resolve Critical Ops usernames for a list of user IDs using:
 * 1) Existing PostgreSQL records (registered_players + match_players)
 * 2) Safe 20-ID batches against /profile?ids=...
 * Also backfills match_players.username where NULL so future reads stay 100% DB-cached.
 */
export async function resolveAndBackfillUsernames(
  rawUserIds: number[]
): Promise<Map<number, string>> {
  const uniqueIds = Array.from(
    new Set(rawUserIds.filter((id) => Number.isInteger(id) && id > 0))
  );
  const nameMap = new Map<number, string>();
  if (uniqueIds.length === 0) return nameMap;

  // 1. Check registered_players
  const regRows = await db
    .select({ copsUserId: registeredPlayers.copsUserId, username: registeredPlayers.username })
    .from(registeredPlayers)
    .where(inArray(registeredPlayers.copsUserId, uniqueIds));
  for (const r of regRows) {
    if (r.username) nameMap.set(r.copsUserId, r.username);
  }

  // 2. Check existing non-null usernames already stored in match_players
  const stillMissingAfterReg = uniqueIds.filter((id) => !nameMap.has(id));
  if (stillMissingAfterReg.length > 0) {
    const mpRows = await db
      .select({ copsUserId: matchPlayers.copsUserId, username: matchPlayers.username })
      .from(matchPlayers)
      .where(
        and(
          inArray(matchPlayers.copsUserId, stillMissingAfterReg),
          isNotNull(matchPlayers.username)
        )
      );
    for (const r of mpRows) {
      if (r.username && !r.username.startsWith('Player #')) {
        nameMap.set(r.copsUserId, r.username);
      }
    }
  }

  // 3. Batch-fetch remaining unknown IDs in safe chunks of 20 (Critical Ops /profile limit)
  const missingFromDb = uniqueIds.filter((id) => !nameMap.has(id));
  const newlyResolved = new Map<number, string>();

  if (missingFromDb.length > 0 && process.env.COPS_API_KEY?.trim() && copsRateState.remaining >= 4) {
    for (let i = 0; i < missingFromDb.length; i += 20) {
      if (copsRateState.remaining < 4) break;
      const chunk = missingFromDb.slice(i, i + 20);
      try {
        const profBatch = await fetchCopsApiJson<RawProfile[] | RawProfile>(
          '/profile',
          new URLSearchParams({ ids: chunk.join(',') })
        );
        const arr = Array.isArray(profBatch) ? profBatch : profBatch ? [profBatch] : [];
        for (const pr of arr) {
          if (pr?.basic_info?.user_id && pr.basic_info.name) {
            nameMap.set(pr.basic_info.user_id, pr.basic_info.name);
            newlyResolved.set(pr.basic_info.user_id, pr.basic_info.name);
            void indexPlayerClan({
              copsUserId: pr.basic_info.user_id,
              username: pr.basic_info.name,
              clanId: pr.clan?.basic_info?.id ?? null,
              clanTag: pr.clan?.basic_info?.tag ?? null,
              clanName: pr.clan?.basic_info?.name ?? null,
              currentMmr: pr.stats?.ranked?.mmr ?? 0,
              currentRank: pr.stats?.ranked?.rank ?? 0,
            }).catch(() => {});
          }
        }
      } catch {
        // Non-fatal: skip failed chunk without breaking insights
      }
    }
  }

  // 4. Permanently backfill newly resolved names into match_players where username is NULL
  for (const [uid, resolvedName] of newlyResolved.entries()) {
    try {
      await db
        .update(matchPlayers)
        .set({ username: resolvedName })
        .where(and(eq(matchPlayers.copsUserId, uid), isNull(matchPlayers.username)));
    } catch {
      // Non-fatal
    }
  }

  return nameMap;
}

export interface SyncResult {
  copsUserId: number;
  username: string;
  newMatchesSaved: number;
  possibleGap: boolean;
  snapshotSaved: boolean;
  syncPriority: string;
}

export async function syncRegisteredPlayer(copsUserId: number): Promise<SyncResult> {
  const existingRows = await db
    .select()
    .from(registeredPlayers)
    .where(eq(registeredPlayers.copsUserId, copsUserId))
    .limit(1);

  const existing = existingRows[0];
  if (!existing) {
    throw new Error('Player is not registered for community tracking.');
  }

  // Capture pre-sync baselines for Phase 2 alert event detection (zero extra C-Ops API calls)
  const prevRank = existing.currentRank;
  const [peakRows, prevStreakRows] = await Promise.all([
    db
      .select({ maxMmr: sql<number>`COALESCE(MAX(${profileSnapshots.mmr}), 0)` })
      .from(profileSnapshots)
      .where(eq(profileSnapshots.copsUserId, copsUserId)),
    db
      .select({ winStreak: playerStreaks.winStreak })
      .from(playerStreaks)
      .where(eq(playerStreaks.copsUserId, copsUserId))
      .limit(1),
  ]);
  const prevPeakMmr = Math.max(Number(peakRows[0]?.maxMmr ?? 0), existing.currentMmr);
  const prevWinStreak = prevStreakRows[0]?.winStreak ?? 0;

  // 1. Fetch fresh profile
  const profilesRes = await fetchCopsApiJson<RawProfile[] | RawProfile>(
    '/profile',
    new URLSearchParams({ ids: String(copsUserId) })
  );
  const profile = Array.isArray(profilesRes) ? profilesRes[0] : profilesRes;
  if (!profile?.basic_info) {
    throw new Error('Critical Ops profile not found during sync.');
  }

  const seasons = profile.stats?.seasonal_stats ?? [];
  const latestSeason =
    seasons.length > 0 ? Math.max(...seasons.map((s) => s.season)) : 0;
  const latestSeasonStats =
    seasons.find((s) => s.season === latestSeason) ?? null;
  const seasonTag = latestSeason > 0 ? `S${latestSeason}` : 'current';

  const rankedTotals = seasons.reduce(
    (acc, s) => ({
      k: acc.k + (s.ranked?.k ?? 0),
      d: acc.d + (s.ranked?.d ?? 0),
      a: acc.a + (s.ranked?.a ?? 0),
    }),
    { k: 0, d: 0, a: 0 }
  );

  // 2. Fetch weapon stats (ranked & casual) for daily snapshots
  let rankedWeapons: RawWeapon[] = [];
  let casualWeapons: RawWeapon[] = [];
  try {
    const rw = await fetchCopsApiJson<RawWeapon[] | { weapons?: RawWeapon[] }>(
      '/stats/weapons',
      new URLSearchParams({ user_id: String(copsUserId), game_type: '1' })
    );
    rankedWeapons = Array.isArray(rw) ? rw : rw?.weapons ?? [];
  } catch {
    rankedWeapons = [];
  }

  try {
    const cw = await fetchCopsApiJson<RawWeapon[] | { weapons?: RawWeapon[] }>(
      '/stats/weapons',
      new URLSearchParams({ user_id: String(copsUserId), game_type: '2' })
    );
    casualWeapons = Array.isArray(cw) ? cw : cw?.weapons ?? [];
  } catch {
    casualWeapons = [];
  }

  const today = getTodayDateString();
  const totalWeaponKills = rankedWeapons.reduce((s, w) => s + w.k, 0);
  const totalHeadshots = rankedWeapons.reduce((s, w) => s + w.h, 0);
  const sortedWeapons = [...rankedWeapons].sort((a, b) => b.k - a.k);
  const bestWeaponName = sortedWeapons[0]?.name ?? existing.bestWeaponName ?? null;

  for (const [gameType, list] of [
    [1, rankedWeapons] as const,
    [2, casualWeapons] as const,
  ]) {
    if (list.length > 0) {
      const kSum = list.reduce((s, w) => s + w.k, 0);
      const hSum = list.reduce((s, w) => s + w.h, 0);
      await db
        .insert(weaponSnapshots)
        .values({
          copsUserId,
          snapshotDate: today,
          gameType,
          weaponsJson: JSON.stringify(list),
          totalKills: kSum,
          totalHeadshots: hSum,
        })
        .onConflictDoUpdate({
          target: [
            weaponSnapshots.copsUserId,
            weaponSnapshots.snapshotDate,
            weaponSnapshots.gameType,
          ],
          set: {
            weaponsJson: JSON.stringify(list),
            totalKills: kSum,
            totalHeadshots: hSum,
          },
        });
    }
  }

  // 3. Sync new matches (deduplicated on 64-char primary key, batched up to 20 per call)
  let newMatchesSaved = 0;
  let possibleGap = existing.possibleGap;
  let newestMatchAt = existing.lastMatchAt ?? 0;
  const newlySavedMatches: Array<
    SyncedMatchRecapContext & {
      adr: number;
      mapId: number;
      scoreTeam0: number;
      scoreTeam1: number;
      team: number;
    }
  > = [];

  try {
    const historyRes = await fetchCopsApiJson<RawMatchHistory[] | { matches?: RawMatchHistory[] }>(
      '/matches/player',
      new URLSearchParams({ user_id: String(copsUserId) })
    );
    const historyList = Array.isArray(historyRes) ? historyRes : historyRes?.matches ?? [];
    const incomingIds = historyList.map((m) => m.id).filter(Boolean);

    if (incomingIds.length > 0) {
      const savedMatches = await db
        .select({ id: matches.id })
        .from(matches)
        .where(inArray(matches.id, incomingIds));
      const savedSet = new Set(savedMatches.map((r) => r.id));

      // Detect potential gap if player already synced previously and zero IDs overlap
      if (existing.lastSyncedAt && savedSet.size === 0 && incomingIds.length >= 10) {
        possibleGap = true;
      } else if (savedSet.size > 0) {
        possibleGap = false;
      }

      const missingIds = incomingIds.filter((id) => !savedSet.has(id));
      for (let i = 0; i < missingIds.length; i += 20) {
        if (copsRateState.remaining < 4) break;
        const batch = missingIds.slice(i, i + 20);
        const fetchedRes = await fetchCopsApiJson<RawMatchInfo[] | { matches?: RawMatchInfo[] }>(
          '/matches/fetch',
          new URLSearchParams({ ids: batch.join(',') })
        );
        const fetchedList = Array.isArray(fetchedRes) ? fetchedRes : fetchedRes?.matches ?? [];

        // Resolve player usernames in safe 20-ID batches (reusing DB cache first)
        const allPlayerIds = Array.from(
          new Set(
            fetchedList.flatMap((m) => m.players.map((p) => p.user_id)).filter((id) => id > 0)
          )
        );
        const nameMap = await resolveAndBackfillUsernames(allPlayerIds);
        nameMap.set(copsUserId, profile.basic_info.name);

        for (const m of fetchedList) {
          if (m.ended_at > newestMatchAt) newestMatchAt = m.ended_at;

          await db
            .insert(matches)
            .values({
              id: m.id,
              gameType: m.game_type,
              gameModeId: m.game_mode_id,
              serverId: m.server_id ?? 0,
              mapId: m.map_id,
              seasonTag,
              winningTeam: m.winning_team ?? 0,
              winCondition: m.win_condition ?? '',
              scoreTeam0: m.scores?.[0] ?? 0,
              scoreTeam1: m.scores?.[1] ?? 0,
              factionTeam0: m.team_factions?.[0] ?? 0,
              factionTeam1: m.team_factions?.[1] ?? 1,
              startedAt: m.started_at,
              endedAt: m.ended_at,
              replayId: m.replay_id ?? null,
            })
            .onConflictDoNothing();

          for (const p of m.players) {
            await db
              .insert(matchPlayers)
              .values({
                matchId: m.id,
                copsUserId: p.user_id,
                username: nameMap.get(p.user_id) ?? null,
                team: p.team,
                won: p.team === m.winning_team,
                kills: p.kills,
                deaths: p.deaths,
                assists: p.assists,
                damageDealt: p.damage_dealt,
                inputDeviceFlags: p.input_device_flags ?? 0,
                leftMatch: Boolean(p.left_match),
                leaveReason: p.leave_reason ?? null,
                level: p.level ?? 1,
                matchPresence: p.match_presence ?? 1,
                partyKey: extractPartyKey(p.party_info),
              })
              .onConflictDoNothing();
          }

          try {
            await computeAndPersistMatchRatings(m.id);

            // Emit big_match alert if the synced player dropped 25+ kills or 1.45+ C-Ops Rating
            const meInMatch = m.players.find((p) => p.user_id === copsUserId);
            if (meInMatch) {
              const rRows = await db
                .select({
                  finalRating: playerMatchRatings.finalRating,
                  adr: playerMatchRatings.adr,
                })
                .from(playerMatchRatings)
                .where(
                  and(
                    eq(playerMatchRatings.matchId, m.id),
                    eq(playerMatchRatings.copsUserId, copsUserId)
                  )
                )
                .limit(1);
              const myRating = rRows[0]?.finalRating ?? 0;
              const myAdr = rRows[0]?.adr ?? 0;
              newlySavedMatches.push({
                matchId: m.id,
                gameType: m.game_type,
                endedAt: m.ended_at,
                won: meInMatch.team === m.winning_team,
                kills: meInMatch.kills,
                deaths: meInMatch.deaths,
                assists: meInMatch.assists,
                finalRating: rRows[0] ? myRating : null,
                adr: myAdr,
                mapId: m.map_id,
                scoreTeam0: m.scores?.[0] ?? 0,
                scoreTeam1: m.scores?.[1] ?? 0,
                team: meInMatch.team,
              });
              if (meInMatch.kills >= 25 || myRating >= 1.45) {
                const mapName = MAPS_BY_ID[m.map_id] ?? `Map #${m.map_id}`;
                await emitAlertEvent({
                  dedupeKey: `big_match:${m.id}:${copsUserId}`,
                  eventType: 'big_match',
                  copsUserId,
                  title: `BIG MATCH POP-OFF · ${profile.basic_info.name}`,
                  message: `Dropped ${meInMatch.kills}/${meInMatch.deaths}/${meInMatch.assists} (${myRating.toFixed(2)} Rating) on ${mapName}!`,
                  payload: {
                    matchId: m.id,
                    kills: meInMatch.kills,
                    deaths: meInMatch.deaths,
                    rating: Number(myRating.toFixed(2)),
                    mapName,
                  },
                });
              }
            }
          } catch (ratingErr) {
            console.warn(`Rating computation deferred for match ${m.id}:`, ratingErr);
          }

          newMatchesSaved += 1;
        }
      }
    }
  } catch (err) {
    console.warn(`Match history sync skipped for ${copsUserId}:`, err);
  }

  // 4. Save profile snapshot once a day OR whenever MMR/rank/W-L changed
  const lastSnapRows = await db
    .select()
    .from(profileSnapshots)
    .where(eq(profileSnapshots.copsUserId, copsUserId))
    .orderBy(desc(profileSnapshots.id))
    .limit(1);

  const lastSnap = lastSnapRows[0];
  const ranked = profile.stats.ranked;
  const shouldSaveSnapshot =
    !lastSnap ||
    lastSnap.snapshotDate !== today ||
    lastSnap.mmr !== ranked.mmr ||
    lastSnap.rank !== ranked.rank ||
    lastSnap.wins !== ranked.wins ||
    lastSnap.losses !== ranked.losses;

  if (shouldSaveSnapshot) {
    await db.insert(profileSnapshots).values({
      copsUserId,
      snapshotDate: today,
      rank: ranked.rank,
      mmr: ranked.mmr,
      level: profile.basic_info.player_level.level,
      wins: ranked.wins,
      losses: ranked.losses,
      kills: rankedTotals.k,
      deaths: rankedTotals.d,
      assists: rankedTotals.a,
      globalPosition: ranked.global_position ?? 0,
    });
  }

  // 5. Adaptive sync priority based on recent match activity
  const nowSec = Math.floor(Date.now() / 1000);
  const ageSec = newestMatchAt > 0 ? nowSec - newestMatchAt : Number.MAX_SAFE_INTEGER;
  const syncPriority =
    ageSec <= 3600 ? 'active' : ageSec <= 86400 ? 'normal' : 'idle';

  const resolvedClanId = profile.clan?.basic_info?.id
    ? String(profile.clan.basic_info.id)
    : profile.clan?.basic_info?.tag
      ? `tag:${profile.clan.basic_info.tag.trim().toUpperCase()}`
      : null;

  await db
    .update(registeredPlayers)
    .set({
      username: profile.basic_info.name,
      clanId: resolvedClanId,
      clanTag: profile.clan?.basic_info?.tag ?? null,
      clanName: profile.clan?.basic_info?.name ?? null,
      currentSeasonNumber: latestSeason,
      currentRank: ranked.rank,
      highestRank: ranked.highest_rank,
      currentMmr: ranked.mmr,
      globalPosition: ranked.global_position ?? 0,
      playerLevel: profile.basic_info.player_level.level,
      rankedWins: ranked.wins,
      rankedLosses: ranked.losses,
      rankedKills: rankedTotals.k,
      rankedDeaths: rankedTotals.d,
      rankedAssists: rankedTotals.a,
      seasonRankedKills: latestSeasonStats?.ranked?.k ?? 0,
      seasonRankedDeaths: latestSeasonStats?.ranked?.d ?? 0,
      seasonRankedAssists: latestSeasonStats?.ranked?.a ?? 0,
      seasonRankedWins: latestSeasonStats?.ranked?.w ?? ranked.wins,
      seasonRankedLosses: latestSeasonStats?.ranked?.l ?? ranked.losses,
      seasonCasualKills: latestSeasonStats?.casual?.k ?? 0,
      seasonCasualDeaths: latestSeasonStats?.casual?.d ?? 0,
      seasonCasualAssists: latestSeasonStats?.casual?.a ?? 0,
      seasonCasualWins: latestSeasonStats?.casual?.w ?? 0,
      seasonCasualLosses: latestSeasonStats?.casual?.l ?? 0,
      totalHeadshots,
      totalWeaponKills,
      bestWeaponName,
      possibleGap,
      openToInvites: !profile.blocked_friend_requests || !profile.blocked_clan_requests,
      lastMatchAt: newestMatchAt > 0 ? newestMatchAt : null,
      syncPriority,
      lastSyncedAt: new Date(),
    })
    .where(eq(registeredPlayers.copsUserId, copsUserId));

  // 6. Refresh C-Ops Rating summary, Consistency Score, Streaks & Milestones + Phase 2 Quests & Alerts + Phase 3A Clan Index
  try {
    void indexPlayerClan({
      copsUserId,
      username: profile.basic_info.name,
      clanId: profile.clan?.basic_info?.id ?? resolvedClanId,
      clanTag: profile.clan?.basic_info?.tag ?? null,
      clanName: profile.clan?.basic_info?.name ?? null,
      currentMmr: ranked.mmr,
      currentRank: ranked.rank,
      region: existing.regionTag,
    }).catch(() => {});
    await refreshPlayerRatingSummary(copsUserId);
    await refreshPlayerStreaksAndMilestones(copsUserId);
    await syncPlayerPeriodicQuests(copsUserId);

    // Emit rank_up, new_peak_mmr, and win_streak alerts from existing sync data
    if (prevRank > 0 && ranked.rank > prevRank) {
      await emitAlertEvent({
        dedupeKey: `rank_up:${copsUserId}:${ranked.rank}:S${latestSeason}`,
        eventType: 'rank_up',
        copsUserId,
        title: `RANK UP · ${profile.basic_info.name}`,
        message: `Promoted from ${getRankLabel(prevRank)} to ${getRankLabel(ranked.rank)} (${ranked.mmr.toLocaleString()} MMR)!`,
        payload: { prevRank, newRank: ranked.rank, mmr: ranked.mmr, season: latestSeason },
      });
    }

    if (prevPeakMmr > 0 && ranked.mmr > prevPeakMmr) {
      await emitAlertEvent({
        dedupeKey: `new_peak_mmr:${copsUserId}:${ranked.mmr}:S${latestSeason}`,
        eventType: 'new_peak_mmr',
        copsUserId,
        title: `NEW PEAK MMR · ${profile.basic_info.name}`,
        message: `Hit a new peak of ${ranked.mmr.toLocaleString()} MMR (+${ranked.mmr - prevPeakMmr} over prior best)!`,
        payload: { prevPeakMmr, newPeakMmr: ranked.mmr, season: latestSeason },
      });
    }

    const updatedStreakRows = await db
      .select({ winStreak: playerStreaks.winStreak })
      .from(playerStreaks)
      .where(eq(playerStreaks.copsUserId, copsUserId))
      .limit(1);
    const newStreak = updatedStreakRows[0]?.winStreak ?? 0;
    if (
      newStreak >= 5 &&
      newStreak > prevWinStreak &&
      (newStreak === 5 || newStreak === 7 || newStreak >= 10)
    ) {
      await emitAlertEvent({
        dedupeKey: `win_streak:${copsUserId}:${newStreak}:${today}`,
        eventType: 'win_streak',
        copsUserId,
        title: `${newStreak} WIN STREAK · ${profile.basic_info.name}`,
        message: `On fire with ${newStreak} consecutive wins in Critical Ops!`,
        payload: { winStreak: newStreak },
      });
    }
    // Broadcast Post-Match Recap Pop-In when a live streamer completes a new match
    if (newlySavedMatches.length > 0) {
      const liveStreamerRows = await db
        .select({
          streamerId: streamerProfiles.id,
          displayName: streamerProfiles.displayName,
        })
        .from(streamerProfiles)
        .innerJoin(streamerLiveState, eq(streamerLiveState.streamerId, streamerProfiles.id))
        .where(
          and(
            eq(streamerProfiles.copsUserId, copsUserId),
            eq(streamerLiveState.isLive, true)
          )
        )
        .limit(1);

      const liveStreamer = liveStreamerRows[0];
      if (liveStreamer) {
        const latestMatch = [...newlySavedMatches].sort((a, b) => b.endedAt - a.endedAt)[0];
        const mInfoRows = await db
          .select({ lobbyAvgMmr: matches.lobbyAvgMmr })
          .from(matches)
          .where(eq(matches.id, latestMatch.matchId))
          .limit(1);
        const mapName = MAPS_BY_ID[latestMatch.mapId] ?? `Map #${latestMatch.mapId}`;
        const myScore = latestMatch.team === 0 ? latestMatch.scoreTeam0 : latestMatch.scoreTeam1;
        const oppScore = latestMatch.team === 0 ? latestMatch.scoreTeam1 : latestMatch.scoreTeam0;
        const mmrDelta = latestMatch.gameType === 1 ? ranked.mmr - existing.currentMmr : 0;
        const lobbyAvgMmr = mInfoRows[0]?.lobbyAvgMmr ?? ranked.mmr;
        const copsRating = Number((latestMatch.finalRating ?? 1).toFixed(2));
        const adr = Math.round(latestMatch.adr || 0);

        await emitAlertEvent({
          dedupeKey: `post_match_recap:${latestMatch.matchId}:${copsUserId}`,
          eventType: 'post_match_recap',
          copsUserId,
          streamerId: liveStreamer.streamerId,
          title: `${latestMatch.won ? 'MATCH WIN' : 'MATCH LOSS'} · ${mapName} (${myScore}–${oppScore})`,
          message: `${copsRating.toFixed(2)} Rating · ${latestMatch.kills}/${latestMatch.deaths}/${latestMatch.assists} · ${adr} ADR · ${mmrDelta >= 0 ? '+' : ''}${mmrDelta} MMR`,
          payload: {
            matchId: latestMatch.matchId,
            mapName,
            score: `${myScore}–${oppScore}`,
            won: latestMatch.won,
            kills: latestMatch.kills,
            deaths: latestMatch.deaths,
            assists: latestMatch.assists,
            adr,
            copsRating,
            lobbyAvgMmr,
            mmrDelta,
          },
        });
      }
    }
  } catch (aggErr) {
    console.warn(`Post-sync ratings/streaks refresh skipped for ${copsUserId}:`, aggErr);
  }

  // 7. Auto-resolve open viewer predictions if a newer match concluded
  await autoResolvePredictionsForPlayer(copsUserId);

  // 8. Evaluate active Live Events (Marathons, Duels, Chat Roulette, Gauntlets/Death-Tax)
  try {
    await evaluateLiveEventsAfterSync({
      copsUserId,
      rankedWeapons,
      casualWeapons,
      newlySavedMatches,
    });
  } catch (liveEvtErr) {
    console.warn(`Live events evaluation deferred for ${copsUserId}:`, liveEvtErr);
  }

  invalidateCachePrefix('community:');
  invalidateCachePrefix('squad:');
  invalidateCachePrefix('live:');
  invalidateCachePrefix(`overlay:${copsUserId}`);
  invalidateCachePrefix(`insights:${copsUserId}`);
  invalidateCachePrefix(`badge:${copsUserId}`);

  return {
    copsUserId,
    username: profile.basic_info.name,
    newMatchesSaved,
    possibleGap,
    snapshotSaved: shouldSaveSnapshot,
    syncPriority,
  };
}

async function autoResolvePredictionsForPlayer(copsUserId: number): Promise<void> {
  const openPreds = await db
    .select()
    .from(predictions)
    .where(eq(predictions.copsUserId, copsUserId));

  const activePreds = openPreds.filter((p) => p.status === 'open');
  if (activePreds.length === 0) return;

  const latestRows = await db
    .select({
      matchId: matches.id,
      endedAt: matches.endedAt,
      won: matchPlayers.won,
    })
    .from(matchPlayers)
    .innerJoin(matches, eq(matchPlayers.matchId, matches.id))
    .where(eq(matchPlayers.copsUserId, copsUserId))
    .orderBy(desc(matches.endedAt))
    .limit(5);

  for (const pred of activePreds) {
    const predCreatedSec = Math.floor(new Date(pred.createdAt).getTime() / 1000);
    const qualifying = latestRows.find((r) => r.endedAt > predCreatedSec);
    if (!qualifying) continue;

    const outcome = qualifying.won ? 'win' : 'loss';
    await resolvePredictionWithPayouts(pred.id, outcome, qualifying.matchId);
  }
}

export async function resolvePredictionWithPayouts(
  predictionId: number,
  outcome: 'win' | 'loss',
  matchId?: string | null
): Promise<void> {
  const bets = await db
    .select()
    .from(predictionBets)
    .where(eq(predictionBets.predictionId, predictionId));

  const totalPool = bets.reduce((s, b) => s + b.amount, 0);
  const winningBets = bets.filter((b) => b.choice === outcome);
  const winningPool = winningBets.reduce((s, b) => s + b.amount, 0);

  for (const bet of winningBets) {
    const share =
      winningPool > 0 ? Math.max(bet.amount * 2, Math.round((bet.amount / winningPool) * totalPool)) : bet.amount * 2;
    await db
      .update(predictionBets)
      .set({ payout: share })
      .where(eq(predictionBets.id, bet.id));

    const userRows = await db
      .select()
      .from(users)
      .where(eq(users.uid, bet.userUid))
      .limit(1);
    if (userRows[0]) {
      await db
        .update(users)
        .set({ points: userRows[0].points + share })
        .where(eq(users.uid, bet.userUid));
    }
  }

  await db
    .update(predictions)
    .set({
      status: 'resolved',
      outcome,
      resolvedMatchId: matchId ?? null,
    })
    .where(eq(predictions.id, predictionId));
}

/**
 * Background Squad Sync: refreshes up to 20 squad members in ONE batched GET /profile call
 * through the centralized sync queue (low priority, max once every 30 min per active squad).
 */
export async function syncDueSquadsBatch(): Promise<boolean> {
  if (!process.env.COPS_API_KEY?.trim()) return false;
  if (Date.now() < copsRateState.backoffUntil) return false;
  if (copsRateState.remaining < 18) return false;

  const allSquads = await db.select().from(squads);
  const now = Date.now();
  const dueSquad = allSquads.find((sq) => {
    const lastMs = sq.lastBatchSyncedAt ? new Date(sq.lastBatchSyncedAt).getTime() : 0;
    return now - lastMs >= 30 * 60 * 1000;
  });

  if (!dueSquad) return false;

  const members = await db
    .select({ copsUserId: squadMembers.copsUserId })
    .from(squadMembers)
    .where(eq(squadMembers.squadId, dueSquad.id))
    .limit(20);

  await db
    .update(squads)
    .set({ lastBatchSyncedAt: new Date() })
    .where(eq(squads.id, dueSquad.id));

  const memberIds = Array.from(new Set(members.map((m) => m.copsUserId).filter((id) => id > 0))).slice(0, 20);
  if (memberIds.length === 0) return false;

  try {
    const batchRes = await fetchCopsApiJson<RawProfile[] | RawProfile>(
      '/profile',
      new URLSearchParams({ ids: memberIds.join(',') }),
      { priority: 'low', cacheTtlMs: 30_000 }
    );
    const profiles = Array.isArray(batchRes) ? batchRes : batchRes ? [batchRes] : [];
    const today = getTodayDateString();

    for (const profile of profiles) {
      const uid = profile?.basic_info?.user_id;
      if (!uid) continue;

      const seasons = profile.stats?.seasonal_stats ?? [];
      const latestSeason = seasons.length > 0 ? Math.max(...seasons.map((s) => s.season)) : 0;
      const latestSeasonStats = seasons.find((s) => s.season === latestSeason) ?? null;
      const rankedTotals = seasons.reduce(
        (acc, s) => ({
          k: acc.k + (s.ranked?.k ?? 0),
          d: acc.d + (s.ranked?.d ?? 0),
          a: acc.a + (s.ranked?.a ?? 0),
        }),
        { k: 0, d: 0, a: 0 }
      );
      const ranked = profile.stats.ranked;

      const batchClanId = profile.clan?.basic_info?.id
        ? String(profile.clan.basic_info.id)
        : profile.clan?.basic_info?.tag
          ? `tag:${profile.clan.basic_info.tag.trim().toUpperCase()}`
          : null;

      await db
        .update(registeredPlayers)
        .set({
          username: profile.basic_info.name,
          clanId: batchClanId,
          clanTag: profile.clan?.basic_info?.tag ?? null,
          clanName: profile.clan?.basic_info?.name ?? null,
          currentSeasonNumber: latestSeason,
          currentRank: ranked.rank,
          highestRank: ranked.highest_rank,
          currentMmr: ranked.mmr,
          globalPosition: ranked.global_position ?? 0,
          playerLevel: profile.basic_info.player_level.level,
          rankedWins: ranked.wins,
          rankedLosses: ranked.losses,
          rankedKills: rankedTotals.k,
          rankedDeaths: rankedTotals.d,
          rankedAssists: rankedTotals.a,
          seasonRankedKills: latestSeasonStats?.ranked?.k ?? 0,
          seasonRankedDeaths: latestSeasonStats?.ranked?.d ?? 0,
          seasonRankedAssists: latestSeasonStats?.ranked?.a ?? 0,
          seasonRankedWins: latestSeasonStats?.ranked?.w ?? ranked.wins,
          seasonRankedLosses: latestSeasonStats?.ranked?.l ?? ranked.losses,
          seasonCasualKills: latestSeasonStats?.casual?.k ?? 0,
          seasonCasualDeaths: latestSeasonStats?.casual?.d ?? 0,
          seasonCasualAssists: latestSeasonStats?.casual?.a ?? 0,
          seasonCasualWins: latestSeasonStats?.casual?.w ?? 0,
          seasonCasualLosses: latestSeasonStats?.casual?.l ?? 0,
          lastSyncedAt: new Date(),
        })
        .where(eq(registeredPlayers.copsUserId, uid));

      void indexPlayerClan({
        copsUserId: uid,
        username: profile.basic_info.name,
        clanId: profile.clan?.basic_info?.id ?? batchClanId,
        clanTag: profile.clan?.basic_info?.tag ?? null,
        clanName: profile.clan?.basic_info?.name ?? null,
        currentMmr: ranked.mmr,
        currentRank: ranked.rank,
      }).catch(() => {});

      const lastSnapRows = await db
        .select()
        .from(profileSnapshots)
        .where(eq(profileSnapshots.copsUserId, uid))
        .orderBy(desc(profileSnapshots.id))
        .limit(1);
      const lastSnap = lastSnapRows[0];
      if (
        !lastSnap ||
        lastSnap.snapshotDate !== today ||
        lastSnap.mmr !== ranked.mmr ||
        lastSnap.rank !== ranked.rank ||
        lastSnap.wins !== ranked.wins ||
        lastSnap.losses !== ranked.losses
      ) {
        await db.insert(profileSnapshots).values({
          copsUserId: uid,
          snapshotDate: today,
          rank: ranked.rank,
          mmr: ranked.mmr,
          level: profile.basic_info.player_level.level,
          wins: ranked.wins,
          losses: ranked.losses,
          kills: rankedTotals.k,
          deaths: rankedTotals.d,
          assists: rankedTotals.a,
          globalPosition: ranked.global_position ?? 0,
        });
      }
    }

    invalidateCachePrefix('squad:');
    invalidateCachePrefix('community:');
    return true;
  } catch (err) {
    console.warn(`Squad batch sync deferred for squad ${dueSquad.slug}:`, err);
    return false;
  }
}

// Gentle adaptive background tick (lazy — starts only after server is running, never on startup probe)
let workerStarted = false;
export function startAdaptiveSyncWorker(): void {
  if (workerStarted) return;
  workerStarted = true;

  const tick = async () => {
    try {
      if (!process.env.COPS_API_KEY?.trim()) return;
      if (Date.now() < copsRateState.backoffUntil) return;
      if (copsRateState.remaining < 15) return;

      const now = Date.now();

      // 1. Live-streamer fast-sync: sync live streamers every 4 minutes
      const liveRows = await db
        .select({
          copsUserId: streamerProfiles.copsUserId,
          lastSyncedAt: registeredPlayers.lastSyncedAt,
          consentGiven: registeredPlayers.consentGiven,
        })
        .from(streamerLiveState)
        .innerJoin(streamerProfiles, eq(streamerLiveState.streamerId, streamerProfiles.id))
        .innerJoin(registeredPlayers, eq(streamerProfiles.copsUserId, registeredPlayers.copsUserId))
        .where(eq(streamerLiveState.isLive, true));

      const dueLiveStreamer = liveRows.find((r) => {
        if (!r.consentGiven) return false;
        const lastMs = r.lastSyncedAt ? new Date(r.lastSyncedAt).getTime() : 0;
        return now - lastMs >= 4 * 60 * 1000;
      });

      if (dueLiveStreamer) {
        await syncRegisteredPlayer(dueLiveStreamer.copsUserId);
        return;
      }

      // 2. Active Squads 30-min batched 1-call profile refresh
      const syncedSquad = await syncDueSquadsBatch();
      if (syncedSquad) return;

      // 3. Adaptive per-player sync
      const allRegistered = await db.select().from(registeredPlayers);

      const duePlayer = allRegistered.find((p) => {
        if (!p.consentGiven) return false;
        const lastMs = p.lastSyncedAt ? new Date(p.lastSyncedAt).getTime() : 0;
        const elapsedMs = now - lastMs;
        if (p.syncPriority === 'active') return elapsedMs >= 4 * 60 * 1000;
        if (p.syncPriority === 'normal') return elapsedMs >= 30 * 60 * 1000;
        return elapsedMs >= 3 * 60 * 60 * 1000;
      });

      if (duePlayer) {
        await syncRegisteredPlayer(duePlayer.copsUserId);
      }
    } catch (err) {
      console.warn('Adaptive sync worker tick deferred:', err instanceof Error ? err.message : err);
    }
  };

  setTimeout(() => {
    setInterval(tick, 3 * 60 * 1000);
  }, 90 * 1000);
}
