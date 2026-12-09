import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  ArrowUpDown,
  Clock,
  Crosshair,
  Flame,
  Map as MapIcon,
  RefreshCw,
  Search,
  Server,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { fetchMetaOverview, type MetaOverviewData } from '../lib/hubApi';
import { NavLink, useLocation } from 'react-router-dom';
import { convertUtcHourToZone } from '../lib/localHours';
import { PebbleCard } from './ui/PebbleCard';
import { formatNumber } from '../lib/constants';

function formatHourLabel(hour: number): string {
  const h = ((hour % 24) + 24) % 24;
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}${suffix}`;
}

function formatDuration(sec: number): string {
  if (!sec || sec <= 0) return '—';
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}m ${String(s).padStart(2, '0')}s`;
}

function pluralize(count: number, singular: string, plural = `${singular}s`): string {
  return count === 1 ? singular : plural;
}

function formatWeaponName(name: string): string {
  return name.replace(/([a-z])([A-Z])/g, '$1 $2');
}

function heatCellClass(intensity: number): string {
  if (intensity >= 80) return 'bg-amber-500 text-slate-950 font-semibold';
  if (intensity >= 55) return 'bg-amber-500/70 text-slate-950 font-medium';
  if (intensity >= 30) return 'bg-amber-500/35 text-amber-100';
  if (intensity > 0) return 'bg-amber-500/15 text-slate-300';
  return 'bg-[#0E131B] text-slate-600';
}

export const MetaView: React.FC = () => {
  const { pathname } = useLocation();
  const isWeaponsOnly = pathname === '/meta/weapons';
  const isMapsOnly = pathname === '/meta/maps';
  const showOverview = !isWeaponsOnly && !isMapsOnly;
  void showOverview;
  const [data, setData] = useState<MetaOverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedRegion, setSelectedRegion] = useState<string>('all');
  const [useLocalTime, setUseLocalTime] = useState(true);
  const [selectedHour, setSelectedHour] = useState<number | null>(null);

  const [mapSearch, setMapSearch] = useState('');
  const [mapSortKey, setMapSortKey] = useState<
    'mapName' | 'pickRatePct' | 'pickRateDeltaPct' | 'coalitionWinRatePct' | 'avgRounds' | 'avgDurationSec'
  >('pickRatePct');
  const [mapSortDir, setMapSortDir] = useState<'asc' | 'desc'>('desc');

  const [weaponSearch, setWeaponSearch] = useState('');
  const [weaponSortKey, setWeaponSortKey] = useState<
    'name' | 'killSharePct' | 'killShareDeltaPct' | 'avgHsPct' | 'kills'
  >('killSharePct');
  const [weaponSortDir, setWeaponSortDir] = useState<'asc' | 'desc'>('desc');

  const tzOffsetMinutes = useMemo(() => new Date().getTimezoneOffset(), []);
  const tzName = useMemo(() => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Local';
    } catch {
      return 'Local';
    }
  }, []);

  const load = async (force = false) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchMetaOverview(force);
      setData(res);
      if (
        res.heatmaps.length > 0 &&
        !res.heatmaps.some((h) => h.regionKey === selectedRegion)
      ) {
        setSelectedRegion(res.heatmaps[0].regionKey);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load meta analytics.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load(false);
  }, []);

  const activeHeatmap = useMemo(() => {
    if (!data) return null;
    return (
      data.heatmaps.find((h) => h.regionKey === selectedRegion) ?? data.heatmaps[0] ?? null
    );
  }, [data, selectedRegion]);

  const displayedHours = useMemo(() => {
    if (!activeHeatmap) return [];
    if (!useLocalTime) {
      return activeHeatmap.hours.map((h) => ({
        displayHour: h.hourUtc,
        hourUtc: h.hourUtc,
        matches: h.matches,
        intensity: h.intensity,
      }));
    }
    return activeHeatmap.hours.map((h) => {
      const slot = convertUtcHourToZone(h.hourUtc);
      return {
        displayHour: slot.localHour,
        hourUtc: h.hourUtc,
        matches: h.matches,
        intensity: h.intensity,
      };
    });
  }, [activeHeatmap, useLocalTime]);

  const peakWindowLabel = useMemo(() => {
    if (!activeHeatmap || activeHeatmap.peakMatches === 0) return 'Collecting match data';
    const shiftHours = useLocalTime ? Math.round(-tzOffsetMinutes / 60) : 0;
    const peakHour = ((activeHeatmap.peakHourUtc + shiftHours) % 24 + 24) % 24;
    const endHour = (peakHour + 2) % 24;
    return `${formatHourLabel(peakHour)} – ${formatHourLabel(endHour)} (${useLocalTime ? tzName : 'UTC'})`;
  }, [activeHeatmap, useLocalTime, tzOffsetMinutes, tzName]);

  const selectedCell = useMemo(() => {
    if (selectedHour === null) return null;
    return displayedHours.find((c) => c.displayHour === selectedHour) ?? null;
  }, [displayedHours, selectedHour]);

  const toggleMapSort = (
    key:
      | 'mapName'
      | 'pickRatePct'
      | 'pickRateDeltaPct'
      | 'coalitionWinRatePct'
      | 'avgRounds'
      | 'avgDurationSec'
  ) => {
    if (mapSortKey === key) {
      setMapSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setMapSortKey(key);
      setMapSortDir(key === 'mapName' ? 'asc' : 'desc');
    }
  };

  const toggleWeaponSort = (
    key: 'name' | 'killSharePct' | 'killShareDeltaPct' | 'avgHsPct' | 'kills'
  ) => {
    if (weaponSortKey === key) {
      setWeaponSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setWeaponSortKey(key);
      setWeaponSortDir(key === 'name' ? 'asc' : 'desc');
    }
  };

  const filteredMaps = useMemo(() => {
    const maps = data?.mapMeta ?? [];
    const q = mapSearch.trim().toLowerCase();
    const filtered = q ? maps.filter((m) => m.mapName.toLowerCase().includes(q)) : maps;
    return [...filtered].sort((a, b) => {
      const diff =
        mapSortKey === 'mapName'
          ? a.mapName.localeCompare(b.mapName)
          : a[mapSortKey] - b[mapSortKey];
      return mapSortDir === 'desc' ? -diff : diff;
    });
  }, [data?.mapMeta, mapSearch, mapSortKey, mapSortDir]);

  const filteredWeapons = useMemo(() => {
    const weapons = data?.weaponMeta ?? [];
    const q = weaponSearch.trim().toLowerCase();
    const filtered = q ? weapons.filter((w) => w.name.toLowerCase().includes(q)) : weapons;
    return [...filtered].sort((a, b) => {
      const diff =
        weaponSortKey === 'name'
          ? a.name.localeCompare(b.name)
          : a[weaponSortKey] - b[weaponSortKey];
      return weaponSortDir === 'desc' ? -diff : diff;
    });
  }, [data?.weaponMeta, weaponSearch, weaponSortKey, weaponSortDir]);

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#262E3D] pb-5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-amber-400">
            Ranked Telemetry & Meta
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-100 mt-1">
            Queue Heatmap & Meta Trends
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            30-day ranked queue activity by region, 8-week map side balance, and weapon meta shifts powered by archived matches.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Link
            to="/leaderboards/global"
            className="px-3 py-2 text-xs font-semibold text-slate-300 bg-[#121720] border border-[#262E3D] rounded-lg hover:border-slate-500 transition whitespace-nowrap"
          >
            Leaderboards
          </Link>
          <button
            type="button"
            onClick={() => load(true)}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-200 bg-[#121720] border border-[#262E3D] rounded-lg hover:border-amber-500/50 transition disabled:opacity-50 whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* Sub-route Navigation Tabs */}
      <PebbleCard className="p-2">
        <nav aria-label="Meta sections" className="flex items-center gap-1.5 overflow-x-auto">
          <NavLink
            to="/meta"
            end
            state={{ keepScroll: true }}
            className={({ isActive }) =>
              `rounded-full px-3.5 py-1.5 text-[12px] font-medium transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-accent ${
                isActive ? 'bg-accent-btn text-accent-ink' : 'text-ink-2 hover:bg-inset hover:text-ink'
              }`
            }
          >
            Overview &amp; Heatmap
          </NavLink>
          <NavLink
            to="/meta/weapons"
            state={{ keepScroll: true }}
            className={({ isActive }) =>
              `rounded-full px-3.5 py-1.5 text-[12px] font-medium transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-accent ${
                isActive ? 'bg-accent-btn text-accent-ink' : 'text-ink-2 hover:bg-inset hover:text-ink'
              }`
            }
          >
            Weapons
          </NavLink>
          <NavLink
            to="/meta/maps"
            state={{ keepScroll: true }}
            className={({ isActive }) =>
              `rounded-full px-3.5 py-1.5 text-[12px] font-medium transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-accent ${
                isActive ? 'bg-accent-btn text-accent-ink' : 'text-ink-2 hover:bg-inset hover:text-ink'
              }`
            }
          >
            Maps
          </NavLink>
        </nav>
      </PebbleCard>

      {error && (
        <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/30 text-sm text-red-300">
          {error}
        </div>
      )}

      {loading && !data ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-32 rounded-xl bg-[#121720] border border-[#262E3D] animate-pulse" />
          ))}
        </div>
      ) : data ? (
        <>
          {/* KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 rounded-xl bg-[#121720] border border-[#262E3D]">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Peak Queue Window</span>
                <Clock className="w-3.5 h-3.5 text-amber-400" />
              </div>
              <div className="mt-2 text-base font-bold text-slate-100 tabular-nums truncate">
                {peakWindowLabel}
              </div>
              <p className="mt-1 text-xs text-slate-500 tabular-nums">
                {activeHeatmap
                  ? `${formatNumber(activeHeatmap.totalMatches)} ranked ${pluralize(activeHeatmap.totalMatches, 'match', 'matches')} (30d)`
                  : '—'}
              </p>
            </div>

            <div className="p-4 rounded-xl bg-[#121720] border border-[#262E3D]">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Most Played Map</span>
                <MapIcon className="w-3.5 h-3.5 text-amber-400" />
              </div>
              <div className="mt-2 text-lg font-bold text-slate-100 truncate">
                {data.mapMeta[0]?.mapName ?? 'No map data yet'}
              </div>
              <p className="mt-1 text-xs text-slate-500 tabular-nums">
                {data.mapMeta[0]
                  ? `${data.mapMeta[0].pickRatePct}% pick rate · ${formatNumber(data.mapMeta[0].matches)} ${pluralize(data.mapMeta[0].matches, 'match', 'matches')}`
                  : 'Sync ranked matches to populate'}
              </p>
            </div>

            <div className="p-4 rounded-xl bg-[#121720] border border-[#262E3D]">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Top Meta Weapon</span>
                <Crosshair className="w-3.5 h-3.5 text-amber-400" />
              </div>
              <div className="mt-2 text-lg font-bold text-slate-100 truncate">
                {data.weaponMeta[0]?.name ?? 'No weapon data yet'}
              </div>
              <p className="mt-1 text-xs text-slate-500 tabular-nums">
                {data.weaponMeta[0]
                  ? `${data.weaponMeta[0].killSharePct}% kill share · ${data.weaponMeta[0].avgHsPct}% HS`
                  : 'Weapon snapshots appear after sync'}
              </p>
            </div>

            <div className="p-4 rounded-xl bg-[#121720] border border-[#262E3D]">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Archive Sample</span>
                <Activity className="w-3.5 h-3.5 text-amber-400" />
              </div>
              <div className="mt-2 text-lg font-bold text-slate-100 tabular-nums">
                {formatNumber(data.sampleWindows.mapMetaMatches)} {pluralize(data.sampleWindows.mapMetaMatches, 'match', 'matches')}
              </div>
              <p className="mt-1 text-xs text-slate-500 tabular-nums">
                {data.sampleWindows.metaWeeks}-week window · {data.sampleWindows.weaponSnapshotCount} weapon {pluralize(data.sampleWindows.weaponSnapshotCount, 'snap')}
              </p>
            </div>
          </div>

          {/* 24-Hour Queue Heatmap */}
          <section className="rounded-xl bg-[#121720] border border-white/[0.08] p-5 space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-100 flex items-center gap-2">
                  <Flame className="w-4 h-4 text-amber-500" />
                  24-Hour Ranked Queue Activity Heatmap
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Match volume per hour over the last 30 days. Brighter cells indicate faster queues and peak competitive hours.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={selectedRegion}
                  onChange={(e) => setSelectedRegion(e.target.value)}
                  className="px-3 py-1.5 text-xs bg-[#0A0D12] border border-[#262E3D] rounded-lg text-slate-200 focus:outline-none focus:border-amber-500"
                >
                  {data.heatmaps.map((h) => (
                    <option key={h.regionKey} value={h.regionKey}>
                      {h.label} ({formatNumber(h.totalMatches)})
                    </option>
                  ))}
                </select>
                <div className="inline-flex rounded-lg bg-[#0A0D12] border border-[#262E3D] p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setUseLocalTime(true)}
                    className={`px-2.5 py-1 rounded-md font-medium whitespace-nowrap transition ${
                      useLocalTime
                        ? 'bg-amber-500 text-slate-950 font-semibold'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Local Time
                  </button>
                  <button
                    type="button"
                    onClick={() => setUseLocalTime(false)}
                    className={`px-2.5 py-1 rounded-md font-medium whitespace-nowrap transition ${
                      !useLocalTime
                        ? 'bg-amber-500 text-slate-950 font-semibold'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    UTC
                  </button>
                </div>
              </div>
            </div>

            {/* 24-hour Grid */}
            <div className="grid grid-cols-6 sm:grid-cols-12 gap-1.5">
              {displayedHours.map((cell) => {
                const isSelected = selectedHour === cell.displayHour;
                return (
                  <button
                    key={cell.displayHour}
                    type="button"
                    onClick={() =>
                      setSelectedHour((prev) =>
                        prev === cell.displayHour ? null : cell.displayHour
                      )
                    }
                    title={`${formatHourLabel(cell.displayHour)} (${useLocalTime ? tzName : 'UTC'}): ${cell.matches} matches (${cell.intensity}% of peak)`}
                    className={`rounded-lg p-2 border text-center transition cursor-pointer ${
                      isSelected
                        ? 'border-amber-400 ring-2 ring-amber-400/60'
                        : 'border-white/[0.08]'
                    } ${heatCellClass(cell.intensity)}`}
                  >
                    <div className="text-[11px] font-mono opacity-85">
                      {String(cell.displayHour).padStart(2, '0')}h
                    </div>
                    <div className="text-sm tabular-nums mt-0.5">{cell.matches}</div>
                  </button>
                );
              })}
            </div>

            {selectedCell && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/30 bg-[#0A0D12] px-3.5 py-2 text-xs">
                <div className="flex items-center gap-2 text-slate-200">
                  <Clock className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                  <span className="font-semibold text-white">
                    {formatHourLabel(selectedCell.displayHour)} ({useLocalTime ? tzName : 'UTC'})
                  </span>
                  <span className="text-slate-400">·</span>
                  <span className="font-mono font-semibold text-amber-400 tabular-nums">
                    {formatNumber(selectedCell.matches)} {pluralize(selectedCell.matches, 'match', 'matches')}
                  </span>
                  <span className="text-slate-500 tabular-nums">
                    ({selectedCell.intensity}% of peak)
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedHour(null)}
                  className="text-[11px] text-slate-400 hover:text-white cursor-pointer"
                >
                  Clear
                </button>
              </div>
            )}

            {/* Cached Server Strip (if available passively) */}
            {data.servers.length > 0 && (
              <div className="pt-3 border-t border-[#262E3D] flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-400">
                <span className="inline-flex items-center gap-1.5 font-semibold text-slate-300">
                  <Server className="w-3.5 h-3.5 text-amber-400" />
                  Cached Regional Servers:
                </span>
                {data.servers.slice(0, 8).map((srv) => (
                  <span key={srv.id} className="text-slate-300">
                    {srv.name}
                    {srv.status ? (
                      <span className="text-slate-500"> · {srv.status}</span>
                    ) : null}
                  </span>
                ))}
              </div>
            )}
          </section>

          {/* 8-Week Map Meta & Weapon Meta */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
            {/* Map Meta Table */}
            <section className="xl:col-span-7 rounded-xl bg-[#121720] border border-white/[0.08] overflow-hidden">
              <div className="px-5 py-4 border-b border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-lg font-bold text-slate-100">
                    8-Week Map Meta & Side Balance
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Pick rate %, Coalition vs. Breach win rate, and average match length.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
                    <input
                      type="text"
                      value={mapSearch}
                      onChange={(e) => setMapSearch(e.target.value)}
                      placeholder="Filter maps..."
                      className="w-36 sm:w-44 rounded-lg border border-white/[0.08] bg-[#0A0D12] py-1.5 pl-8 pr-2.5 text-xs text-white placeholder-slate-500 focus:border-amber-500/60 focus:outline-none"
                    />
                  </div>
                  <span className="text-xs text-slate-500 uppercase tracking-wider shrink-0">
                    {data.sampleWindows.mapMetaGameScope === 'ranked' ? 'Ranked' : 'All Modes'}
                  </span>
                </div>
              </div>

              {filteredMaps.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-400">
                  {data.mapMeta.length === 0
                    ? 'No archived matches found in the last 8 weeks yet.'
                    : `No maps match "${mapSearch}".`}
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-[#0E131B] text-[11px] uppercase tracking-wider text-slate-400 border-b border-white/[0.08]">
                      <tr>
                        <th className="px-4 py-3 font-semibold">
                          <button
                            type="button"
                            onClick={() => toggleMapSort('mapName')}
                            className="inline-flex items-center gap-1 hover:text-white cursor-pointer"
                          >
                            Map <ArrowUpDown className="h-3 w-3" />
                          </button>
                        </th>
                        <th className="px-3 py-3 font-semibold text-right">
                          <button
                            type="button"
                            onClick={() => toggleMapSort('pickRatePct')}
                            className="inline-flex items-center gap-1 hover:text-white cursor-pointer"
                          >
                            Pick % <ArrowUpDown className="h-3 w-3" />
                          </button>
                        </th>
                        <th className="px-3 py-3 font-semibold text-right">
                          <button
                            type="button"
                            onClick={() => toggleMapSort('pickRateDeltaPct')}
                            className="inline-flex items-center gap-1 hover:text-white cursor-pointer"
                          >
                            WoW <ArrowUpDown className="h-3 w-3" />
                          </button>
                        </th>
                        <th className="px-4 py-3 font-semibold">
                          <button
                            type="button"
                            onClick={() => toggleMapSort('coalitionWinRatePct')}
                            className="inline-flex items-center gap-1 hover:text-white cursor-pointer"
                          >
                            Coalition vs. Breach <ArrowUpDown className="h-3 w-3" />
                          </button>
                        </th>
                        <th className="px-3 py-3 font-semibold text-right">
                          <button
                            type="button"
                            onClick={() => toggleMapSort('avgRounds')}
                            className="inline-flex items-center gap-1 hover:text-white cursor-pointer"
                          >
                            Avg Rds <ArrowUpDown className="h-3 w-3" />
                          </button>
                        </th>
                        <th className="px-4 py-3 font-semibold text-right">
                          <button
                            type="button"
                            onClick={() => toggleMapSort('avgDurationSec')}
                            className="inline-flex items-center gap-1 hover:text-white cursor-pointer"
                          >
                            Avg Time <ArrowUpDown className="h-3 w-3" />
                          </button>
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.05]">
                      {filteredMaps.map((m) => (
                        <tr key={m.mapId} className="hover:bg-[#161D29] transition">
                          <td className="px-4 py-3">
                            <div className="font-semibold text-slate-100">{m.mapName}</div>
                            <div className="text-xs text-slate-500 tabular-nums">
                              {formatNumber(m.matches)} {pluralize(m.matches, 'match', 'matches')}
                            </div>
                          </td>
                          <td className="px-3 py-3 text-right font-semibold text-slate-200 tabular-nums">
                            {m.pickRatePct}%
                          </td>
                          <td className="px-3 py-3 text-right tabular-nums text-xs">
                            <span
                              className={`inline-flex items-center gap-0.5 font-semibold ${
                                m.pickRateDeltaPct > 0
                                  ? 'text-emerald-400'
                                  : m.pickRateDeltaPct < 0
                                    ? 'text-red-400'
                                    : 'text-slate-500'
                              }`}
                            >
                              {m.pickRateDeltaPct > 0 ? (
                                <TrendingUp className="w-3 h-3" />
                              ) : m.pickRateDeltaPct < 0 ? (
                                <TrendingDown className="w-3 h-3" />
                              ) : null}
                              {m.pickRateDeltaPct > 0 ? `+${m.pickRateDeltaPct}%` : `${m.pickRateDeltaPct}%`}
                            </span>
                          </td>
                          <td className="px-4 py-3 min-w-[170px]">
                            <div className="flex items-center justify-between text-[11px] tabular-nums mb-1">
                              <span className="text-sky-400 font-medium">
                                CT {m.coalitionWinRatePct}%
                              </span>
                              <span className="text-red-400 font-medium">
                                T {m.breachWinRatePct}%
                              </span>
                            </div>
                            <div className="h-2 rounded-full bg-[#0A0D12] overflow-hidden flex">
                              <div
                                className="bg-sky-500 h-full"
                                style={{ width: `${m.coalitionWinRatePct}%` }}
                              />
                              <div
                                className="bg-red-500 h-full"
                                style={{ width: `${m.breachWinRatePct}%` }}
                              />
                            </div>
                          </td>
                          <td className="px-3 py-3 text-right text-slate-300 tabular-nums">
                            {m.avgRounds}
                          </td>
                          <td className="px-4 py-3 text-right text-slate-400 tabular-nums">
                            {formatDuration(m.avgDurationSec)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* Weapon Meta Trend List */}
            <section className="xl:col-span-5 rounded-xl bg-[#121720] border border-white/[0.08] overflow-hidden">
              <div className="px-5 py-4 border-b border-white/[0.08] space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="font-display text-lg font-bold text-slate-100">
                      8-Week Weapon Meta
                    </h2>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Ranked kill share %, average headshot accuracy, and weekly shift.
                    </p>
                  </div>
                  <span className="text-xs text-slate-500 tabular-nums shrink-0">
                    {filteredWeapons.length} / {data.weaponMeta.length}
                  </span>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="relative flex-1 min-w-[140px]">
                    <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
                    <input
                      type="text"
                      value={weaponSearch}
                      onChange={(e) => setWeaponSearch(e.target.value)}
                      placeholder="Filter weapons..."
                      className="w-full rounded-lg border border-white/[0.08] bg-[#0A0D12] py-1.5 pl-8 pr-2.5 text-xs text-white placeholder-slate-500 focus:border-amber-500/60 focus:outline-none"
                    />
                  </div>
                  <div className="flex items-center gap-1 text-[11px]">
                    {(
                      [
                        ['killSharePct', 'Share'],
                        ['avgHsPct', 'HS%'],
                        ['kills', 'Kills'],
                        ['name', 'Name'],
                      ] as const
                    ).map(([key, label]) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => toggleWeaponSort(key)}
                        className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium transition cursor-pointer ${
                          weaponSortKey === key
                            ? 'bg-amber-500 text-[#0A0D12] font-semibold'
                            : 'bg-[#0A0D12] text-slate-400 hover:text-white border border-white/[0.08]'
                        }`}
                      >
                        {label}
                        <ArrowUpDown className="h-2.5 w-2.5" />
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {filteredWeapons.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-400">
                  {data.weaponMeta.length === 0
                    ? 'No weapon snapshots recorded in the last 8 weeks yet.'
                    : `No weapons match "${weaponSearch}".`}
                </div>
              ) : (
                <div className="divide-y divide-white/[0.05] max-h-[540px] overflow-y-auto">
                  {filteredWeapons.map((w, idx) => (
                    <div
                      key={w.name}
                      className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-[#161D29] transition"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-mono text-slate-500 w-5 tabular-nums">
                            #{idx + 1}
                          </span>
                          <span className="font-semibold text-slate-100 truncate">
                            {formatWeaponName(w.name)}
                          </span>
                        </div>
                        <div className="mt-1.5 h-1.5 rounded-full bg-[#0A0D12] overflow-hidden max-w-[200px]">
                          <div
                            className="h-full bg-amber-500 rounded-full"
                            style={{
                              width: `${Math.min(
                                100,
                                (w.killSharePct / Math.max(1, data.weaponMeta[0].killSharePct)) * 100
                              )}%`,
                            }}
                          />
                        </div>
                      </div>
                      <div className="text-right shrink-0 tabular-nums">
                        <div className="text-sm font-bold text-slate-100">
                          {w.killSharePct}%
                          <span
                            className={`ml-1.5 text-xs font-semibold ${
                              w.killShareDeltaPct > 0
                                ? 'text-emerald-400'
                                : w.killShareDeltaPct < 0
                                  ? 'text-red-400'
                                  : 'text-slate-500'
                            }`}
                          >
                            {w.killShareDeltaPct > 0
                              ? `+${w.killShareDeltaPct}%`
                              : `${w.killShareDeltaPct}%`}
                          </span>
                        </div>
                        <div className="text-xs text-slate-400">
                          {w.avgHsPct}% HS · {formatNumber(w.kills)} kills
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </>
      ) : null}
    </div>
  );
};
