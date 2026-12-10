import {
  Activity,
  Award,
  Clock,
  Crosshair,
  Radio,
  Search,
  Sparkles,
  Swords,
  Trophy,
  Video,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { RankEmblem } from '@/src/components/RankEmblem';
import { HatchedBarChart } from '@/src/components/ui/HatchedBarChart';
import { KpiCard } from '@/src/components/ui/KpiCard';
import { PebbleCard } from '@/src/components/ui/PebbleCard';
import { SkeletonBlock } from '@/src/components/ui/SkeletonBlock';
import { SpecRow } from '@/src/components/ui/SpecRow';
import { useAuth } from '@/src/lib/AuthContext';
import {
  fetchMetaOverview,
  type LiveStreamerItem,
  type MetaOverviewData,
} from '@/src/lib/hubApi';
import { buildHeatmapHours, getBrowserTimeZone } from '@/src/lib/localHours';
import type {
  LeaderboardEntry,
  RateLimitInfo,
  RecentPlayer,
  ServerStatusMap,
} from '@/src/lib/types';

export interface OverviewViewProps {
  apiConfigured: boolean | null;
  servers: ServerStatusMap;
  serversLoading: boolean;
  topPlayers: LeaderboardEntry[];
  topPlayersLoading: boolean;
  topPlayersError: {
    title: string;
    message: string;
    code: string;
  } | null;
  liveStreamers: LiveStreamerItem[];
  rateLimit: RateLimitInfo | null;
  recentPlayers: RecentPlayer[];
  searchError: {
    title: string;
    message: string;
    code: string;
  } | null;
  searching: boolean;
  onSearchPlayer: (query: string) => void;
  onSelectPlayerId: (userId: number) => void;
  onRefreshOverview: () => void;
}

function formatCompactCount(n: number | undefined | null): string {
  if (!n || n <= 0) return '—';
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return n.toLocaleString('en-US');
}

function formatHourLabel(hour: number): string {
  const h = ((hour % 24) + 24) % 24;
  if (h === 0) return '12AM';
  if (h < 12) return `${h}AM`;
  if (h === 12) return '12PM';
  return `${h - 12}PM`;
}

export function OverviewView({
  topPlayers,
  topPlayersLoading,
  liveStreamers,
  recentPlayers,
  searching,
  onSearchPlayer,
  onSelectPlayerId,
}: OverviewViewProps) {
  const navigate = useNavigate();
  const { firebaseUser, account } = useAuth();

  const [meta, setMeta] = useState<MetaOverviewData | null>(null);
  const [guestQuery, setGuestQuery] = useState('');
  const [boardMode, setBoardMode] = useState<'global' | 'verified'>('global');

  useEffect(() => {
    let active = true;
    fetchMetaOverview()
      .then((res) => {
        if (active) setMeta(res);
      })
      .catch(() => {
        // Non-fatal
      });
    return () => {
      active = false;
    };
  }, []);

  const tz = getBrowserTimeZone();
  const rankOne = topPlayers[0] ?? null;

  const { localBars, peakLabel, peakHourSet } = useMemo(() => {
    const slots = buildHeatmapHours(false);
    const countsByUtc = new Map<number, number>();
    const globalHeatmap = meta?.heatmaps?.[0];
    for (const row of globalHeatmap?.hours ?? []) {
      countsByUtc.set(row.hourUtc, row.matches);
    }
    const bars = slots.map((slot) => ({
      localHour: slot.localHour,
      label: slot.label,
      count: countsByUtc.get(slot.utcHour) ?? 0,
    }));
    let maxCount = 0;
    let peakStart = 20;
    for (const b of bars) {
      if (b.count > maxCount) {
        maxCount = b.count;
        peakStart = b.localHour;
      }
    }
    const peakSet = new Set<number>();
    if (maxCount > 0) {
      for (const b of bars) {
        if (b.count >= maxCount * 0.65) peakSet.add(b.localHour);
      }
    }
    const label =
      maxCount > 0
        ? `${formatHourLabel(peakStart)}–${formatHourLabel(peakStart + 2)}`
        : '—';
    return { localBars: bars, peakLabel: label, peakHourSet: peakSet };
  }, [meta?.heatmaps]);

  const maxBarCount = Math.max(1, ...localBars.map((b) => b.count));

  const weaponBars = useMemo(() => {
    const list = (meta?.weaponMeta ?? []).slice(0, 4);
    return list.map((w) => ({
      label: w.name,
      value: Math.round(w.killSharePct * 10) / 10,
      displayValue: `${w.killSharePct.toFixed(1)}%`,
    }));
  }, [meta?.weaponMeta]);

  const topWeapon = meta?.weaponMeta?.[0] ?? null;
  const topHsWeapon = useMemo(() => {
    const list = meta?.weaponMeta ?? [];
    if (list.length === 0) return null;
    return [...list].sort((a, b) => b.avgHsPct - a.avgHsPct)[0] ?? null;
  }, [meta?.weaponMeta]);
  const rankedPlayersCount = topPlayers.length;

  const displayedTopPlayers = useMemo(() => {
    if (boardMode === 'verified') {
      return topPlayers.filter((p) => Boolean(p.clan?.basic_info?.tag)).slice(0, 5);
    }
    return topPlayers.slice(0, 5);
  }, [topPlayers, boardMode]);

  const topMaps = useMemo(() => (meta?.mapMeta ?? []).slice(0, 3), [meta?.mapMeta]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = guestQuery.trim();
    if (!q) return;
    onSearchPlayer(q);
  };

  return (
    <div className="mx-auto max-w-[1380px] space-y-6">
      {/* Above the Fold — Block 1: Full-Width Hero PebbleCard */}
      <PebbleCard className="relative min-h-[340px] overflow-hidden p-8 md:p-10">
        <img
          src="/assets/hero-sniper.webp"
          alt=""
          aria-hidden="true"
          fetchPriority="high"
          decoding="async"
          style={{
            WebkitMaskImage:
              'linear-gradient(to right, transparent 0%, transparent 30%, black 80%)',
            maskImage:
              'linear-gradient(to right, transparent 0%, transparent 30%, black 80%)',
          }}
          className="pointer-events-none absolute inset-y-0 right-0 h-full w-2/3 select-none object-cover object-right opacity-35"
        />

        <div className="relative z-10 max-w-xl p-7 md:p-9">
          <h1 className="text-4xl font-semibold leading-[1.1] tracking-tight text-ink md:text-5xl">
            <span className="text-accent">Track</span>→ Your
            <br />
            Critical Ops Career
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-ink-2">
            Look up any Critical Ops player for live ranked MMR, weapon mastery,
            archived match scoreboards, and regional leaderboards.
          </p>

          <form onSubmit={handleSearchSubmit} className="mt-6 flex gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-ink-2" />
              <input
                type="text"
                value={guestQuery}
                onChange={(e) => setGuestQuery(e.target.value)}
                placeholder="Enter IGN or User ID..."
                className="h-11 w-full rounded-full bg-inset pl-11 pr-4 text-sm text-ink placeholder:text-ink-2 focus:outline-none focus:ring-1 focus:ring-inset focus:ring-accent/40"
              />
            </div>
            <button
              type="submit"
              disabled={searching}
              className="h-11 shrink-0 rounded-full bg-accent-btn px-5 text-sm font-semibold text-accent-btn-fg transition-opacity hover:opacity-90 disabled:opacity-50 cursor-pointer"
            >
              {searching ? 'Searching...' : 'Search Player →'}
            </button>
          </form>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            {recentPlayers.length > 0 && (
              <span className="text-xs text-ink-2">Recent:</span>
            )}
            {recentPlayers.slice(0, 3).map((rp) => (
              <button
                key={rp.userId}
                type="button"
                onClick={() => onSelectPlayerId(rp.userId)}
                className="rounded-pill bg-inset px-3 py-1 text-xs text-ink-2 transition-colors hover:text-ink cursor-pointer"
              >
                {rp.name}
              </button>
            ))}
            {rankOne && (
              <Link
                to={`/p/${rankOne.basic_info.user_id}`}
                className="rounded-pill bg-inset px-3 py-1 text-xs font-medium text-ink transition-opacity hover:opacity-85"
              >
                Inspect #1 {rankOne.basic_info.name}
              </Link>
            )}
            <Link
              to="/compare"
              className="rounded-pill bg-inset px-3 py-1 text-xs font-medium text-ink-2 transition-colors hover:text-ink"
            >
              Compare 2 Players →
            </Link>
          </div>
        </div>
      </PebbleCard>

      {/* Above the Fold — Block 2: 4-Column KPI Strip */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <KpiCard
          icon={<Trophy className="size-4" strokeWidth={1.75} />}
          label="Ranked Players"
          value={formatCompactCount(rankedPlayersCount)}
          onClick={() => navigate('/leaderboards')}
          ariaLabel="Open Leaderboards"
        />
        <KpiCard
          icon={<Clock className="size-4" strokeWidth={1.75} />}
          label="Peak Queue"
          value={peakLabel}
          onClick={() => navigate('/meta')}
          ariaLabel="Open Queue Heatmap"
        />
        <KpiCard
          icon={<Crosshair className="size-4" strokeWidth={1.75} />}
          label="Top Weapon"
          value={
            topWeapon
              ? `${topWeapon.name} · ${topWeapon.killSharePct.toFixed(1)}%`
              : '—'
          }
          onClick={() => navigate('/meta/weapons')}
          ariaLabel="Open Weapon Meta"
        />
        {liveStreamers.length > 0 ? (
          <KpiCard
            icon={<Radio className="size-4" strokeWidth={1.75} />}
            label="Live Now"
            value={`${liveStreamers.length} ${liveStreamers.length === 1 ? 'stream' : 'streams'}`}
            onClick={() => navigate('/live')}
            ariaLabel="Open Live Streams"
          />
        ) : (
          <KpiCard
            icon={<Sparkles className="size-4" strokeWidth={1.75} />}
            label="Creator Suite"
            value="4 Live OBS Overlays"
            onClick={() => navigate('/creators')}
            ariaLabel="Open Creator Suite"
          />
        )}
      </div>

      {/* Below the Fold — Row 1: Top 5 Ranked Players (7 cols) + Weapon Meta (5 cols) */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <PebbleCard className="flex flex-col gap-3 p-5 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-ink">Top 5 Ranked Players</h2>
            <div className="flex items-center gap-3">
              <div className="inline-flex rounded-pill bg-inset p-0.5 text-[11px] font-medium">
                <button
                  type="button"
                  onClick={() => setBoardMode('global')}
                  className={`rounded-pill px-2.5 py-0.5 transition-colors cursor-pointer ${
                    boardMode === 'global'
                      ? 'bg-surface text-ink shadow-sm'
                      : 'text-ink-2 hover:text-ink'
                  }`}
                >
                  Global
                </button>
                <button
                  type="button"
                  onClick={() => setBoardMode('verified')}
                  className={`rounded-pill px-2.5 py-0.5 transition-colors cursor-pointer ${
                    boardMode === 'verified'
                      ? 'bg-surface text-ink shadow-sm'
                      : 'text-ink-2 hover:text-ink'
                  }`}
                >
                  Verified
                </button>
              </div>
              <Link
                to="/leaderboards"
                className="shrink-0 whitespace-nowrap text-xs font-medium text-ink-2 transition-colors hover:text-ink"
              >
                Full Leaderboards →
              </Link>
            </div>
          </div>

          {topPlayersLoading ? (
            <div className="space-y-2.5">
              {Array.from({ length: 5 }).map((_, idx) => (
                <SkeletonBlock key={idx} className="h-12 w-full rounded-row" />
              ))}
            </div>
          ) : (
            <div className="flex flex-col gap-2.5">
              {displayedTopPlayers.map((player, index) => {
                const wins = player.ranked?.wins ?? 0;
                const losses = player.ranked?.losses ?? 0;
                const total = wins + losses;
                const wr = total > 0 ? ((wins / total) * 100).toFixed(1) : null;
                return (
                  <button
                    key={player.basic_info.user_id}
                    type="button"
                    onClick={() => onSelectPlayerId(player.basic_info.user_id)}
                    className="flex w-full items-center justify-between gap-3 rounded-row bg-inset px-4 py-2.5 text-left transition-opacity hover:opacity-85 cursor-pointer"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="w-6 shrink-0 font-mono text-xs text-ink-2 tabular-nums">
                        #{index + 1}
                      </span>
                      <RankEmblem rank={player.ranked?.rank ?? 0} size={28} />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-ink">
                          {player.basic_info.name}
                        </p>
                        {player.clan?.basic_info?.tag && (
                          <p className="truncate font-mono text-[11px] text-ink-2">
                            [{player.clan.basic_info.tag}]
                          </p>
                        )}
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="font-mono text-xs font-semibold text-ink tabular-nums">
                        {player.ranked?.mmr?.toLocaleString('en-US') ?? '—'} MMR
                      </p>
                      {wr !== null && (
                        <p className="font-mono text-[11px] text-emerald-400 tabular-nums">
                          {wr}% WR
                        </p>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          <div className="pt-1">
            <Link
              to="/compare"
              className="text-xs font-medium text-ink-2 transition-colors hover:text-ink"
            >
              Compare Top Players →
            </Link>
          </div>
        </PebbleCard>

        <PebbleCard className="flex flex-col p-5 lg:col-span-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-ink">Weapon Meta</h2>
              <p className="text-xs text-ink-2">30d Ranked Kill Share %</p>
            </div>
            <Link
              to="/meta/weapons"
              className="shrink-0 whitespace-nowrap text-xs font-medium text-ink-2 transition-colors hover:text-ink"
            >
              Full Meta →
            </Link>
          </div>
          {weaponBars.length > 0 ? (
            <div className="flex flex-1 flex-col justify-end min-h-[220px]">
              <HatchedBarChart items={weaponBars} showWeaponIcons heightClass="h-48" />
            </div>
          ) : (
            <div className="flex-1 space-y-3 py-2">
              <SkeletonBlock className="h-8 w-full rounded-row" />
              <SkeletonBlock className="h-8 w-5/6 rounded-row" />
              <SkeletonBlock className="h-8 w-4/6 rounded-row" />
              <SkeletonBlock className="h-8 w-3/6 rounded-row" />
            </div>
          )}
          {topHsWeapon && (
            <div className="mt-4 flex items-center justify-between rounded-[14px] bg-inset px-3.5 py-2.5 text-xs">
              <span className="text-ink-2">Top HS%</span>
              <span className="font-mono font-semibold text-ink tabular-nums">
                {topHsWeapon.name} · {topHsWeapon.avgHsPct.toFixed(1)}%
              </span>
            </div>
          )}
        </PebbleCard>
      </div>

      {/* Below the Fold — Row 2: Queue Pulse & Top 3 Maps (6 cols) + Quick Tools & Creator Hub (6 cols) */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <PebbleCard className="space-y-4 p-5 lg:col-span-6">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <h2 className="text-base font-semibold text-ink">Queue Pulse &amp; Top 3 Maps</h2>
              <span className="truncate rounded-pill bg-inset px-2 py-0.5 text-[10px] font-medium text-ink-2">
                {tz}
              </span>
            </div>
            <Link
              to="/meta"
              className="shrink-0 text-xs font-medium text-ink-2 transition-colors hover:text-ink"
            >
              View 24h →
            </Link>
          </div>

          <div>
            <div className="flex h-14 items-end gap-1">
              {localBars.map((bar) => {
                const pct = Math.max(12, Math.round((bar.count / maxBarCount) * 100));
                const isPeak = peakHourSet.has(bar.localHour);
                return (
                  <div
                    key={bar.localHour}
                    title={`${bar.label}: ${bar.count} matches`}
                    className={`flex-1 rounded-t-sm transition-all ${
                      isPeak ? 'bg-accent' : 'bg-inset'
                    }`}
                    style={{ height: `${pct}%` }}
                  />
                );
              })}
            </div>
            <p className="mt-2 text-xs text-ink-2">
              Peak: <span className="font-medium text-ink">{peakLabel}</span> local
            </p>
          </div>

          {topMaps.length > 0 && (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              {topMaps.map((m) => (
                <div key={m.mapId} className="rounded-row bg-inset p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs font-semibold text-ink">{m.mapName}</span>
                    <span className="font-mono text-[11px] text-ink-2 tabular-nums">
                      {m.pickRatePct.toFixed(1)}%
                    </span>
                  </div>
                  <div className="mt-2 flex h-1.5 w-full overflow-hidden rounded-full bg-surface">
                    <div
                      className="bg-sky-400"
                      style={{ width: `${Math.round(m.coalitionWinRatePct)}%` }}
                    />
                    <div
                      className="bg-accent"
                      style={{ width: `${Math.round(m.breachWinRatePct)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </PebbleCard>

        <PebbleCard className="p-5 lg:col-span-6">
          <h2 className="mb-3 text-base font-semibold text-ink">
            Quick Tools &amp; Creator Hub
          </h2>
          <div className="space-y-2.5">
            <SpecRow
              icon={<Swords className="size-4 text-ink-2" strokeWidth={1.75} />}
              label="Compare Players"
              value="Head-to-Head →"
              onClick={() => navigate('/compare')}
            />
            <SpecRow
              icon={<Activity className="size-4 text-ink-2" strokeWidth={1.75} />}
              label="Scrims & LFG"
              value="Find Team →"
              onClick={() => navigate('/lfg')}
            />
            <SpecRow
              icon={<Award className="size-4 text-ink-2" strokeWidth={1.75} />}
              label="Viewer Arena"
              value={
                import.meta.env.VITE_ENABLE_ARENA === 'true'
                  ? firebaseUser && typeof account?.points === 'number'
                    ? `${account.points.toLocaleString()} pts`
                    : 'Predict →'
                  : 'Phase 3 · Soon'
              }
              onClick={() => navigate('/arena')}
            />
            <SpecRow
              icon={<Video className="size-4 text-ink-2" strokeWidth={1.75} />}
              label="Creator Studio & OBS Overlays"
              value="4 Live OBS Overlays →"
              onClick={() => navigate('/creators')}
            />
          </div>
        </PebbleCard>
      </div>

      {/* Creator Suite Spotlight */}
      <PebbleCard className="relative overflow-hidden">
        <img
          src="/assets/banner-squad.webp"
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 h-full w-full object-cover object-right opacity-35"
          style={{
            maskImage: 'linear-gradient(to right, transparent 0%, transparent 30%, black 80%)',
            WebkitMaskImage: 'linear-gradient(to right, transparent 0%, transparent 30%, black 80%)',
          }}
        />
        <div className="relative z-10 max-w-xl p-7 md:p-9">
          <p className="text-xs font-medium uppercase tracking-wider text-accent-text">
            {import.meta.env.VITE_ENABLE_STUDIO === 'true'
              ? 'Now Live · Creator Suite'
              : 'Coming Soon · Creator Suite'}
          </p>
          <h2 className="mt-1 text-2xl font-semibold text-ink md:text-3xl">
            Turn your stream into an interactive broadcast
          </h2>
          <p className="mt-2 text-sm text-ink-2">
            Live OBS stats &amp; alert overlays, sniper-proof encrypted viewer queues, Nightbot commands, and automatic YouTube VOD chapters.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            {[
              '4 Live OBS Overlays',
              'Encrypted Viewer Queues',
              'Nightbot & Streamlabs Bot',
              'ClipSync VOD Chapters',
            ].map((chip) => (
              <span
                key={chip}
                className="rounded-full bg-inset px-3 py-1 text-xs text-ink"
              >
                {chip}
              </span>
            ))}
          </div>
          <div className="mt-5 flex flex-wrap gap-3">
            <Link
              to="/creators"
              className="rounded-full bg-accent-btn px-5 py-2.5 text-sm font-medium text-accent-btn-fg transition-opacity hover:opacity-90"
            >
              Explore CopsHub Studio →
            </Link>
            <Link
              to="/live"
              className="rounded-full bg-inset px-5 py-2.5 text-sm font-medium text-ink transition-opacity hover:opacity-85"
            >
              Watch Live Streams
            </Link>
          </div>
        </div>
      </PebbleCard>
    </div>
  );
}
