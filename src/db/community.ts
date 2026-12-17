import { and, desc, eq, gte, ilike, inArray } from 'drizzle-orm';
import { db } from './index.ts';
import {
  lfgPosts,
  liveDuels,
  marathonParticipants,
  matchPlayers,
  matches,
  predictionBets,
  predictions,
  profileSnapshots,
  registeredPlayers,
  streamerProfiles,
  streamGauntlets,
  streamSessions,
  users,
  weaponMarathons,
  weaponSnapshots,
} from './schema.ts';
import { MAPS_BY_ID, EXTRA_GAME_MODE_NAMES, getRankLabel } from '../lib/constants.ts';
import { resolveAndBackfillUsernames } from '../worker/syncEngine.ts';
import { getPlayerRatingOverview } from './ratings.ts';
import { getPlayerGoalsAndProgress } from './goals.ts';
import { getVodLinksByMatchIds } from './streamers.ts';
import { handleBotQueueCommand, type BotChannelContext } from './viewerQueue.ts';
export type { BotChannelContext };
import { listPublicShopItems } from './shop.ts';
import { listChallenges } from './challenges.ts';
import {
  getPublicDuelOverlay,
  getPublicMarathonOverlay,
  recordHypeBoost,
  triggerRouletteSpin,
} from './liveEvents.ts';

function getMapTitle(id: number): string {
  return MAPS_BY_ID[id] ?? `Map #${id}`;
}

function getModeTitle(id: number): string {
  return EXTRA_GAME_MODE_NAMES[id] ?? `Mode #${id}`;
}

export function decodeInputDevice(flags: number): string {
  const parts: string[] = [];
  if ((flags & 2) !== 0) parts.push('Touch');
  if ((flags & 1) !== 0) parts.push('KBM');
  if ((flags & 4) !== 0) parts.push('Gamepad');
  if (parts.length === 0) return 'Touch';
  if (parts.length === 1 && parts[0] === 'KBM') return 'Keyboard & Mouse';
  return parts.join(' + ');
}

export async function getCommunityBoard(options: {
  period: 'daily' | 'weekly' | 'season' | 'all_time';
  metric: 'mmr_gained' | 'mmr' | 'kills' | 'wins' | 'headshots' | 'kd';
  mode?: 'ranked' | 'casual';
  region?: string;
  rank?: number | null;
}) {
  const mode = options.mode === 'casual' ? 'casual' : 'ranked';
  try {
    const players = await db
      .select()
      .from(registeredPlayers)
      .where(
        and(
          eq(registeredPlayers.consentGiven, true),
          eq(registeredPlayers.isHidden, false)
        )
      );

    const now = new Date();
    const daysBack =
      options.period === 'daily'
        ? 1
        : options.period === 'weekly'
          ? 7
          : options.period === 'season'
            ? 365
            : 3650;
    const cutoffDate = new Date(now.getTime() - daysBack * 86400 * 1000).toISOString().slice(0, 10);

    const snaps = await db
      .select()
      .from(profileSnapshots)
      .where(gte(profileSnapshots.snapshotDate, cutoffDate))
      .orderBy(profileSnapshots.id);

    const earliestByPlayer = new Map<number, typeof snaps[number]>();
    for (const s of snaps) {
      if (!earliestByPlayer.has(s.copsUserId)) {
        earliestByPlayer.set(s.copsUserId, s);
      }
    }

    const enriched = players
      .filter((p) => {
        if (options.region && options.region !== 'ALL' && p.regionTag !== options.region) {
          return false;
        }
        if (options.rank !== undefined && options.rank !== null && p.currentRank !== options.rank) {
          return false;
        }
        return true;
      })
      .map((p) => {
        const base = earliestByPlayer.get(p.copsUserId);
        const mmrGained = mode === 'casual' ? 0 : base ? p.currentMmr - base.mmr : 0;
        const rawWins = mode === 'casual' ? p.seasonCasualWins : p.rankedWins;
        const rawKills = mode === 'casual' ? p.seasonCasualKills : p.rankedKills;
        const rawDeaths = mode === 'casual' ? p.seasonCasualDeaths : p.rankedDeaths;
        const winsGained =
          mode === 'casual'
            ? rawWins
            : base
              ? Math.max(0, p.rankedWins - base.wins)
              : p.rankedWins;
        const killsGained =
          mode === 'casual'
            ? rawKills
            : base
              ? Math.max(0, p.rankedKills - base.kills)
              : p.rankedKills;
        const kd = rawDeaths > 0 ? rawKills / rawDeaths : rawKills;
        const hsPct =
          p.totalWeaponKills > 0 ? Math.min(100, (p.totalHeadshots / p.totalWeaponKills) * 100) : 0;
        const useFullTotals = options.period === 'season' || options.period === 'all_time' || mode === 'casual';

        return {
          copsUserId: p.copsUserId,
          username: p.username,
          clanTag: p.clanTag,
          clanName: p.clanName,
          regionTag: p.regionTag,
          currentRank: p.currentRank,
          highestRank: p.highestRank,
          currentMmr: p.currentMmr,
          globalPosition: p.globalPosition,
          playerLevel: p.playerLevel,
          rankedWins: useFullTotals ? rawWins : winsGained,
          rankedLosses: mode === 'casual' ? p.seasonCasualLosses : p.rankedLosses,
          rankedKills: useFullTotals ? rawKills : killsGained,
          rankedDeaths: rawDeaths,
          totalHeadshots: p.totalHeadshots,
          hsPct: Number(hsPct.toFixed(1)),
          kd: Number(kd.toFixed(2)),
          mmrGained,
          bestWeaponName: p.bestWeaponName,
          isStreamer: p.isStreamer,
          possibleGap: p.possibleGap,
          lastSyncedAt: p.lastSyncedAt,
        };
      });

    enriched.sort((a, b) => {
      switch (options.metric) {
        case 'mmr_gained':
          return b.mmrGained - a.mmrGained || b.currentMmr - a.currentMmr;
        case 'kills':
          return b.rankedKills - a.rankedKills;
        case 'wins':
          return b.rankedWins - a.rankedWins;
        case 'headshots':
          return b.totalHeadshots - a.totalHeadshots;
        case 'kd':
          return b.kd - a.kd;
        case 'mmr':
        default:
          return b.currentMmr - a.currentMmr;
      }
    });

    // Rising player of the week
    const risingCandidate = [...enriched].sort(
      (a, b) => b.mmrGained - a.mmrGained || b.rankedWins - a.rankedWins
    )[0] ?? null;

    // Community weapon ranking
    const weaponCounts = new Map<string, { weapon: string; players: number; totalKills: number }>();
    for (const p of players) {
      if (p.bestWeaponName) {
        const cur = weaponCounts.get(p.bestWeaponName) ?? {
          weapon: p.bestWeaponName,
          players: 0,
          totalKills: 0,
        };
        cur.players += 1;
        cur.totalKills += p.totalWeaponKills;
        weaponCounts.set(p.bestWeaponName, cur);
      }
    }

    return {
      totalTrackedPlayers: players.length,
      risingPlayer: risingCandidate,
      entries: enriched.slice(0, 100),
      topCommunityWeapons: Array.from(weaponCounts.values())
        .sort((a, b) => b.players - a.players || b.totalKills - a.totalKills)
        .slice(0, 8),
    };
  } catch (error) {
    console.error('Failed to query community leaderboard:', error);
    throw new Error('Unable to load community leaderboard.', { cause: error });
  }
}

export type InsightsSection = 'overview' | 'arsenal' | 'goals';

export async function getPlayerInsights(copsUserId: number, section?: InsightsSection) {
  try {
    const needSnapshots = !section || section === 'overview';
    const needDuoSynergy = !section || section === 'arsenal';
    const needCommunityPercentile = !section || section === 'overview';
    const needRatingOverview = !section || section === 'overview';
    const needGoalsProgress = !section || section === 'overview' || section === 'goals';
    const needVodLinks = !section;

    const regRows = await db
      .select()
      .from(registeredPlayers)
      .where(eq(registeredPlayers.copsUserId, copsUserId))
      .limit(1);
    const player = regRows[0] ?? null;

    const snapshots = needSnapshots
      ? await db
          .select()
          .from(profileSnapshots)
          .where(eq(profileSnapshots.copsUserId, copsUserId))
          .orderBy(profileSnapshots.id)
          .limit(90)
      : [];

    const matchLimit = section === 'goals' ? 30 : 120;
    const playerMatchRows = await db
      .select({
        matchId: matches.id,
        gameType: matches.gameType,
        gameModeId: matches.gameModeId,
        mapId: matches.mapId,
        seasonTag: matches.seasonTag,
        scoreTeam0: matches.scoreTeam0,
        scoreTeam1: matches.scoreTeam1,
        winningTeam: matches.winningTeam,
        startedAt: matches.startedAt,
        endedAt: matches.endedAt,
        replayId: matches.replayId,
        team: matchPlayers.team,
        won: matchPlayers.won,
        kills: matchPlayers.kills,
        deaths: matchPlayers.deaths,
        assists: matchPlayers.assists,
        damageDealt: matchPlayers.damageDealt,
        inputDeviceFlags: matchPlayers.inputDeviceFlags,
        leftMatch: matchPlayers.leftMatch,
        leaveReason: matchPlayers.leaveReason,
        partyKey: matchPlayers.partyKey,
      })
      .from(matchPlayers)
      .innerJoin(matches, eq(matchPlayers.matchId, matches.id))
      .where(eq(matchPlayers.copsUserId, copsUserId))
      .orderBy(desc(matches.endedAt))
      .limit(matchLimit);

    // Map & Mode breakdown
    const mapAgg = new Map<
      number,
      { mapId: number; mapName: string; games: number; wins: number; kills: number; deaths: number; damage: number }
    >();
    const modeAgg = new Map<
      number,
      { modeId: number; modeName: string; games: number; wins: number; kills: number; deaths: number }
    >();
    const deviceAgg = new Map<string, { device: string; games: number; wins: number; kills: number; deaths: number }>();
    const hourAgg = new Map<number, { hour: number; games: number; wins: number }>();
    const dayAgg = new Map<number, { day: number; games: number; wins: number }>();

    let completedMatches = 0;
    let leftCount = 0;
    let currentLossStreak = 0;
    let countingLossStreak = true;
    let bestWinStreak = 0;
    let runningWinStreak = 0;
    let highestKillGame = 0;
    let highestDamageGame = 0;

    for (const m of playerMatchRows) {
      if (m.leftMatch) leftCount += 1;
      else completedMatches += 1;

      if (m.kills > highestKillGame) highestKillGame = m.kills;
      if (m.damageDealt > highestDamageGame) highestDamageGame = m.damageDealt;

      if (countingLossStreak) {
        if (!m.won) currentLossStreak += 1;
        else countingLossStreak = false;
      }

      if (m.won) {
        runningWinStreak += 1;
        if (runningWinStreak > bestWinStreak) bestWinStreak = runningWinStreak;
      } else {
        runningWinStreak = 0;
      }

      const ma = mapAgg.get(m.mapId) ?? {
        mapId: m.mapId,
        mapName: getMapTitle(m.mapId),
        games: 0,
        wins: 0,
        kills: 0,
        deaths: 0,
        damage: 0,
      };
      ma.games += 1;
      if (m.won) ma.wins += 1;
      ma.kills += m.kills;
      ma.deaths += m.deaths;
      ma.damage += m.damageDealt;
      mapAgg.set(m.mapId, ma);

      const mo = modeAgg.get(m.gameModeId) ?? {
        modeId: m.gameModeId,
        modeName: getModeTitle(m.gameModeId),
        games: 0,
        wins: 0,
        kills: 0,
        deaths: 0,
      };
      mo.games += 1;
      if (m.won) mo.wins += 1;
      mo.kills += m.kills;
      mo.deaths += m.deaths;
      modeAgg.set(m.gameModeId, mo);

      const dev = decodeInputDevice(m.inputDeviceFlags);
      const da = deviceAgg.get(dev) ?? { device: dev, games: 0, wins: 0, kills: 0, deaths: 0 };
      da.games += 1;
      if (m.won) da.wins += 1;
      da.kills += m.kills;
      da.deaths += m.deaths;
      deviceAgg.set(dev, da);

      const dt = new Date(m.endedAt * 1000);
      const hr = dt.getUTCHours();
      const dy = dt.getUTCDay();
      const ha = hourAgg.get(hr) ?? { hour: hr, games: 0, wins: 0 };
      ha.games += 1;
      if (m.won) ha.wins += 1;
      hourAgg.set(hr, ha);

      const dya = dayAgg.get(dy) ?? { day: dy, games: 0, wins: 0 };
      dya.games += 1;
      if (m.won) dya.wins += 1;
      dayAgg.set(dy, dya);
    }

    const mapStats = Array.from(mapAgg.values())
      .map((x) => ({
        ...x,
        winRate: Number(((x.wins / x.games) * 100).toFixed(1)),
        kd: Number((x.deaths > 0 ? x.kills / x.deaths : x.kills).toFixed(2)),
        avgDamage: Math.round(x.damage / x.games),
      }))
      .sort((a, b) => b.games - a.games);

    const eligibleMaps = mapStats.filter((m) => m.games >= 2);
    const bestMap =
      [...(eligibleMaps.length ? eligibleMaps : mapStats)].sort((a, b) => b.winRate - a.winRate)[0] ?? null;
    const worstMap =
      [...(eligibleMaps.length ? eligibleMaps : mapStats)].sort((a, b) => a.winRate - b.winRate)[0] ?? null;

    // Form tracker (last 20 matches vs overall)
    const last20 = playerMatchRows.slice(0, 20);
    const l20Kills = last20.reduce((s, m) => s + m.kills, 0);
    const l20Deaths = last20.reduce((s, m) => s + m.deaths, 0);
    const l20Wins = last20.filter((m) => m.won).length;
    const formKd = l20Deaths > 0 ? l20Kills / l20Deaths : l20Kills;
    const formWinRate = last20.length > 0 ? (l20Wins / last20.length) * 100 : 0;
    const seasonKd =
      player && player.rankedDeaths > 0 ? player.rankedKills / player.rankedDeaths : formKd;
    const formStatus: 'Hot' | 'Steady' | 'Cold' =
      last20.length < 3
        ? 'Steady'
        : formWinRate >= 60 || formKd > seasonKd + 0.15
          ? 'Hot'
          : formWinRate <= 40 || formKd < seasonKd - 0.15
            ? 'Cold'
            : 'Steady';

    // Duo & Teammate Synergy
    const recentMatchIds = playerMatchRows.slice(0, 40).map((m) => m.matchId);
    const teammateMap = new Map<
      number,
      { copsUserId: number; username: string; games: number; wins: number; partyGames: number }
    >();

    if (needDuoSynergy && recentMatchIds.length > 0) {
      const teamByMatch = new Map(
        playerMatchRows.slice(0, 40).map((m) => [m.matchId, { team: m.team, won: m.won, partyKey: m.partyKey }])
      );

      const allPeers = await db
        .select()
        .from(matchPlayers)
        .where(inArray(matchPlayers.matchId, recentMatchIds));

      for (const peer of allPeers) {
        if (peer.copsUserId === copsUserId) continue;
        const me = teamByMatch.get(peer.matchId);
        if (!me || peer.team !== me.team) continue;

        const sameParty = Boolean(me.partyKey && peer.partyKey && me.partyKey === peer.partyKey);
        const cur = teammateMap.get(peer.copsUserId) ?? {
          copsUserId: peer.copsUserId,
          username: peer.username || `Player #${peer.copsUserId}`,
          games: 0,
          wins: 0,
          partyGames: 0,
        };
        cur.games += 1;
        if (me.won) cur.wins += 1;
        if (sameParty) cur.partyGames += 1;
        teammateMap.set(peer.copsUserId, cur);
      }
    }

    const duoSynergy = Array.from(teammateMap.values())
      .filter((t) => t.games >= 2 || t.partyGames >= 1)
      .map((t) => ({
        ...t,
        winRate: Number(((t.wins / t.games) * 100).toFixed(1)),
      }))
      .sort((a, b) => b.partyGames - a.partyGames || b.games - a.games || b.winRate - a.winRate)
      .slice(0, 8);

    // Backfill real Critical Ops usernames for any teammates still showing fallback "Player #<id>"
    const unresolvedDuoIds = duoSynergy
      .filter((t) => !t.username || t.username.startsWith('Player #'))
      .map((t) => t.copsUserId);
    if (unresolvedDuoIds.length > 0) {
      const resolvedNames = await resolveAndBackfillUsernames(unresolvedDuoIds);
      for (const teammate of duoSynergy) {
        const realName = resolvedNames.get(teammate.copsUserId);
        if (realName) {
          teammate.username = realName;
        }
      }
    }

    // Session Summaries (group matches with <= 45 min gap)
    const sessions: Array<{
      startedAt: number;
      endedAt: number;
      games: number;
      wins: number;
      losses: number;
      kills: number;
      deaths: number;
      bestMap: string;
    }> = [];

    let curSession: typeof playerMatchRows = [];
    for (const m of playerMatchRows) {
      if (curSession.length === 0) {
        curSession.push(m);
      } else {
        const prev = curSession[curSession.length - 1];
        if (prev.startedAt - m.endedAt <= 45 * 60) {
          curSession.push(m);
        } else {
          sessions.push(summarizeSession(curSession));
          curSession = [m];
        }
      }
    }
    if (curSession.length > 0) {
      sessions.push(summarizeSession(curSession));
    }

    // Community percentile & rank threshold estimate (explicitly labeled as estimates)
    const allCommunity = needCommunityPercentile
      ? await db
          .select({ currentMmr: registeredPlayers.currentMmr, currentRank: registeredPlayers.currentRank })
          .from(registeredPlayers)
          .where(eq(registeredPlayers.consentGiven, true))
      : [];

    let estimatedPercentile: number | null = null;
    let nextRankEstimate: { nextRankLabel: string; mmrNeeded: number } | null = null;

    if (player && allCommunity.length > 0) {
      const belowOrEqual = allCommunity.filter((c) => c.currentMmr <= player.currentMmr).length;
      const topPct = Math.max(1, Math.round(100 - (belowOrEqual / allCommunity.length) * 100) + 1);
      estimatedPercentile = Math.min(99, topPct);

      const higherRankMmrs = allCommunity
        .filter((c) => c.currentRank === player.currentRank + 1 && c.currentMmr > player.currentMmr)
        .map((c) => c.currentMmr);
      if (higherRankMmrs.length > 0) {
        const minCutoff = Math.min(...higherRankMmrs);
        nextRankEstimate = {
          nextRankLabel: getRankLabel(player.currentRank + 1),
          mmrNeeded: Math.max(1, minCutoff - player.currentMmr),
        };
      }
    }

    // Reliability Score
    const totalArchived = playerMatchRows.length;
    const reliabilityScore =
      totalArchived > 0 ? Number(((completedMatches / totalArchived) * 100).toFixed(1)) : 100;

    // Auto Plain-Language Insights
    const autoInsights: string[] = [];
    if (bestMap && worstMap && bestMap.mapId !== worstMap.mapId) {
      autoInsights.push(
        `Strongest on ${bestMap.mapName} (${bestMap.winRate}% win rate) vs ${worstMap.mapName} (${worstMap.winRate}%).`
      );
    }
    if (last20.length >= 3) {
      autoInsights.push(
        `Recent form over last ${last20.length} matches: ${formKd.toFixed(2)} K/D and ${formWinRate.toFixed(0)}% win rate (${formStatus}).`
      );
    }
    if (reliabilityScore >= 95 && totalArchived >= 5) {
      autoInsights.push(`High match reliability (${reliabilityScore}% completion across ${totalArchived} archived matches).`);
    }
    if (player && player.totalWeaponKills > 0) {
      const hs = ((player.totalHeadshots / player.totalWeaponKills) * 100).toFixed(1);
      autoInsights.push(`Ranked headshot precision is ${hs}% with ${player.bestWeaponName || 'primary rifle'} leading kills.`);
    }

    // Stat-driven Badges & Titles
    const badges: Array<{ title: string; detail: string }> = [];
    const hsRate =
      player && player.totalWeaponKills > 0
        ? (player.totalHeadshots / player.totalWeaponKills) * 100
        : 0;
    if (hsRate >= 45) badges.push({ title: 'Headshot Specialist', detail: `${hsRate.toFixed(1)}% ranked HS` });
    if (bestWinStreak >= 4) badges.push({ title: 'Streak Commander', detail: `${bestWinStreak}-win streak` });
    if (reliabilityScore >= 97 && totalArchived >= 5)
      badges.push({ title: 'Iron Reliability', detail: `${reliabilityScore}% completion` });
    if (bestMap && bestMap.games >= 3 && bestMap.winRate >= 65)
      badges.push({ title: `${bestMap.mapName} Specialist`, detail: `${bestMap.winRate}% WR` });
    if (highestKillGame >= 25)
      badges.push({ title: 'Lobby Carry', detail: `${highestKillGame} kills in one match` });

    // Today's Daily Quests (from today's matches)
    const startOfTodaySec = Math.floor(new Date().setUTCHours(0, 0, 0, 0) / 1000);
    const todayMatches = playerMatchRows.filter((m) => m.endedAt >= startOfTodaySec);
    const todayWins = todayMatches.filter((m) => m.won).length;
    const todayKills = todayMatches.reduce((s, m) => s + m.kills, 0);
    const todayDamage = todayMatches.reduce((s, m) => s + m.damageDealt, 0);

    const dailyQuests = [
      { id: 'wins', title: 'Win 3 Matches Today', current: todayWins, target: 3, rewardXp: 150 },
      { id: 'kills', title: 'Score 30 Eliminations Today', current: todayKills, target: 30, rewardXp: 200 },
      { id: 'dmg', title: 'Deal 3,500 Match Damage Today', current: todayDamage, target: 3500, rewardXp: 180 },
    ];

    // Season Wrapped Recap
    const wrapped = {
      archivedMatches: totalArchived,
      wins: playerMatchRows.filter((m) => m.won).length,
      bestMap: bestMap?.mapName ?? '—',
      bestMapWinRate: bestMap?.winRate ?? 0,
      topWeapon: player?.bestWeaponName ?? '—',
      highestKillGame,
      highestDamageGame,
      longestWinStreak: bestWinStreak,
      peakMmr: Math.max(player?.currentMmr ?? 0, ...snapshots.map((s) => s.mmr)),
    };

    const [ratingOverview, goalsProgress, matchVodLinks] = await Promise.all([
      needRatingOverview ? getPlayerRatingOverview(copsUserId).catch(() => null) : Promise.resolve(null),
      needGoalsProgress ? getPlayerGoalsAndProgress(copsUserId).catch(() => null) : Promise.resolve(null),
      needVodLinks
        ? getVodLinksByMatchIds(
            copsUserId,
            playerMatchRows.slice(0, 30).map((m) => m.matchId)
          ).catch(() => ({}))
        : Promise.resolve({}),
    ]);

    return {
      isRegistered: Boolean(player),
      player,
      ratingOverview,
      goalsProgress,
      matchVodLinks,
      mmrHistory: snapshots.map((s) => ({
        date: s.snapshotDate,
        mmr: s.mmr,
        rank: s.rank,
        wins: s.wins,
        losses: s.losses,
      })),
      mapStats,
      modeStats: Array.from(modeAgg.values()).map((mo) => ({
        ...mo,
        winRate: Number(((mo.wins / mo.games) * 100).toFixed(1)),
        kd: Number((mo.deaths > 0 ? mo.kills / mo.deaths : mo.kills).toFixed(2)),
      })),
      bestMap,
      worstMap,
      duoSynergy,
      form: {
        sampleSize: last20.length,
        kd: Number(formKd.toFixed(2)),
        winRate: Number(formWinRate.toFixed(1)),
        seasonKd: Number(seasonKd.toFixed(2)),
        status: formStatus,
      },
      tiltAlert: currentLossStreak >= 3 ? { lossStreak: currentLossStreak } : null,
      reliability: {
        score: reliabilityScore,
        completed: completedMatches,
        leftCount,
      },
      inputDevices: Array.from(deviceAgg.values()).map((d) => ({
        ...d,
        winRate: Number(((d.wins / d.games) * 100).toFixed(1)),
        kd: Number((d.deaths > 0 ? d.kills / d.deaths : d.kills).toFixed(2)),
      })),
      playtime: {
        byHour: Array.from(hourAgg.values()).sort((a, b) => a.hour - b.hour),
        byDay: Array.from(dayAgg.values()).sort((a, b) => a.day - b.day),
      },
      sessions: sessions.slice(0, 8),
      estimatedPercentile,
      nextRankEstimate,
      autoInsights,
      badges,
      dailyQuests,
      wrapped,
      archivedMatches: playerMatchRows.slice(0, 30),
    };
  } catch (error) {
    console.error('Failed to build player insights:', error);
    throw new Error('Unable to compute player insights.', { cause: error });
  }
}

function summarizeSession(list: Array<{ startedAt: number; endedAt: number; won: boolean; kills: number; deaths: number; mapId: number }>) {
  const wins = list.filter((m) => m.won).length;
  const losses = list.length - wins;
  const kills = list.reduce((s, m) => s + m.kills, 0);
  const deaths = list.reduce((s, m) => s + m.deaths, 0);
  const byMap = new Map<number, number>();
  for (const m of list) {
    byMap.set(m.mapId, (byMap.get(m.mapId) ?? 0) + (m.won ? 2 : 1));
  }
  const bestMapId = Array.from(byMap.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0;

  return {
    startedAt: list[list.length - 1].startedAt,
    endedAt: list[0].endedAt,
    games: list.length,
    wins,
    losses,
    kills,
    deaths,
    bestMap: getMapTitle(bestMapId),
  };
}

export async function getHallOfFame() {
  try {
    const topKillRow = await db
      .select({
        copsUserId: matchPlayers.copsUserId,
        username: matchPlayers.username,
        kills: matchPlayers.kills,
        deaths: matchPlayers.deaths,
        mapId: matches.mapId,
        endedAt: matches.endedAt,
      })
      .from(matchPlayers)
      .innerJoin(matches, eq(matchPlayers.matchId, matches.id))
      .orderBy(desc(matchPlayers.kills))
      .limit(1);

    const topDmgRow = await db
      .select({
        copsUserId: matchPlayers.copsUserId,
        username: matchPlayers.username,
        damageDealt: matchPlayers.damageDealt,
        mapId: matches.mapId,
        endedAt: matches.endedAt,
      })
      .from(matchPlayers)
      .innerJoin(matches, eq(matchPlayers.matchId, matches.id))
      .orderBy(desc(matchPlayers.damageDealt))
      .limit(1);

    const topMmrRow = await db
      .select()
      .from(registeredPlayers)
      .where(eq(registeredPlayers.isHidden, false))
      .orderBy(desc(registeredPlayers.currentMmr))
      .limit(1);

    const topHsRow = await db
      .select()
      .from(registeredPlayers)
      .where(eq(registeredPlayers.isHidden, false))
      .orderBy(desc(registeredPlayers.totalHeadshots))
      .limit(1);

    const hofUnresolvedIds: number[] = [];
    if (topKillRow[0] && !topKillRow[0].username) hofUnresolvedIds.push(topKillRow[0].copsUserId);
    if (topDmgRow[0] && !topDmgRow[0].username) hofUnresolvedIds.push(topDmgRow[0].copsUserId);
    const hofNameMap =
      hofUnresolvedIds.length > 0
        ? await resolveAndBackfillUsernames(hofUnresolvedIds)
        : new Map<number, string>();

    return {
      mostKillsSingleMatch: topKillRow[0]
        ? {
            ...topKillRow[0],
            username: topKillRow[0].username ?? hofNameMap.get(topKillRow[0].copsUserId) ?? null,
            mapName: getMapTitle(topKillRow[0].mapId),
          }
        : null,
      highestDamageSingleMatch: topDmgRow[0]
        ? {
            ...topDmgRow[0],
            username: topDmgRow[0].username ?? hofNameMap.get(topDmgRow[0].copsUserId) ?? null,
            mapName: getMapTitle(topDmgRow[0].mapId),
          }
        : null,
      highestCommunityMmr: topMmrRow[0] ?? null,
      mostHeadshots: topHsRow[0] ?? null,
    };
  } catch (error) {
    console.error('Failed to query Hall of Fame:', error);
    throw new Error('Unable to load Hall of Fame records.', { cause: error });
  }
}

export async function getStreamOverlayPayload(copsUserId: number) {
  try {
    const regRows = await db
      .select()
      .from(registeredPlayers)
      .where(eq(registeredPlayers.copsUserId, copsUserId))
      .limit(1);
    const player = regRows[0] ?? null;

    const sessionRows = await db
      .select()
      .from(streamSessions)
      .where(eq(streamSessions.copsUserId, copsUserId))
      .orderBy(desc(streamSessions.id))
      .limit(1);
    const session = sessionRows[0] ?? null;

    const sinceSec = session
      ? session.startedAt
      : Math.floor(new Date().setUTCHours(0, 0, 0, 0) / 1000);

    const sessionMatches = await db
      .select({
        matchId: matches.id,
        mapId: matches.mapId,
        gameModeId: matches.gameModeId,
        scoreTeam0: matches.scoreTeam0,
        scoreTeam1: matches.scoreTeam1,
        startedAt: matches.startedAt,
        endedAt: matches.endedAt,
        replayId: matches.replayId,
        team: matchPlayers.team,
        won: matchPlayers.won,
        kills: matchPlayers.kills,
        deaths: matchPlayers.deaths,
        assists: matchPlayers.assists,
        damageDealt: matchPlayers.damageDealt,
      })
      .from(matchPlayers)
      .innerJoin(matches, eq(matchPlayers.matchId, matches.id))
      .where(and(eq(matchPlayers.copsUserId, copsUserId), gte(matches.endedAt, sinceSec)))
      .orderBy(desc(matches.endedAt))
      .limit(30);

    const sessionDraws = sessionMatches.filter((m) => m.scoreTeam0 === m.scoreTeam1).length;
    const sessionWins = sessionMatches.filter((m) => m.scoreTeam0 !== m.scoreTeam1 && m.won).length;
    const sessionLosses = sessionMatches.length - sessionWins - sessionDraws;
    const sessionKills = sessionMatches.reduce((s, m) => s + m.kills, 0);
    const sessionDeaths = sessionMatches.reduce((s, m) => s + m.deaths, 0);
    const sessionKd = sessionDeaths > 0 ? sessionKills / sessionDeaths : sessionKills;
    const sessionWinRate =
      sessionWins + sessionLosses > 0
        ? Math.round((sessionWins / (sessionWins + sessionLosses)) * 100)
        : 0;

    let mmrDelta = 0;
    if (player && session) {
      mmrDelta = player.currentMmr - session.baselineMmr;
    } else if (player) {
      const cutoff24h = new Date(Date.now() - 24 * 60 * 60 * 1000);
      const snapRows = await db
        .select({ mmr: profileSnapshots.mmr })
        .from(profileSnapshots)
        .where(
          and(
            eq(profileSnapshots.copsUserId, copsUserId),
            gte(profileSnapshots.createdAt, cutoff24h)
          )
        )
        .orderBy(profileSnapshots.createdAt)
        .limit(1);
      if (snapRows[0]) {
        mmrDelta = player.currentMmr - snapRows[0].mmr;
      }
    }

    // Recent form (up to 10 recent matches, oldest -> newest) & current streak
    const recentRows = await db
      .select({
        won: matchPlayers.won,
        scoreTeam0: matches.scoreTeam0,
        scoreTeam1: matches.scoreTeam1,
      })
      .from(matchPlayers)
      .innerJoin(matches, eq(matchPlayers.matchId, matches.id))
      .where(eq(matchPlayers.copsUserId, copsUserId))
      .orderBy(desc(matches.endedAt))
      .limit(10);

    const newestFirstOutcomes: Array<'W' | 'L' | 'D'> = recentRows.map((m) =>
      m.scoreTeam0 === m.scoreTeam1 ? 'D' : m.won ? 'W' : 'L'
    );
    const recentForm = [...newestFirstOutcomes].reverse();

    let winStreak = 0;
    if (newestFirstOutcomes.length > 0) {
      const first = newestFirstOutcomes[0];
      if (first === 'W') {
        for (const o of newestFirstOutcomes) {
          if (o === 'W') winStreak++;
          else break;
        }
      } else if (first === 'L') {
        for (const o of newestFirstOutcomes) {
          if (o === 'L') winStreak--;
          else break;
        }
      }
    }

    // Overall stats & peak MMR
    const overallWins = player?.rankedWins ?? 0;
    const overallLosses = player?.rankedLosses ?? 0;
    const overallKills = player?.rankedKills ?? 0;
    const overallDeaths = player?.rankedDeaths ?? 0;
    const overallKd =
      overallDeaths > 0 ? Number((overallKills / overallDeaths).toFixed(2)) : overallKills;
    const overallWinRate =
      overallWins + overallLosses > 0
        ? Math.round((overallWins / (overallWins + overallLosses)) * 100)
        : 0;
    const peakMmr = player?.currentMmr ?? 0;

    // Saved streamer overlay config
    const streamerRows = await db
      .select({ statsOverlayConfig: streamerProfiles.statsOverlayConfig })
      .from(streamerProfiles)
      .where(eq(streamerProfiles.copsUserId, copsUserId))
      .limit(1);
    let savedConfig: Record<string, unknown> | null = null;
    if (streamerRows[0]?.statsOverlayConfig) {
      try {
        const parsed = JSON.parse(streamerRows[0].statsOverlayConfig);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          savedConfig = parsed as Record<string, unknown>;
        }
      } catch {
        savedConfig = null;
      }
    }

    // Auto YouTube VOD Chapters relative to stream start timestamp
    const streamStartSec = session?.startedAt ?? sinceSec;
    const chapters = [...sessionMatches]
      .reverse()
      .map((m) => {
        const offset = Math.max(0, m.startedAt - streamStartSec);
        const h = Math.floor(offset / 3600);
        const mins = Math.floor((offset % 3600) / 60);
        const secs = offset % 60;
        const ts =
          h > 0
            ? `${h}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
            : `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
        const myScore = m.team === 0 ? m.scoreTeam0 : m.scoreTeam1;
        const oppScore = m.team === 0 ? m.scoreTeam1 : m.scoreTeam0;
        const outcome = m.won ? 'Win' : 'Loss';
        return {
          timestamp: ts,
          line: `${ts} – ${getMapTitle(m.mapId)}, ${outcome} ${myScore}–${oppScore} (${m.kills}/${m.deaths}/${m.assists})`,
          matchId: m.matchId,
          replayId: m.replayId,
        };
      });

    const latestMatch = sessionMatches[0]
      ? {
          mapName: getMapTitle(sessionMatches[0].mapId),
          modeName: getModeTitle(sessionMatches[0].gameModeId),
          won: sessionMatches[0].won,
          score: `${sessionMatches[0].team === 0 ? sessionMatches[0].scoreTeam0 : sessionMatches[0].scoreTeam1}–${sessionMatches[0].team === 0 ? sessionMatches[0].scoreTeam1 : sessionMatches[0].scoreTeam0}`,
          kills: sessionMatches[0].kills,
          deaths: sessionMatches[0].deaths,
          assists: sessionMatches[0].assists,
          endedAt: sessionMatches[0].endedAt,
        }
      : null;

    return {
      ign: player
        ? player.clanTag
          ? `[${player.clanTag}] ${player.username}`
          : player.username
        : `Player #${copsUserId}`,
      division: player ? getRankLabel(player.currentRank) : 'Unranked',
      rankIcon: player?.currentRank ?? null,
      mmr: player?.currentMmr ?? 0,
      stream: {
        deltaMmr: mmrDelta,
        wins: sessionWins,
        losses: sessionLosses,
        draws: sessionDraws,
        kd: Number(sessionKd.toFixed(2)),
        winRate: sessionWinRate,
      },
      overall: {
        wins: overallWins,
        losses: overallLosses,
        kd: overallKd,
        winRate: overallWinRate,
        peakMmr,
      },
      recentForm,
      winStreak,
      config: savedConfig,
      player: player
        ? {
            copsUserId: player.copsUserId,
            username: player.username,
            clanTag: player.clanTag,
            rank: player.currentRank,
            rankLabel: getRankLabel(player.currentRank),
            mmr: player.currentMmr,
            globalPosition: player.globalPosition,
          }
        : null,
      session: session
        ? {
            id: session.id,
            brandHandle: session.brandHandle,
            themeAccent: session.themeAccent,
            goalTitle: session.goalTitle,
            goalTarget: session.goalTarget,
            isLive: session.isLive,
            startedAt: session.startedAt,
          }
        : null,
      stats: {
        wins: sessionWins,
        losses: sessionLosses,
        kills: sessionKills,
        deaths: sessionDeaths,
        kd: Number(sessionKd.toFixed(2)),
        mmrDelta,
      },
      latestMatch,
      youtubeChapters: chapters,
    };
  } catch (error) {
    console.error('Failed to load OBS overlay data:', error);
    throw new Error('Unable to load stream overlay data.', { cause: error });
  }
}

export async function getPredictionsFeed() {
  try {
    const preds = await db
      .select()
      .from(predictions)
      .orderBy(desc(predictions.id))
      .limit(20);

    const bets = await db.select().from(predictionBets).limit(300);

    const topPredictors = await db
      .select({
        uid: users.uid,
        displayName: users.displayName,
        points: users.points,
      })
      .from(users)
      .orderBy(desc(users.points))
      .limit(10);

    const items = preds.map((p) => {
      const pBets = bets.filter((b) => b.predictionId === p.id);
      const winPool = pBets.filter((b) => b.choice === 'win').reduce((s, b) => s + b.amount, 0);
      const lossPool = pBets.filter((b) => b.choice === 'loss').reduce((s, b) => s + b.amount, 0);
      return {
        ...p,
        winPool,
        lossPool,
        totalBettors: pBets.length,
        bets: pBets.slice(0, 12),
      };
    });

    return { predictions: items, pointsLeaderboard: topPredictors };
  } catch (error) {
    console.error('Failed to load predictions feed:', error);
    throw new Error('Unable to load viewer predictions.', { cause: error });
  }
}

export async function getLfgDirectory(onlyOpenToInvites = false) {
  try {
    const rows = await db
      .select()
      .from(lfgPosts)
      .orderBy(desc(lfgPosts.id))
      .limit(40);
    return onlyOpenToInvites ? rows.filter((r) => r.openToInvites) : rows;
  } catch (error) {
    console.error('Failed to load LFG posts:', error);
    throw new Error('Unable to load LFG listings.', { cause: error });
  }
}

export function renderDynamicBadgeSvg(player: {
  username: string;
  clanTag: string | null;
  currentRank: number;
  currentMmr: number;
  rankedKills: number;
  rankedDeaths: number;
  rankedWins: number;
  rankedLosses: number;
}): string {
  const safeName = (player.clanTag ? `[${player.clanTag}] ${player.username}` : player.username)
    .replace(/[<>&"']/g, '');
  const rankLabel = getRankLabel(player.currentRank).replace(/[<>&"']/g, '');
  const kd = (player.rankedDeaths > 0 ? player.rankedKills / player.rankedDeaths : player.rankedKills).toFixed(2);
  const totalMatches = player.rankedWins + player.rankedLosses;
  const wr = totalMatches > 0 ? ((player.rankedWins / totalMatches) * 100).toFixed(0) : '0';

  return `<svg xmlns="http://www.w3.org/2000/svg" width="460" height="112" viewBox="0 0 460 112">
  <rect width="460" height="112" rx="10" fill="#0A0D12" stroke="#253042" stroke-width="1.5"/>
  <rect x="0" y="0" width="460" height="4" fill="#F59E0B"/>
  <text x="20" y="34" fill="#F59E0B" font-family="system-ui, sans-serif" font-size="11" font-weight="700" letter-spacing="1">C-OPS TRACKER · LIVE PROFILE</text>
  <text x="20" y="64" fill="#FFFFFF" font-family="system-ui, sans-serif" font-size="22" font-weight="700">${safeName}</text>
  <text x="20" y="88" fill="#94A3B8" font-family="monospace" font-size="13">${rankLabel} · ${player.currentMmr.toLocaleString('en-US')} MMR · ${kd} K/D · ${wr}% WR</text>
</svg>`;
}

export type BotDataScope = 'ranked' | 'all';

export async function executeChatBotCommand(
  rawCommand: string,
  scope: BotDataScope = 'ranked',
  callerUid?: string | null,
  channelContext?: BotChannelContext | null
): Promise<{
  command: string;
  scope: BotDataScope;
  reply: string;
  source: 'database_cache';
}> {
  const trimmed = rawCommand.trim();
  const parts = trimmed.split(/\s+/);
  const cmd = (parts[0] ?? '').toLowerCase();
  const arg = parts.slice(1).join(' ').trim();
  const scopeLabel = scope === 'ranked' ? 'Ranked Only' : 'Ranked + Casual';

  // Phase 1.5 Viewer Queue chat bot commands (100% PostgreSQL, never exposes room code)
  if (cmd === '!join' || cmd === '!leave' || cmd === '!queue' || cmd === '!pos') {
    const reply = await handleBotQueueCommand(cmd, arg, callerUid, channelContext);
    return {
      command: cmd,
      scope,
      reply,
      source: 'database_cache',
    };
  }

  // Phase 2 Points Shop bot command (100% PostgreSQL)
  if (cmd === '!shop') {
    const cleanFilter = arg.replace(/^@/, '').toLowerCase();
    const items =
      channelContext && !cleanFilter
        ? await listPublicShopItems(channelContext.streamerId)
        : await listPublicShopItems();
    const matched = cleanFilter
      ? items.filter((i) => i.streamerName.toLowerCase().includes(cleanFilter))
      : items;
    if (matched.length === 0) {
      return {
        command: '!shop',
        scope,
        reply: cleanFilter
          ? `No active Points Shop rewards found for "${arg}". Browse all rewards at /community/shop.`
          : channelContext
            ? `No active Points Shop rewards for ${channelContext.streamerName} yet. Visit /community/shop.`
            : 'No active Points Shop rewards listed yet. Streamers can add rewards in /studio/engagement.',
        source: 'database_cache',
      };
    }
    const topItems = matched
      .slice(0, 3)
      .map((i) => `${i.title} (${i.costPoints.toLocaleString('en-US')} pts)`)
      .join(' · ');
    const header = channelContext && !cleanFilter ? `${channelContext.streamerName} Shop` : 'Points Shop';
    return {
      command: '!shop',
      scope,
      reply: `${header}: ${topItems} — Redeem at /community/shop`,
      source: 'database_cache',
    };
  }

  // Phase 2 Beat the Streamer Challenge bot command (100% PostgreSQL)
  if (cmd === '!challenge') {
    const challenges = await listChallenges(null);
    const active = challenges.filter((c) => c.status === 'active');
    const cleanFilter = arg.replace(/^@/, '').toLowerCase();
    const matched = cleanFilter
      ? active.filter(
          (c) =>
            c.streamerName.toLowerCase().includes(cleanFilter) ||
            c.title.toLowerCase().includes(cleanFilter)
        )
      : channelContext
        ? active.filter((c) => c.streamerId === channelContext.streamerId)
        : active;
    const ch = matched[0];
    if (!ch) {
      return {
        command: '!challenge',
        scope,
        reply: cleanFilter
          ? `No active Beat the Streamer challenge found for "${arg}". Check /community/challenges.`
          : channelContext
            ? `No active Beat ${channelContext.streamerName} challenge right now. Check /community/challenges.`
            : 'No active Beat the Streamer challenges right now. Check /community/challenges.',
        source: 'database_cache',
      };
    }
    const leader = ch.leaderboard[0];
    const targetStr = ch.streamerBenchmark != null ? String(ch.streamerBenchmark) : 'TBD';
    const leaderStr =
      leader && leader.score != null
        ? `Leader: ${leader.username} (${leader.score})`
        : `${ch.participantCount} joined`;
    return {
      command: '!challenge',
      scope,
      reply: `Beat ${ch.streamerName}: "${ch.title}" · Target: ${targetStr} · ${leaderStr} · +${ch.rewardPoints} pts at /community/challenges`,
      source: 'database_cache',
    };
  }

  // Live Events Bot Commands (!marathon, !duel, !spin, !deathcount, !hype/!clutch/!gg)
  if (cmd === '!marathon') {
    const cleanFilter = arg.replace(/^@/, '').toLowerCase();
    const activeRows = await db
      .select()
      .from(weaponMarathons)
      .where(eq(weaponMarathons.status, 'active'))
      .orderBy(desc(weaponMarathons.startedAt), desc(weaponMarathons.id))
      .limit(20);

    let chosen: typeof activeRows[number] | null = null;
    if (cleanFilter && activeRows.length > 0) {
      for (const m of activeRows) {
        if (m.title.toLowerCase().includes(cleanFilter) || m.slug.toLowerCase() === cleanFilter) {
          chosen = m;
          break;
        }
        const partsRows = await db
          .select({ ign: marathonParticipants.ign })
          .from(marathonParticipants)
          .where(eq(marathonParticipants.marathonId, m.id));
        if (partsRows.some((p) => p.ign.toLowerCase().includes(cleanFilter))) {
          chosen = m;
          break;
        }
      }
    } else if (channelContext && activeRows.length > 0) {
      // Strictly scope no-arg !marathon to the authenticated streamer's channel
      chosen = activeRows.find((m) => m.creatorUid === channelContext.streamerOwnerUid) ?? null;
      if (!chosen) {
        for (const m of activeRows) {
          const partsRows = await db
            .select({ copsUserId: marathonParticipants.copsUserId })
            .from(marathonParticipants)
            .where(eq(marathonParticipants.marathonId, m.id));
          if (partsRows.some((p) => p.copsUserId === channelContext.copsUserId)) {
            chosen = m;
            break;
          }
        }
      }
    } else {
      chosen = activeRows[0] ?? null;
    }

    if (!chosen) {
      return {
        command: '!marathon',
        scope,
        reply: channelContext
          ? `No active Weapon Marathon for ${channelContext.streamerName} right now.`
          : 'No active Weapon Marathon right now. Streamers can launch one from /studio/overlays.',
        source: 'database_cache',
      };
    }

    const detail = await getPublicMarathonOverlay(chosen.slug);
    if (detail.mode === 'race' && detail.participants.length >= 2) {
      const [p1, p2] = detail.participants;
      return {
        command: '!marathon',
        scope,
        reply: `Weapon Race "${detail.title}": ${p1.ign} (${p1.completedCount}/${detail.targets.length}) vs ${p2.ign} (${p2.completedCount}/${detail.targets.length})`,
        source: 'database_cache',
      };
    }
    const solo = detail.participants[0];
    const nextItem = solo?.progress.find((p) => !p.completed);
    const nextStr = nextItem
      ? `Next: ${nextItem.weapon} ${nextItem.current}/${nextItem.target} ${nextItem.metric}`
      : 'All targets cleared!';
    return {
      command: '!marathon',
      scope,
      reply: `Marathon "${detail.title}" (${solo?.ign ?? 'Streamer'}): ${solo?.completedCount ?? 0}/${detail.targets.length} cleared · ${nextStr}`,
      source: 'database_cache',
    };
  }

  if (cmd === '!duel') {
    const cleanFilter = arg.replace(/^@/, '').toLowerCase();
    const activeRows = await db
      .select()
      .from(liveDuels)
      .where(inArray(liveDuels.status, ['active', 'pending']))
      .orderBy(desc(liveDuels.id))
      .limit(20);

    const matched = cleanFilter
      ? activeRows.find(
          (d) =>
            d.playerAIgn.toLowerCase().includes(cleanFilter) ||
            d.playerBIgn.toLowerCase().includes(cleanFilter) ||
            d.title.toLowerCase().includes(cleanFilter)
        )
      : channelContext
        ? activeRows.find(
            (d) =>
              d.playerACopsId === channelContext.copsUserId ||
              d.playerBCopsId === channelContext.copsUserId ||
              d.creatorUid === channelContext.streamerOwnerUid
          )
        : activeRows[0];

    if (!matched) {
      return {
        command: '!duel',
        scope,
        reply: channelContext
          ? `No active Live Duel for ${channelContext.streamerName} right now. Check /live.`
          : 'No active Live Duel right now. Watch & bet on upcoming duels at /live or /community/predictions.',
        source: 'database_cache',
      };
    }

    const detail = await getPublicDuelOverlay(matched.slug);
    const metricLabel = detail.metric.replace(/_/g, ' ');
    return {
      command: '!duel',
      scope,
      reply: `LIVE DUEL "${detail.title}" (${metricLabel}): ${detail.playerAIgn} ${detail.scoreA} vs ${detail.playerBIgn} ${detail.scoreB} · Split: ${detail.pctA}%/${detail.pctB}% (${detail.totalPool.toLocaleString('en-US')} pts)`,
      source: 'database_cache',
    };
  }

  if (cmd === '!deathcount') {
    const cleanFilter = arg.replace(/^@/, '').toLowerCase();
    const rows = await db
      .select({
        gauntlet: streamGauntlets,
        streamerName: streamerProfiles.displayName,
      })
      .from(streamGauntlets)
      .innerJoin(streamerProfiles, eq(streamGauntlets.streamerId, streamerProfiles.id))
      .where(
        channelContext && !cleanFilter
          ? and(
              eq(streamGauntlets.status, 'active'),
              eq(streamGauntlets.streamerId, channelContext.streamerId)
            )
          : eq(streamGauntlets.status, 'active')
      )
      .orderBy(desc(streamGauntlets.updatedAt))
      .limit(10);

    const filtered = cleanFilter
      ? rows.filter((r) => r.streamerName.toLowerCase().includes(cleanFilter))
      : rows;
    const deathTax = filtered.find((r) => r.gauntlet.gauntletType === 'death_tax') ?? filtered[0];

    if (!deathTax) {
      return {
        command: '!deathcount',
        scope,
        reply: channelContext
          ? `No active Death-Tax or Gauntlet session for ${channelContext.streamerName} right now.`
          : 'No active Death-Tax or Gauntlet session right now. Launch one in /studio/overlays.',
        source: 'database_cache',
      };
    }

    const g = deathTax.gauntlet;
    if (g.gauntletType === 'death_tax') {
      const debt = g.sessionDeaths * g.taxPerDeath;
      return {
        command: '!deathcount',
        scope,
        reply: `${deathTax.streamerName} "${g.title}": ${g.sessionDeaths} Deaths · Debt: ${debt.toLocaleString('en-US')} ${g.taxLabel} (${g.taxPerDeath}/death).`,
        source: 'database_cache',
      };
    }
    return {
      command: '!deathcount',
      scope,
      reply: `${deathTax.streamerName} Gauntlet "${g.title}": ${g.currentProgress}/${g.targetCount} streak · Resets: ${g.resetCount} · Deaths: ${g.sessionDeaths}.`,
      source: 'database_cache',
    };
  }

  if (cmd === '!spin') {
    const cleanFilter = arg.replace(/^@/, '').toLowerCase();
    let targetStreamer: typeof streamerProfiles.$inferSelect | null = null;
    if (channelContext && !cleanFilter) {
      const bound = await db
        .select()
        .from(streamerProfiles)
        .where(eq(streamerProfiles.id, channelContext.streamerId))
        .limit(1);
      targetStreamer = bound[0] ?? null;
    } else {
      const streamers = await db
        .select()
        .from(streamerProfiles)
        .orderBy(desc(streamerProfiles.isFeatured), desc(streamerProfiles.id))
        .limit(20);
      targetStreamer = cleanFilter
        ? streamers.find(
            (s) =>
              s.displayName.toLowerCase().includes(cleanFilter) ||
              (s.twitchLogin && s.twitchLogin.toLowerCase().includes(cleanFilter))
          ) ?? null
        : streamers.find((s) => callerUid && s.userUid === callerUid) ?? streamers[0] ?? null;
    }

    if (!targetStreamer) {
      return {
        command: '!spin',
        scope,
        reply: 'No approved streamer wheel found. Create your Streamer Profile in /studio/profile first.',
        source: 'database_cache',
      };
    }
    if (!callerUid) {
      return {
        command: '!spin',
        scope,
        reply: `Sign in at /live to spin ${targetStreamer.displayName}'s Chat Roulette loadout wheel with your community points!`,
        source: 'database_cache',
      };
    }

    try {
      const res = await triggerRouletteSpin({
        streamerId: targetStreamer.id,
        callerUid,
      });
      return {
        command: '!spin',
        scope,
        reply: `CHAT ROULETTE SPUN for ${targetStreamer.displayName} by ${res.spin.triggeredByName}: "${res.spin.option.label}"${res.costPaid > 0 ? ` (-${res.costPaid} pts)` : ' (Streamer Spin)'}!`,
        source: 'database_cache',
      };
    } catch (spinErr) {
      return {
        command: '!spin',
        scope,
        reply: spinErr instanceof Error ? spinErr.message : 'Unable to spin Chat Roulette right now.',
        source: 'database_cache',
      };
    }
  }

  if (cmd === '!hype' || cmd === '!clutch' || cmd === '!gg') {
    const cleanFilter = arg.replace(/^@/, '').toLowerCase();
    let targetStreamer: typeof streamerProfiles.$inferSelect | null = null;
    if (channelContext && (!cleanFilter || channelContext.strictChatUserAuth)) {
      const bound = await db
        .select()
        .from(streamerProfiles)
        .where(eq(streamerProfiles.id, channelContext.streamerId))
        .limit(1);
      targetStreamer = bound[0] ?? null;
    } else {
      const streamers = await db
        .select()
        .from(streamerProfiles)
        .orderBy(desc(streamerProfiles.isFeatured), desc(streamerProfiles.id))
        .limit(20);
      targetStreamer = cleanFilter
        ? streamers.find(
            (s) =>
              s.displayName.toLowerCase().includes(cleanFilter) ||
              (s.twitchLogin && s.twitchLogin.toLowerCase().includes(cleanFilter))
          ) ?? null
        : streamers.find((s) => callerUid && s.userUid === callerUid) ?? streamers[0] ?? null;
    }

    if (!targetStreamer) {
      return {
        command: cmd,
        scope,
        reply: 'No active streamer Hype Meter found yet.',
        source: 'database_cache',
      };
    }

    const cleanChatUser = (channelContext?.chatUser ?? '').trim().replace(/^@/, '');
    let actorName = cleanChatUser || 'Chat Viewer';
    if (callerUid) {
      const uRows = await db
        .select({ displayName: users.displayName })
        .from(users)
        .where(eq(users.uid, callerUid))
        .limit(1);
      if (uRows[0]?.displayName) actorName = uRows[0].displayName;
    }

    const boostPoints = cmd === '!clutch' ? 14 : cmd === '!hype' ? 12 : 10;
    const userKey = callerUid
      ? callerUid
      : cleanChatUser
        ? `chat:${channelContext?.platform ?? 'web'}:${targetStreamer.id}:${cleanChatUser.toLowerCase()}`
        : `anon:${cmd}:${targetStreamer.id}`;

    const hypeRes = await recordHypeBoost({
      streamerId: targetStreamer.id,
      userKey,
      displayName: actorName,
      points: boostPoints,
      source: cmd,
      enforceUserCooldown: true,
    });
    const pct = Math.min(100, Math.round((hypeRes.currentScore / Math.max(1, hypeRes.threshold)) * 100));

    if (!hypeRes.accepted) {
      return {
        command: cmd,
        scope,
        reply: `Hype cooldown (${hypeRes.cooldownRemainingSec}s left). ${targetStreamer.displayName}'s Hype Meter: ${pct}% (${hypeRes.currentScore}/${hypeRes.threshold}).`,
        source: 'database_cache',
      };
    }

    return {
      command: cmd,
      scope,
      reply: hypeRes.justTriggered
        ? `100% HYPE UNLOCKED for ${targetStreamer.displayName}! ${hypeRes.unlockChallengeText}`
        : `+${boostPoints} HYPE from ${actorName}! ${targetStreamer.displayName}'s meter is now ${pct}% (${hypeRes.currentScore}/${hypeRes.threshold}).`,
      source: 'database_cache',
    };
  }

  const findTrackedPlayer = async (query: string) => {
    if (!query) {
      // Strictly bind no-argument player stats to the authenticated streamer's copsUserId
      if (channelContext) {
        const boundPlayer = await db
          .select()
          .from(registeredPlayers)
          .where(eq(registeredPlayers.copsUserId, channelContext.copsUserId))
          .limit(1);
        return boundPlayer[0] ?? null;
      }
      const top = await db
        .select()
        .from(registeredPlayers)
        .where(eq(registeredPlayers.isHidden, false))
        .orderBy(desc(registeredPlayers.isStreamer), desc(registeredPlayers.currentMmr))
        .limit(1);
      return top[0] ?? null;
    }
    const exact = await db
      .select()
      .from(registeredPlayers)
      .where(ilike(registeredPlayers.username, query))
      .limit(1);
    if (exact[0]) return exact[0];
    if (/^\d+$/.test(query)) {
      const byId = await db
        .select()
        .from(registeredPlayers)
        .where(eq(registeredPlayers.copsUserId, Number(query)))
        .limit(1);
      return byId[0] ?? null;
    }
    return null;
  };

  if (cmd === '!top') {
    const top5 = await db
      .select()
      .from(registeredPlayers)
      .where(and(eq(registeredPlayers.consentGiven, true), eq(registeredPlayers.isHidden, false)))
      .orderBy(desc(registeredPlayers.currentMmr))
      .limit(5);
    if (top5.length === 0) {
      return {
        command: '!top',
        scope,
        reply: 'No community players registered yet. Register your IGN on C-Ops Tracker to join the leaderboard.',
        source: 'database_cache',
      };
    }
    const line = top5
      .map((p, i) => `#${i + 1} ${p.username} (${p.currentMmr.toLocaleString('en-US')} MMR)`)
      .join(' · ');
    return {
      command: '!top',
      scope,
      reply: `Community Top 5 (${scopeLabel}): ${line}`,
      source: 'database_cache',
    };
  }

  const player = await findTrackedPlayer(arg);
  if (!player) {
    return {
      command: cmd || '!help',
      scope,
      reply: arg
        ? `Player "${arg}" is not registered in the community archive yet. Register on C-Ops Tracker for instant cached bot stats.`
        : channelContext
          ? `${channelContext.streamerName}'s profile is not synced yet. Sync once on C-Ops Tracker to enable chat stats.`
          : 'Commands: !rank <name> · !kd <name> · !stats <name> · !lastmatch <name> · !weapon <name> · !top · !session <name>',
      source: 'database_cache',
    };
  }

  const seasonNum = player.currentSeasonNumber;
  const seasonLabel = seasonNum > 0 ? `S${seasonNum}` : 'Current Season';
  const seasonTag = seasonNum > 0 ? `S${seasonNum}` : null;

  const hasSeasonStats =
    seasonNum > 0 &&
    (player.seasonRankedKills > 0 ||
      player.seasonRankedDeaths > 0 ||
      player.seasonRankedWins > 0 ||
      player.seasonRankedLosses > 0 ||
      player.seasonCasualKills > 0);

  const sRankedKills = hasSeasonStats ? player.seasonRankedKills : player.rankedKills;
  const sRankedDeaths = hasSeasonStats ? player.seasonRankedDeaths : player.rankedDeaths;
  const sRankedWins = hasSeasonStats ? player.seasonRankedWins : player.rankedWins;
  const sRankedLosses = hasSeasonStats ? player.seasonRankedLosses : player.rankedLosses;
  const kd = (sRankedDeaths > 0 ? sRankedKills / sRankedDeaths : sRankedKills).toFixed(2);
  const totalGames = sRankedWins + sRankedLosses;
  const wr = totalGames > 0 ? ((sRankedWins / totalGames) * 100).toFixed(1) : '0.0';
  const rankLabel = getRankLabel(player.currentRank);

  if (cmd === '!rank') {
    return {
      command: '!rank',
      scope,
      reply: `${player.clanTag ? `[${player.clanTag}] ` : ''}${player.username} [${seasonLabel}]: ${rankLabel} (${player.currentMmr.toLocaleString('en-US')} MMR${player.globalPosition > 0 ? `, Global #${player.globalPosition}` : ''}) · ${sRankedWins}W-${sRankedLosses}L.`,
      source: 'database_cache',
    };
  }

  // Helper: load latest weapon snapshots for Ranked (1) and optionally Casual (2)
  const loadWeaponTotals = async () => {
    const latestRankedSnap = await db
      .select()
      .from(weaponSnapshots)
      .where(and(eq(weaponSnapshots.copsUserId, player.copsUserId), eq(weaponSnapshots.gameType, 1)))
      .orderBy(desc(weaponSnapshots.id))
      .limit(1);

    const latestCasualSnap =
      scope === 'all'
        ? await db
            .select()
            .from(weaponSnapshots)
            .where(and(eq(weaponSnapshots.copsUserId, player.copsUserId), eq(weaponSnapshots.gameType, 2)))
            .orderBy(desc(weaponSnapshots.id))
            .limit(1)
        : [];

    const combinedMap = new Map<string, { name: string; k: number; h: number }>();
    const addSnap = (snap?: typeof latestRankedSnap[number]) => {
      if (!snap) return;
      try {
        const list = JSON.parse(snap.weaponsJson) as Array<{ name: string; k: number; h: number }>;
        for (const w of list) {
          const cur = combinedMap.get(w.name) ?? { name: w.name, k: 0, h: 0 };
          cur.k += w.k ?? 0;
          cur.h += w.h ?? 0;
          combinedMap.set(w.name, cur);
        }
      } catch {
        // Ignore malformed snapshot JSON
      }
    };

    addSnap(latestRankedSnap[0]);
    if (scope === 'all') addSnap(latestCasualSnap[0]);

    if (combinedMap.size === 0) {
      const hs =
        player.totalWeaponKills > 0
          ? ((player.totalHeadshots / player.totalWeaponKills) * 100).toFixed(1)
          : '0.0';
      return {
        kills: player.totalWeaponKills,
        headshots: player.totalHeadshots,
        hsPct: hs,
        bestWeapon: player.bestWeaponName ?? 'N/A',
      };
    }

    const items = Array.from(combinedMap.values()).sort((a, b) => b.k - a.k);
    const totalKills = items.reduce((s, w) => s + w.k, 0);
    const totalHeadshots = items.reduce((s, w) => s + w.h, 0);
    const hsPct = totalKills > 0 ? ((totalHeadshots / totalKills) * 100).toFixed(1) : '0.0';
    return {
      kills: totalKills,
      headshots: totalHeadshots,
      hsPct,
      bestWeapon: items[0]?.name ?? player.bestWeaponName ?? 'N/A',
    };
  };

  if (cmd === '!kd') {
    const hsPct =
      player.totalWeaponKills > 0
        ? ((player.totalHeadshots / player.totalWeaponKills) * 100).toFixed(1)
        : null;

    const kVal = scope === 'all' ? sRankedKills + player.seasonCasualKills : sRankedKills;
    const dVal = scope === 'all' ? sRankedDeaths + player.seasonCasualDeaths : sRankedDeaths;
    const kdVal = (dVal > 0 ? kVal / dVal : kVal).toFixed(2);
    const scopeTag = scope === 'all' ? 'All' : 'Ranked';

    const segments = [
      `${player.username} [${seasonLabel} · ${scopeTag}]: ${kdVal} K/D (${kVal.toLocaleString('en-US')} K / ${dVal.toLocaleString('en-US')} D)`,
    ];
    if (hsPct !== null) segments.push(`${hsPct}% HS`);
    if (player.bestWeaponName) segments.push(`Best: ${player.bestWeaponName}`);

    return {
      command: '!kd',
      scope,
      reply: segments.join(' · ').slice(0, 395),
      source: 'database_cache',
    };
  }

  if (cmd === '!stats') {
    if (scope === 'ranked') {
      return {
        command: '!stats',
        scope,
        reply: `${player.username} [${seasonLabel} · Ranked Only]: ${kd} K/D · ${wr}% WR · ${sRankedKills.toLocaleString('en-US')}K/${sRankedDeaths.toLocaleString('en-US')}D · ${sRankedWins}W-${sRankedLosses}L · ${player.currentMmr.toLocaleString('en-US')} MMR.`,
        source: 'database_cache',
      };
    }

    const allKills = sRankedKills + player.seasonCasualKills;
    const allDeaths = sRankedDeaths + player.seasonCasualDeaths;
    const allWins = sRankedWins + player.seasonCasualWins;
    const allLosses = sRankedLosses + player.seasonCasualLosses;
    const allKd = (allDeaths > 0 ? allKills / allDeaths : allKills).toFixed(2);
    const allGames = allWins + allLosses;
    const allWr = allGames > 0 ? ((allWins / allGames) * 100).toFixed(1) : '0.0';

    return {
      command: '!stats',
      scope,
      reply: `${player.username} [${seasonLabel} · Ranked + Casual]: ${allKd} K/D · ${allWr}% WR · ${allKills.toLocaleString('en-US')}K/${allDeaths.toLocaleString('en-US')}D · ${allWins}W-${allLosses}L.`,
      source: 'database_cache',
    };
  }

  if (cmd === '!weapon') {
    const weapons = await loadWeaponTotals();
    return {
      command: '!weapon',
      scope,
      reply: `${player.username} Top Weapon [${scopeLabel}]: ${weapons.bestWeapon} · ${weapons.kills.toLocaleString('en-US')} kills · ${weapons.headshots.toLocaleString('en-US')} headshots (${weapons.hsPct}%).`,
      source: 'database_cache',
    };
  }

  if (cmd === '!lastmatch') {
    const conditions = [eq(matchPlayers.copsUserId, player.copsUserId)];
    if (scope === 'ranked') conditions.push(eq(matches.gameType, 1));
    if (seasonTag) conditions.push(eq(matches.seasonTag, seasonTag));

    const recent = await db
      .select({
        gameType: matches.gameType,
        mapId: matches.mapId,
        scoreTeam0: matches.scoreTeam0,
        scoreTeam1: matches.scoreTeam1,
        team: matchPlayers.team,
        won: matchPlayers.won,
        kills: matchPlayers.kills,
        deaths: matchPlayers.deaths,
        assists: matchPlayers.assists,
        damageDealt: matchPlayers.damageDealt,
      })
      .from(matchPlayers)
      .innerJoin(matches, eq(matchPlayers.matchId, matches.id))
      .where(and(...conditions))
      .orderBy(desc(matches.endedAt))
      .limit(1);

    const last = recent[0];
    if (!last) {
      return {
        command: '!lastmatch',
        scope,
        reply:
          scope === 'ranked'
            ? `No archived ${seasonLabel} Ranked matches found yet for ${player.username}. Switch to "Include Casual" or sync matches.`
            : `No archived ${seasonLabel} matches found yet for ${player.username}. Trigger a sync on C-Ops Tracker.`,
        source: 'database_cache',
      };
    }
    const myScore = last.team === 0 ? last.scoreTeam0 : last.scoreTeam1;
    const oppScore = last.team === 0 ? last.scoreTeam1 : last.scoreTeam0;
    const modeTag = last.gameType === 1 ? 'Ranked' : 'Casual';
    return {
      command: '!lastmatch',
      scope,
      reply: `${player.username} Last Match [${seasonLabel} · ${modeTag}]: ${last.won ? 'WIN' : 'LOSS'} ${myScore}–${oppScore} on ${getMapTitle(last.mapId)} · ${last.kills}/${last.deaths}/${last.assists} (${last.damageDealt.toLocaleString('en-US')} DMG).`,
      source: 'database_cache',
    };
  }

  if (cmd === '!session') {
    const sessionRows = await db
      .select()
      .from(streamSessions)
      .where(eq(streamSessions.copsUserId, player.copsUserId))
      .orderBy(desc(streamSessions.id))
      .limit(1);
    const session = sessionRows[0] ?? null;
    const sinceSec = session
      ? session.startedAt
      : Math.floor(new Date().setUTCHours(0, 0, 0, 0) / 1000);

    const sessionConditions = [
      eq(matchPlayers.copsUserId, player.copsUserId),
      gte(matches.endedAt, sinceSec),
    ];
    if (scope === 'ranked') sessionConditions.push(eq(matches.gameType, 1));
    if (seasonTag) sessionConditions.push(eq(matches.seasonTag, seasonTag));

    const sessionMatches = await db
      .select({
        won: matchPlayers.won,
        kills: matchPlayers.kills,
        deaths: matchPlayers.deaths,
      })
      .from(matchPlayers)
      .innerJoin(matches, eq(matchPlayers.matchId, matches.id))
      .where(and(...sessionConditions));

    const sWins = sessionMatches.filter((m) => m.won).length;
    const sLosses = sessionMatches.length - sWins;
    const sKills = sessionMatches.reduce((s, m) => s + m.kills, 0);
    const sDeaths = sessionMatches.reduce((s, m) => s + m.deaths, 0);
    const sKd = (sDeaths > 0 ? sKills / sDeaths : sKills).toFixed(2);
    const mmrDelta = session ? player.currentMmr - session.baselineMmr : 0;
    const deltaSign = mmrDelta >= 0 ? '+' : '';

    return {
      command: '!session',
      scope,
      reply: `${player.username} Stream Session [${seasonLabel} · ${scopeLabel}]: ${sWins}W-${sLosses}L · ${sKd} K/D · ${sKills} kills · ${deltaSign}${mmrDelta} MMR.`,
      source: 'database_cache',
    };
  }

  return {
    command: cmd || '!help',
    scope,
    reply:
      'Supported commands: !rank <name> · !kd <name> · !stats <name> · !lastmatch <name> · !weapon <name> · !top · !session <name> · !queue · !join · !leave · !marathon · !duel · !spin · !deathcount · !hype',
    source: 'database_cache',
  };
}


