import {
  AlertTriangle,
  Award,
  Gamepad2,
  GitCompare,
  Keyboard,
  ShieldCheck,
  Smartphone,
  TrendingUp,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { useAuth } from '../../lib/AuthContext';
import {
  computeKd,
  computeKda,
  computeWinRate,
  formatDecimal,
  formatNumber,
} from '../../lib/constants';
import type { MatchStats } from '../../lib/types';
import type { PlayerProfileOutletContext } from './PlayerProfileLayout';

type StatMode = 'ranked' | 'casual' | 'custom';

function sumMatchStats(list: MatchStats[]): MatchStats {
  return list.reduce(
    (acc, cur) => ({
      k: acc.k + (cur?.k ?? 0),
      d: acc.d + (cur?.d ?? 0),
      a: acc.a + (cur?.a ?? 0),
      w: acc.w + (cur?.w ?? 0),
      l: acc.l + (cur?.l ?? 0),
    }),
    { k: 0, d: 0, a: 0, w: 0, l: 0 }
  );
}

function renderDeviceIcon(device: string) {
  if (device === 'Keyboard & Mouse') return <Keyboard className="h-4 w-4 text-sky-400" />;
  if (device === 'Gamepad') return <Gamepad2 className="h-4 w-4 text-amber-400" />;
  return <Smartphone className="h-4 w-4 text-emerald-400" />;
}

export function ProfileOverviewTab() {
  const { profile, overviewInsights, overviewLoading } =
    useOutletContext<PlayerProfileOutletContext>();
  const { firebaseUser, signInWithGoogle } = useAuth();

  const [statMode, setStatMode] = useState<StatMode>('ranked');
  const [selectedSeason, setSelectedSeason] = useState<string>('all');
  const [compareSeason, setCompareSeason] = useState<string>('none');

  const seasonsList = useMemo(() => {
    const raw = profile.stats?.seasonal_stats ?? [];
    return [...raw].sort((a, b) => b.season - a.season);
  }, [profile]);

  const activeStats = useMemo(() => {
    if (seasonsList.length === 0) return { k: 0, d: 0, a: 0, w: 0, l: 0 };
    if (selectedSeason === 'all') {
      return sumMatchStats(seasonsList.map((s) => s[statMode]));
    }
    const found = seasonsList.find((s) => String(s.season) === selectedSeason);
    return found?.[statMode] ?? { k: 0, d: 0, a: 0, w: 0, l: 0 };
  }, [seasonsList, selectedSeason, statMode]);

  const kd = computeKd(activeStats.k, activeStats.d);
  const kda = computeKda(activeStats.k, activeStats.a, activeStats.d);
  const wr = computeWinRate(activeStats.w, activeStats.l);
  const totalGames = activeStats.w + activeStats.l;

  // Season-vs-Season comparison baseline
  const compareOptions = useMemo(
    () => seasonsList.filter((s) => String(s.season) !== selectedSeason),
    [seasonsList, selectedSeason]
  );

  const compareBaseline = useMemo(() => {
    if (compareSeason === 'none') return null;
    const found = seasonsList.find((s) => String(s.season) === compareSeason);
    if (!found) return null;
    const stats = found[statMode] ?? { k: 0, d: 0, a: 0, w: 0, l: 0 };
    return {
      season: found.season,
      stats,
      kd: computeKd(stats.k, stats.d),
      kda: computeKda(stats.k, stats.a, stats.d),
      wr: computeWinRate(stats.w, stats.l),
      games: stats.w + stats.l,
    };
  }, [compareSeason, seasonsList, statMode]);

  const renderDeltaBadge = (delta: number, suffix = '', decimals = 0) => {
    if (!Number.isFinite(delta) || Math.abs(delta) < 0.005) {
      return (
        <span className="mt-1 inline-flex rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-400 tabular-nums">
          0{suffix} vs S{compareBaseline?.season}
        </span>
      );
    }
    const isPos = delta > 0;
    const formatted =
      decimals > 0
        ? `${isPos ? '+' : ''}${delta.toFixed(decimals)}${suffix}`
        : `${isPos ? '+' : ''}${formatNumber(Math.round(delta))}${suffix}`;
    return (
      <span
        className={`mt-1 inline-flex rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums ${
          isPos ? 'bg-emerald-500/15 text-emerald-400' : 'bg-red-500/15 text-red-400'
        }`}
      >
        {formatted} vs S{compareBaseline?.season}
      </span>
    );
  };

  const insights = overviewInsights;
  const ratingOverview = insights?.ratingOverview ?? null;

  // MMR History SVG polyline
  const pts = insights?.mmrHistory ?? [];
  const minMmr = pts.length > 0 ? Math.min(...pts.map((p) => p.mmr)) - 20 : 0;
  const maxMmr = pts.length > 0 ? Math.max(...pts.map((p) => p.mmr)) + 20 : 100;
  const mmrSpan = Math.max(1, maxMmr - minMmr);
  const chartW = 540;
  const chartH = 140;
  const polylinePoints = pts
    .map((p, idx) => {
      const x = pts.length === 1 ? chartW / 2 : (idx / (pts.length - 1)) * (chartW - 24) + 12;
      const y = chartH - 16 - ((p.mmr - minMmr) / mmrSpan) * (chartH - 32);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <div className="space-y-6">
      {/* Career & Seasonal Combat Stats */}
      <section className="rounded-xl border border-white/[0.08] bg-[#121720] p-6 space-y-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-1 rounded-lg border border-white/[0.08] bg-[#0A0D12] p-1 self-start">
            {(['ranked', 'casual', 'custom'] as StatMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setStatMode(mode)}
                className={`rounded-md px-3.5 py-1.5 text-xs font-semibold capitalize transition-colors cursor-pointer ${
                  statMode === mode
                    ? 'bg-amber-500 text-[#0A0D12]'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {mode}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2">
              <label
                htmlFor="overview-season-select"
                className="text-xs text-slate-400 whitespace-nowrap"
              >
                Season Scope
              </label>
              <select
                id="overview-season-select"
                value={selectedSeason}
                onChange={(e) => {
                  const next = e.target.value;
                  setSelectedSeason(next);
                  if (compareSeason === next) setCompareSeason('none');
                }}
                className="h-9 rounded-md border border-white/10 bg-[#0A0D12] px-3 text-xs text-white focus:border-amber-500 focus:outline-none"
              >
                <option value="all">All Recorded Seasons ({seasonsList.length})</option>
                {seasonsList.map((s) => (
                  <option key={s.season} value={String(s.season)}>
                    Season {s.season}
                  </option>
                ))}
              </select>
            </div>

            {seasonsList.length > 1 && (
              <div className="flex items-center gap-2">
                <label
                  htmlFor="overview-compare-season"
                  className="inline-flex items-center gap-1 text-xs text-slate-400 whitespace-nowrap"
                >
                  <GitCompare className="h-3.5 w-3.5 text-amber-400" />
                  Compare vs.
                </label>
                <select
                  id="overview-compare-season"
                  value={compareSeason}
                  onChange={(e) => {
                    const nextCompare = e.target.value;
                    setCompareSeason(nextCompare);
                    // When picking a past season while on All Seasons, focus the latest season so diff is 1:1
                    if (nextCompare !== 'none' && selectedSeason === 'all' && seasonsList.length > 0) {
                      const latest = String(seasonsList[0].season);
                      if (latest !== nextCompare) {
                        setSelectedSeason(latest);
                      }
                    }
                  }}
                  className="h-9 rounded-md border border-white/10 bg-[#0A0D12] px-3 text-xs text-white focus:border-amber-500 focus:outline-none"
                >
                  <option value="none">No Comparison</option>
                  {compareOptions.map((s) => (
                    <option key={s.season} value={String(s.season)}>
                      Past Season {s.season}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        </div>

        {/* Season-vs-Season Diff Summary Strip */}
        {compareBaseline && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-500/25 bg-amber-500/[0.06] px-4 py-2.5 text-xs">
            <div className="flex items-center gap-2">
              <GitCompare className="h-4 w-4 text-amber-400 shrink-0" />
              <span className="font-semibold text-white">
                {selectedSeason === 'all' ? 'All Seasons' : `Season ${selectedSeason}`} vs. Season{' '}
                {compareBaseline.season}
              </span>
              <span className="capitalize text-slate-400">({statMode})</span>
            </div>
            <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] text-slate-300 tabular-nums">
              <span>
                S{compareBaseline.season}: {formatDecimal(compareBaseline.kd, 2)} K/D ·{' '}
                {formatDecimal(compareBaseline.wr, 1)}% WR · {formatNumber(compareBaseline.stats.k)}{' '}
                K · {formatNumber(compareBaseline.games)}g
              </span>
              <button
                type="button"
                onClick={() => setCompareSeason('none')}
                className="text-amber-400 hover:underline cursor-pointer"
              >
                Clear
              </button>
            </div>
          </div>
        )}

        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
          <div className="rounded-lg border border-white/[0.06] bg-[#0A0D12] p-4">
            <p className="text-xs text-slate-400">K/D Ratio</p>
            <p className="mt-1 font-mono text-2xl font-bold text-white tabular-nums">
              {formatDecimal(kd, 2)}
            </p>
            {compareBaseline && renderDeltaBadge(kd - compareBaseline.kd, '', 2)}
          </div>
          <div className="rounded-lg border border-white/[0.06] bg-[#0A0D12] p-4">
            <p className="text-xs text-slate-400">Win Rate</p>
            <p className="mt-1 font-mono text-2xl font-bold text-emerald-400 tabular-nums">
              {formatDecimal(wr, 1)}%
            </p>
            {compareBaseline && renderDeltaBadge(wr - compareBaseline.wr, '%', 1)}
          </div>
          <div className="rounded-lg border border-white/[0.06] bg-[#0A0D12] p-4">
            <p className="text-xs text-slate-400">KDA</p>
            <p className="mt-1 font-mono text-2xl font-bold text-white tabular-nums">
              {formatDecimal(kda, 2)}
            </p>
            {compareBaseline && renderDeltaBadge(kda - compareBaseline.kda, '', 2)}
          </div>
          <div className="rounded-lg border border-white/[0.06] bg-[#0A0D12] p-4">
            <p className="text-xs text-slate-400">Kills</p>
            <p className="mt-1 font-mono text-2xl font-bold text-white tabular-nums">
              {formatNumber(activeStats.k)}
            </p>
            {compareBaseline && renderDeltaBadge(activeStats.k - compareBaseline.stats.k)}
          </div>
          <div className="rounded-lg border border-white/[0.06] bg-[#0A0D12] p-4">
            <p className="text-xs text-slate-400">Deaths / Assists</p>
            <p className="mt-1 font-mono text-lg font-semibold text-slate-200 tabular-nums">
              {formatNumber(activeStats.d)} / {formatNumber(activeStats.a)}
            </p>
            {compareBaseline && renderDeltaBadge(activeStats.a - compareBaseline.stats.a, ' ast')}
          </div>
          <div className="rounded-lg border border-white/[0.06] bg-[#0A0D12] p-4">
            <p className="text-xs text-slate-400">Record ({formatNumber(totalGames)})</p>
            <p className="mt-1 font-mono text-lg font-semibold text-slate-200 tabular-nums">
              <span className="text-emerald-400">{formatNumber(activeStats.w)}W</span>
              {' · '}
              <span className="text-red-400">{formatNumber(activeStats.l)}L</span>
            </p>
            {compareBaseline && renderDeltaBadge(totalGames - compareBaseline.games, 'g')}
          </div>
        </div>
      </section>

      {overviewLoading ? (
        <div className="h-44 animate-pulse rounded-xl border border-white/[0.08] bg-[#121720]" />
      ) : !insights || !insights.isRegistered ? (
        <section className="rounded-xl border border-white/[0.08] bg-[#121720] p-6">
          <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
            <div className="space-y-1">
              <h2 className="font-display text-2xl font-bold text-white">
                Unlock Permanent Match Archive, C-Ops Rating &amp; MMR Graphs
              </h2>
              <p className="max-w-2xl text-xs leading-relaxed text-slate-400">
                Is <span className="font-semibold text-white">{profile.basic_info.name}</span> your
                account? Claim and verify IGN ownership in your Account page to automatically archive
                matches in PostgreSQL and unlock C-Ops Rating, Consistency Score, and Goals with ETA.
              </p>
            </div>
            {firebaseUser ? (
              <Link
                to="/account"
                className="inline-flex items-center gap-2 rounded-md bg-amber-500 px-4 py-2.5 text-xs font-semibold text-[#0A0D12] hover:bg-amber-400 whitespace-nowrap shrink-0"
              >
                <ShieldCheck className="h-4 w-4" />
                Verify IGN in Account
              </Link>
            ) : (
              <button
                type="button"
                onClick={signInWithGoogle}
                className="inline-flex items-center gap-2 rounded-md bg-amber-500 px-4 py-2.5 text-xs font-semibold text-[#0A0D12] hover:bg-amber-400 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ShieldCheck className="h-4 w-4" />
                Sign In &amp; Verify IGN
              </button>
            )}
          </div>
        </section>
      ) : (
        <>
          {/* Gentle Tilt Alert */}
          {insights.tiltAlert && (
            <div className="flex items-center gap-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
              <span>
                {insights.tiltAlert.lossStreak} consecutive losses in archived matches — consider a
                short reset or warm-up round before queuing ranked again.
              </span>
            </div>
          )}

          {/* C-Ops Rating, Consistency Score & 20-Match Sparkline */}
          {ratingOverview && ratingOverview.ratedMatchesCount > 0 && (
            <section className="rounded-xl border border-white/[0.08] bg-[#121720] p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="font-display text-2xl font-bold text-white">
                    C-Ops Rating &amp; Consistency
                  </h2>
                  <p className="text-xs text-slate-400">
                    Lobby-adjusted impact over last {ratingOverview.ratedMatchesCount} rated
                    matches
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-6">
                  <div>
                    <p className="text-[11px] text-slate-400">Avg Rating</p>
                    <p className="font-mono text-3xl font-bold text-amber-400 tabular-nums">
                      {ratingOverview.avgCopsRating != null
                        ? formatDecimal(ratingOverview.avgCopsRating, 2)
                        : '—'}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-slate-400">Avg ADR</p>
                    <p className="font-mono text-2xl font-semibold text-white tabular-nums">
                      {ratingOverview.recentRatings.length > 0
                        ? Math.round(
                            ratingOverview.recentRatings.reduce((acc, r) => acc + r.adr, 0) /
                              ratingOverview.recentRatings.length
                          )
                        : '—'}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-slate-400">Consistency</p>
                    <p className="font-mono text-2xl font-semibold text-emerald-400 tabular-nums">
                      {ratingOverview.consistencyScore != null
                        ? `${ratingOverview.consistencyScore}/100`
                        : '—'}
                    </p>
                    {ratingOverview.consistencyTier && (
                      <p className="text-[11px] text-slate-400">
                        {ratingOverview.consistencyTier}
                      </p>
                    )}
                  </div>
                </div>
              </div>

              {/* 20-Match Sparkline Bars */}
              {ratingOverview.recentRatings.length > 0 && (
                <div className="space-y-1.5 pt-2">
                  <div className="flex items-end gap-1.5 h-20">
                    {[...ratingOverview.recentRatings].reverse().map((pt) => {
                      const heightPct = Math.max(12, Math.min(100, (pt.finalRating / 2.2) * 100));
                      return (
                        <Link
                          key={pt.matchId}
                          to={`/match/${pt.matchId}`}
                          title={`Rating ${pt.finalRating.toFixed(2)} · ADR ${Math.round(pt.adr)} · ${pt.won ? 'WIN' : 'LOSS'} — Click to inspect`}
                          className={`flex-1 rounded-t transition-opacity hover:opacity-80 ${
                            pt.finalRating >= 1.15
                              ? 'bg-emerald-400'
                              : pt.finalRating >= 0.9
                                ? 'bg-amber-400'
                                : 'bg-red-400/80'
                          }`}
                          style={{ height: `${heightPct}%` }}
                        />
                      );
                    })}
                  </div>
                  <div className="flex justify-between text-[11px] font-mono text-slate-500">
                    <span>Older</span>
                    <span>Click any bar to open full match scoreboard</span>
                    <span>Latest</span>
                  </div>
                </div>
              )}
            </section>
          )}

          {/* 4-Metric Insights Row */}
          <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg border border-white/[0.08] bg-[#121720] p-4">
              <p className="text-xs text-slate-400">Recent Form ({insights.form.sampleSize}g)</p>
              <p className="mt-1 font-mono text-xl font-bold text-white tabular-nums">
                {formatDecimal(insights.form.kd, 2)} K/D · {insights.form.status}
              </p>
              <p className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
                {insights.form.winRate}% WR vs {formatDecimal(insights.form.seasonKd, 2)} season K/D
              </p>
            </div>

            <div className="rounded-lg border border-white/[0.08] bg-[#121720] p-4">
              <p className="text-xs text-slate-400">Match Reliability</p>
              <p className="mt-1 font-mono text-xl font-bold text-emerald-400 tabular-nums">
                {insights.reliability.score}%
              </p>
              <p className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
                {insights.reliability.completed} completed · {insights.reliability.leftCount} left
              </p>
            </div>

            <div className="rounded-lg border border-white/[0.08] bg-[#121720] p-4">
              <p className="text-xs text-slate-400">Community Standing</p>
              <p className="mt-1 font-mono text-xl font-bold text-amber-400 tabular-nums">
                {insights.estimatedPercentile ? `Top ${insights.estimatedPercentile}%` : '—'}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {insights.nextRankEstimate
                  ? `~${insights.nextRankEstimate.mmrNeeded} MMR to ${insights.nextRankEstimate.nextRankLabel}`
                  : 'Estimated from tracked players'}
              </p>
            </div>

            <div className="rounded-lg border border-white/[0.08] bg-[#121720] p-4">
              <p className="text-xs text-slate-400">Strongest Map</p>
              <p className="mt-1 font-display text-xl font-bold text-white truncate">
                {insights.bestMap?.mapName ?? '—'}
              </p>
              <p className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
                {insights.bestMap
                  ? `${insights.bestMap.winRate}% WR across ${insights.bestMap.games} games`
                  : 'Archive matches to compute'}
              </p>
            </div>
          </section>

          {/* MMR Progression Graph + Plain-Language Insights + Input Devices */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <section className="rounded-xl border border-white/[0.08] bg-[#121720] p-6 lg:col-span-7 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <TrendingUp className="h-4 w-4 text-amber-400" />
                  <h3 className="font-display text-xl font-bold text-white">
                    MMR Progression Graph
                  </h3>
                </div>
                <span className="font-mono text-xs text-slate-400 tabular-nums">
                  {pts.length} snapshots
                </span>
              </div>

              {pts.length < 2 ? (
                <p className="py-10 text-center text-xs text-slate-500">
                  Sync across multiple days to plot MMR progression over time.
                </p>
              ) : (
                <div className="w-full overflow-x-auto">
                  <svg
                    viewBox={`0 0 ${chartW} ${chartH}`}
                    className="h-36 w-full min-w-[320px]"
                    role="img"
                    aria-label="MMR progression line chart"
                  >
                    <polyline
                      fill="none"
                      stroke="#F59E0B"
                      strokeWidth="2.5"
                      strokeLinejoin="round"
                      strokeLinecap="round"
                      points={polylinePoints}
                    />
                  </svg>
                  <div className="mt-1 flex justify-between font-mono text-[11px] text-slate-500 tabular-nums">
                    <span>{pts[0]?.date} ({formatNumber(pts[0]?.mmr ?? 0)})</span>
                    <span>{pts[pts.length - 1]?.date} ({formatNumber(pts[pts.length - 1]?.mmr ?? 0)})</span>
                  </div>
                </div>
              )}

              {/* Auto Insights & Badges */}
              {(insights.autoInsights.length > 0 || insights.badges.length > 0) && (
                <div className="border-t border-white/[0.06] pt-4 space-y-3">
                  {insights.autoInsights.map((line, i) => (
                    <p key={i} className="text-xs leading-relaxed text-slate-300">
                      · {line}
                    </p>
                  ))}
                  {insights.badges.length > 0 && (
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-1">
                      {insights.badges.map((b) => (
                        <span
                          key={b.title}
                          className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-400"
                        >
                          <Award className="h-3.5 w-3.5" />
                          {b.title}
                          <span className="font-normal text-slate-400">({b.detail})</span>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </section>

            {/* Input Device Breakdown */}
            <section className="rounded-xl border border-white/[0.08] bg-[#121720] p-6 lg:col-span-5 space-y-4">
              <h3 className="font-display text-xl font-bold text-white">Input Device Breakdown</h3>
              {insights.inputDevices.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-500">
                  No archived matches with device telemetry yet.
                </p>
              ) : (
                <div className="divide-y divide-white/[0.06]">
                  {insights.inputDevices.map((d) => (
                    <div key={d.device} className="flex items-center justify-between py-3 text-xs">
                      <div className="flex items-center gap-2.5">
                        {renderDeviceIcon(d.device)}
                        <div>
                          <p className="font-semibold text-white">{d.device}</p>
                          <p className="font-mono text-[11px] text-slate-400 tabular-nums">
                            {d.games} matches
                          </p>
                        </div>
                      </div>
                      <div className="text-right font-mono tabular-nums">
                        <p className="font-semibold text-emerald-400">{d.winRate}% WR</p>
                        <p className="text-[11px] text-slate-400">{d.kd} K/D</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}
