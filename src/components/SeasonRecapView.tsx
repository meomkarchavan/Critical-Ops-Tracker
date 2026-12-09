import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
 Award,
 Crosshair,
 Crown,
 Flame,
 History,
 Map as MapIcon,
 Shield,
 Trophy,
} from 'lucide-react';
import {
 fetchSeasonRecap,
 fetchSeasonRecapsList,
 type SeasonRecapData,
 type SeasonRecapListItem,
} from '../lib/hubApi';
import { formatNumber, getRankLabel } from '../lib/constants';

export const SeasonRecapView: React.FC = () => {
 const { seasonNumber } = useParams<{ seasonNumber: string }>();
 const navigate = useNavigate();
 const parsedSeason = seasonNumber && /^\d+$/.test(seasonNumber) ? Number(seasonNumber) : 1;

 const [seasonsList, setSeasonsList] = useState<SeasonRecapListItem[]>([]);
 const [recap, setRecap] = useState<SeasonRecapData | null>(null);
 const [loading, setLoading] = useState(true);
 const [error, setError] = useState<string | null>(null);

 useEffect(() => {
 fetchSeasonRecapsList()
 .then((res) => setSeasonsList(res.seasons))
 .catch(() => {});
 }, []);

 useEffect(() => {
 let cancelled = false;
 setLoading(true);
 setError(null);
 fetchSeasonRecap(parsedSeason)
 .then((res) => {
 if (!cancelled) setRecap(res.recap);
 })
 .catch((err) => {
 if (!cancelled) {
 setRecap(null);
 setError(err instanceof Error ? err.message : 'Season recap not available yet.');
 }
 })
 .finally(() => {
 if (!cancelled) setLoading(false);
 });
 return () => {
 cancelled = true;
 };
 }, [parsedSeason]);

 return (
 <div className="space-y-6 pb-16">
 {/* Header + Season Selector */}
 <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-transparent pb-5">
 <div>
 <p className="text-xs font-semibold uppercase tracking-widest text-accent-text">
 Season Archive &amp; Champions
 </p>
 <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-white mt-1">
 {recap ? recap.title : `Season ${parsedSeason} Finale Recap`}
 </h1>
 <p className="text-sm text-ink-2 mt-1">
 Frozen end-of-season champions, highest C-Ops Ratings, top clans, and map &amp; weapon meta snapshot.
 </p>
 </div>

 <div className="flex items-center gap-2 shrink-0">
 {seasonsList.length > 0 && (
 <select
 value={parsedSeason}
 onChange={(e) => navigate(`/seasons/${e.target.value}`)}
 className="px-3 py-2 text-xs font-semibold bg-surface pebble-card border border-[#262E3D] rounded-lg text-white"
 >
 {seasonsList.map((s) => (
 <option key={s.seasonNumber} value={s.seasonNumber}>
 Season {s.seasonNumber} ({new Date(s.generatedAt).toLocaleDateString()})
 </option>
 ))}
 </select>
 )}
 <Link
 to="/leaderboards/hall-of-fame"
 className="px-3 py-2 text-xs font-semibold rounded-lg bg-surface pebble-card border border-[#262E3D] text-ink hover:text-white whitespace-nowrap"
 >
 Hall of Fame
 </Link>
 </div>
 </div>

 {loading ? (
 <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
 {[1, 2, 3, 4].map((i) => (
 <div key={i} className="h-56 rounded-xl bg-surface pebble-card border border-[#262E3D] animate-pulse" />
 ))}
 </div>
 ) : !recap ? (
 <div className="rounded-xl bg-surface pebble-card border border-[#262E3D] p-10 text-center space-y-3">
 <History className="w-9 h-9 text-slate-600 mx-auto" />
 <h2 className="text-lg font-bold text-white">Season {parsedSeason} Recap Not Generated Yet</h2>
 <p className="text-sm text-ink-2 max-w-md mx-auto">
 {error ?? 'An administrator can generate a permanent season finale snapshot from the Ops Admin console.'}
 </p>
 {seasonsList.length > 0 && (
 <div className="pt-2 flex flex-wrap justify-center gap-2">
 {seasonsList.map((s) => (
 <Link
 key={s.seasonNumber}
 to={`/seasons/${s.seasonNumber}`}
 className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-accent-btn text-accent-btn-fg text-slate-950"
 >
 View Season {s.seasonNumber}
 </Link>
 ))}
 </div>
 )}
 </div>
 ) : (
 <>
 {/* Snapshot Totals */}
 <div className="grid grid-cols-3 gap-4">
 <div className="p-4 rounded-xl bg-surface pebble-card border border-[#262E3D]">
 <div className="text-xs text-ink-2">Tracked Players</div>
 <div className="mt-1 text-2xl font-bold text-white tabular-nums">
 {formatNumber(recap.totals.trackedPlayers)}
 </div>
 </div>
 <div className="p-4 rounded-xl bg-surface pebble-card border border-[#262E3D]">
 <div className="text-xs text-ink-2">Archived Matches</div>
 <div className="mt-1 text-2xl font-bold text-accent-text tabular-nums">
 {formatNumber(recap.totals.archivedMatches)}
 </div>
 </div>
 <div className="p-4 rounded-xl bg-surface pebble-card border border-[#262E3D]">
 <div className="text-xs text-ink-2">Indexed Clans</div>
 <div className="mt-1 text-2xl font-bold text-white tabular-nums">
 {formatNumber(recap.totals.indexedClans)}
 </div>
 </div>
 </div>

 {/* Season Champions Grid */}
 <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
 {/* Top 10 MMR */}
 <section className="rounded-xl bg-surface pebble-card border border-[#262E3D] overflow-hidden">
 <div className="px-5 py-4 border-b border-transparent flex items-center justify-between">
 <h2 className="text-sm font-bold text-white flex items-center gap-2">
 <Crown className="w-4 h-4 text-accent-text" />
 Top 10 MMR Finishers
 </h2>
 </div>
 <div className="divide-y divide-[var(--border-highlight)]">
 {recap.topMmr.map((p, idx) => (
 <div key={p.copsUserId} className="px-5 py-3 flex items-center justify-between text-xs">
 <div className="flex items-center gap-2.5 min-w-0">
 <span className="font-mono text-ink-2 w-5 tabular-nums">#{idx + 1}</span>
 <Link
 to={`/p/${p.copsUserId}`}
 className="font-semibold text-white hover:text-accent-text truncate"
 >
 {p.clanTag ? `[${p.clanTag}] ` : ''}
 {p.username}
 </Link>
 <span className="text-ink-2">{getRankLabel(p.currentRank)}</span>
 </div>
 <span className="font-mono font-bold text-accent-text tabular-nums">
 {formatNumber(p.currentMmr)} MMR
 </span>
 </div>
 ))}
 </div>
 </section>

 {/* Highest Avg C-Ops Rating */}
 <section className="rounded-xl bg-surface pebble-card border border-[#262E3D] overflow-hidden">
 <div className="px-5 py-4 border-b border-transparent flex items-center justify-between">
 <h2 className="text-sm font-bold text-white flex items-center gap-2">
 <Award className="w-4 h-4 text-emerald-400" />
 Highest Avg C-Ops Rating
 </h2>
 <span className="text-[11px] text-ink-2">
 Min {recap.highestRating.minMatchesUsed} rated matches
 </span>
 </div>
 {recap.highestRating.players.length === 0 ? (
 <div className="p-6 text-center text-xs text-ink-2">
 No rated match samples in this season snapshot.
 </div>
 ) : (
 <div className="divide-y divide-[var(--border-highlight)]">
 {recap.highestRating.players.map((p, idx) => (
 <div key={p.copsUserId} className="px-5 py-3 flex items-center justify-between text-xs">
 <div className="flex items-center gap-2.5 min-w-0">
 <span className="font-mono text-ink-2 w-5 tabular-nums">#{idx + 1}</span>
 <Link
 to={`/p/${p.copsUserId}`}
 className="font-semibold text-white hover:text-accent-text truncate"
 >
 {p.clanTag ? `[${p.clanTag}] ` : ''}
 {p.username}
 </Link>
 <span className="text-ink-2 tabular-nums">· {p.matchesRated}g</span>
 </div>
 <span className="font-mono font-bold text-emerald-400 tabular-nums">
 {p.avgRating.toFixed(2)}
 </span>
 </div>
 ))}
 </div>
 )}
 </section>

 {/* Most Wins */}
 <section className="rounded-xl bg-surface pebble-card border border-[#262E3D] overflow-hidden">
 <div className="px-5 py-4 border-b border-transparent">
 <h2 className="text-sm font-bold text-white flex items-center gap-2">
 <Trophy className="w-4 h-4 text-sky-400" />
 Most Ranked Wins
 </h2>
 </div>
 <div className="divide-y divide-[var(--border-highlight)]">
 {recap.mostWins.map((p, idx) => (
 <div key={p.copsUserId} className="px-5 py-3 flex items-center justify-between text-xs">
 <div className="flex items-center gap-2.5 min-w-0">
 <span className="font-mono text-ink-2 w-5 tabular-nums">#{idx + 1}</span>
 <Link
 to={`/p/${p.copsUserId}`}
 className="font-semibold text-white hover:text-accent-text truncate"
 >
 {p.clanTag ? `[${p.clanTag}] ` : ''}
 {p.username}
 </Link>
 </div>
 <div className="font-mono tabular-nums">
 <span className="font-bold text-white">{formatNumber(p.rankedWins)}W</span>
 <span className="text-ink-2"> · {p.winRate}% WR</span>
 </div>
 </div>
 ))}
 </div>
 </section>

 {/* Top Clans */}
 <section className="rounded-xl bg-surface pebble-card border border-[#262E3D] overflow-hidden">
 <div className="px-5 py-4 border-b border-transparent">
 <h2 className="text-sm font-bold text-white flex items-center gap-2">
 <Shield className="w-4 h-4 text-accent-text" />
 Top Clans of Season {recap.seasonNumber}
 </h2>
 </div>
 {recap.topClans.length === 0 ? (
 <div className="p-6 text-center text-xs text-ink-2">
 No indexed clans captured in this snapshot.
 </div>
 ) : (
 <div className="divide-y divide-[var(--border-highlight)]">
 {recap.topClans.map((c, idx) => (
 <div key={c.clanId} className="px-5 py-3 flex items-center justify-between text-xs">
 <div className="flex items-center gap-2.5 min-w-0">
 <span className="font-mono text-ink-2 w-5 tabular-nums">#{idx + 1}</span>
 <Link
 to={`/clan/${encodeURIComponent(c.clanId)}`}
 className="font-semibold text-white hover:text-accent-text truncate"
 >
 <span className="font-mono text-accent-text mr-1">[{c.tag}]</span>
 {c.name}
 </Link>
 <span className="text-ink-2 tabular-nums">· {c.memberCount}m</span>
 </div>
 <span className="font-mono font-bold text-accent-text tabular-nums">
 {formatNumber(c.avgMmr)} Avg MMR
 </span>
 </div>
 ))}
 </div>
 )}
 </section>
 </div>

 {/* Season Map & Weapon Meta Snapshot */}
 <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
 <section className="rounded-xl bg-surface pebble-card border border-[#262E3D] p-5 space-y-3">
 <h2 className="text-sm font-bold text-white flex items-center gap-2">
 <MapIcon className="w-4 h-4 text-accent-text" />
 Season Map Meta Snapshot
 </h2>
 {recap.mapMeta.length === 0 ? (
 <p className="text-xs text-ink-2">No map statistics archived.</p>
 ) : (
 <div className="space-y-2">
 {recap.mapMeta.map((m) => (
 <div key={m.mapId} className="flex items-center justify-between text-xs py-1">
 <span className="font-medium text-ink">{m.mapName}</span>
 <span className="font-mono text-ink-2 tabular-nums">
 {m.pickRatePct}% pick · CT {m.coalitionWinRatePct}% / T {m.breachWinRatePct}%
 </span>
 </div>
 ))}
 </div>
 )}
 </section>

 <section className="rounded-xl bg-surface pebble-card border border-[#262E3D] p-5 space-y-3">
 <h2 className="text-sm font-bold text-white flex items-center gap-2">
 <Crosshair className="w-4 h-4 text-accent-text" />
 Season Weapon Meta Snapshot
 </h2>
 {recap.weaponMeta.length === 0 ? (
 <p className="text-xs text-ink-2">No weapon statistics archived.</p>
 ) : (
 <div className="space-y-2">
 {recap.weaponMeta.map((w) => (
 <div key={w.name} className="flex items-center justify-between text-xs py-1">
 <span className="font-medium text-ink">{w.name}</span>
 <span className="font-mono text-ink-2 tabular-nums">
 {w.killSharePct}% kills · {w.avgHsPct}% HS
 </span>
 </div>
 ))}
 </div>
 )}
 </section>
 </div>

 <p className="text-xs text-ink-2 flex items-center gap-1.5">
 <Flame className="w-3.5 h-3.5 text-accent-text" />
 Snapshot frozen on {new Date(recap.generatedAt).toLocaleString()}.
 </p>
 </>
 )}
 </div>
 );
};
