import React, { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  ArrowUpDown,
  CheckCircle2,
  Gamepad2,
  Keyboard,
  MapPin,
  Search,
  Shield,
  Smartphone,
  Target,
  Users,
} from 'lucide-react';
import {
  fetchClanScoutingReport,
  type ClanScoutingReportData,
} from '../lib/hubApi';
import { formatNumber, getRankLabel } from '../lib/constants';

export const ClanDetailView: React.FC = () => {
  const { clanId } = useParams<{ clanId: string }>();
  const [data, setData] = useState<ClanScoutingReportData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [rosterSearch, setRosterSearch] = useState('');
  const [sortKey, setSortKey] = useState<'username' | 'rank' | 'mmr' | 'rating' | 'wins'>('mmr');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const handleSort = (key: 'username' | 'rank' | 'mmr' | 'rating' | 'wins') => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir(key === 'username' ? 'asc' : 'desc');
    }
  };

  const filteredRoster = useMemo(() => {
    const list = data?.roster ?? [];
    const q = rosterSearch.trim().toLowerCase();
    const filtered = q ? list.filter((p) => p.username.toLowerCase().includes(q)) : list;
    return [...filtered].sort((a, b) => {
      let cmp = 0;
      switch (sortKey) {
        case 'username':
          cmp = a.username.localeCompare(b.username);
          break;
        case 'rank':
          cmp = (a.currentRank ?? 0) - (b.currentRank ?? 0);
          break;
        case 'mmr':
          cmp = a.currentMmr - b.currentMmr;
          break;
        case 'rating':
          cmp = (a.avgCopsRating ?? -1) - (b.avgCopsRating ?? -1);
          break;
        case 'wins':
          cmp = a.rankedWins - b.rankedWins;
          break;
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [data?.roster, rosterSearch, sortKey, sortDir]);

  useEffect(() => {
    if (!clanId) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetchClanScoutingReport(clanId)
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to load clan scouting report.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [clanId]);

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-28 rounded-xl bg-[#121720] border border-white/[0.08] animate-pulse" />
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="h-64 rounded-xl bg-[#121720] border border-white/[0.08] animate-pulse" />
          <div className="h-64 rounded-xl bg-[#121720] border border-white/[0.08] animate-pulse" />
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="rounded-xl bg-[#121720] border border-white/[0.08] p-8 text-center space-y-3">
        <Shield className="w-8 h-8 text-slate-600 mx-auto" />
        <h2 className="font-display text-lg font-bold text-slate-100">Clan Not Indexed Yet</h2>
        <p className="text-sm text-slate-400 max-w-md mx-auto">
          {error ?? 'This clan will appear automatically once any member profile is searched or synced.'}
        </p>
        <Link
          to="/leaderboards/clans"
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-amber-500 text-slate-950"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to Clan Standings
        </Link>
      </div>
    );
  }

  const { clan, overview, roster, scouting } = data;

  return (
    <div className="space-y-6">
      {/* Breadcrumb & Header */}
      <div>
        <Link
          to="/leaderboards/clans"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-amber-400 mb-3"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Clan Standings
        </Link>

        <div className="rounded-xl bg-[#121720] border border-white/[0.08] p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <span className="font-mono text-sm font-bold px-2.5 py-1 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30">
                [{clan.tag}]
              </span>
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-100">
                {clan.name}
              </h1>
            </div>
            <p className="text-xs text-slate-400 mt-1.5">
              Region: {clan.region} · {overview.memberCount} indexed {overview.memberCount === 1 ? 'member' : 'members'} ·{' '}
              {overview.archivedMatchesAnalyzed} archived team {overview.archivedMatchesAnalyzed === 1 ? 'match' : 'matches'} analyzed
            </p>
          </div>

          <div className="flex items-center gap-4 text-right shrink-0">
            <div>
              <div className="text-xs text-slate-400">Avg MMR</div>
              <div className="text-2xl font-bold text-amber-400 tabular-nums">
                {formatNumber(overview.avgMmr)}
              </div>
            </div>
            <div className="h-8 w-px bg-white/[0.08]" />
            <div>
              <div className="text-xs text-slate-400">
                Avg C-Ops Rating
              </div>
              <div className="text-2xl font-bold text-slate-100 tabular-nums">
                {overview.avgCopsRating !== null ? overview.avgCopsRating.toFixed(2) : '—'}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Overview KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-xl bg-[#121720] border border-white/[0.08]">
          <div className="text-xs text-slate-400">Peak Member MMR</div>
          <div className="mt-1.5 text-xl font-bold text-slate-100 tabular-nums">
            {formatNumber(overview.topMmr)}
          </div>
          <div className="text-xs text-slate-500 mt-0.5 truncate">
            {roster[0]?.username ?? '—'}
          </div>
        </div>
        <div className="p-4 rounded-xl bg-[#121720] border border-white/[0.08]">
          <div className="text-xs text-slate-400">Combined Ranked W/L</div>
          <div className="mt-1.5 text-xl font-bold text-slate-100 tabular-nums">
            {formatNumber(overview.combinedWins)}W – {formatNumber(overview.combinedLosses)}L
          </div>
          <div className="text-xs text-emerald-400 tabular-nums mt-0.5">
            {overview.combinedWinRate}% Win Rate
          </div>
        </div>
        <div className="p-4 rounded-xl bg-[#121720] border border-white/[0.08]">
          <div className="text-xs text-slate-400">Opponent Ban Target</div>
          <div className="mt-1.5 text-xl font-bold text-red-400 truncate">
            {scouting.banWorthyMap?.mapName ?? 'Insufficient data'}
          </div>
          <div className="text-xs text-slate-500 tabular-nums mt-0.5">
            {scouting.banWorthyMap
              ? `${scouting.banWorthyMap.winRate}% WR across ${scouting.banWorthyMap.games} matches`
              : 'Archive more clan matches'}
          </div>
        </div>
        <div className="p-4 rounded-xl bg-[#121720] border border-white/[0.08]">
          <div className="text-xs text-slate-400">Stack Tendency</div>
          <div className="mt-1.5 text-xl font-bold text-slate-100 tabular-nums">
            {scouting.stackTendency.avgStackSize > 0
              ? `${scouting.stackTendency.avgStackSize} avg stack`
              : 'Solo / Unverified'}
          </div>
          <div className="text-xs text-slate-500 tabular-nums mt-0.5">
            {scouting.stackTendency.multiStackMatchPct}% multi-member lobbies
          </div>
        </div>
      </div>

      {/* Pre-Scrim Scouting Section */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Map Pool */}
        <section className="lg:col-span-7 rounded-xl bg-[#121720] border border-white/[0.08] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-lg font-bold text-slate-100 flex items-center gap-2">
                <Target className="w-4 h-4 text-amber-400" />
                Pre-Scrim Map Pool Scouting
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Win rates across archived team matches to guide map vetoes and bans.
              </p>
            </div>
            {scouting.bestMap && (
              <span className="text-xs text-emerald-400 font-semibold">
                Best: {scouting.bestMap.mapName} ({scouting.bestMap.winRate}%)
              </span>
            )}
          </div>

          {scouting.mapPool.length === 0 ? (
            <p className="text-sm text-slate-500 py-6 text-center">
              No archived matches found for indexed clan members yet.
            </p>
          ) : (
            <div className="space-y-3">
              {scouting.mapPool.map((m) => {
                const isBan = scouting.banWorthyMap?.mapId === m.mapId;
                return (
                  <div key={m.mapId} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2">
                        <MapPin className="w-3.5 h-3.5 text-slate-500" />
                        <span className="font-semibold text-slate-100">{m.mapName}</span>
                        {isBan && (
                          <span className="text-[11px] font-semibold text-red-400">
                            · Ban-Worthy
                          </span>
                        )}
                      </div>
                      <div className="tabular-nums text-slate-300">
                        <span
                          className={`font-bold ${
                            m.winRate >= 55
                              ? 'text-emerald-400'
                              : m.winRate < 45
                                ? 'text-red-400'
                                : 'text-slate-200'
                          }`}
                        >
                          {m.winRate}% WR
                        </span>
                        <span className="text-slate-500">
                          {' '}
                          · {m.wins}W–{m.games - m.wins}L ({m.games})
                        </span>
                      </div>
                    </div>
                    <div className="h-2 rounded-full bg-[#0A0D12] overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          m.winRate >= 55
                            ? 'bg-emerald-500'
                            : m.winRate < 45
                              ? 'bg-red-500/80'
                              : 'bg-amber-500'
                        }`}
                        style={{ width: `${m.winRate}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Input Device Split + Core Lineup & Recent Form */}
        <section className="lg:col-span-5 space-y-6">
          <div className="rounded-xl bg-[#121720] border border-white/[0.08] p-5 space-y-3">
            <h2 className="font-display text-lg font-bold text-slate-100">Input Device Split</h2>
            {scouting.inputSplit.samples === 0 ? (
              <p className="text-xs text-slate-500">No archived match input telemetry yet.</p>
            ) : (
              <>
                <div className="h-2.5 rounded-full bg-[#0A0D12] overflow-hidden flex">
                  <div
                    className="bg-amber-500 h-full"
                    style={{ width: `${scouting.inputSplit.touchPct}%` }}
                  />
                  <div
                    className="bg-sky-500 h-full"
                    style={{ width: `${scouting.inputSplit.gamepadPct}%` }}
                  />
                  <div
                    className="bg-emerald-500 h-full"
                    style={{ width: `${scouting.inputSplit.kbmPct}%` }}
                  />
                </div>
                <div className="grid grid-cols-3 gap-2 text-xs tabular-nums pt-1">
                  <div className="flex items-center gap-1.5 text-slate-300">
                    <Smartphone className="w-3.5 h-3.5 text-amber-400" />
                    Touch {scouting.inputSplit.touchPct}%
                  </div>
                  <div className="flex items-center gap-1.5 text-slate-300">
                    <Gamepad2 className="w-3.5 h-3.5 text-sky-400" />
                    Pad {scouting.inputSplit.gamepadPct}%
                  </div>
                  <div className="flex items-center gap-1.5 text-slate-300">
                    <Keyboard className="w-3.5 h-3.5 text-emerald-400" />
                    KBM {scouting.inputSplit.kbmPct}%
                  </div>
                </div>
              </>
            )}
          </div>

          <div className="rounded-xl bg-[#121720] border border-white/[0.08] p-5 space-y-3">
            <h2 className="font-display text-lg font-bold text-slate-100 flex items-center gap-2">
              <Users className="w-4 h-4 text-amber-400" />
              Core Lineup Pairs
            </h2>
            {scouting.stackTendency.corePairs.length === 0 ? (
              <p className="text-xs text-slate-500">
                No co-queued clan pairs detected in archived matches yet.
              </p>
            ) : (
              <div className="space-y-2">
                {scouting.stackTendency.corePairs.map((pair) => (
                  <div
                    key={`${pair.playerAId}-${pair.playerBId}`}
                    className="flex items-center justify-between text-xs py-1.5 border-b border-white/[0.06] last:border-b-0"
                  >
                    <div className="truncate">
                      <Link
                        to={`/p/${pair.playerAId}`}
                        className="font-semibold text-slate-200 hover:text-amber-400"
                      >
                        {pair.playerAName}
                      </Link>
                      <span className="text-slate-500"> + </span>
                      <Link
                        to={`/p/${pair.playerBId}`}
                        className="font-semibold text-slate-200 hover:text-amber-400"
                      >
                        {pair.playerBName}
                      </Link>
                    </div>
                    <div className="tabular-nums text-slate-400 shrink-0 ml-2">
                      {pair.gamesTogether}g ·{' '}
                      <span className="text-emerald-400 font-semibold">{pair.winRate}% WR</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-xl bg-[#121720] border border-white/[0.08] p-5 space-y-3">
            <h2 className="font-display text-lg font-bold text-slate-100">Recent 10-Match Form</h2>
            {scouting.recentForm.length === 0 ? (
              <p className="text-xs text-slate-500">No recent archived matches yet.</p>
            ) : (
              <div className="space-y-1.5">
                {scouting.recentForm.map((m) => (
                  <Link
                    key={m.matchId}
                    to={`/match/${m.matchId}`}
                    className="flex items-center justify-between px-2.5 py-2 rounded-lg bg-[#0A0D12] border border-white/[0.08] hover:border-amber-500/40 transition text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`w-5 h-5 rounded flex items-center justify-center font-bold text-[11px] shrink-0 ${
                          m.won
                            ? 'bg-emerald-500/15 text-emerald-400'
                            : 'bg-red-500/15 text-red-400'
                        }`}
                      >
                        {m.won ? 'W' : 'L'}
                      </span>
                      <span className="font-semibold text-slate-200 truncate">{m.mapName}</span>
                      <span className="text-slate-500 tabular-nums">
                        · {m.clanMembersInMatch}x clan
                      </span>
                    </div>
                    <span className="font-mono text-slate-300 tabular-nums shrink-0">
                      {m.scoreTeam0}–{m.scoreTeam1}
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Indexed Roster Table */}
      <section className="rounded-xl bg-[#121720] border border-white/[0.08] overflow-hidden">
        <div className="px-5 py-4 border-b border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-100">Indexed Clan Roster</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Automatically updated as members are searched, synced, or appear on leaderboards.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={rosterSearch}
                onChange={(e) => setRosterSearch(e.target.value)}
                placeholder="Search player"
                className="pl-8 pr-3 py-1.5 text-xs rounded-lg bg-[#0A0D12] border border-white/[0.08] text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-amber-500/50 w-44 sm:w-52"
              />
            </div>
            <span className="text-xs text-slate-500 tabular-nums shrink-0">
              {filteredRoster.length} / {roster.length} players
            </span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-[#0E131B] text-xs text-slate-400 border-b border-white/[0.08]">
              <tr>
                <th className="px-4 py-3 font-semibold">
                  <button
                    type="button"
                    onClick={() => handleSort('username')}
                    className="inline-flex items-center gap-1 hover:text-slate-200 transition"
                  >
                    Player
                    {sortKey === 'username' ? (
                      sortDir === 'asc' ? <ArrowUp className="w-3 h-3 text-amber-400" /> : <ArrowDown className="w-3 h-3 text-amber-400" />
                    ) : (
                      <ArrowUpDown className="w-3 h-3 opacity-40" />
                    )}
                  </button>
                </th>
                <th className="px-3 py-3 font-semibold">
                  <button
                    type="button"
                    onClick={() => handleSort('rank')}
                    className="inline-flex items-center gap-1 hover:text-slate-200 transition"
                  >
                    Rank
                    {sortKey === 'rank' ? (
                      sortDir === 'asc' ? <ArrowUp className="w-3 h-3 text-amber-400" /> : <ArrowDown className="w-3 h-3 text-amber-400" />
                    ) : (
                      <ArrowUpDown className="w-3 h-3 opacity-40" />
                    )}
                  </button>
                </th>
                <th className="px-3 py-3 font-semibold text-right">
                  <button
                    type="button"
                    onClick={() => handleSort('mmr')}
                    className="inline-flex items-center gap-1 justify-end hover:text-slate-200 transition ml-auto"
                  >
                    MMR
                    {sortKey === 'mmr' ? (
                      sortDir === 'asc' ? <ArrowUp className="w-3 h-3 text-amber-400" /> : <ArrowDown className="w-3 h-3 text-amber-400" />
                    ) : (
                      <ArrowUpDown className="w-3 h-3 opacity-40" />
                    )}
                  </button>
                </th>
                <th className="px-3 py-3 font-semibold text-right">
                  <button
                    type="button"
                    onClick={() => handleSort('rating')}
                    className="inline-flex items-center gap-1 justify-end hover:text-slate-200 transition ml-auto"
                  >
                    C-Ops Rating
                    {sortKey === 'rating' ? (
                      sortDir === 'asc' ? <ArrowUp className="w-3 h-3 text-amber-400" /> : <ArrowDown className="w-3 h-3 text-amber-400" />
                    ) : (
                      <ArrowUpDown className="w-3 h-3 opacity-40" />
                    )}
                  </button>
                </th>
                <th className="px-4 py-3 font-semibold text-right">
                  <button
                    type="button"
                    onClick={() => handleSort('wins')}
                    className="inline-flex items-center gap-1 justify-end hover:text-slate-200 transition ml-auto"
                  >
                    Ranked W–L
                    {sortKey === 'wins' ? (
                      sortDir === 'asc' ? <ArrowUp className="w-3 h-3 text-amber-400" /> : <ArrowDown className="w-3 h-3 text-amber-400" />
                    ) : (
                      <ArrowUpDown className="w-3 h-3 opacity-40" />
                    )}
                  </button>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              {filteredRoster.map((p) => (
                <tr key={p.copsUserId} className="hover:bg-[#161D29] transition">
                  <td className="px-4 py-3">
                    <Link
                      to={`/p/${p.copsUserId}`}
                      className="inline-flex items-center gap-1.5 font-semibold text-slate-100 hover:text-amber-400"
                    >
                      {p.username}
                      {p.isVerifiedOwner && (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                      )}
                    </Link>
                  </td>
                  <td className="px-3 py-3 text-xs text-slate-300">
                    {getRankLabel(p.currentRank)}
                  </td>
                  <td className="px-3 py-3 text-right font-bold text-amber-400 tabular-nums">
                    {formatNumber(p.currentMmr)}
                  </td>
                  <td className="px-3 py-3 text-right font-semibold text-slate-200 tabular-nums">
                    {p.avgCopsRating !== null ? p.avgCopsRating.toFixed(2) : '—'}
                  </td>
                  <td className="px-4 py-3 text-right text-slate-400 tabular-nums text-xs">
                    {p.rankedWins + p.rankedLosses > 0
                      ? `${formatNumber(p.rankedWins)}W – ${formatNumber(p.rankedLosses)}L`
                      : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
