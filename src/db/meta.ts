import { and, eq, gte, sql } from 'drizzle-orm';
import { db } from './index.ts';
import { matches, weaponSnapshots } from './schema.ts';
import { MAPS_BY_ID } from '../lib/constants.ts';
import {
  buildHourlyHeatmaps,
  getIsoWeekKeyFromDate,
  getIsoWeekKeyFromUnix,
  type RegionHeatmap,
} from '../lib/phase3Helpers.ts';
import { getCached, setCached } from '../worker/syncEngine.ts';

const META_CACHE_KEY = 'phase3a:meta:overview:v1';
const META_CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
export const PASSIVE_SERVERS_CACHE_KEY = 'phase3a:servers:passive';

export interface PassiveServerEntry {
  id: number;
  name: string;
  region?: string;
  status?: string;
  load?: number;
}

export interface MetaMapEntry {
  mapId: number;
  mapName: string;
  matches: number;
  pickRatePct: number;
  pickRateDeltaPct: number;
  coalitionWinRatePct: number;
  breachWinRatePct: number;
  avgRounds: number;
  avgDurationSec: number;
  weeklyPickRates: Array<{ week: string; pickRatePct: number; matches: number }>;
}

export interface MetaWeaponEntry {
  name: string;
  kills: number;
  headshots: number;
  killSharePct: number;
  killShareDeltaPct: number;
  avgHsPct: number;
  weeklyShares: Array<{ week: string; killSharePct: number; hsPct: number }>;
}

export interface MetaOverviewResponse {
  generatedAt: string;
  cacheTtlHours: number;
  sampleWindows: {
    heatmapDays: number;
    metaWeeks: number;
    heatmapMatches: number;
    mapMetaMatches: number;
    mapMetaGameScope: 'ranked' | 'all';
    weaponSnapshotCount: number;
  };
  servers: PassiveServerEntry[];
  heatmaps: Array<
    RegionHeatmap & {
      label: string;
      status: string | null;
    }
  >;
  mapMeta: MetaMapEntry[];
  weaponMeta: MetaWeaponEntry[];
  weeks: string[];
}

export function cachePassiveServerStatus(raw: unknown): void {
  if (!raw || typeof raw !== 'object') return;
  const list: PassiveServerEntry[] = [];
  const rawList = Array.isArray(raw)
    ? raw
    : Array.isArray((raw as { servers?: unknown[] }).servers)
      ? (raw as { servers: unknown[] }).servers
      : Object.values(raw as Record<string, unknown>);

  for (const item of rawList) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const id = Number(obj.id ?? obj.server_id ?? 0);
    if (!Number.isInteger(id) || id <= 0) continue;
    const name =
      typeof obj.name === 'string' && obj.name.trim()
        ? obj.name.trim()
        : typeof obj.region === 'string' && obj.region.trim()
          ? obj.region.trim()
          : `Server #${id}`;
    const status =
      typeof obj.status === 'string'
        ? obj.status
        : obj.online === true
          ? 'online'
          : obj.online === false
            ? 'offline'
            : undefined;
    const load = typeof obj.load === 'number' ? obj.load : undefined;
    list.push({
      id,
      name,
      region: typeof obj.region === 'string' ? obj.region : undefined,
      status,
      load,
    });
  }

  if (list.length > 0) {
    setCached(PASSIVE_SERVERS_CACHE_KEY, list, 6 * 60 * 60 * 1000);
  }
}

export async function getMetaOverview(forceRefresh = false): Promise<MetaOverviewResponse> {
  if (!forceRefresh) {
    const cached = getCached<MetaOverviewResponse>(META_CACHE_KEY);
    if (cached) return cached;
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const cutoff30d = nowSec - 30 * 86400;
  const cutoff8w = nowSec - 56 * 86400;
  const cutoff8wDate = new Date((nowSec - 56 * 86400) * 1000).toISOString().slice(0, 10);

  // 1. 24-hour queue heatmap over last 30 days (ranked matches)
  const heatmapRows = await db
    .select({
      serverId: matches.serverId,
      startedAt: matches.startedAt,
    })
    .from(matches)
    .where(and(eq(matches.gameType, 1), gte(matches.startedAt, cutoff30d)));

  const rawHeatmaps = buildHourlyHeatmaps(heatmapRows);
  const passiveServers = getCached<PassiveServerEntry[]>(PASSIVE_SERVERS_CACHE_KEY) ?? [];
  const serverById = new Map<number, PassiveServerEntry>();
  for (const s of passiveServers) {
    serverById.set(s.id, s);
  }

  const heatmaps = rawHeatmaps.map((h) => {
    if (h.serverId === null) {
      return {
        ...h,
        label: 'All Regions (Global)',
        status: null,
      };
    }
    const srv = serverById.get(h.serverId);
    return {
      ...h,
      label: srv ? srv.name : `Server #${h.serverId}`,
      status: srv?.status ?? null,
    };
  });

  // 2. 8-week Map Meta (prefer ranked; fallback to all matches if ranked sample < 5)
  let mapRows = await db
    .select({
      mapId: matches.mapId,
      winningTeam: matches.winningTeam,
      factionTeam0: matches.factionTeam0,
      factionTeam1: matches.factionTeam1,
      scoreTeam0: matches.scoreTeam0,
      scoreTeam1: matches.scoreTeam1,
      startedAt: matches.startedAt,
      endedAt: matches.endedAt,
    })
    .from(matches)
    .where(and(eq(matches.gameType, 1), gte(matches.startedAt, cutoff8w)));

  let mapMetaGameScope: 'ranked' | 'all' = 'ranked';
  if (mapRows.length < 5) {
    const allRows = await db
      .select({
        mapId: matches.mapId,
        winningTeam: matches.winningTeam,
        factionTeam0: matches.factionTeam0,
        factionTeam1: matches.factionTeam1,
        scoreTeam0: matches.scoreTeam0,
        scoreTeam1: matches.scoreTeam1,
        startedAt: matches.startedAt,
        endedAt: matches.endedAt,
      })
      .from(matches)
      .where(gte(matches.startedAt, cutoff8w));
    if (allRows.length > mapRows.length) {
      mapRows = allRows;
      mapMetaGameScope = 'all';
    }
  }

  // Build sorted list of ISO weeks present across map + weapon windows (up to 8 weeks)
  const weekSet = new Set<string>();
  const mapWeekTotals = new Map<string, number>();
  const mapAgg = new Map<
    number,
    {
      matches: number;
      coalitionWins: number;
      breachWins: number;
      decidedSides: number;
      totalRounds: number;
      totalDurationSec: number;
      durationSamples: number;
      byWeek: Map<string, number>;
    }
  >();

  for (const r of mapRows) {
    const wk = getIsoWeekKeyFromUnix(r.startedAt);
    weekSet.add(wk);
    mapWeekTotals.set(wk, (mapWeekTotals.get(wk) ?? 0) + 1);

    const agg = mapAgg.get(r.mapId) ?? {
      matches: 0,
      coalitionWins: 0,
      breachWins: 0,
      decidedSides: 0,
      totalRounds: 0,
      totalDurationSec: 0,
      durationSamples: 0,
      byWeek: new Map<string, number>(),
    };
    agg.matches += 1;
    agg.byWeek.set(wk, (agg.byWeek.get(wk) ?? 0) + 1);

    // faction 0 = Coalition, faction 1 = The Breach
    const winningFaction = r.winningTeam === 0 ? r.factionTeam0 : r.winningTeam === 1 ? r.factionTeam1 : -1;
    if (winningFaction === 0) {
      agg.coalitionWins += 1;
      agg.decidedSides += 1;
    } else if (winningFaction === 1) {
      agg.breachWins += 1;
      agg.decidedSides += 1;
    }

    const rounds = Math.max(0, (r.scoreTeam0 ?? 0) + (r.scoreTeam1 ?? 0));
    agg.totalRounds += rounds;

    const dur = (r.endedAt ?? 0) - (r.startedAt ?? 0);
    if (dur > 30 && dur < 7200) {
      agg.totalDurationSec += dur;
      agg.durationSamples += 1;
    }

    mapAgg.set(r.mapId, agg);
  }

  const totalMapMatches = mapRows.length;
  const sortedMapWeeks = Array.from(mapWeekTotals.keys()).sort();
  const latestMapWeek = sortedMapWeeks[sortedMapWeeks.length - 1] ?? null;
  const prevMapWeek = sortedMapWeeks.length >= 2 ? sortedMapWeeks[sortedMapWeeks.length - 2] : null;

  const mapMeta: MetaMapEntry[] = Array.from(mapAgg.entries())
    .map(([mapId, a]) => {
      const pickRatePct = totalMapMatches > 0 ? Number(((a.matches / totalMapMatches) * 100).toFixed(1)) : 0;
      const coalitionWinRatePct =
        a.decidedSides > 0 ? Number(((a.coalitionWins / a.decidedSides) * 100).toFixed(1)) : 50;
      const breachWinRatePct =
        a.decidedSides > 0 ? Number((100 - coalitionWinRatePct).toFixed(1)) : 50;

      const latestTotal = latestMapWeek ? (mapWeekTotals.get(latestMapWeek) ?? 0) : 0;
      const prevTotal = prevMapWeek ? (mapWeekTotals.get(prevMapWeek) ?? 0) : 0;
      const latestRate =
        latestMapWeek && latestTotal > 0 ? ((a.byWeek.get(latestMapWeek) ?? 0) / latestTotal) * 100 : pickRatePct;
      const prevRate =
        prevMapWeek && prevTotal > 0 ? ((a.byWeek.get(prevMapWeek) ?? 0) / prevTotal) * 100 : latestRate;
      const pickRateDeltaPct = Number((latestRate - prevRate).toFixed(1));

      const weeklyPickRates = sortedMapWeeks.slice(-8).map((week) => {
        const wkTotal = mapWeekTotals.get(week) ?? 0;
        const wkCount = a.byWeek.get(week) ?? 0;
        return {
          week,
          matches: wkCount,
          pickRatePct: wkTotal > 0 ? Number(((wkCount / wkTotal) * 100).toFixed(1)) : 0,
        };
      });

      return {
        mapId,
        mapName: MAPS_BY_ID[mapId] ?? `Map #${mapId}`,
        matches: a.matches,
        pickRatePct,
        pickRateDeltaPct,
        coalitionWinRatePct,
        breachWinRatePct,
        avgRounds: a.matches > 0 ? Number((a.totalRounds / a.matches).toFixed(1)) : 0,
        avgDurationSec:
          a.durationSamples > 0 ? Math.round(a.totalDurationSec / a.durationSamples) : 0,
        weeklyPickRates,
      };
    })
    .sort((a, b) => b.matches - a.matches);

  // 3. 8-week Weapon Meta from weapon_snapshots (deduplicated to latest snapshot per user per week)
  let wsRows = await db
    .select({
      copsUserId: weaponSnapshots.copsUserId,
      snapshotDate: weaponSnapshots.snapshotDate,
      weaponsJson: weaponSnapshots.weaponsJson,
      id: weaponSnapshots.id,
    })
    .from(weaponSnapshots)
    .where(and(eq(weaponSnapshots.gameType, 1), gte(weaponSnapshots.snapshotDate, cutoff8wDate)))
    .orderBy(sql`${weaponSnapshots.snapshotDate} ASC, ${weaponSnapshots.id} ASC`);

  if (wsRows.length === 0) {
    wsRows = await db
      .select({
        copsUserId: weaponSnapshots.copsUserId,
        snapshotDate: weaponSnapshots.snapshotDate,
        weaponsJson: weaponSnapshots.weaponsJson,
        id: weaponSnapshots.id,
      })
      .from(weaponSnapshots)
      .where(gte(weaponSnapshots.snapshotDate, cutoff8wDate))
      .orderBy(sql`${weaponSnapshots.snapshotDate} ASC, ${weaponSnapshots.id} ASC`);
  }

  // Latest snapshot per (user, isoWeek)
  const latestPerUserWeek = new Map<string, { week: string; weaponsJson: string }>();
  for (const row of wsRows) {
    const parsedDate = new Date(`${row.snapshotDate}T00:00:00Z`);
    if (Number.isNaN(parsedDate.getTime())) continue;
    const wk = getIsoWeekKeyFromDate(parsedDate);
    weekSet.add(wk);
    latestPerUserWeek.set(`${row.copsUserId}:${wk}`, {
      week: wk,
      weaponsJson: row.weaponsJson,
    });
  }

  const weaponWeekTotals = new Map<string, number>();
  const weaponAgg = new Map<
    string,
    {
      kills: number;
      headshots: number;
      byWeek: Map<string, { kills: number; headshots: number }>;
    }
  >();

  for (const snap of latestPerUserWeek.values()) {
    try {
      const list = JSON.parse(snap.weaponsJson) as Array<{ name: string; k: number; h: number }>;
      if (!Array.isArray(list)) continue;
      for (const w of list) {
        if (!w || typeof w.name !== 'string' || !w.name.trim()) continue;
        const k = Math.max(0, Number(w.k) || 0);
        const h = Math.max(0, Number(w.h) || 0);
        if (k === 0) continue;

        weaponWeekTotals.set(snap.week, (weaponWeekTotals.get(snap.week) ?? 0) + k);

        const cur = weaponAgg.get(w.name) ?? {
          kills: 0,
          headshots: 0,
          byWeek: new Map<string, { kills: number; headshots: number }>(),
        };
        cur.kills += k;
        cur.headshots += h;
        const wCell = cur.byWeek.get(snap.week) ?? { kills: 0, headshots: 0 };
        wCell.kills += k;
        wCell.headshots += h;
        cur.byWeek.set(snap.week, wCell);
        weaponAgg.set(w.name, cur);
      }
    } catch {
      // ignore malformed JSON
    }
  }

  const sortedWeaponWeeks = Array.from(weaponWeekTotals.keys()).sort();
  const latestWeaponWeek = sortedWeaponWeeks[sortedWeaponWeeks.length - 1] ?? null;
  const prevWeaponWeek =
    sortedWeaponWeeks.length >= 2 ? sortedWeaponWeeks[sortedWeaponWeeks.length - 2] : null;
  const grandTotalWeaponKills = Array.from(weaponAgg.values()).reduce((s, x) => s + x.kills, 0);

  const weaponMeta: MetaWeaponEntry[] = Array.from(weaponAgg.entries())
    .map(([name, a]) => {
      const killSharePct =
        grandTotalWeaponKills > 0 ? Number(((a.kills / grandTotalWeaponKills) * 100).toFixed(1)) : 0;
      const avgHsPct = a.kills > 0 ? Number(Math.min(100, (a.headshots / a.kills) * 100).toFixed(1)) : 0;

      const latestTotal = latestWeaponWeek ? (weaponWeekTotals.get(latestWeaponWeek) ?? 0) : 0;
      const prevTotal = prevWeaponWeek ? (weaponWeekTotals.get(prevWeaponWeek) ?? 0) : 0;
      const latestShare =
        latestWeaponWeek && latestTotal > 0
          ? ((a.byWeek.get(latestWeaponWeek)?.kills ?? 0) / latestTotal) * 100
          : killSharePct;
      const prevShare =
        prevWeaponWeek && prevTotal > 0
          ? ((a.byWeek.get(prevWeaponWeek)?.kills ?? 0) / prevTotal) * 100
          : latestShare;

      const weeklyShares = sortedWeaponWeeks.slice(-8).map((week) => {
        const wkTotal = weaponWeekTotals.get(week) ?? 0;
        const cell = a.byWeek.get(week);
        const k = cell?.kills ?? 0;
        const h = cell?.headshots ?? 0;
        return {
          week,
          killSharePct: wkTotal > 0 ? Number(((k / wkTotal) * 100).toFixed(1)) : 0,
          hsPct: k > 0 ? Number(Math.min(100, (h / k) * 100).toFixed(1)) : 0,
        };
      });

      return {
        name,
        kills: a.kills,
        headshots: a.headshots,
        killSharePct,
        killShareDeltaPct: Number((latestShare - prevShare).toFixed(1)),
        avgHsPct,
        weeklyShares,
      };
    })
    .sort((a, b) => b.kills - a.kills)
    .slice(0, 24);

  const response: MetaOverviewResponse = {
    generatedAt: new Date().toISOString(),
    cacheTtlHours: 6,
    sampleWindows: {
      heatmapDays: 30,
      metaWeeks: 8,
      heatmapMatches: heatmapRows.length,
      mapMetaMatches: mapRows.length,
      mapMetaGameScope,
      weaponSnapshotCount: latestPerUserWeek.size,
    },
    servers: passiveServers,
    heatmaps,
    mapMeta,
    weaponMeta,
    weeks: Array.from(weekSet).sort().slice(-8),
  };

  setCached(META_CACHE_KEY, response, META_CACHE_TTL_MS);
  return response;
}
