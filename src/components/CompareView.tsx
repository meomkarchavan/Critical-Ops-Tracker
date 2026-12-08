import { ArrowLeftRight, GitCompare, Search } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  computeHeadshotPct,
  computeKd,
  computeKda,
  computeWinRate,
  formatDecimal,
  formatNumber,
  getRankAccentClass,
  getRankLabel,
} from '../lib/constants';
import {
  fetchWeaponStats,
  getHumanErrorMessage,
  lookupSinglePlayer,
} from '../lib/copsApi';
import type { MatchStats, Profile, RecentPlayer, WeaponStats } from '../lib/types';
import { ApiBanner } from './ApiBanner';
import { RankEmblem } from './RankEmblem';

interface CompareSlotData {
  profile: Profile;
  weapons: WeaponStats[];
}

interface CompareViewProps {
  recentPlayers: RecentPlayer[];
  onSelectPlayerId: (userId: number) => void;
}

function getAllSeasonModeStats(profile: Profile, mode: 'ranked' | 'casual' | 'custom'): MatchStats {
  const seasons = profile.stats?.seasonal_stats ?? [];
  return seasons.reduce(
    (acc, s) => ({
      k: acc.k + (s[mode]?.k ?? 0),
      d: acc.d + (s[mode]?.d ?? 0),
      a: acc.a + (s[mode]?.a ?? 0),
      w: acc.w + (s[mode]?.w ?? 0),
      l: acc.l + (s[mode]?.l ?? 0),
    }),
    { k: 0, d: 0, a: 0, w: 0, l: 0 }
  );
}

function computeOverallHs(weapons: WeaponStats[]): number {
  const kills = weapons.reduce((s, w) => s + w.k, 0);
  const hs = weapons.reduce((s, w) => s + w.h, 0);
  return computeHeadshotPct(hs, kills);
}

export function CompareView({
  recentPlayers,
  onSelectPlayerId,
}: CompareViewProps) {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialA = searchParams.get('a') ?? '';
  const initialB = searchParams.get('b') ?? '';

  const [leftInput, setLeftInput] = useState(initialA);
  const [rightInput, setRightInput] = useState(initialB);
  const [leftData, setLeftData] = useState<CompareSlotData | null>(null);
  const [rightData, setRightData] = useState<CompareSlotData | null>(null);
  const [loadingSide, setLoadingSide] = useState<'left' | 'right' | null>(null);
  const [error, setError] = useState<{ title: string; message: string; code: string } | null>(null);
  const initializedRef = useRef<string>('');

  const syncQueryParams = useCallback(
    (aId: number | null | undefined, bId: number | null | undefined) => {
      const next = new URLSearchParams();
      if (aId) next.set('a', String(aId));
      if (bId) next.set('b', String(bId));
      setSearchParams(next, { replace: true });
    },
    [setSearchParams]
  );

  const loadSlot = useCallback(
    async (side: 'left' | 'right', query: string, updateUrl = true) => {
      const trimmed = query.trim();
      if (!trimmed) return;
      setLoadingSide(side);
      setError(null);
      try {
        const profile = await lookupSinglePlayer(trimmed);
        let weapons: WeaponStats[] = [];
        try {
          weapons = await fetchWeaponStats(profile.basic_info.user_id, 1);
        } catch {
          weapons = [];
        }
        if (side === 'left') {
          setLeftData({ profile, weapons });
          setLeftInput(profile.basic_info.name);
          if (updateUrl) {
            syncQueryParams(profile.basic_info.user_id, rightData?.profile.basic_info.user_id);
          }
        } else {
          setRightData({ profile, weapons });
          setRightInput(profile.basic_info.name);
          if (updateUrl) {
            syncQueryParams(leftData?.profile.basic_info.user_id, profile.basic_info.user_id);
          }
        }
      } catch (err) {
        setError(getHumanErrorMessage(err));
      } finally {
        setLoadingSide(null);
      }
    },
    [leftData?.profile.basic_info.user_id, rightData?.profile.basic_info.user_id, syncQueryParams]
  );

  useEffect(() => {
    const key = `${initialA}|${initialB}`;
    if (initializedRef.current === key) return;
    initializedRef.current = key;
    if (initialA) {
      setLeftInput(initialA);
      loadSlot('left', initialA, false);
    }
    if (initialB) {
      setRightInput(initialB);
      loadSlot('right', initialB, false);
    }
  }, [initialA, initialB, loadSlot]);

  const handleLeftSubmit = (e: FormEvent) => {
    e.preventDefault();
    loadSlot('left', leftInput);
  };

  const handleRightSubmit = (e: FormEvent) => {
    e.preventDefault();
    loadSlot('right', rightInput);
  };

  const handleSwap = () => {
    const prevLeft = leftData;
    const prevRight = rightData;
    const prevLeftIn = leftInput;
    const prevRightIn = rightInput;
    setLeftData(prevRight);
    setRightData(prevLeft);
    setLeftInput(prevRightIn);
    setRightInput(prevLeftIn);
    syncQueryParams(prevRight?.profile.basic_info.user_id, prevLeft?.profile.basic_info.user_id);
  };

  const comparisonRows = useMemo(() => {
    if (!leftData || !rightData) return [];
    const lStats = getAllSeasonModeStats(leftData.profile, 'ranked');
    const rStats = getAllSeasonModeStats(rightData.profile, 'ranked');

    const lKd = computeKd(lStats.k, lStats.d);
    const rKd = computeKd(rStats.k, rStats.d);
    const lKda = computeKda(lStats.k, lStats.a, lStats.d);
    const rKda = computeKda(rStats.k, rStats.a, rStats.d);
    const lWr = computeWinRate(leftData.profile.stats.ranked.wins, leftData.profile.stats.ranked.losses);
    const rWr = computeWinRate(rightData.profile.stats.ranked.wins, rightData.profile.stats.ranked.losses);
    const lHs = computeOverallHs(leftData.weapons);
    const rHs = computeOverallHs(rightData.weapons);

    return [
      {
        label: 'Season Ranked MMR',
        leftVal: leftData.profile.stats.ranked.mmr,
        rightVal: rightData.profile.stats.ranked.mmr,
        format: (v: number) => formatNumber(v),
      },
      {
        label: 'Career Ranked K/D',
        leftVal: lKd,
        rightVal: rKd,
        format: (v: number) => formatDecimal(v, 2),
      },
      {
        label: 'Career Ranked KDA',
        leftVal: lKda,
        rightVal: rKda,
        format: (v: number) => formatDecimal(v, 2),
      },
      {
        label: 'Season Win Rate',
        leftVal: lWr,
        rightVal: rWr,
        format: (v: number) => `${formatDecimal(v, 1)}%`,
      },
      {
        label: 'Ranked Weapon Headshot %',
        leftVal: lHs,
        rightVal: rHs,
        format: (v: number) => `${formatDecimal(v, 1)}%`,
      },
      {
        label: 'Career Ranked Kills',
        leftVal: lStats.k,
        rightVal: rStats.k,
        format: (v: number) => formatNumber(v),
      },
      {
        label: 'Season Ranked Wins',
        leftVal: leftData.profile.stats.ranked.wins,
        rightVal: rightData.profile.stats.ranked.wins,
        format: (v: number) => formatNumber(v),
      },
      {
        label: 'Player Level',
        leftVal: leftData.profile.basic_info.player_level.level,
        rightVal: rightData.profile.basic_info.player_level.level,
        format: (v: number) => formatNumber(v),
      },
    ];
  }, [leftData, rightData]);

  const sharedWeapons = useMemo(() => {
    if (!leftData || !rightData) return [];
    const map = new Map<
      string,
      { name: string; left?: WeaponStats; right?: WeaponStats; totalKills: number }
    >();

    for (const w of leftData.weapons) {
      map.set(w.name, { name: w.name, left: w, totalKills: w.k });
    }
    for (const w of rightData.weapons) {
      const existing = map.get(w.name);
      if (existing) {
        existing.right = w;
        existing.totalKills += w.k;
      } else {
        map.set(w.name, { name: w.name, right: w, totalKills: w.k });
      }
    }

    return Array.from(map.values())
      .sort((a, b) => b.totalKills - a.totalKills)
      .slice(0, 12);
  }, [leftData, rightData]);

  return (
    <div className="space-y-8 pb-16">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-white sm:text-4xl">
            Head-to-Head Player Comparison
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Compare seasonal MMR, career K/D ratios, win rates, and ranked weapon headshot accuracy
            between any two Critical Ops accounts.
          </p>
        </div>

        {(leftData || rightData) && (
          <button
            type="button"
            onClick={handleSwap}
            className="inline-flex items-center gap-2 self-start rounded-md border border-white/10 bg-[#121720] px-3.5 py-2 text-xs font-medium text-slate-200 transition-colors hover:bg-white/[0.06] sm:self-auto cursor-pointer"
          >
            <ArrowLeftRight className="h-3.5 w-3.5" />
            Swap Sides
          </button>
        )}
      </div>

      {error && (
        <ApiBanner title={error.title} message={error.message} code={error.code} />
      )}

      {/* Dual Player Lookup Panels */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Player A (Coalition Steel-Blue) */}
        <div className="rounded-lg border border-white/[0.08] bg-[#121720] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-sky-400">Player A</span>
            {leftData && (
              <button
                type="button"
                onClick={() => onSelectPlayerId(leftData.profile.basic_info.user_id)}
                className="text-xs text-slate-400 hover:text-amber-400 cursor-pointer"
              >
                Open full profile
              </button>
            )}
          </div>
          <form onSubmit={handleLeftSubmit} className="flex gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                value={leftInput}
                onChange={(e) => setLeftInput(e.target.value)}
                placeholder="IGN or User ID..."
                className="h-10 w-full rounded-md border border-white/10 bg-[#0A0D12] pl-9 pr-3 text-sm text-white placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={loadingSide === 'left' || !leftInput.trim()}
              className="h-10 rounded-md bg-sky-500 px-4 text-xs font-semibold text-[#0A0D12] transition-colors hover:bg-sky-400 disabled:opacity-50 whitespace-nowrap cursor-pointer"
            >
              {loadingSide === 'left' ? 'Loading...' : 'Load'}
            </button>
          </form>

          {leftData && (
            <div className="flex items-center justify-between gap-3 border-t border-white/[0.06] pt-3">
              <div className="flex items-center gap-3">
                <RankEmblem
                  rank={leftData.profile.stats.ranked.rank}
                  placementMatchesLeft={leftData.profile.stats.ranked.placement_matches_left}
                  globalPosition={leftData.profile.stats.ranked.global_position}
                  size={44}
                />
                <div>
                  <p className="font-display text-2xl font-bold text-white">
                    {leftData.profile.clan?.basic_info?.tag && (
                      <span className="mr-1.5 font-mono text-sm text-slate-400">
                        [{leftData.profile.clan.basic_info.tag}]
                      </span>
                    )}
                    {leftData.profile.basic_info.name}
                  </p>
                  <p className="text-xs text-slate-400">
                    Level {leftData.profile.basic_info.player_level.level} ·{' '}
                    <span className={getRankAccentClass(leftData.profile.stats.ranked.rank)}>
                      {getRankLabel(
                        leftData.profile.stats.ranked.rank,
                        leftData.profile.stats.ranked.placement_matches_left
                      )}
                    </span>
                  </p>
                </div>
              </div>
              <p className="font-mono text-xl font-semibold text-sky-400 tabular-nums">
                {formatNumber(leftData.profile.stats.ranked.mmr)} MMR
              </p>
            </div>
          )}
        </div>

        {/* Player B (Breach Crimson) */}
        <div className="rounded-lg border border-white/[0.08] bg-[#121720] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-red-400">Player B</span>
            {rightData && (
              <button
                type="button"
                onClick={() => onSelectPlayerId(rightData.profile.basic_info.user_id)}
                className="text-xs text-slate-400 hover:text-amber-400 cursor-pointer"
              >
                Open full profile
              </button>
            )}
          </div>
          <form onSubmit={handleRightSubmit} className="flex gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                value={rightInput}
                onChange={(e) => setRightInput(e.target.value)}
                placeholder="IGN or User ID..."
                className="h-10 w-full rounded-md border border-white/10 bg-[#0A0D12] pl-9 pr-3 text-sm text-white placeholder:text-slate-500 focus:border-red-400 focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={loadingSide === 'right' || !rightInput.trim()}
              className="h-10 rounded-md bg-red-500 px-4 text-xs font-semibold text-white transition-colors hover:bg-red-400 disabled:opacity-50 whitespace-nowrap cursor-pointer"
            >
              {loadingSide === 'right' ? 'Loading...' : 'Load'}
            </button>
          </form>

          {rightData && (
            <div className="flex items-center justify-between gap-3 border-t border-white/[0.06] pt-3">
              <div className="flex items-center gap-3">
                <RankEmblem
                  rank={rightData.profile.stats.ranked.rank}
                  placementMatchesLeft={rightData.profile.stats.ranked.placement_matches_left}
                  globalPosition={rightData.profile.stats.ranked.global_position}
                  size={44}
                />
                <div>
                  <p className="font-display text-2xl font-bold text-white">
                    {rightData.profile.clan?.basic_info?.tag && (
                      <span className="mr-1.5 font-mono text-sm text-slate-400">
                        [{rightData.profile.clan.basic_info.tag}]
                      </span>
                    )}
                    {rightData.profile.basic_info.name}
                  </p>
                  <p className="text-xs text-slate-400">
                    Level {rightData.profile.basic_info.player_level.level} ·{' '}
                    <span className={getRankAccentClass(rightData.profile.stats.ranked.rank)}>
                      {getRankLabel(
                        rightData.profile.stats.ranked.rank,
                        rightData.profile.stats.ranked.placement_matches_left
                      )}
                    </span>
                  </p>
                </div>
              </div>
              <p className="font-mono text-xl font-semibold text-red-400 tabular-nums">
                {formatNumber(rightData.profile.stats.ranked.mmr)} MMR
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Quick Fill from Recent Searches */}
      {recentPlayers.length > 0 && (!leftData || !rightData) && (
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
          <span className="text-slate-500">Quick-load recent player:</span>
          {recentPlayers.slice(0, 6).map((rp) => (
            <button
              key={rp.userId}
              type="button"
              onClick={() => loadSlot(!leftData ? 'left' : 'right', String(rp.userId))}
              className="rounded border border-white/10 bg-[#121720] px-2.5 py-1 text-slate-200 transition-colors hover:border-amber-500/40 hover:text-amber-400 cursor-pointer"
            >
              {rp.name}
            </button>
          ))}
        </div>
      )}

      {/* Empty Prompt when waiting for both players */}
      {(!leftData || !rightData) && (
        <div className="rounded-xl border border-white/[0.08] bg-[#121720] px-6 py-14 text-center">
          <GitCompare className="mx-auto h-9 w-9 text-slate-600" />
          <p className="mt-3 font-display text-2xl font-bold text-white">
            Select Two Players to Compare
          </p>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-400">
            Load both Player A and Player B above to unlock direct stat comparisons and shared
            weapon mastery breakdowns.
          </p>
        </div>
      )}

      {/* Side-by-Side Comparison Matrix */}
      {leftData && rightData && (
        <>
          <section className="rounded-xl border border-white/[0.08] bg-[#121720] p-6">
            <div className="mb-5 flex items-center justify-between border-b border-white/[0.08] pb-3">
              <span className="font-display text-xl font-bold text-sky-400">
                {leftData.profile.basic_info.name}
              </span>
              <span className="text-xs font-medium text-slate-400">Combat Metrics</span>
              <span className="font-display text-xl font-bold text-red-400">
                {rightData.profile.basic_info.name}
              </span>
            </div>

            <div className="space-y-4">
              {comparisonRows.map((row) => {
                const sum = row.leftVal + row.rightVal;
                const leftPct = sum > 0 ? (row.leftVal / sum) * 100 : 50;
                const rightPct = sum > 0 ? (row.rightVal / sum) * 100 : 50;
                const leftLeads = row.leftVal > row.rightVal;
                const rightLeads = row.rightVal > row.leftVal;

                return (
                  <div key={row.label} className="space-y-1.5">
                    <div className="grid grid-cols-3 items-baseline text-sm">
                      <span
                        className={`font-mono font-semibold tabular-nums ${
                          leftLeads ? 'text-sky-400' : 'text-slate-300'
                        }`}
                      >
                        {row.format(row.leftVal)}
                        {leftLeads && (
                          <span className="ml-2 font-sans text-[11px] font-medium text-emerald-400">
                            Higher
                          </span>
                        )}
                      </span>
                      <span className="text-center text-xs text-slate-400">{row.label}</span>
                      <span
                        className={`text-right font-mono font-semibold tabular-nums ${
                          rightLeads ? 'text-red-400' : 'text-slate-300'
                        }`}
                      >
                        {rightLeads && (
                          <span className="mr-2 font-sans text-[11px] font-medium text-emerald-400">
                            Higher
                          </span>
                        )}
                        {row.format(row.rightVal)}
                      </span>
                    </div>
                    <div className="flex h-2 w-full overflow-hidden rounded-full bg-white/[0.06]">
                      <div
                        className="h-full bg-sky-500/80 transition-all duration-300"
                        style={{ width: `${leftPct}%` }}
                      />
                      <div
                        className="h-full bg-red-500/80 transition-all duration-300"
                        style={{ width: `${rightPct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Shared Weapon Mastery Comparison */}
          {sharedWeapons.length > 0 && (
            <section className="space-y-3">
              <div>
                <h2 className="font-display text-2xl font-bold text-white">
                  Ranked Weapon Mastery Comparison
                </h2>
                <p className="text-xs text-slate-400">
                  Top 12 combined weapons across both profiles
                </p>
              </div>
              <div className="overflow-x-auto rounded-lg border border-white/[0.08] bg-[#121720]">
                <table className="w-full min-w-[620px] border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-white/[0.08] text-xs font-medium text-slate-400">
                      <th className="py-3 pl-4 pr-3">Weapon</th>
                      <th className="px-3 py-3 text-right text-sky-400">
                        {leftData.profile.basic_info.name} Kills
                      </th>
                      <th className="px-3 py-3 text-right text-sky-400">HS %</th>
                      <th className="px-3 py-3 text-right text-red-400">
                        {rightData.profile.basic_info.name} Kills
                      </th>
                      <th className="py-3 pl-3 pr-4 text-right text-red-400">HS %</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.05]">
                    {sharedWeapons.map((item) => {
                      const lK = item.left?.k ?? 0;
                      const rK = item.right?.k ?? 0;
                      const lHs = item.left ? computeHeadshotPct(item.left.h, item.left.k) : 0;
                      const rHs = item.right ? computeHeadshotPct(item.right.h, item.right.k) : 0;

                      return (
                        <tr key={item.name} className="hover:bg-white/[0.03]">
                          <td className="py-3 pl-4 pr-3 font-medium text-white">{item.name}</td>
                          <td
                            className={`px-3 py-3 text-right font-mono tabular-nums ${
                              lK > rK ? 'font-semibold text-white' : 'text-slate-400'
                            }`}
                          >
                            {formatNumber(lK)}
                          </td>
                          <td
                            className={`px-3 py-3 text-right font-mono text-xs tabular-nums ${
                              lHs > rHs ? 'text-sky-400' : 'text-slate-400'
                            }`}
                          >
                            {formatDecimal(lHs, 1)}%
                          </td>
                          <td
                            className={`px-3 py-3 text-right font-mono tabular-nums ${
                              rK > lK ? 'font-semibold text-white' : 'text-slate-400'
                            }`}
                          >
                            {formatNumber(rK)}
                          </td>
                          <td
                            className={`py-3 pl-3 pr-4 text-right font-mono text-xs tabular-nums ${
                              rHs > lHs ? 'text-red-400' : 'text-slate-400'
                            }`}
                          >
                            {formatDecimal(rHs, 1)}%
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
