import {
  Activity,
  Award,
  Clock,
  Crosshair,
  Radio,
  Server,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { RankEmblem } from '@/src/components/RankEmblem';
import { HatchedBarChart } from '@/src/components/ui/HatchedBarChart';
import { KpiCard } from '@/src/components/ui/KpiCard';
import { PebbleCard } from '@/src/components/ui/PebbleCard';
import { SkeletonBlock } from '@/src/components/ui/SkeletonBlock';
import { SpecRow } from '@/src/components/ui/SpecRow';
import { StatusPill } from '@/src/components/ui/StatusPill';
import { useAuth } from '@/src/lib/AuthContext';
import type { LiveStreamerItem } from '@/src/lib/hubApi';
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

const WEAPON_META_PREVIEW = [
  { label: 'AK-47', value: 78, displayValue: '78%' },
  { label: 'M4', value: 71, displayValue: '71%' },
  { label: 'URatio', value: 84, displayValue: '84%' },
  { label: 'AUG', value: 66, displayValue: '66%' },
];

export function OverviewView({
  servers,
  serversLoading,
  topPlayers,
  topPlayersLoading,
  liveStreamers,
  recentPlayers,
  onSelectPlayerId,
}: OverviewViewProps) {
  const navigate = useNavigate();
  const { firebaseUser, myPlayers } = useAuth();
  const primaryPlayer = myPlayers[0] ?? null;

  const serverValues = Object.values(servers);
  const totalNodes = serverValues.length;
  const onlineNodes = serverValues.filter((s) => s.status === 'online').length;
  const rankOne = topPlayers[0] ?? null;

  const heatmapSlots = buildHeatmapHours(false);
  const tz = getBrowserTimeZone();
  const previewSlots = heatmapSlots.slice(0, 6);

  return (
    <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
      {/* Left Column (3 cols): Hero Title + 2x2 KPI + Personal/Verify Card */}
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

        {serversLoading && topPlayersLoading ? (
          <div className="grid grid-cols-2 gap-3">
            <SkeletonBlock className="h-32 rounded-card" />
            <SkeletonBlock className="h-32 rounded-card" />
            <SkeletonBlock className="h-32 rounded-card" />
            <SkeletonBlock className="h-32 rounded-card" />
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            <KpiCard
              icon={<Server className="size-4" strokeWidth={1.75} />}
              label="Server Nodes"
              value={totalNodes > 0 ? `${onlineNodes}/${totalNodes}` : '—'}
              onClick={() => navigate('/servers')}
              ariaLabel="Open Server Status"
            />
            <KpiCard
              icon={<Award className="size-4" strokeWidth={1.75} />}
              label="Rank #1 MMR"
              value={rankOne?.ranked?.mmr ? rankOne.ranked.mmr.toLocaleString('en-US') : '—'}
              onClick={() => navigate('/leaderboards')}
              ariaLabel="Open Leaderboards"
            />
            <KpiCard
              icon={<Radio className="size-4" strokeWidth={1.75} />}
              label="Live Streamers"
              value={liveStreamers.length}
              onClick={() => navigate('/live')}
              ariaLabel="Open Live Showcase"
            />
            <KpiCard
              icon={<Users className="size-4" strokeWidth={1.75} />}
              label="Recent Lookups"
              value={recentPlayers.length}
              onClick={() =>
                recentPlayers[0]
                  ? onSelectPlayerId(recentPlayers[0].userId)
                  : navigate('/leaderboards')
              }
              ariaLabel="Open Recent Player"
            />
          </div>
        )}

        <PebbleCard className="space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[14px] font-medium text-ink">
              {primaryPlayer ? 'Your Verified IGN' : 'Verify Your IGN'}
            </span>
            <StatusPill variant={primaryPlayer ? 'win' : 'neutral'}>
              {primaryPlayer ? 'Verified' : 'Guest'}
            </StatusPill>
          </div>

          {primaryPlayer ? (
            <div className="space-y-1.5">
              <SpecRow
                icon={<ShieldCheck className="size-3.5" />}
                label="Player"
                value={primaryPlayer.username}
                onClick={() => onSelectPlayerId(primaryPlayer.copsUserId)}
              />
              <SpecRow
                icon={<Activity className="size-3.5" />}
                label="Ranked MMR"
                value={primaryPlayer.currentMmr.toLocaleString('en-US')}
              />
            </div>
          ) : (
            <div className="space-y-2">
              <SpecRow label="1. Sign in" value="Google" />
              <SpecRow label="2. Link IGN" value="30 sec" />
              <SpecRow label="3. Auto-sync" value="Matches & MMR" />
              <Link
                to="/account"
                className="mt-1 inline-flex w-full items-center justify-center rounded-full bg-accent-btn px-4 py-2 text-[13px] font-medium text-accent-btn-fg transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-accent"
              >
                {firebaseUser ? 'Claim Your IGN' : 'Sign In & Claim IGN'}
              </Link>
            </div>
          )}
        </PebbleCard>
      </div>

      {/* Centre Column (6 cols): Floating Hero Visual + 2-up Bottom Row */}
      <div className="space-y-3 lg:col-span-6">
        <PebbleCard className="relative flex min-h-[260px] flex-col justify-between overflow-hidden">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-2 rounded-full bg-inset px-3 py-1 text-[12px] font-medium text-ink">
              <Crosshair className="size-3.5" strokeWidth={1.75} />
              {primaryPlayer ? 'Season Spotlight' : 'Global #1 Spotlight'}
            </span>
            <Link
              to={
                primaryPlayer
                  ? `/p/${primaryPlayer.copsUserId}`
                  : rankOne
                    ? `/p/${rankOne.basic_info.user_id}`
                    : '/leaderboards'
              }
              className="rounded-full bg-inset px-3 py-1 text-[12px] font-medium text-ink-2 transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
            >
              Inspect Profile →
            </Link>
          </div>

          <div className="relative my-4 flex flex-col items-center justify-center py-2 text-center">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute size-44 rounded-full bg-accent/12 blur-3xl"
            />
            <RankEmblem
              rank={primaryPlayer?.currentRank ?? 1}
              size={64}
            />
            <p className="mt-3 text-[22px] font-semibold tracking-tight text-ink">
              {primaryPlayer?.username ?? rankOne?.basic_info.name ?? 'Critical Ops Ranked'}
            </p>
            <p className="text-[12px] text-ink-2 tabular-nums">
              {primaryPlayer
                ? `${primaryPlayer.currentMmr.toLocaleString('en-US')} MMR · Global #${primaryPlayer.globalPosition || '—'}`
                : rankOne
                  ? `${(rankOne.ranked?.mmr ?? rankOne.score).toLocaleString('en-US')} MMR · Rank #${rankOne.position}`
                  : 'Live ranked ladder telemetry'}
            </p>
          </div>
        </PebbleCard>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <PebbleCard className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[14px] font-medium text-ink">Weapon Meta</span>
              <Link
                to="/meta"
                className="text-[12px] text-ink-2 hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
              >
                View Meta
              </Link>
            </div>
            <HatchedBarChart items={WEAPON_META_PREVIEW} heightClass="h-32" />
          </PebbleCard>

          <PebbleCard className="flex flex-col justify-between space-y-3">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-[14px] font-medium text-ink">
                <Clock className="size-3.5 text-ink-2" />
                Queue Heatmap
              </span>
              <span className="text-[11px] text-ink-2">{tz}</span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {previewSlots.map((slot) => (
                <div
                  key={slot.utcHour}
                  className="rounded-row bg-inset px-2.5 py-2 text-center"
                >
                  <p className="text-[12px] font-medium text-ink tabular-nums">
                    {slot.label}
                  </p>
                  <p className="text-[10px] text-ink-2">Local</p>
                </div>
              ))}
            </div>
            <Link
              to="/meta"
              className="inline-flex items-center justify-center rounded-row bg-inset px-3 py-2 text-[12px] font-medium text-ink-2 transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
            >
              Open 24h Heatmap
            </Link>
          </PebbleCard>
        </div>
      </div>

      {/* Right Column (3 cols): Top Players & Live Now */}
      <div className="space-y-3 lg:col-span-3">
        <PebbleCard className="flex h-full flex-col justify-between space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-[15px] font-medium text-ink">Top Players</h2>
            <Link
              to="/leaderboards"
              className="text-[12px] text-ink-2 hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
            >
              View All
            </Link>
          </div>

          {topPlayersLoading ? (
            <div className="space-y-2">
              <SkeletonBlock className="h-14 w-full" />
              <SkeletonBlock className="h-14 w-full" />
              <SkeletonBlock className="h-14 w-full" />
              <SkeletonBlock className="h-14 w-full" />
            </div>
          ) : (
            <div className="space-y-2">
              {topPlayers.slice(0, 6).map((entry) => (
                <button
                  key={entry.basic_info.user_id}
                  type="button"
                  onClick={() => onSelectPlayerId(entry.basic_info.user_id)}
                  className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-row bg-inset px-3 py-2.5 text-left transition-colors hover:bg-skeleton/70 focus-visible:outline-2 focus-visible:outline-accent"
                >
                  <div className="min-w-0">
                    <p className="truncate text-[13px] font-medium text-ink">
                      #{entry.position} {entry.basic_info.name}
                    </p>
                    <p className="text-[11px] text-ink-2 tabular-nums">
                      {(entry.ranked?.mmr ?? entry.score).toLocaleString('en-US')} MMR
                    </p>
                  </div>
                  <StatusPill variant="neutral">Ranked</StatusPill>
                </button>
              ))}
            </div>
          )}

          {liveStreamers.length > 0 ? (
            <div className="space-y-2 pt-2">
              <div className="flex items-center justify-between">
                <span className="text-[13px] font-medium text-ink">Live Now</span>
                <Link
                  to="/live"
                  className="text-[12px] text-ink-2 hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
                >
                  Watch
                </Link>
              </div>
              {liveStreamers.slice(0, 2).map((s) => (
                <Link
                  key={s.id}
                  to="/live"
                  className="flex items-center justify-between gap-2 rounded-row bg-inset px-3 py-2 text-[12px] transition-colors hover:bg-skeleton/70 focus-visible:outline-2 focus-visible:outline-accent"
                >
                  <span className="truncate font-medium text-ink">
                    {s.displayName}
                  </span>
                  <StatusPill variant="win">Live</StatusPill>
                </Link>
              ))}
            </div>
          ) : null}
        </PebbleCard>
      </div>
    </div>
  );
}
