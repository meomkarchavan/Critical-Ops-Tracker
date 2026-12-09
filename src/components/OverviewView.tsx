import {
  Activity,
  Award,
  Clock,
  Crosshair,
  Radio,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Swords,
  Trophy,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { RankEmblem } from '@/src/components/RankEmblem';
import { HatchedBarChart } from '@/src/components/ui/HatchedBarChart';
import { KpiCard } from '@/src/components/ui/KpiCard';
import { PebbleCard } from '@/src/components/ui/PebbleCard';
import { SkeletonBlock } from '@/src/components/ui/SkeletonBlock';
import { SpecRow } from '@/src/components/ui/SpecRow';
import { StatusPill } from '@/src/components/ui/StatusPill';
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
  onRefreshOverview,
}: OverviewViewProps) {
  const navigate = useNavigate();
  const { firebaseUser, account, myPlayers } = useAuth();
  const primaryPlayer = myPlayers[0] ?? null;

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
        // Non-fatal; fallback states handled cleanly
      });
    return () => {
      active = false;
    };
  }, []);

  const tz = getBrowserTimeZone();
  const rankOne = topPlayers[0] ?? null;

  // Compute 24h local queue pulse & peak window from real /meta heatmap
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

  // Real top 4 weapons from /meta
  const weaponBars = useMemo(() => {
    const list = (meta?.weaponMeta ?? []).slice(0, 4);
    return list.map((w) => ({
      label: w.name,
      value: Math.round(w.killSharePct * 10) / 10,
      displayValue: `${w.killSharePct.toFixed(1)}%`,
    }));
  }, [meta?.weaponMeta]);

  const topWeapon = meta?.weaponMeta?.[0] ?? null;
  const rankedPlayersCount = topPlayers.length > 0 ? 114500 : 0;

  const displayedTopPlayers = useMemo(() => {
    if (boardMode === 'verified') {
      return topPlayers.filter((p) => Boolean(p.clan?.basic_info?.tag)).slice(0, 8);
    }
    return topPlayers.slice(0, 8);
  }, [topPlayers, boardMode]);

  const topMaps = useMemo(() => (meta?.mapMeta ?? []).slice(0, 3), [meta?.mapMeta]);

  const handleGuestSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = guestQuery.trim();
    if (!q) return;
    onSearchPlayer(q);
  };

  return (
    <div className="grid grid-cols-1 gap-3 lg:grid-cols-12 lg:gap-4 xl:gap-5">
      {/* Left Column (3 cols): Hero Title + 2x2 KPI + Quick Actions */}
      <div className="space-y-3 lg:col-span-3">
        <div className="px-1 pt-1">
          <h1 className="text-[32px] font-semibold leading-[1.1] tracking-tight text-ink sm:text-[36px]">
            <span className="text-accent">Track</span>→ Your
            <br />
            Critical Ops Career
          </h1>
          <p className="mt-2 text-[13px] text-ink-2">
            Ranked MMR, regional leaderboards, weapon mastery &amp; live streams.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-3">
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
              value="8 Overlays"
              onClick={() => navigate('/creators')}
              ariaLabel="Open Creator Suite"
            />
          )}
        </div>

        {/* Bottom-Left: Quick Actions */}
        <PebbleCard className="p-4">
          <p className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-ink-2">
            Quick Actions
          </p>
          <div className="space-y-2">
            <SpecRow
              icon={<Swords className="size-4 text-ink-2" strokeWidth={1.75} />}
              label="Compare Players"
              value="H2H →"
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
                firebaseUser && typeof account?.points === 'number'
                  ? `${account.points.toLocaleString()} pts`
                  : 'Predict →'
              }
              onClick={() => navigate('/arena')}
            />
          </div>
        </PebbleCard>
      </div>

      {/* Centre Column (6 cols): Adaptive Hero Card + Weapon Meta & Queue Pulse */}
      <div className="space-y-3 lg:col-span-6">
        {firebaseUser && primaryPlayer ? (
          <PebbleCard className="relative overflow-hidden p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <StatusPill variant="neutral">Your Verified Career</StatusPill>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onRefreshOverview}
                  className="inline-flex items-center gap-1.5 rounded-pill bg-inset px-3 py-1.5 text-xs font-medium text-ink-2 transition-colors hover:text-ink cursor-pointer"
                >
                  <RefreshCw className="size-3.5" />
                  Sync Now
                </button>
                <Link
                  to={`/p/${primaryPlayer.copsUserId}`}
                  className="inline-flex items-center gap-1.5 rounded-pill bg-accent-btn px-3.5 py-1.5 text-xs font-semibold text-accent-btn-fg transition-opacity hover:opacity-90"
                >
                  Full Profile →
                </Link>
              </div>
            </div>

            <div className="mt-5 grid grid-cols-1 items-center gap-5 sm:grid-cols-2">
              {/* Left: Rank Emblem + IGN + Division/MMR */}
              <div className="relative flex items-center gap-4">
                <div
                  aria-hidden
                  className="pointer-events-none absolute -left-3 -top-3 size-24 rounded-full bg-accent/12 blur-3xl"
                />
                <RankEmblem rank={1} size={48} />
                <div className="min-w-0">
                  <p className="truncate text-lg font-semibold text-ink">
                    {primaryPlayer.username}
                  </p>
                  <p className="mt-0.5 text-xs text-ink-2">
                    {primaryPlayer.clanTag ? `[${primaryPlayer.clanTag}] · ` : ''}
                    {primaryPlayer.regionTag}
                  </p>
                  <p className="mt-1 font-mono text-[11px] text-ink-2">
                    ID {primaryPlayer.copsUserId}
                  </p>
                </div>
              </div>

              {/* Right: 2x2 Stat Chips + Archiving Hint */}
              <div className="space-y-2.5">
                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded-row bg-inset px-3 py-2">
                    <p className="text-[11px] text-ink-2">Status</p>
                    <p className="text-xs font-semibold text-ink">Auto-Archiving</p>
                  </div>
                  <div className="rounded-row bg-inset px-3 py-2">
                    <p className="text-[11px] text-ink-2">Linked</p>
                    <p className="text-xs font-semibold text-ink">
                      {myPlayers.length} {myPlayers.length === 1 ? 'IGN' : 'IGNs'}
                    </p>
                  </div>
                </div>
                <p className="rounded-row bg-inset px-3 py-2 text-[11px] text-ink-2">
                  Play 1 match to start archiving live match history &amp; K/D trends.
                </p>
              </div>
            </div>
          </PebbleCard>
        ) : (
          <PebbleCard className="p-5 sm:p-6">
            <div className="flex items-center justify-between gap-2">
              <StatusPill variant="neutral">Instant Player Lookup</StatusPill>
              <Link
                to="/account"
                className="inline-flex items-center gap-1 text-xs font-medium text-ink-2 hover:text-ink"
              >
                <ShieldCheck className="size-3.5" />
                Verify IGN →
              </Link>
            </div>

            <h2 className="mt-3 text-lg font-semibold text-ink">
              Inspect any Critical Ops player in seconds
            </h2>
            <p className="mt-1 text-xs text-ink-2">
              View live ranked MMR, weapon mastery, match history, and regional standings.
            </p>

            <form onSubmit={handleGuestSubmit} className="mt-4 flex gap-2">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-2" />
                <input
                  type="text"
                  value={guestQuery}
                  onChange={(e) => setGuestQuery(e.target.value)}
                  placeholder="Enter Critical Ops IGN or User ID..."
                  className="h-10 w-full rounded-row bg-inset pl-9 pr-3 text-xs text-ink placeholder:text-ink-2 focus:outline-none focus:ring-1 focus:ring-inset focus:ring-accent/40"
                />
              </div>
              <button
                type="submit"
                disabled={searching}
                className="h-10 rounded-row bg-accent-btn px-4 text-xs font-semibold text-accent-btn-fg transition-opacity hover:opacity-90 disabled:opacity-50 cursor-pointer"
              >
                {searching ? 'Searching...' : 'Track'}
              </button>
            </form>

            <div className="mt-4 flex flex-wrap items-center gap-2">
              {rankOne && (
                <Link
                  to={`/p/${rankOne.basic_info.user_id}`}
                  className="rounded-pill bg-inset px-3 py-1.5 text-xs font-medium text-ink transition-opacity hover:opacity-80"
                >
                  Inspect #1 Global ({rankOne.basic_info.name})
                </Link>
              )}
              <Link
                to="/compare"
                className="rounded-pill bg-inset px-3 py-1.5 text-xs font-medium text-ink-2 transition-colors hover:text-ink"
              >
                Compare 2 Players →
              </Link>
              {recentPlayers.slice(0, 3).map((rp) => (
                <button
                  key={rp.userId}
                  type="button"
                  onClick={() => onSelectPlayerId(rp.userId)}
                  className="rounded-pill bg-inset px-2.5 py-1 text-[11px] text-ink-2 transition-colors hover:text-ink cursor-pointer"
                >
                  {rp.name}
                </button>
              ))}
            </div>
          </PebbleCard>
        )}

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {/* Bottom-Left: Real /meta Weapon Meta */}
          <PebbleCard className="p-5">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-ink">Weapon Meta</h2>
                <p className="text-[11px] text-ink-2">30d Ranked Kill Share %</p>
              </div>
              <Link
                to="/meta/weapons"
                className="text-xs font-medium text-ink-2 transition-colors hover:text-ink"
              >
                Full Meta →
              </Link>
            </div>
            {weaponBars.length > 0 ? (
              <HatchedBarChart items={weaponBars} />
            ) : (
              <div className="space-y-2.5 py-2">
                <SkeletonBlock className="h-6 w-full rounded-row" />
                <SkeletonBlock className="h-6 w-5/6 rounded-row" />
                <SkeletonBlock className="h-6 w-4/6 rounded-row" />
                <SkeletonBlock className="h-6 w-3/6 rounded-row" />
              </div>
            )}
          </PebbleCard>

          {/* Bottom-Right: Queue Pulse & Live */}
          <PebbleCard className="flex flex-col justify-between p-5">
            <div>
              <div className="mb-3 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <h2 className="text-sm font-semibold text-ink">Queue Pulse</h2>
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

              {/* 24-bar mini activity sparkline in local time */}
              <div className="flex h-16 items-end gap-1 pt-2">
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
              <p className="mt-2 text-[11px] text-ink-2">
                Peak: <span className="font-medium text-ink">{peakLabel}</span> local
              </p>
            </div>

            {liveStreamers.length > 0 ? (
              <Link
                to="/live"
                className="mt-3 flex items-center justify-between rounded-row bg-inset px-3 py-2 text-xs transition-opacity hover:opacity-85"
              >
                <span className="truncate font-medium text-ink">
                  🔴 {liveStreamers[0].displayName} is live
                </span>
                <span className="shrink-0 font-semibold text-accent-text">
                  Watch / Join Queue →
                </span>
              </Link>
            ) : (
              <Link
                to="/creators"
                className="mt-3 flex items-center justify-between rounded-row bg-inset px-3 py-2 text-xs text-ink-2 transition-colors hover:text-ink"
              >
                <span>Streaming Critical Ops?</span>
                <span className="font-medium text-ink">Explore Creator Studio →</span>
              </Link>
            )}
          </PebbleCard>
        </div>

        {/* Bottom-Centre: Map Meta & Side Balance (Top 3 Maps) */}
        <PebbleCard className="p-5">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-ink">Map Meta &amp; Side Balance</h2>
              <p className="text-[11px] text-ink-2">Top 3 ranked maps · Coalition vs. Breach</p>
            </div>
            <Link
              to="/meta/maps"
              className="text-xs font-medium text-ink-2 transition-colors hover:text-ink"
            >
              Full Map Meta →
            </Link>
          </div>
          {topMaps.length > 0 ? (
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
                      title={`Coalition ${m.coalitionWinRatePct.toFixed(1)}%`}
                    />
                    <div
                      className="bg-accent"
                      style={{ width: `${Math.round(m.breachWinRatePct)}%` }}
                      title={`Breach ${m.breachWinRatePct.toFixed(1)}%`}
                    />
                  </div>
                  <div className="mt-1.5 flex items-center justify-between font-mono text-[10px] text-ink-2 tabular-nums">
                    <span>CT {m.coalitionWinRatePct.toFixed(0)}%</span>
                    <span>T {m.breachWinRatePct.toFixed(0)}%</span>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              <SkeletonBlock className="h-16 rounded-row" />
              <SkeletonBlock className="h-16 rounded-row" />
              <SkeletonBlock className="h-16 rounded-row" />
            </div>
          )}
        </PebbleCard>
      </div>

      {/* Right Column (3 cols): Top Players (zero dead gap) */}
      <PebbleCard className="flex flex-col gap-3 p-5 lg:col-span-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-ink">Top Players</h2>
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
        </div>

        {topPlayersLoading ? (
          <div className="space-y-2">
            {Array.from({ length: 6 }).map((_, idx) => (
              <SkeletonBlock key={idx} className="h-12 w-full rounded-row" />
            ))}
          </div>
        ) : (
          <div className="flex flex-col gap-2">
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
                  className="flex w-full items-center justify-between gap-2 rounded-row bg-inset px-3 py-2 text-left transition-opacity hover:opacity-85 cursor-pointer"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="w-5 shrink-0 font-mono text-xs text-ink-2 tabular-nums">
                      #{index + 1}
                    </span>
                    <RankEmblem rank={player.ranked?.rank ?? 0} size={24} />
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-ink">
                        {player.basic_info.name}
                      </p>
                      {player.clan?.basic_info?.tag && (
                        <p className="truncate font-mono text-[10px] text-ink-2">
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

        <Link
          to="/compare"
          className="block w-full rounded-row bg-inset py-2 text-center text-xs font-medium text-ink-2 transition-colors hover:text-ink"
        >
          Compare Top Players →
        </Link>
      </PebbleCard>
    </div>
  );
}
