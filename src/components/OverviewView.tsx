import {
  ArrowRight,
  ChevronRight,
  GitCompare,
  Radio,
  Search,
  Server,
  ShieldCheck,
  Trophy,
  Users,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  HERO_ARENA_IMAGE,
  formatNumber,
  getRankAccentClass,
  getRankLabel,
} from '../lib/constants';
import type { LiveStreamerItem } from '../lib/hubApi';
import type {
  LeaderboardEntry,
  RateLimitInfo,
  RecentPlayer,
  ServerStatusMap,
} from '../lib/types';
import { ApiBanner } from './ApiBanner';
import { RankEmblem } from './RankEmblem';

interface OverviewViewProps {
  apiConfigured: boolean | null;
  servers: ServerStatusMap;
  serversLoading: boolean;
  topPlayers: LeaderboardEntry[];
  topPlayersLoading: boolean;
  topPlayersError: { title: string; message: string; code: string } | null;
  liveStreamers: LiveStreamerItem[];
  rateLimit: RateLimitInfo | null;
  recentPlayers: RecentPlayer[];
  searchError: { title: string; message: string; code: string } | null;
  searching: boolean;
  onSearchPlayer: (query: string) => void;
  onSelectPlayerId: (userId: number) => void;
  onRefreshOverview: () => void;
}

export function OverviewView({
  apiConfigured,
  servers,
  serversLoading,
  topPlayers,
  topPlayersLoading,
  topPlayersError,
  liveStreamers,
  rateLimit,
  recentPlayers,
  searchError,
  searching,
  onSearchPlayer,
  onSelectPlayerId,
  onRefreshOverview,
}: OverviewViewProps) {
  const [query, setQuery] = useState('');
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  const serverList = Object.entries(servers).map(([id, info]) => ({ id: Number(id), ...info }));
  const onlineCount = serverList.filter((s) => s.status === 'online').length;
  const topMmr = topPlayers[0]?.ranked?.mmr ?? topPlayers[0]?.score ?? null;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    onSearchPlayer(query.trim());
  };

  return (
    <div className="space-y-8 pb-16">
      {/* Broadcast Hero with Single Focal Anchor: Player Search */}
      <section className="relative overflow-hidden rounded-xl border border-white/[0.08] bg-[#121720]">
        {!heroImgFailed ? (
          <img
            src={HERO_ARENA_IMAGE}
            alt="Critical Ops urban canal tactical arena at twilight"
            referrerPolicy="no-referrer"
            onError={() => setHeroImgFailed(true)}
            className="absolute inset-0 h-full w-full object-cover object-center opacity-50"
          />
        ) : (
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-br from-[#162030] via-[#0F1520] to-[#0A0D12]"
          />
        )}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-[#0A0D12] via-[#0A0D12]/75 to-[#0A0D12]/45"
        />

        <div className="relative z-10 px-6 py-12 sm:px-10 sm:py-16 lg:py-20">
          <div className="max-w-2xl space-y-5">
            <p className="text-xs font-medium tracking-wide text-amber-400">
              Critical Ops Competitive Stats, Squads &amp; Streamer Hub
            </p>
            <h1 className="font-display text-4xl font-bold leading-[1.05] tracking-tight text-white sm:text-5xl lg:text-6xl text-balance">
              Track C-Ops Rating, Ranked Progress &amp; Live Streams
            </h1>
            <p className="max-w-xl text-sm leading-relaxed text-slate-300 sm:text-base">
              Look up any Critical Ops player by In-Game Name or User ID to inspect C-Ops Rating,
              weapon mastery, shareable match scoreboards, and verified community leaderboards.
            </p>

            <form
              onSubmit={handleSubmit}
              className="mt-6 flex flex-col gap-3 sm:flex-row"
              role="search"
              aria-label="Player lookup"
            >
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="In-Game Name or User ID"
                  className="h-12 w-full rounded-lg border border-white/15 bg-[#0A0D12]/90 pl-10 pr-4 text-sm text-white placeholder:text-slate-500 transition-colors focus:border-amber-500 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={searching || !query.trim()}
                className="inline-flex h-12 items-center justify-center gap-2 rounded-lg bg-amber-500 px-6 text-sm font-semibold text-[#0A0D12] transition-colors hover:bg-amber-400 disabled:cursor-not-allowed disabled:bg-white/[0.06] disabled:text-slate-400 disabled:hover:bg-white/[0.06] whitespace-nowrap shrink-0 cursor-pointer"
              >
                {searching ? 'Searching...' : 'Search Player'}
                <ArrowRight className="h-4 w-4" />
              </button>
            </form>

            {recentPlayers.length > 0 && (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 pt-1 text-xs text-slate-400">
                <span className="text-slate-500">Recent:</span>
                {recentPlayers.slice(0, 6).map((rp, idx) => (
                  <span key={rp.userId} className="inline-flex items-center gap-3">
                    {idx > 0 && <span aria-hidden="true" className="text-slate-600">·</span>}
                    <button
                      type="button"
                      onClick={() => onSelectPlayerId(rp.userId)}
                      className="font-medium text-slate-200 transition-colors hover:text-amber-400 cursor-pointer"
                    >
                      {rp.clanTag ? `[${rp.clanTag}] ` : ''}
                      {rp.name}
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {apiConfigured === false && (
        <ApiBanner
          variant="setup"
          title="Connect Your Critical Ops API Token"
          message="Add your Critical Ops Public API v2 key as COPS_API_KEY in environment secrets to load live player stats, leaderboards, and server statuses."
          onRetry={onRefreshOverview}
        />
      )}

      {searchError && (
        <ApiBanner
          title={searchError.title}
          message={searchError.message}
          code={searchError.code}
        />
      )}

      {/* Live Now Strip — hides cleanly if 0 streamers live */}
      {liveStreamers.length > 0 && (
        <section aria-label="Live Critical Ops streams" className="space-y-4">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2.5">
              <Radio className="h-4 w-4 text-emerald-400" />
              <h2 className="font-display text-2xl font-bold tracking-tight text-white">
                Live Now
              </h2>
              <span className="font-mono text-xs text-emerald-400 tabular-nums">
                {liveStreamers.length} streaming
              </span>
            </div>
            <Link
              to="/live"
              className="inline-flex items-center gap-1 text-xs font-semibold text-amber-400 hover:text-amber-300 whitespace-nowrap shrink-0"
            >
              Watch All
              <ChevronRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {liveStreamers.slice(0, 3).map((s) => (
              <Link
                key={s.id}
                to="/live"
                className="group rounded-lg border border-white/[0.08] bg-[#121720] p-4 transition-colors hover:border-amber-500/40"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate font-display text-xl font-bold text-white group-hover:text-amber-400">
                      {s.displayName}
                    </p>
                    <p className="mt-0.5 truncate text-xs text-slate-400">
                      {s.liveState.streamTitle || 'Playing Critical Ops'}
                    </p>
                  </div>
                  <span className="font-mono text-[11px] font-semibold text-emerald-400 shrink-0 tabular-nums">
                    LIVE · {formatNumber(s.liveState.viewerCount)}
                  </span>
                </div>
                <div className="mt-3 flex items-center gap-2 border-t border-white/[0.06] pt-2.5 text-xs text-slate-400">
                  <span className="capitalize">{s.liveState.platform}</span>
                  <span aria-hidden="true">·</span>
                  <span>{s.region}</span>
                  {s.copsStats && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono text-slate-200 tabular-nums">
                        {formatNumber(s.copsStats.mmr)} MMR
                      </span>
                    </>
                  )}
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Compact 4-Column Telemetry Strip */}
      <section aria-label="Live platform metrics" className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Link
          to="/servers"
          className="group rounded-lg border border-white/[0.08] bg-[#121720] p-5 transition-colors hover:border-amber-500/40"
        >
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-400">Game Servers Online</p>
            <ChevronRight className="h-3.5 w-3.5 text-slate-500 group-hover:text-amber-400" />
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold text-white tabular-nums">
            {serversLoading ? (
              <span className="inline-block h-7 w-24 animate-pulse rounded bg-white/10" />
            ) : serverList.length > 0 ? (
              <>
                <span className="text-emerald-400">{onlineCount}</span>
                <span className="text-slate-500"> / {serverList.length}</span>
              </>
            ) : (
              '—'
            )}
          </p>
          <p className="mt-1.5 text-xs text-slate-500">Live regional server directory</p>
        </Link>

        <Link
          to="/leaderboards/global"
          className="group rounded-lg border border-white/[0.08] bg-[#121720] p-5 transition-colors hover:border-amber-500/40"
        >
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-400">Rank #1 Season MMR</p>
            <ChevronRight className="h-3.5 w-3.5 text-slate-500 group-hover:text-amber-400" />
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold text-amber-400 tabular-nums">
            {topPlayersLoading ? (
              <span className="inline-block h-7 w-24 animate-pulse rounded bg-white/10" />
            ) : topMmr !== null ? (
              formatNumber(topMmr)
            ) : (
              '—'
            )}
          </p>
          <p className="mt-1.5 truncate text-xs text-slate-500">
            {topPlayers[0] ? `Leader: ${topPlayers[0].basic_info.name}` : 'Elite Ops Ranked Leaderboard'}
          </p>
        </Link>

        <Link
          to="/live"
          className="group rounded-lg border border-white/[0.08] bg-[#121720] p-5 transition-colors hover:border-amber-500/40"
        >
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-400">Live Streamers Now</p>
            <ChevronRight className="h-3.5 w-3.5 text-slate-500 group-hover:text-amber-400" />
          </div>
          <p className="mt-2 flex items-baseline gap-1.5 font-mono text-2xl font-semibold tabular-nums">
            <span className={liveStreamers.length > 0 ? 'text-emerald-400' : 'text-white'}>
              {liveStreamers.length}
            </span>
            <span className="font-sans text-sm font-medium text-slate-400">Live</span>
          </p>
          <p className="mt-1.5 text-xs text-slate-500">Verified creators &amp; viewer queues</p>
        </Link>

        <Link
          to="/leaderboards"
          className="rounded-lg border border-white/[0.08] bg-[#121720] p-5 hover:border-white/20 transition-colors"
        >
          <p className="text-xs font-medium text-slate-400">Tracked Players</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-white tabular-nums">
            <span className="text-sky-400">{formatNumber(topPlayers.length)}</span>
          </p>
          <p className="mt-1.5 text-xs text-slate-500">Community archive synced</p>
        </Link>
      </section>

      {/* Main Split: Top 5 Ranked Players Preview + Quick Tool Cards */}
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Top 5 Ranked Players */}
        <section className="space-y-4 lg:col-span-7">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-2xl font-bold tracking-tight text-white">
                Top 5 Ranked Players
              </h2>
              <p className="text-xs text-slate-400">
                Live seasonal MMR leaders · Click any player to inspect their career profile
              </p>
            </div>
            <Link
              to="/leaderboards/global"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-400 transition-colors hover:text-amber-300 whitespace-nowrap shrink-0"
            >
              Full Leaderboards
              <ChevronRight className="h-4 w-4" />
            </Link>
          </div>

          {topPlayersError ? (
            <ApiBanner
              title={topPlayersError.title}
              message={topPlayersError.message}
              code={topPlayersError.code}
              onRetry={onRefreshOverview}
            />
          ) : (
            <div className="overflow-x-auto rounded-lg border border-white/[0.08] bg-[#121720]">
              <table className="w-full min-w-[500px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-white/[0.08] text-xs font-medium text-slate-400">
                    <th className="py-3 pl-4 pr-2">#</th>
                    <th className="px-3 py-3">Player</th>
                    <th className="px-3 py-3">Tier</th>
                    <th className="px-3 py-3 text-right">MMR</th>
                    <th className="px-3 py-3 text-right">W / L</th>
                    <th className="py-3 pl-2 pr-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05]">
                  {topPlayersLoading ? (
                    Array.from({ length: 5 }).map((_, idx) => (
                      <tr key={idx}>
                        <td className="py-3.5 pl-4 pr-2">
                          <span className="inline-block h-4 w-6 animate-pulse rounded bg-white/10" />
                        </td>
                        <td className="px-3 py-3.5">
                          <span className="inline-block h-4 w-36 animate-pulse rounded bg-white/10" />
                        </td>
                        <td className="px-3 py-3.5">
                          <span className="inline-block h-4 w-20 animate-pulse rounded bg-white/10" />
                        </td>
                        <td className="px-3 py-3.5 text-right">
                          <span className="inline-block h-4 w-14 animate-pulse rounded bg-white/10" />
                        </td>
                        <td className="px-3 py-3.5 text-right">
                          <span className="inline-block h-4 w-16 animate-pulse rounded bg-white/10" />
                        </td>
                        <td className="py-3.5 pl-2 pr-4 text-right">
                          <span className="inline-block h-4 w-12 animate-pulse rounded bg-white/10" />
                        </td>
                      </tr>
                    ))
                  ) : topPlayers.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-10 text-center text-sm text-slate-400">
                        <Trophy className="mx-auto mb-2 h-6 w-6 text-slate-600" />
                        No leaderboard entries loaded yet.
                      </td>
                    </tr>
                  ) : (
                    topPlayers.slice(0, 5).map((entry) => {
                      const rankLabel = getRankLabel(
                        entry.ranked?.rank ?? 0,
                        entry.ranked?.placement_matches_left ?? 0
                      );
                      return (
                        <tr
                          key={entry.basic_info.user_id}
                          className="transition-colors hover:bg-white/[0.03]"
                        >
                          <td className="py-3 pl-4 pr-2 font-mono text-xs text-slate-400 tabular-nums">
                            {entry.position}
                          </td>
                          <td className="px-3 py-3">
                            <Link
                              to={`/p/${entry.basic_info.user_id}`}
                              className="font-medium text-white transition-colors hover:text-amber-400"
                            >
                              {entry.clan?.basic_info?.tag && (
                                <span className="mr-1.5 font-mono text-xs text-slate-400">
                                  [{entry.clan.basic_info.tag}]
                                </span>
                              )}
                              {entry.basic_info.name}
                            </Link>
                          </td>
                          <td
                            className={`px-3 py-3 text-xs font-medium ${getRankAccentClass(
                              entry.ranked?.rank ?? 0
                            )}`}
                          >
                            <div className="inline-flex items-center gap-2">
                              <RankEmblem
                                rank={entry.ranked?.rank ?? 0}
                                placementMatchesLeft={entry.ranked?.placement_matches_left ?? 0}
                                globalPosition={entry.ranked?.global_position ?? 0}
                                size={22}
                              />
                              <span>{rankLabel}</span>
                            </div>
                          </td>
                          <td className="px-3 py-3 text-right font-mono text-sm font-semibold text-white tabular-nums">
                            {formatNumber(entry.score)}
                          </td>
                          <td className="px-3 py-3 text-right font-mono text-xs text-slate-300 tabular-nums">
                            {entry.ranked ? `${entry.ranked.wins}W / ${entry.ranked.losses}L` : '—'}
                          </td>
                          <td className="py-3 pl-2 pr-4 text-right">
                            <Link
                              to={`/compare?a=${entry.basic_info.user_id}`}
                              className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-slate-400 transition-colors hover:bg-white/[0.06] hover:text-white"
                              title={`Compare ${entry.basic_info.name}`}
                            >
                              <GitCompare className="h-3.5 w-3.5" />
                              Compare
                            </Link>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Quick Tools Launchpad */}
        <section className="space-y-4 lg:col-span-5">
          <div>
            <h2 className="font-display text-2xl font-bold tracking-tight text-white">
              Quick Tools
            </h2>
            <p className="text-xs text-slate-400">
              Jump directly to player utilities, private squads, and server diagnostics
            </p>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-1">
            <Link
              to="/compare"
              className="group flex items-center justify-between gap-4 rounded-lg border border-white/[0.08] bg-[#121720] p-4 transition-colors hover:border-amber-500/40"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-white/[0.04] text-amber-400 shrink-0">
                  <GitCompare className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <p className="font-semibold text-white group-hover:text-amber-400">
                    Compare Players
                  </p>
                  <p className="text-xs text-slate-400">
                    Shareable side-by-side MMR, K/D, and weapon mastery diff
                  </p>
                </div>
              </div>
              <ChevronRight className="h-4 w-4 text-slate-500 group-hover:text-amber-400 shrink-0" />
            </Link>

            <Link
              to="/tools/standing"
              className="group flex items-center justify-between gap-4 rounded-lg border border-white/[0.08] bg-[#121720] p-4 transition-colors hover:border-amber-500/40"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-white/[0.04] text-emerald-400 shrink-0">
                  <ShieldCheck className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <p className="font-semibold text-white group-hover:text-amber-400">
                    Account Standing Checker
                  </p>
                  <p className="text-xs text-slate-400">
                    Verify official ban status and friend/clan invite privacy
                  </p>
                </div>
              </div>
              <ChevronRight className="h-4 w-4 text-slate-500 group-hover:text-amber-400 shrink-0" />
            </Link>

            <Link
              to="/community/squads"
              className="group flex items-center justify-between gap-4 rounded-lg border border-white/[0.08] bg-[#121720] p-4 transition-colors hover:border-amber-500/40"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-white/[0.04] text-sky-400 shrink-0">
                  <Users className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <p className="font-semibold text-white group-hover:text-amber-400">
                    Private Squads &amp; Groups
                  </p>
                  <p className="text-xs text-slate-400">
                    24h / 7d / Season friend leaderboards with invite links
                  </p>
                </div>
              </div>
              <ChevronRight className="h-4 w-4 text-slate-500 group-hover:text-amber-400 shrink-0" />
            </Link>

            <Link
              to="/servers"
              className="group flex items-center justify-between gap-4 rounded-lg border border-white/[0.08] bg-[#121720] p-4 transition-colors hover:border-amber-500/40"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-white/[0.04] text-slate-300 shrink-0">
                  <Server className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <p className="font-semibold text-white group-hover:text-amber-400">
                    Game Server Status
                  </p>
                  <p className="text-xs text-slate-400">
                    Live regional server health and online node status
                  </p>
                </div>
              </div>
              <ChevronRight className="h-4 w-4 text-slate-500 group-hover:text-amber-400 shrink-0" />
            </Link>
          </div>
        </section>
      </div>

      {/* Platform Summary */}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="rounded-lg border border-white/[0.08] bg-[#121720] p-4">
          <h3 className="text-sm font-semibold text-white">
            Critical Ops Stats &amp; Player Lookup
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-slate-400">
            Track C-Ops Rating, ranked MMR history, and weapon mastery across every season.
          </p>
        </div>

        <div className="rounded-lg border border-white/[0.08] bg-[#121720] p-4">
          <h3 className="text-sm font-semibold text-white">
            C-Ops Leaderboards, Meta &amp; Clans
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-slate-400">
            Browse India, SEA, EU, and NA rankings, map meta, and pre-scrim scouting data.
          </p>
        </div>

        <div className="rounded-lg border border-white/[0.08] bg-[#121720] p-4">
          <h3 className="text-sm font-semibold text-white">
            Live Streamers &amp; OBS Overlays
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-slate-400">
            Showcase YouTube, Twitch, and Kick streams with Nightbot/BotRix commands and viewer queues.
          </p>
        </div>
      </section>
    </div>
  );
}
