import {
  ArrowRight,
  ChevronRight,
  GitCompare,
  RefreshCw,
  Search,
  Server,
  Trophy,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import {
  HERO_ARENA_IMAGE,
  formatNumber,
  getRankAccentClass,
  getRankLabel,
} from '../lib/constants';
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
  serversError: { title: string; message: string; code: string } | null;
  topPlayers: LeaderboardEntry[];
  topPlayersLoading: boolean;
  topPlayersError: { title: string; message: string; code: string } | null;
  activeRoomsCount: number;
  rateLimit: RateLimitInfo | null;
  recentPlayers: RecentPlayer[];
  searchError: { title: string; message: string; code: string } | null;
  searching: boolean;
  onSearchPlayer: (query: string) => void;
  onSelectPlayerId: (userId: number) => void;
  onComparePlayer: (query: string) => void;
  onOpenLeaderboards: () => void;
  onHostOnServer: (serverId: number) => void;
  onRefreshOverview: () => void;
}

export function OverviewView({
  apiConfigured,
  servers,
  serversLoading,
  serversError,
  topPlayers,
  topPlayersLoading,
  topPlayersError,
  activeRoomsCount,
  rateLimit,
  recentPlayers,
  searchError,
  searching,
  onSearchPlayer,
  onSelectPlayerId,
  onComparePlayer,
  onOpenLeaderboards,
  onHostOnServer,
  onRefreshOverview,
}: OverviewViewProps) {
  const [query, setQuery] = useState('');
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  const serverList = Object.entries(servers)
    .map(([id, info]) => ({ id: Number(id), ...info }))
    .sort((a, b) => a.name.localeCompare(b.name));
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
              Critical Ops Public API v2 · Stats, Leaderboards & Autohost
            </p>
            <h1 className="font-display text-4xl font-bold leading-[1.05] tracking-tight text-white sm:text-5xl lg:text-6xl">
              Track Competitive Performance & Host Custom Matches
            </h1>
            <p className="max-w-xl text-sm leading-relaxed text-slate-300 sm:text-base">
              Look up any Critical Ops player by In-Game Name or User ID to inspect seasonal K/D,
              weapon headshot accuracy, full match scoreboards, and live custom room lobbies.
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
                  placeholder="Enter In-Game Name or numeric User ID..."
                  className="h-12 w-full rounded-lg border border-white/15 bg-[#0A0D12]/90 pl-10 pr-4 text-sm text-white placeholder:text-slate-500 transition-colors focus:border-amber-500 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={searching || !query.trim()}
                className="inline-flex h-12 items-center justify-center gap-2 rounded-lg bg-amber-500 px-6 text-sm font-semibold text-[#0A0D12] transition-colors hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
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
          message="Add your Critical Ops Public API v2 key as COPS_API_KEY in AI Studio Secrets (Settings → Secrets) to load live player stats, leaderboards, server statuses, and custom rooms. Your token stays strictly on the server."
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

      {/* Full-Width 4-Column Telemetry Strip */}
      <section aria-label="Live platform metrics" className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-lg border border-white/[0.08] bg-[#121720] p-5">
          <p className="text-xs font-medium text-slate-400">Game Servers Online</p>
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
          <p className="mt-1.5 text-xs text-slate-500">Live Critical Force regional nodes</p>
        </div>

        <div className="rounded-lg border border-white/[0.08] bg-[#121720] p-5">
          <p className="text-xs font-medium text-slate-400">Rank #1 Season MMR</p>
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
        </div>

        <div className="rounded-lg border border-white/[0.08] bg-[#121720] p-5">
          <p className="text-xs font-medium text-slate-400">Custom Room Autohost</p>
          <p className="mt-2 font-display text-2xl font-bold text-amber-400">
            {activeRoomsCount > 0 ? `${activeRoomsCount} Active` : 'Coming Soon'}
          </p>
          <p className="mt-1.5 text-xs text-slate-500">
            Lobby planner live · Automated hosting pending partner access
          </p>
        </div>

        <div className="rounded-lg border border-white/[0.08] bg-[#121720] p-5">
          <p className="text-xs font-medium text-slate-400">API Quota Remaining</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-white tabular-nums">
            {rateLimit ? (
              <>
                <span className={rateLimit.remaining < 10 ? 'text-amber-400' : 'text-sky-400'}>
                  {rateLimit.remaining}
                </span>
                <span className="text-slate-500"> / {rateLimit.limit}</span>
              </>
            ) : (
              '—'
            )}
          </p>
          <p className="mt-1.5 text-xs text-slate-500">Wall-clock per-minute request budget</p>
        </div>
      </section>

      {/* Main Split: Top Elite Ops Table + Live Regional Game Servers */}
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Top Ranked Players */}
        <section className="space-y-4 lg:col-span-7">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-2xl font-bold tracking-tight text-white">
                Top Ranked Players
              </h2>
              <p className="text-xs text-slate-400">
                Live seasonal MMR leaders · Click any player to open their full career profile
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenLeaderboards}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-400 transition-colors hover:text-amber-300 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Full Leaderboards
              <ChevronRight className="h-4 w-4" />
            </button>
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
              <table className="w-full min-w-[540px] border-collapse text-left text-sm">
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
                    Array.from({ length: 6 }).map((_, idx) => (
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
                    topPlayers.slice(0, 10).map((entry) => {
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
                            <button
                              type="button"
                              onClick={() => onSelectPlayerId(entry.basic_info.user_id)}
                              className="text-left font-medium text-white transition-colors hover:text-amber-400 cursor-pointer"
                            >
                              {entry.clan?.basic_info?.tag && (
                                <span className="mr-1.5 font-mono text-xs text-slate-400">
                                  [{entry.clan.basic_info.tag}]
                                </span>
                              )}
                              {entry.basic_info.name}
                            </button>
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
                                size={24}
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
                            <button
                              type="button"
                              onClick={() => onComparePlayer(String(entry.basic_info.user_id))}
                              className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-slate-400 transition-colors hover:bg-white/[0.06] hover:text-white cursor-pointer"
                              title={`Compare ${entry.basic_info.name}`}
                            >
                              <GitCompare className="h-3.5 w-3.5" />
                              Compare
                            </button>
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

        {/* Live Regional Servers */}
        <section className="space-y-4 lg:col-span-5">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-2xl font-bold tracking-tight text-white">
                Regional Game Servers
              </h2>
              <p className="text-xs text-slate-400">
                Real-time node status for custom room Autohost deployment
              </p>
            </div>
            <button
              type="button"
              onClick={onRefreshOverview}
              className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.08] bg-[#121720] px-3 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:bg-white/[0.05] hover:text-white cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </button>
          </div>

          {serversError ? (
            <ApiBanner
              title={serversError.title}
              message={serversError.message}
              code={serversError.code}
              onRetry={onRefreshOverview}
            />
          ) : (
            <div className="rounded-lg border border-white/[0.08] bg-[#121720] divide-y divide-white/[0.05]">
              {serversLoading ? (
                Array.from({ length: 6 }).map((_, idx) => (
                  <div key={idx} className="flex items-center justify-between px-4 py-3.5">
                    <span className="h-4 w-28 animate-pulse rounded bg-white/10" />
                    <span className="h-4 w-20 animate-pulse rounded bg-white/10" />
                  </div>
                ))
              ) : serverList.length === 0 ? (
                <div className="px-4 py-10 text-center text-sm text-slate-400">
                  <Server className="mx-auto mb-2 h-6 w-6 text-slate-600" />
                  Server directory unavailable.
                </div>
              ) : (
                serverList.map((srv) => {
                  const isOnline = srv.status === 'online';
                  return (
                    <div
                      key={srv.id}
                      className="flex items-center justify-between gap-3 px-4 py-3 text-sm transition-colors hover:bg-white/[0.02]"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-medium text-white">{srv.name}</p>
                        <p className="font-mono text-xs text-slate-500 tabular-nums">
                          Server ID {srv.id}
                        </p>
                      </div>
                      <div className="flex items-center gap-4 shrink-0">
                        <span
                          className={`text-xs font-medium ${
                            isOnline ? 'text-emerald-400' : 'text-red-400'
                          }`}
                        >
                          {isOnline ? 'Online' : 'Offline'}
                        </span>
                        <button
                          type="button"
                          disabled={!isOnline}
                          onClick={() => onHostOnServer(srv.id)}
                          className="rounded-md border border-white/10 bg-white/[0.04] px-2.5 py-1 text-xs font-medium text-slate-200 transition-colors hover:border-amber-500/40 hover:text-amber-400 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap cursor-pointer"
                        >
                          Lobby Setup
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
