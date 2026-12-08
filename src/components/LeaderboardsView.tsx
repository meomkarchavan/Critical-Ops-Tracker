import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  GitCompare,
  Layers,
  RefreshCw,
  Trophy,
  Users,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  LEADERBOARD_RANK_FILTERS,
  LEADERBOARD_TYPE_OPTIONS,
  computeWinRate,
  formatDecimal,
  formatNumber,
  getRankAccentClass,
  getRankLabel,
} from '../lib/constants';
import {
  aggregateClansFromLeaderboard,
  fetchLeaderboard,
  getHumanErrorMessage,
} from '../lib/copsApi';
import { fetchClanStandings, type ClanLeaderboardItem } from '../lib/hubApi';
import type { LeaderboardEntry, LeaderboardType } from '../lib/types';
import { ApiBanner } from './ApiBanner';
import { RankEmblem } from './RankEmblem';

interface LeaderboardsViewProps {
  section?: 'global' | 'clans';
  onSelectPlayerId: (userId: number) => void;
  onComparePlayer: (query: string) => void;
}

export function LeaderboardsView({
  section,
  onSelectPlayerId,
  onComparePlayer,
}: LeaderboardsViewProps) {
  const [internalSubTab, setInternalSubTab] = useState<'players' | 'clans'>('players');
  const subTab: 'players' | 'clans' =
    section === 'clans' ? 'clans' : section === 'global' ? 'players' : internalSubTab;
  const [lbType, setLbType] = useState<LeaderboardType>('mmr');
  const [rankFilter, setRankFilter] = useState<string>('');
  const [page, setPage] = useState<number>(1);
  const [clanPeriod, setClanPeriod] = useState<'weekly' | 'season'>('weekly');
  const [dbClans, setDbClans] = useState<ClanLeaderboardItem[]>([]);
  const [dbClansLoading, setDbClansLoading] = useState(false);

  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);

  useEffect(() => {
    if (subTab !== 'clans') return;
    let cancelled = false;
    setDbClansLoading(true);
    fetchClanStandings(clanPeriod)
      .then((res) => {
        if (!cancelled) setDbClans(res.clans);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setDbClansLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [subTab, clanPeriod]);
  const [leaderboardSize, setLeaderboardSize] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<{ title: string; message: string; code: string } | null>(null);

  // Multi-page clan aggregation pool
  const [clanPoolEntries, setClanPoolEntries] = useState<LeaderboardEntry[]>([]);
  const [clanPagesScanned, setClanPagesScanned] = useState<number>(0);
  const [scanningClans, setScanningClans] = useState<boolean>(false);
  const [expandedClanId, setExpandedClanId] = useState<number | null>(null);

  const activeMetricOption =
    LEADERBOARD_TYPE_OPTIONS.find((opt) => opt.value === lbType) ?? LEADERBOARD_TYPE_OPTIONS[0];

  const loadLeaderboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const rankNum = rankFilter === '' ? null : Number(rankFilter);
      const data = await fetchLeaderboard(lbType, page, rankNum);
      setEntries(data.entries ?? []);
      setLeaderboardSize(data.leaderboard_size ?? 0);
      if (page === 1) {
        setClanPoolEntries(data.entries ?? []);
        setClanPagesScanned(1);
      }
    } catch (err) {
      setError(getHumanErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [lbType, page, rankFilter]);

  useEffect(() => {
    loadLeaderboard();
  }, [loadLeaderboard]);

  const handleScanTop50Clans = async () => {
    setScanningClans(true);
    setError(null);
    try {
      const rankNum = rankFilter === '' ? null : Number(rankFilter);
      const pagesToFetch = [1, 2, 3, 4, 5];
      const combined: LeaderboardEntry[] = [];
      let scanned = 0;

      for (const p of pagesToFetch) {
        const res = await fetchLeaderboard(lbType, p, rankNum);
        if (!res.entries || res.entries.length === 0) break;
        combined.push(...res.entries);
        scanned += 1;
      }

      setClanPoolEntries(combined);
      setClanPagesScanned(scanned);
    } catch (err) {
      setError(getHumanErrorMessage(err));
    } finally {
      setScanningClans(false);
    }
  };

  const clanStandings = useMemo(
    () => aggregateClansFromLeaderboard(clanPoolEntries),
    [clanPoolEntries]
  );

  const totalPages = Math.max(1, Math.ceil(leaderboardSize / 10));

  return (
    <div className={section ? 'space-y-5' : 'space-y-6 pb-16'}>
      {/* Header & Controls */}
      {!section ? (
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <h1 className="font-display text-3xl font-bold tracking-tight text-white sm:text-4xl">
              Ranked Leaderboards &amp; Clan Standings
            </h1>
            <p className="mt-1 text-sm text-slate-400">
              Live seasonal standings from Critical Ops ·{' '}
              <span className="font-mono text-slate-200 tabular-nums">
                {formatNumber(leaderboardSize)}
              </span>{' '}
              ranked players in current filter
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1 rounded-lg border border-white/[0.08] bg-[#121720] p-1">
              <button
                type="button"
                onClick={() => setInternalSubTab('players')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  subTab === 'players'
                    ? 'bg-amber-500 text-[#0A0D12]'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Trophy className="h-3.5 w-3.5" />
                Players
              </button>
              <button
                type="button"
                onClick={() => setInternalSubTab('clans')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  subTab === 'clans'
                    ? 'bg-amber-500 text-[#0A0D12]'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Users className="h-3.5 w-3.5" />
                Clans ({clanStandings.length})
              </button>
            </div>

            <button
              type="button"
              onClick={loadLeaderboard}
              disabled={loading}
              className="inline-flex h-9 items-center gap-1.5 rounded-md border border-white/[0.08] bg-[#121720] px-3 text-xs font-medium text-slate-300 transition-colors hover:bg-white/[0.05] hover:text-white cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-slate-400">
            Live seasonal standings from Critical Ops ·{' '}
            <span className="font-mono text-slate-200 tabular-nums">
              {formatNumber(leaderboardSize)}
            </span>{' '}
            ranked players in current filter
          </p>
          <button
            type="button"
            onClick={loadLeaderboard}
            disabled={loading}
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-white/[0.08] bg-[#121720] px-3 text-xs font-medium text-slate-300 transition-colors hover:bg-white/[0.05] hover:text-white cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      )}

      {/* Filter Bar */}
      <div className="space-y-3 rounded-lg border border-white/[0.08] bg-[#121720] p-4">
        <div className="flex flex-wrap items-center gap-1.5">
          {LEADERBOARD_TYPE_OPTIONS.map((opt) => {
            const active = lbType === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => {
                  setLbType(opt.value);
                  setPage(1);
                }}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-white/[0.12] text-white'
                    : 'text-slate-400 hover:bg-white/[0.04] hover:text-slate-200'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 border-t border-white/[0.06] pt-3">
          {LEADERBOARD_RANK_FILTERS.map((rf) => {
            const active = rankFilter === rf.value;
            return (
              <button
                key={rf.value || 'all'}
                type="button"
                onClick={() => {
                  setRankFilter(rf.value);
                  setPage(1);
                }}
                className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'border-amber-500/60 bg-amber-500/15 text-amber-300'
                    : 'border-white/[0.06] bg-[#0A0D12] text-slate-400 hover:border-white/15 hover:text-slate-200'
                }`}
              >
                {rf.value !== '' && <RankEmblem rank={Number(rf.value)} size={18} />}
                <span>{rf.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {error && (
        <ApiBanner
          title={error.title}
          message={error.message}
          code={error.code}
          onRetry={loadLeaderboard}
        />
      )}

      {/* Players Table */}
      {subTab === 'players' && (
        <div className="space-y-4">
          {/* Mobile Cards */}
          <div className="block sm:hidden rounded-lg border border-white/[0.08] bg-[#121720] divide-y divide-white/[0.06]">
            {loading ? (
              Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="p-4">
                  <div className="h-14 animate-pulse rounded bg-white/10" />
                </div>
              ))
            ) : entries.length === 0 ? (
              <div className="px-4 py-12 text-center text-sm text-slate-400">
                No players found for this leaderboard page and rank tier.
              </div>
            ) : (
              entries.map((entry) => {
                const wins = entry.ranked?.wins ?? 0;
                const losses = entry.ranked?.losses ?? 0;
                const winRate = computeWinRate(wins, losses);
                const tierLabel = getRankLabel(
                  entry.ranked?.rank ?? 0,
                  entry.ranked?.placement_matches_left ?? 0
                );

                return (
                  <div
                    key={`${entry.position}-${entry.basic_info.user_id}`}
                    className="p-4 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-mono text-xs font-semibold text-slate-300 tabular-nums shrink-0">
                          #{formatNumber(entry.position)}
                        </span>
                        <RankEmblem
                          rank={entry.ranked?.rank ?? 0}
                          placementMatchesLeft={entry.ranked?.placement_matches_left ?? 0}
                          globalPosition={entry.ranked?.global_position ?? 0}
                          size={22}
                        />
                        <button
                          type="button"
                          onClick={() => onSelectPlayerId(entry.basic_info.user_id)}
                          className="font-medium text-sm text-white hover:text-amber-400 truncate cursor-pointer text-left"
                        >
                          {entry.basic_info.name}
                        </button>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => onComparePlayer(String(entry.basic_info.user_id))}
                          className="rounded p-1.5 text-slate-400 hover:bg-white/[0.06] hover:text-amber-400 cursor-pointer"
                          title="Compare player"
                        >
                          <GitCompare className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-xs text-slate-400">
                      <div className="flex items-center gap-2 truncate">
                        {entry.clan?.basic_info ? (
                          <Link
                            to={`/clan/${encodeURIComponent(
                              entry.clan.basic_info.id
                                ? String(entry.clan.basic_info.id)
                                : entry.clan.basic_info.tag
                            )}`}
                            className="font-mono text-amber-400/90 hover:underline"
                          >
                            [{entry.clan.basic_info.tag}]
                          </Link>
                        ) : null}
                        <span className={getRankAccentClass(entry.ranked?.rank ?? 0)}>
                          {tierLabel}
                        </span>
                      </div>
                      <span className="font-mono text-[11px] text-slate-500 tabular-nums shrink-0">
                        Lvl {entry.basic_info.player_level?.level ?? '—'}
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-2 rounded-lg bg-[#0F141C] px-3 py-2 text-xs">
                      <div>
                        <div className="text-[10px] uppercase tracking-wider text-slate-500">
                          {activeMetricOption.unit}
                        </div>
                        <div className="font-mono font-semibold text-white tabular-nums">
                          {formatNumber(entry.score)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] uppercase tracking-wider text-slate-500">
                          MMR
                        </div>
                        <div className="font-mono text-slate-300 tabular-nums">
                          {formatNumber(entry.ranked?.mmr)}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-[10px] uppercase tracking-wider text-slate-500">
                          Win Rate
                        </div>
                        <div className="font-mono tabular-nums">
                          <span className={winRate >= 55 ? 'text-emerald-400' : 'text-slate-300'}>
                            {formatDecimal(winRate, 1)}%
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Desktop Table */}
          <div className="hidden sm:block overflow-x-auto rounded-lg border border-white/[0.08] bg-[#121720]">
            <table className="w-full min-w-[700px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-white/[0.08] text-xs font-medium text-slate-400">
                  <th className="py-3 pl-4 pr-2">Rank</th>
                  <th className="px-3 py-3">Player</th>
                  <th className="px-3 py-3">Clan</th>
                  <th className="px-3 py-3">Tier</th>
                  <th className="px-3 py-3 text-right">{activeMetricOption.unit}</th>
                  {lbType !== 'mmr' && <th className="px-3 py-3 text-right">Season MMR</th>}
                  <th className="px-3 py-3 text-right">Win Rate</th>
                  <th className="py-3 pl-2 pr-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {loading ? (
                  Array.from({ length: 10 }).map((_, i) => (
                    <tr key={i}>
                      <td colSpan={lbType === 'mmr' ? 7 : 8} className="px-4 py-3.5">
                        <span className="inline-block h-4 w-full animate-pulse rounded bg-white/10" />
                      </td>
                    </tr>
                  ))
                ) : entries.length === 0 ? (
                  <tr>
                    <td colSpan={lbType === 'mmr' ? 7 : 8} className="px-4 py-12 text-center text-sm text-slate-400">
                      No players found for this leaderboard page and rank tier.
                    </td>
                  </tr>
                ) : (
                  entries.map((entry) => {
                    const wins = entry.ranked?.wins ?? 0;
                    const losses = entry.ranked?.losses ?? 0;
                    const winRate = computeWinRate(wins, losses);
                    const tierLabel = getRankLabel(
                      entry.ranked?.rank ?? 0,
                      entry.ranked?.placement_matches_left ?? 0
                    );

                    return (
                      <tr
                        key={`${entry.position}-${entry.basic_info.user_id}`}
                        className="transition-colors hover:bg-white/[0.03]"
                      >
                        <td className="py-3 pl-4 pr-2 font-mono text-xs font-semibold text-slate-300 tabular-nums">
                          #{formatNumber(entry.position)}
                        </td>
                        <td className="px-3 py-3">
                          <button
                            type="button"
                            onClick={() => onSelectPlayerId(entry.basic_info.user_id)}
                            className="font-medium text-white transition-colors hover:text-amber-400 cursor-pointer"
                          >
                            {entry.basic_info.name}
                          </button>
                          <span className="ml-2 font-mono text-[11px] text-slate-500 tabular-nums">
                            Lvl {entry.basic_info.player_level?.level ?? '—'}
                          </span>
                        </td>
                        <td className="px-3 py-3 text-xs text-slate-300">
                          {entry.clan?.basic_info ? (
                            <Link
                              to={`/clan/${encodeURIComponent(
                                entry.clan.basic_info.id
                                  ? String(entry.clan.basic_info.id)
                                  : entry.clan.basic_info.tag
                              )}`}
                              className="hover:underline"
                            >
                              <span className="font-mono text-amber-400/90">
                                [{entry.clan.basic_info.tag}]
                              </span>{' '}
                              <span className="text-slate-400 hover:text-slate-200">
                                {entry.clan.basic_info.name}
                              </span>
                            </Link>
                          ) : (
                            <span className="text-slate-600">—</span>
                          )}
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
                            <span>{tierLabel}</span>
                          </div>
                        </td>
                        <td className="px-3 py-3 text-right font-mono text-sm font-semibold text-white tabular-nums">
                          {formatNumber(entry.score)}
                        </td>
                        {lbType !== 'mmr' && (
                          <td className="px-3 py-3 text-right font-mono text-xs text-slate-300 tabular-nums">
                            {formatNumber(entry.ranked?.mmr)}
                          </td>
                        )}
                        <td className="px-3 py-3 text-right font-mono text-xs text-slate-300 tabular-nums">
                          <span className={winRate >= 55 ? 'text-emerald-400' : 'text-slate-300'}>
                            {formatDecimal(winRate, 1)}%
                          </span>
                          <span className="ml-1.5 text-slate-500">
                            ({wins}W/{losses}L)
                          </span>
                        </td>
                        <td className="py-3 pl-2 pr-4 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => onSelectPlayerId(entry.basic_info.user_id)}
                              className="rounded px-2 py-1 text-xs font-medium text-slate-300 hover:bg-white/[0.06] hover:text-white cursor-pointer"
                            >
                              Profile
                            </button>
                            <button
                              type="button"
                              onClick={() => onComparePlayer(String(entry.basic_info.user_id))}
                              className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-slate-400 hover:bg-white/[0.06] hover:text-amber-400 cursor-pointer"
                              title="Compare player"
                            >
                              <GitCompare className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          <div className="flex items-center justify-between gap-4 text-xs text-slate-400">
            <span className="font-mono tabular-nums">
              Page {formatNumber(page)} of {formatNumber(totalPages)}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1 || loading}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-[#121720] px-3 py-1.5 font-medium text-slate-200 transition-colors hover:bg-white/[0.06] disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                Previous
              </button>
              <button
                type="button"
                disabled={page >= totalPages || entries.length < 10 || loading}
                onClick={() => setPage((p) => p + 1)}
                className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-[#121720] px-3 py-1.5 font-medium text-slate-200 transition-colors hover:bg-white/[0.06] disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
              >
                Next
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Clan vs. Clan Standings (PostgreSQL Indexed Rosters + Live Leaderboard Presence) */}
      {subTab === 'clans' && (
        <div className="space-y-6">
          {/* Indexed PostgreSQL Clan vs. Clan Standings */}
          <section className="rounded-xl border border-white/[0.08] bg-[#121720] overflow-hidden">
            <div className="flex flex-col gap-3 border-b border-white/[0.08] p-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-sm font-bold text-white">
                  Clan vs. Clan Standings &amp; Pre-Scrim Index
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Powered by indexed clan rosters in PostgreSQL. Click any clan to open its Pre-Scrim Scouting Report.
                </p>
              </div>
              <div className="inline-flex rounded-lg border border-white/10 bg-[#0A0D12] p-0.5 text-xs shrink-0">
                <button
                  type="button"
                  onClick={() => setClanPeriod('weekly')}
                  className={`px-3 py-1.5 rounded-md font-semibold whitespace-nowrap cursor-pointer ${
                    clanPeriod === 'weekly'
                      ? 'bg-amber-500 text-[#0A0D12]'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Weekly Clan vs. Clan
                </button>
                <button
                  type="button"
                  onClick={() => setClanPeriod('season')}
                  className={`px-3 py-1.5 rounded-md font-semibold whitespace-nowrap cursor-pointer ${
                    clanPeriod === 'season'
                      ? 'bg-amber-500 text-[#0A0D12]'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Season Avg MMR
                </button>
              </div>
            </div>

            {dbClansLoading ? (
              <div className="p-8 text-center text-xs text-slate-400">Loading indexed clan standings...</div>
            ) : dbClans.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-400">
                No indexed clans yet. Browse global leaderboards or search players to automatically build the clan index.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#0D1118] text-[11px] uppercase tracking-wider text-slate-400 border-b border-white/[0.06]">
                    <tr>
                      <th className="py-3 pl-4 pr-2">#</th>
                      <th className="px-3 py-3">Clan</th>
                      <th className="px-3 py-3 text-right">Members</th>
                      <th className="px-3 py-3 text-right">Avg MMR</th>
                      <th className="px-3 py-3 text-right">C-Ops Rating</th>
                      <th className="px-3 py-3 text-right">
                        {clanPeriod === 'weekly' ? '7d MMR Δ' : 'Season W–L'}
                      </th>
                      <th className="py-3 pl-3 pr-4 text-right">Scouting</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.05]">
                    {dbClans.map((c, idx) => (
                      <tr key={c.clanId} className="hover:bg-white/[0.03] transition-colors">
                        <td className="py-3 pl-4 pr-2 font-mono text-slate-500 tabular-nums">
                          #{idx + 1}
                        </td>
                        <td className="px-3 py-3">
                          <Link
                            to={`/clan/${encodeURIComponent(c.clanId)}`}
                            className="font-semibold text-white hover:text-amber-400"
                          >
                            <span className="font-mono text-amber-400 mr-1.5">[{c.tag}]</span>
                            {c.name}
                          </Link>
                          <span className="ml-2 text-[11px] text-slate-500">{c.region}</span>
                        </td>
                        <td className="px-3 py-3 text-right font-mono text-slate-300 tabular-nums">
                          {c.memberCount}
                        </td>
                        <td className="px-3 py-3 text-right font-mono font-bold text-white tabular-nums">
                          {formatNumber(c.avgMmr)}
                        </td>
                        <td className="px-3 py-3 text-right font-mono text-slate-200 tabular-nums">
                          {c.avgCopsRating !== null ? c.avgCopsRating.toFixed(2) : '—'}
                        </td>
                        <td className="px-3 py-3 text-right font-mono tabular-nums">
                          {clanPeriod === 'weekly' ? (
                            <span
                              className={
                                c.weeklyMmrGained > 0
                                  ? 'text-emerald-400 font-semibold'
                                  : c.weeklyMmrGained < 0
                                    ? 'text-red-400'
                                    : 'text-slate-400'
                              }
                            >
                              {c.weeklyMmrGained > 0 ? `+${c.weeklyMmrGained}` : c.weeklyMmrGained} ({c.weeklyWins}W)
                            </span>
                          ) : (
                            <span className="text-slate-300">
                              {formatNumber(c.seasonWins)}W–{formatNumber(c.seasonLosses)}L
                            </span>
                          )}
                        </td>
                        <td className="py-3 pl-3 pr-4 text-right">
                          <Link
                            to={`/clan/${encodeURIComponent(c.clanId)}`}
                            className="inline-flex items-center rounded-md border border-amber-500/35 bg-amber-500/10 px-2.5 py-1 text-[11px] font-semibold text-amber-300 hover:bg-amber-500/20 whitespace-nowrap"
                          >
                            Scout →
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Live Leaderboard Presence Scanner */}
          <div className="flex flex-col gap-3 rounded-lg border border-white/[0.08] bg-[#121720] p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-0.5">
              <p className="text-sm font-semibold text-white">
                Live Clan Presence on {activeMetricOption.label} Leaderboard
              </p>
              <p className="text-xs text-slate-400">
                Aggregated from {clanPoolEntries.length} ranked players across {clanPagesScanned}{' '}
                scanned page{clanPagesScanned === 1 ? '' : 's'}. Scan deeper to automatically index more clan rosters.
              </p>
            </div>
            <button
              type="button"
              onClick={handleScanTop50Clans}
              disabled={scanningClans}
              className="inline-flex items-center gap-2 self-start rounded-md bg-amber-500 px-4 py-2 text-xs font-semibold text-[#0A0D12] transition-colors hover:bg-amber-400 disabled:opacity-50 whitespace-nowrap shrink-0 sm:self-center cursor-pointer"
            >
              <Layers className="h-3.5 w-3.5" />
              {scanningClans ? 'Scanning Top 50...' : 'Scan Top 50 Players'}
            </button>
          </div>

          {clanStandings.length === 0 ? (
            <div className="rounded-lg border border-white/[0.08] bg-[#121720] px-6 py-12 text-center text-sm text-slate-400">
              No clan memberships found on the scanned leaderboard pages yet.
            </div>
          ) : (
            <div className="divide-y divide-white/[0.06] overflow-hidden rounded-lg border border-white/[0.08] bg-[#121720]">
              {clanStandings.map((cs, index) => {
                const isExpanded = expandedClanId === cs.clan.id;
                return (
                  <div key={cs.clan.id}>
                    <button
                      type="button"
                      onClick={() => setExpandedClanId(isExpanded ? null : cs.clan.id)}
                      className="flex w-full items-center justify-between gap-4 px-4 py-3.5 text-left transition-colors hover:bg-white/[0.03] cursor-pointer"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-x-2.5">
                          <span className="font-mono text-xs text-slate-500 tabular-nums">
                            #{index + 1}
                          </span>
                          <span className="font-mono text-sm font-semibold text-amber-400">
                            [{cs.clan.tag}]
                          </span>
                          <span className="font-medium text-white">{cs.clan.name}</span>
                        </div>
                        <p className="text-xs text-slate-400">
                          {cs.memberCount} ranked member{cs.memberCount === 1 ? '' : 's'} · Best
                          rank #{cs.topPosition} ({cs.topPlayerName})
                        </p>
                      </div>

                      <div className="flex items-center gap-6 shrink-0">
                        <div className="text-right">
                          <p className="text-[11px] text-slate-500">Avg MMR</p>
                          <p className="font-mono text-sm font-semibold text-white tabular-nums">
                            {formatNumber(cs.avgMmr)}
                          </p>
                        </div>
                        <div className="hidden text-right sm:block">
                          <p className="text-[11px] text-slate-500">
                            Total {activeMetricOption.unit}
                          </p>
                          <p className="font-mono text-sm font-semibold text-amber-400 tabular-nums">
                            {formatNumber(cs.totalScore)}
                          </p>
                        </div>
                        <span className="text-slate-400">
                          {isExpanded ? (
                            <ChevronUp className="h-4 w-4" />
                          ) : (
                            <ChevronDown className="h-4 w-4" />
                          )}
                        </span>
                      </div>
                    </button>

                    {isExpanded && (
                      <div className="border-t border-white/[0.06] bg-[#0D1118] px-4 py-3 sm:px-6">
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                          {cs.members.map((m) => (
                            <button
                              key={m.userId}
                              type="button"
                              onClick={() => onSelectPlayerId(m.userId)}
                              className="flex items-center justify-between rounded-md border border-white/[0.06] bg-[#121720] px-3 py-2 text-left text-xs transition-colors hover:border-amber-500/40 cursor-pointer"
                            >
                              <span className="font-medium text-white">
                                <span className="mr-1.5 font-mono text-slate-500">
                                  #{m.position}
                                </span>
                                {m.name}
                              </span>
                              <span className="font-mono text-slate-300 tabular-nums">
                                {formatNumber(m.score)}
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
