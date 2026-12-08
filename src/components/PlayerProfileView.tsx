import {
  ArrowUpDown,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Crosshair,
  ExternalLink,
  Gamepad2,
  GitCompare,
  Keyboard,
  Search,
  ShieldAlert,
  Smartphone,
  Swords,
  Users,
} from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  ACCOUNT_AGE_LABELS,
  CLAN_RANK_LABELS,
  computeHeadshotPct,
  computeKd,
  computeKda,
  computeWinRate,
  formatDecimal,
  formatDurationSeconds,
  formatIsoDate,
  formatNumber,
  formatRelativeTimestamp,
  getFactionName,
  getGameModeName,
  getMapName,
  getRankAccentClass,
  getRankLabel,
} from '../lib/constants';
import {
  fetchMatchesByIds,
  fetchPlayerMatches,
  fetchProfilesByIds,
  fetchWeaponStats,
  getHumanErrorMessage,
} from '../lib/copsApi';
import type {
  MatchHistoryEntry,
  MatchInfo,
  MatchStats,
  Profile,
  ProfileBasicInfo,
  RecentPlayer,
  WeaponStats,
} from '../lib/types';
import {
  fetchMatchRatings,
  type MatchRatingsDetailResponse,
  type MatchVodLink,
} from '../lib/hubApi';
import { ApiBanner } from './ApiBanner';
import { PlayerInsightsSection } from './PlayerInsightsSection';
import { RankEmblem } from './RankEmblem';

interface PlayerProfileViewProps {
  profile: Profile | null;
  loading: boolean;
  error: { title: string; message: string; code: string } | null;
  recentPlayers: RecentPlayer[];
  onSearchPlayer: (query: string) => void;
  onSelectPlayerId: (userId: number) => void;
  onCompareWith: (profile: Profile) => void;
  onOpenAccount?: () => void;
  onNotify: (message: string) => void;
}

type StatMode = 'ranked' | 'casual' | 'custom';
type WeaponSortKey = 'k' | 'h' | 'hsPct' | 'a' | 'name';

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

export function PlayerProfileView({
  profile,
  loading,
  error,
  recentPlayers,
  onSearchPlayer,
  onSelectPlayerId,
  onCompareWith,
  onOpenAccount,
  onNotify,
}: PlayerProfileViewProps) {
  const [searchInput, setSearchInput] = useState('');
  const [statMode, setStatMode] = useState<StatMode>('ranked');
  const [selectedSeason, setSelectedSeason] = useState<string>('all');

  // Weapon mastery state
  const [weaponGameType, setWeaponGameType] = useState<1 | 2>(1);
  const [weaponsCache, setWeaponsCache] = useState<Record<string, WeaponStats[]>>({});
  const [weaponsLoading, setWeaponsLoading] = useState(false);
  const [weaponsError, setWeaponsError] = useState<{ title: string; message: string; code: string } | null>(null);
  const [weaponSearch, setWeaponSearch] = useState('');
  const [weaponSortKey, setWeaponSortKey] = useState<WeaponSortKey>('k');
  const [weaponSortDir, setWeaponSortDir] = useState<'asc' | 'desc'>('desc');

  // Match history state
  const [matches, setMatches] = useState<MatchHistoryEntry[]>([]);
  const [matchesLoading, setMatchesLoading] = useState(false);
  const [matchesError, setMatchesError] = useState<{ title: string; message: string; code: string } | null>(null);
  const [matchFilter, setMatchFilter] = useState<'all' | 'ranked' | 'casual'>('all');
  const [expandedMatchId, setExpandedMatchId] = useState<string | null>(null);
  const [matchDetailsCache, setMatchDetailsCache] = useState<Record<string, MatchInfo>>({});
  const [matchRatingsCache, setMatchRatingsCache] = useState<Record<string, MatchRatingsDetailResponse>>({});
  const [matchVodLinks, setMatchVodLinks] = useState<Record<string, MatchVodLink>>({});
  const [matchDetailLoadingId, setMatchDetailLoadingId] = useState<string | null>(null);
  const [matchDetailError, setMatchDetailError] = useState<string | null>(null);
  const [resolvedNames, setResolvedNames] = useState<Record<number, ProfileBasicInfo>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const userId = profile?.basic_info?.user_id ?? null;

  // Reset season selection & load match history whenever player changes
  useEffect(() => {
    setSelectedSeason('all');
    setExpandedMatchId(null);
    setMatchDetailError(null);
    if (!userId) {
      setMatches([]);
      return;
    }

    let cancelled = false;
    setMatchesLoading(true);
    setMatchesError(null);

    fetchPlayerMatches(userId)
      .then((res) => {
        if (!cancelled) setMatches(res);
      })
      .catch((err) => {
        if (!cancelled) setMatchesError(getHumanErrorMessage(err));
      })
      .finally(() => {
        if (!cancelled) setMatchesLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [userId]);

  // Load weapon stats for active user + game_type
  useEffect(() => {
    if (!userId) return;
    const cacheKey = `${userId}:${weaponGameType}`;
    if (weaponsCache[cacheKey]) {
      setWeaponsError(null);
      return;
    }

    let cancelled = false;
    setWeaponsLoading(true);
    setWeaponsError(null);

    fetchWeaponStats(userId, weaponGameType)
      .then((res) => {
        if (!cancelled) {
          setWeaponsCache((prev) => ({ ...prev, [cacheKey]: res }));
        }
      })
      .catch((err) => {
        if (!cancelled) setWeaponsError(getHumanErrorMessage(err));
      })
      .finally(() => {
        if (!cancelled) setWeaponsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [userId, weaponGameType, weaponsCache]);

  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!searchInput.trim()) return;
    onSearchPlayer(searchInput.trim());
  };

  const handleToggleMatch = async (matchId: string) => {
    if (expandedMatchId === matchId) {
      setExpandedMatchId(null);
      return;
    }
    setExpandedMatchId(matchId);
    setMatchDetailError(null);

    if (!matchRatingsCache[matchId]) {
      fetchMatchRatings(matchId, userId ?? undefined)
        .then((r) => setMatchRatingsCache((prev) => ({ ...prev, [matchId]: r })))
        .catch(() => undefined);
    }

    if (matchDetailsCache[matchId]) return;

    setMatchDetailLoadingId(matchId);
    try {
      const fetched = await fetchMatchesByIds([matchId]);
      const info = fetched[0];
      if (!info) {
        setMatchDetailError('Detailed scoreboard data was not returned for this match.');
        return;
      }
      setMatchDetailsCache((prev) => ({ ...prev, [matchId]: info }));

      // Batch resolve unknown player IGNs
      const missingIds = info.players
        .map((p) => p.user_id)
        .filter((id) => id > 0 && !resolvedNames[id]);

      if (missingIds.length > 0) {
        try {
          const profiles = await fetchProfilesByIds(missingIds);
          setResolvedNames((prev) => {
            const next = { ...prev };
            for (const prof of profiles) {
              if (prof?.basic_info?.user_id) {
                next[prof.basic_info.user_id] = prof.basic_info;
              }
            }
            return next;
          });
        } catch {
          // Non-fatal: fallback to User IDs if profile batch fails
        }
      }
    } catch (err) {
      setMatchDetailError(getHumanErrorMessage(err).message);
    } finally {
      setMatchDetailLoadingId(null);
    }
  };

  const handleCopyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(key);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // Ignore clipboard failures in restricted frames
    }
  };

  const seasonsList = useMemo(() => {
    const raw = profile?.stats?.seasonal_stats ?? [];
    return [...raw].sort((a, b) => b.season - a.season);
  }, [profile]);

  const activeStats: MatchStats = useMemo(() => {
    if (seasonsList.length === 0) return { k: 0, d: 0, a: 0, w: 0, l: 0 };
    if (selectedSeason === 'all') {
      return sumMatchStats(seasonsList.map((s) => s[statMode]));
    }
    const found = seasonsList.find((s) => String(s.season) === selectedSeason);
    return found ? found[statMode] : { k: 0, d: 0, a: 0, w: 0, l: 0 };
  }, [seasonsList, selectedSeason, statMode]);

  const currentWeapons = useMemo(() => {
    if (!userId) return [];
    const list = weaponsCache[`${userId}:${weaponGameType}`] ?? [];
    const filtered = weaponSearch.trim()
      ? list.filter((w) => w.name.toLowerCase().includes(weaponSearch.trim().toLowerCase()))
      : list;

    return [...filtered].sort((a, b) => {
      const mul = weaponSortDir === 'asc' ? 1 : -1;
      if (weaponSortKey === 'name') {
        return a.name.localeCompare(b.name) * mul;
      }
      const valA =
        weaponSortKey === 'hsPct' ? computeHeadshotPct(a.h, a.k) : a[weaponSortKey];
      const valB =
        weaponSortKey === 'hsPct' ? computeHeadshotPct(b.h, b.k) : b[weaponSortKey];
      return (valA - valB) * mul;
    });
  }, [userId, weaponsCache, weaponGameType, weaponSearch, weaponSortKey, weaponSortDir]);

  const overallWeaponSummary = useMemo(() => {
    if (!userId) return { kills: 0, headshots: 0, assists: 0, hsPct: 0 };
    const list = weaponsCache[`${userId}:${weaponGameType}`] ?? [];
    const kills = list.reduce((sum, w) => sum + w.k, 0);
    const headshots = list.reduce((sum, w) => sum + w.h, 0);
    const assists = list.reduce((sum, w) => sum + w.a, 0);
    return {
      kills,
      headshots,
      assists,
      hsPct: computeHeadshotPct(headshots, kills),
    };
  }, [userId, weaponsCache, weaponGameType]);

  const filteredMatches = useMemo(() => {
    if (matchFilter === 'all') return matches;
    const targetType = matchFilter === 'ranked' ? 1 : 2;
    return matches.filter((m) => m.game_type === targetType);
  }, [matches, matchFilter]);

  const toggleWeaponSort = (key: WeaponSortKey) => {
    if (weaponSortKey === key) {
      setWeaponSortDir((prev) => (prev === 'desc' ? 'asc' : 'desc'));
    } else {
      setWeaponSortKey(key);
      setWeaponSortDir(key === 'name' ? 'asc' : 'desc');
    }
  };

  return (
    <div className="space-y-8 pb-16">
      {/* Top Inline Lookup Bar */}
      <form
        onSubmit={handleSearchSubmit}
        className="flex flex-col gap-3 rounded-lg border border-white/[0.08] bg-[#121720] p-4 sm:flex-row sm:items-center"
      >
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search player by In-Game Name or numeric User ID..."
            className="h-10 w-full rounded-md border border-white/10 bg-[#0A0D12] pl-10 pr-4 text-sm text-white placeholder:text-slate-500 focus:border-amber-500 focus:outline-none"
          />
        </div>
        <button
          type="submit"
          disabled={loading || !searchInput.trim()}
          className="h-10 rounded-md bg-amber-500 px-5 text-xs font-semibold text-[#0A0D12] transition-colors hover:bg-amber-400 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
        >
          {loading ? 'Loading...' : 'Lookup Player'}
        </button>
      </form>

      {error && (
        <ApiBanner title={error.title} message={error.message} code={error.code} />
      )}

      {/* Empty State when no player selected yet */}
      {!profile && !loading && (
        <div className="rounded-xl border border-white/[0.08] bg-[#121720] px-6 py-16 text-center">
          <Crosshair className="mx-auto h-10 w-10 text-amber-500/80" />
          <h1 className="mt-4 font-display text-3xl font-bold text-white">
            Inspect Any Critical Ops Profile
          </h1>
          <p className="mx-auto mt-2 max-w-md text-sm text-slate-400">
            Enter an exact Critical Ops username or numeric User ID above to inspect seasonal
            K/D ratios, weapon headshot mastery, and full 10-player match scoreboards.
          </p>
          {recentPlayers.length > 0 && (
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3 text-xs">
              <span className="text-slate-500">Recent profiles:</span>
              {recentPlayers.slice(0, 6).map((rp) => (
                <button
                  key={rp.userId}
                  type="button"
                  onClick={() => onSelectPlayerId(rp.userId)}
                  className="rounded-md border border-white/10 bg-white/[0.04] px-3 py-1.5 font-medium text-slate-200 transition-colors hover:border-amber-500/40 hover:text-amber-400 cursor-pointer"
                >
                  {rp.clanTag ? `[${rp.clanTag}] ` : ''}
                  {rp.name}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Loading Skeleton */}
      {loading && (
        <div className="space-y-6">
          <div className="h-40 animate-pulse rounded-xl border border-white/[0.08] bg-[#121720]" />
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="h-24 animate-pulse rounded-lg border border-white/[0.08] bg-[#121720]" />
            ))}
          </div>
        </div>
      )}

      {/* Populated Player Profile */}
      {profile && !loading && (
        <>
          {/* Identity Banner */}
          <section className="rounded-xl border border-white/[0.08] bg-[#121720] p-6">
            <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
              <div className="space-y-2">
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  {profile.clan?.basic_info?.tag && (
                    <span className="font-mono text-lg font-semibold text-amber-400">
                      [{profile.clan.basic_info.tag}]
                    </span>
                  )}
                  <h1 className="font-display text-4xl font-bold tracking-tight text-white">
                    {profile.basic_info.name}
                  </h1>
                  <button
                    type="button"
                    onClick={() => handleCopyText('uid', String(profile.basic_info.user_id))}
                    className="inline-flex items-center gap-1 font-mono text-xs text-slate-400 transition-colors hover:text-white cursor-pointer"
                    title="Copy User ID"
                  >
                    ID {profile.basic_info.user_id}
                    {copiedId === 'uid' ? (
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-400">
                  <span>Level {profile.basic_info.player_level.level}</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {ACCOUNT_AGE_LABELS[profile.account_age] ?? `Age ${profile.account_age}`}
                  </span>
                  {profile.clan?.basic_info && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-slate-200">
                        Clan {profile.clan.basic_info.name} (
                        {CLAN_RANK_LABELS[profile.clan.member_rank] ?? 'Member'})
                      </span>
                    </>
                  )}
                  {profile.basic_info.last_seen_time && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>Last seen {formatIsoDate(profile.basic_info.last_seen_time)}</span>
                    </>
                  )}
                </div>

                {/* Level XP Progress Bar */}
                {profile.basic_info.player_level.next_level_xp > 0 && (
                  <div className="max-w-sm pt-1">
                    <div className="flex items-center justify-between text-[11px] font-mono text-slate-400 tabular-nums">
                      <span>Level {profile.basic_info.player_level.level} XP</span>
                      <span>
                        {formatNumber(profile.basic_info.player_level.current_xp)} /{' '}
                        {formatNumber(profile.basic_info.player_level.next_level_xp)}
                      </span>
                    </div>
                    <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                      <div
                        className="h-full bg-amber-500 transition-all duration-300"
                        style={{
                          width: `${Math.min(
                            100,
                            Math.round(
                              (profile.basic_info.player_level.current_xp /
                                profile.basic_info.player_level.next_level_xp) *
                                100
                            )
                          )}%`,
                        }}
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Ranked Standing + Action */}
              <div className="flex flex-wrap items-center gap-6 border-t border-white/[0.08] pt-4 lg:border-t-0 lg:pt-0">
                <div className="flex items-center gap-3.5">
                  <RankEmblem
                    rank={profile.stats.ranked.rank}
                    placementMatchesLeft={profile.stats.ranked.placement_matches_left}
                    globalPosition={profile.stats.ranked.global_position}
                    size={56}
                  />
                  <div>
                    <p className="text-xs text-slate-400">Current Rank</p>
                    <p
                      className={`font-display text-2xl font-bold ${getRankAccentClass(
                        profile.stats.ranked.rank
                      )}`}
                    >
                      {getRankLabel(
                        profile.stats.ranked.rank,
                        profile.stats.ranked.placement_matches_left
                      )}
                    </p>
                    <p className="inline-flex items-center gap-1.5 font-mono text-xs text-slate-400 tabular-nums">
                      <span>Peak:</span>
                      <RankEmblem rank={profile.stats.ranked.highest_rank} size={16} />
                      <span>{getRankLabel(profile.stats.ranked.highest_rank)}</span>
                    </p>
                  </div>
                </div>

                <div className="h-10 w-px bg-white/[0.08] hidden sm:block" />

                <div>
                  <p className="text-xs text-slate-400">Season Rating</p>
                  <p className="font-mono text-2xl font-semibold text-white tabular-nums">
                    {formatNumber(profile.stats.ranked.mmr)} MMR
                  </p>
                  <p className="font-mono text-xs text-slate-400 tabular-nums">
                    {profile.stats.ranked.global_position > 0
                      ? `Global #${formatNumber(profile.stats.ranked.global_position)}`
                      : profile.stats.ranked.placement_matches_left > 0
                        ? `${profile.stats.ranked.placement_matches_left} placement left`
                        : `${profile.stats.ranked.wins}W · ${profile.stats.ranked.losses}L`}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => onCompareWith(profile)}
                  className="inline-flex items-center gap-2 rounded-md border border-white/15 bg-white/[0.05] px-4 py-2 text-xs font-semibold text-white transition-colors hover:border-amber-500/50 hover:text-amber-400 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <GitCompare className="h-4 w-4" />
                  Compare Player
                </button>
              </div>
            </div>

            {profile.ban && (
              <div className="mt-5 flex items-center gap-2.5 rounded-md border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-xs text-red-200">
                <ShieldAlert className="h-4 w-4 shrink-0 text-red-400" />
                <span>
                  Account restriction active · Type {profile.ban.type} ·{' '}
                  {profile.ban.days_left > 0
                    ? `${profile.ban.days_left} days remaining`
                    : 'Permanent restriction'}
                </span>
              </div>
            )}
          </section>

          {/* Career Combat Stats Section */}
          <section className="space-y-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-1 self-start rounded-lg bg-[#121720] p-1 border border-white/[0.08]">
                {(['ranked', 'casual', 'custom'] as StatMode[]).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setStatMode(mode)}
                    className={`rounded-md px-3.5 py-1.5 text-xs font-semibold capitalize transition-colors whitespace-nowrap cursor-pointer ${
                      statMode === mode
                        ? 'bg-amber-500 text-[#0A0D12]'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {mode}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                <label htmlFor="season-select" className="text-xs text-slate-400 whitespace-nowrap">
                  Season Scope
                </label>
                <select
                  id="season-select"
                  value={selectedSeason}
                  onChange={(e) => setSelectedSeason(e.target.value)}
                  className="h-9 rounded-md border border-white/10 bg-[#121720] px-3 text-xs font-medium text-white focus:border-amber-500 focus:outline-none"
                >
                  <option value="all">All Recorded Seasons ({seasonsList.length})</option>
                  {seasonsList.map((s) => (
                    <option key={s.season} value={String(s.season)}>
                      Season {s.season}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
              <div className="rounded-lg border border-white/[0.08] bg-[#121720] p-4">
                <p className="text-xs text-slate-400">K/D Ratio</p>
                <p className="mt-1.5 font-mono text-2xl font-semibold text-white tabular-nums">
                  {formatDecimal(computeKd(activeStats.k, activeStats.d))}
                </p>
              </div>
              <div className="rounded-lg border border-white/[0.08] bg-[#121720] p-4">
                <p className="text-xs text-slate-400">KDA Ratio</p>
                <p className="mt-1.5 font-mono text-2xl font-semibold text-white tabular-nums">
                  {formatDecimal(computeKda(activeStats.k, activeStats.a, activeStats.d))}
                </p>
              </div>
              <div className="rounded-lg border border-white/[0.08] bg-[#121720] p-4">
                <p className="text-xs text-slate-400">Win Rate</p>
                <p className="mt-1.5 font-mono text-2xl font-semibold text-emerald-400 tabular-nums">
                  {formatDecimal(computeWinRate(activeStats.w, activeStats.l), 1)}%
                </p>
              </div>
              <div className="rounded-lg border border-white/[0.08] bg-[#121720] p-4">
                <p className="text-xs text-slate-400">Kills</p>
                <p className="mt-1.5 font-mono text-2xl font-semibold text-white tabular-nums">
                  {formatNumber(activeStats.k)}
                </p>
              </div>
              <div className="rounded-lg border border-white/[0.08] bg-[#121720] p-4">
                <p className="text-xs text-slate-400">Deaths / Assists</p>
                <p className="mt-1.5 font-mono text-lg font-semibold text-slate-200 tabular-nums">
                  {formatNumber(activeStats.d)} / {formatNumber(activeStats.a)}
                </p>
              </div>
              <div className="rounded-lg border border-white/[0.08] bg-[#121720] p-4">
                <p className="text-xs text-slate-400">Matches W / L</p>
                <p className="mt-1.5 font-mono text-lg font-semibold text-slate-200 tabular-nums">
                  <span className="text-emerald-400">{formatNumber(activeStats.w)}</span>
                  <span className="text-slate-500"> / </span>
                  <span className="text-red-400">{formatNumber(activeStats.l)}</span>
                </p>
              </div>
            </div>
          </section>

          {/* Database-Backed Deep Insights, C-Ops Rating, Goals & Season Wrapped */}
          <PlayerInsightsSection
            profile={profile}
            onSelectPlayerId={onSelectPlayerId}
            onOpenAccount={onOpenAccount}
            onVodLinksLoaded={setMatchVodLinks}
            onNotify={onNotify}
          />

          {/* Weapon Mastery Breakdown */}
          <section className="space-y-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <h2 className="font-display text-2xl font-bold tracking-tight text-white">
                  Weapon Mastery
                </h2>
                <p className="text-xs text-slate-400">
                  {formatNumber(overallWeaponSummary.kills)} weapon kills ·{' '}
                  {formatNumber(overallWeaponSummary.headshots)} headshots ·{' '}
                  {formatDecimal(overallWeaponSummary.hsPct, 1)}% overall headshot rate
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-1 rounded-lg border border-white/[0.08] bg-[#121720] p-1">
                  <button
                    type="button"
                    onClick={() => setWeaponGameType(1)}
                    className={`rounded-md px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                      weaponGameType === 1
                        ? 'bg-amber-500 text-[#0A0D12]'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Ranked
                  </button>
                  <button
                    type="button"
                    onClick={() => setWeaponGameType(2)}
                    className={`rounded-md px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                      weaponGameType === 2
                        ? 'bg-amber-500 text-[#0A0D12]'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Casual & Custom
                  </button>
                </div>

                <input
                  type="text"
                  value={weaponSearch}
                  onChange={(e) => setWeaponSearch(e.target.value)}
                  placeholder="Filter weapon..."
                  className="h-9 w-44 rounded-md border border-white/10 bg-[#121720] px-3 text-xs text-white placeholder:text-slate-500 focus:border-amber-500 focus:outline-none"
                />
              </div>
            </div>

            {weaponsError ? (
              <ApiBanner
                title={weaponsError.title}
                message={weaponsError.message}
                code={weaponsError.code}
              />
            ) : (
              <div className="overflow-x-auto rounded-lg border border-white/[0.08] bg-[#121720]">
                <table className="w-full min-w-[580px] border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-white/[0.08] text-xs font-medium text-slate-400">
                      <th className="py-3 pl-4 pr-3">
                        <button
                          type="button"
                          onClick={() => toggleWeaponSort('name')}
                          className="inline-flex items-center gap-1 hover:text-white cursor-pointer"
                        >
                          Weapon
                          <ArrowUpDown className="h-3 w-3" />
                        </button>
                      </th>
                      <th className="px-3 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => toggleWeaponSort('k')}
                          className="inline-flex items-center gap-1 hover:text-white cursor-pointer"
                        >
                          Kills
                          <ArrowUpDown className="h-3 w-3" />
                        </button>
                      </th>
                      <th className="px-3 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => toggleWeaponSort('h')}
                          className="inline-flex items-center gap-1 hover:text-white cursor-pointer"
                        >
                          Headshots
                          <ArrowUpDown className="h-3 w-3" />
                        </button>
                      </th>
                      <th className="px-3 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => toggleWeaponSort('hsPct')}
                          className="inline-flex items-center gap-1 hover:text-white cursor-pointer"
                        >
                          Headshot %
                          <ArrowUpDown className="h-3 w-3" />
                        </button>
                      </th>
                      <th className="py-3 pl-3 pr-4 text-right">
                        <button
                          type="button"
                          onClick={() => toggleWeaponSort('a')}
                          className="inline-flex items-center gap-1 hover:text-white cursor-pointer"
                        >
                          Assists
                          <ArrowUpDown className="h-3 w-3" />
                        </button>
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.05]">
                    {weaponsLoading ? (
                      Array.from({ length: 5 }).map((_, i) => (
                        <tr key={i}>
                          <td colSpan={5} className="px-4 py-3.5">
                            <span className="inline-block h-4 w-full animate-pulse rounded bg-white/10" />
                          </td>
                        </tr>
                      ))
                    ) : currentWeapons.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-4 py-10 text-center text-sm text-slate-400">
                          No recorded weapon statistics for this mode.
                        </td>
                      </tr>
                    ) : (
                      currentWeapons.map((w) => {
                        const hsPct = computeHeadshotPct(w.h, w.k);
                        return (
                          <tr
                            key={w.weapon_id}
                            className="transition-colors hover:bg-white/[0.03]"
                          >
                            <td className="py-3 pl-4 pr-3 font-medium text-white">{w.name}</td>
                            <td className="px-3 py-3 text-right font-mono text-white tabular-nums">
                              {formatNumber(w.k)}
                            </td>
                            <td className="px-3 py-3 text-right font-mono text-slate-300 tabular-nums">
                              {formatNumber(w.h)}
                            </td>
                            <td className="px-3 py-3 text-right">
                              <div className="inline-flex items-center justify-end gap-3">
                                <div className="hidden h-1.5 w-24 overflow-hidden rounded-full bg-white/[0.08] sm:block">
                                  <div
                                    className="h-full bg-amber-500"
                                    style={{ width: `${Math.round(hsPct)}%` }}
                                  />
                                </div>
                                <span className="w-12 font-mono text-xs text-amber-400 tabular-nums">
                                  {formatDecimal(hsPct, 1)}%
                                </span>
                              </div>
                            </td>
                            <td className="py-3 pl-3 pr-4 text-right font-mono text-slate-300 tabular-nums">
                              {formatNumber(w.a)}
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

          {/* Match History & Scoreboard Inspector */}
          <section className="space-y-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <h2 className="font-display text-2xl font-bold tracking-tight text-white">
                  Recent Match History
                </h2>
                <p className="text-xs text-slate-400">
                  Select any match row to load the full Coalition vs. The Breach scoreboard
                </p>
              </div>

              <div className="flex items-center gap-1 self-start rounded-lg border border-white/[0.08] bg-[#121720] p-1">
                {(['all', 'ranked', 'casual'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setMatchFilter(f)}
                    className={`rounded-md px-3 py-1 text-xs font-semibold capitalize transition-colors whitespace-nowrap cursor-pointer ${
                      matchFilter === f
                        ? 'bg-amber-500 text-[#0A0D12]'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>
            </div>

            {matchesError ? (
              <ApiBanner
                title={matchesError.title}
                message={matchesError.message}
                code={matchesError.code}
              />
            ) : matchesLoading ? (
              <div className="space-y-2.5">
                {Array.from({ length: 5 }).map((_, i) => (
                  <div
                    key={i}
                    className="h-16 animate-pulse rounded-lg border border-white/[0.08] bg-[#121720]"
                  />
                ))}
              </div>
            ) : filteredMatches.length === 0 ? (
              <div className="rounded-lg border border-white/[0.08] bg-[#121720] px-4 py-10 text-center text-sm text-slate-400">
                <Swords className="mx-auto mb-2 h-6 w-6 text-slate-600" />
                No recent matches recorded for this filter.
              </div>
            ) : (
              <div className="divide-y divide-white/[0.06] overflow-hidden rounded-lg border border-white/[0.08] bg-[#121720]">
                {filteredMatches.map((m) => {
                  const isExpanded = expandedMatchId === m.id;
                  const detail = matchDetailsCache[m.id];
                  const isWin = m.result === 1;
                  const isLoss = m.result === 2;
                  const resultLabel = isWin ? 'Victory' : isLoss ? 'Defeat' : 'Draw';
                  const resultColor = isWin
                    ? 'text-emerald-400'
                    : isLoss
                      ? 'text-red-400'
                      : 'text-amber-400';

                  const playerTeamScore = m.scores[m.team] ?? m.scores[0] ?? 0;
                  const oppTeamScore = m.scores[m.team === 0 ? 1 : 0] ?? m.scores[1] ?? 0;

                  return (
                    <div key={m.id}>
                      <button
                        type="button"
                        onClick={() => handleToggleMatch(m.id)}
                        className="flex w-full items-center justify-between gap-4 px-4 py-3.5 text-left transition-colors hover:bg-white/[0.03] cursor-pointer"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                            <span className={`text-xs font-semibold ${resultColor}`}>
                              {resultLabel}
                            </span>
                            <span aria-hidden="true" className="text-slate-600">·</span>
                            <span className="font-medium text-white">
                              {getMapName(m.map_id)}
                            </span>
                            <span aria-hidden="true" className="text-slate-600">·</span>
                            <span className="text-xs text-slate-400">
                              {m.game_type === 1 ? 'Ranked' : 'Casual'} ·{' '}
                              {getGameModeName(m.game_mode_id)}
                            </span>
                            {m.left_match && (
                              <>
                                <span aria-hidden="true" className="text-slate-600">·</span>
                                <span className="text-xs text-amber-400">Left Early</span>
                              </>
                            )}
                          </div>
                          <p className="text-xs text-slate-500">
                            {formatRelativeTimestamp(m.ended_at)}
                            {m.replay_id ? ` · Replay available` : ''}
                          </p>
                        </div>

                        <div className="flex items-center gap-5 shrink-0">
                          <span className="font-mono text-base font-semibold text-white tabular-nums">
                            {playerTeamScore} <span className="text-slate-500">:</span> {oppTeamScore}
                          </span>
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
                        <div className="border-t border-white/[0.06] bg-[#0D1118] px-4 py-4 sm:px-6">
                          {matchDetailLoadingId === m.id ? (
                            <p className="py-4 text-xs text-slate-400">
                              Loading 10-player match scoreboard...
                            </p>
                          ) : matchDetailError ? (
                            <p className="py-2 text-xs text-red-400">{matchDetailError}</p>
                          ) : detail ? (
                            <div className="space-y-5">
                              {(() => {
                                const mRatings = matchRatingsCache[m.id];
                                const vodLink = matchVodLinks[m.id];
                                const derivedRounds = Math.max(
                                  1,
                                  (detail.scores?.[0] ?? 0) + (detail.scores?.[1] ?? 0)
                                );
                                return (
                                  <>
                                    <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-400">
                                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                                        <span>
                                          Duration: {formatDurationSeconds(detail.started_at, detail.ended_at)}
                                        </span>
                                        <span aria-hidden="true">·</span>
                                        <span>Win condition: {detail.win_condition || 'Score'}</span>
                                        <span aria-hidden="true">·</span>
                                        <span className="font-mono">{derivedRounds} rounds</span>
                                        {mRatings?.lobbyAvgMmr && (
                                          <>
                                            <span aria-hidden="true">·</span>
                                            <span className="font-mono text-white">
                                              Lobby Avg: {formatNumber(mRatings.lobbyAvgMmr)} MMR
                                              {mRatings.lobbyTag ? (
                                                <span
                                                  className={`ml-1.5 font-sans font-semibold ${
                                                    mRatings.lobbyTag === 'Underdog'
                                                      ? 'text-amber-400'
                                                      : mRatings.lobbyTag === 'Favored'
                                                        ? 'text-sky-400'
                                                        : 'text-slate-300'
                                                  }`}
                                                >
                                                  ({mRatings.lobbyTag})
                                                </span>
                                              ) : null}
                                            </span>
                                          </>
                                        )}
                                      </div>

                                      <div className="flex flex-wrap items-center gap-2">
                                        {vodLink && (
                                          <a
                                            href={vodLink.deepLink}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="inline-flex items-center gap-1.5 rounded border border-amber-500/40 bg-amber-500/15 px-2.5 py-1 text-xs font-semibold text-amber-300 hover:bg-amber-500/25"
                                          >
                                            <ExternalLink className="h-3.5 w-3.5" />
                                            Watch on VOD ({vodLink.offsetFormatted})
                                          </a>
                                        )}
                                        {detail.replay_id && (
                                          <button
                                            type="button"
                                            onClick={() =>
                                              handleCopyText(`replay-${detail.id}`, detail.replay_id!)
                                            }
                                            className="inline-flex items-center gap-1.5 rounded border border-white/10 bg-white/[0.04] px-2.5 py-1 font-mono text-xs text-slate-200 hover:border-amber-500/40 hover:text-amber-400 cursor-pointer"
                                          >
                                            {copiedId === `replay-${detail.id}` ? (
                                              <>
                                                <Check className="h-3.5 w-3.5 text-emerald-400" />
                                                Copied Replay ID
                                              </>
                                            ) : (
                                              <>
                                                <Copy className="h-3.5 w-3.5" />
                                                Replay: {detail.replay_id.slice(0, 10)}...
                                              </>
                                            )}
                                          </button>
                                        )}
                                      </div>
                                    </div>

                                    <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
                                      {[0, 1].map((teamIdx) => {
                                        const teamPlayers = detail.players
                                          .filter((p) => p.team === teamIdx)
                                          .sort((a, b) => b.kills - a.kills || b.damage_dealt - a.damage_dealt);
                                        const factionName = getFactionName(
                                          detail.team_factions?.[teamIdx],
                                          teamIdx
                                        );
                                        const isCoalition = factionName === 'Coalition';
                                        const teamWon = detail.winning_team === teamIdx;
                                        const ratingByUid = new Map(
                                          (mRatings?.ratings ?? []).map((r) => [r.copsUserId, r])
                                        );

                                        return (
                                          <div key={teamIdx} className="space-y-2">
                                            <div className="flex items-center justify-between border-b border-white/[0.08] pb-2">
                                              <div className="flex items-center gap-2">
                                                <span
                                                  className={`font-display text-lg font-bold ${
                                                    isCoalition ? 'text-sky-400' : 'text-red-400'
                                                  }`}
                                                >
                                                  {factionName}
                                                </span>
                                                {teamWon && (
                                                  <span className="text-xs font-medium text-emerald-400">
                                                    · Winner
                                                  </span>
                                                )}
                                              </div>
                                              <span className="font-mono text-lg font-semibold text-white tabular-nums">
                                                {detail.scores?.[teamIdx] ?? 0}
                                              </span>
                                            </div>

                                            <div className="overflow-x-auto">
                                              <table className="w-full min-w-[460px] border-collapse text-left text-xs">
                                                <thead>
                                                  <tr className="text-slate-500">
                                                    <th className="py-1.5 pr-2 font-medium">Player</th>
                                                    <th className="px-1.5 py-1.5 text-right font-medium">K</th>
                                                    <th className="px-1.5 py-1.5 text-right font-medium">D</th>
                                                    <th className="px-1.5 py-1.5 text-right font-medium">A</th>
                                                    <th className="px-1.5 py-1.5 text-right font-medium">ADR</th>
                                                    <th className="py-1.5 pl-1.5 text-right font-medium">Rating</th>
                                                  </tr>
                                                </thead>
                                                <tbody className="divide-y divide-white/[0.04]">
                                                  {teamPlayers.map((p) => {
                                                    const isCurrent = p.user_id === userId;
                                                    const name =
                                                      resolvedNames[p.user_id]?.name ??
                                                      (isCurrent ? profile.basic_info.name : `Player #${p.user_id}`);
                                                    const pr = ratingByUid.get(p.user_id);
                                                    const adr = pr ? pr.adr : Math.round(p.damage_dealt / derivedRounds);
                                                    return (
                                                      <tr
                                                        key={p.user_id}
                                                        className={
                                                          isCurrent
                                                            ? 'bg-amber-500/[0.08]'
                                                            : 'hover:bg-white/[0.02]'
                                                        }
                                                      >
                                                        <td className="py-2 pr-2">
                                                          <div className="inline-flex items-center gap-1.5">
                                                            <span
                                                              title={
                                                                (p.input_device_flags & 4) !== 0 ||
                                                                p.input_device_flags === 4 ||
                                                                p.input_device_flags === 3
                                                                  ? 'Keyboard & Mouse'
                                                                  : (p.input_device_flags & 2) !== 0 ||
                                                                      p.input_device_flags === 2
                                                                    ? 'Gamepad'
                                                                    : 'Touch'
                                                              }
                                                              className="text-slate-500"
                                                            >
                                                              {(p.input_device_flags & 4) !== 0 ||
                                                              p.input_device_flags === 4 ||
                                                              p.input_device_flags === 3 ? (
                                                                <Keyboard className="h-3 w-3 text-sky-400" />
                                                              ) : (p.input_device_flags & 2) !== 0 ||
                                                                p.input_device_flags === 2 ? (
                                                                <Gamepad2 className="h-3 w-3 text-amber-400" />
                                                              ) : (
                                                                <Smartphone className="h-3 w-3 text-slate-400" />
                                                              )}
                                                            </span>
                                                            <button
                                                              type="button"
                                                              onClick={() => onSelectPlayerId(p.user_id)}
                                                              className={`font-medium transition-colors hover:text-amber-400 cursor-pointer ${
                                                                isCurrent ? 'text-amber-300' : 'text-slate-200'
                                                              }`}
                                                            >
                                                              {name}
                                                            </button>
                                                            {p.party_info && Object.keys(p.party_info).length > 0 && (
                                                              <span title="In Party" className="text-amber-400/80">
                                                                <Users className="h-3 w-3" />
                                                              </span>
                                                            )}
                                                            {(p.left_match || pr?.isIncomplete) && (
                                                              <span className="text-[10px] text-amber-400/80">
                                                                (Left/Short)
                                                              </span>
                                                            )}
                                                          </div>
                                                        </td>
                                                        <td className="px-1.5 py-2 text-right font-mono text-white tabular-nums">
                                                          {p.kills}
                                                        </td>
                                                        <td className="px-1.5 py-2 text-right font-mono text-slate-400 tabular-nums">
                                                          {p.deaths}
                                                        </td>
                                                        <td className="px-1.5 py-2 text-right font-mono text-slate-400 tabular-nums">
                                                          {p.assists}
                                                        </td>
                                                        <td className="px-1.5 py-2 text-right font-mono text-slate-300 tabular-nums">
                                                          {formatDecimal(adr, 0)}
                                                        </td>
                                                        <td
                                                          className={`py-2 pl-1.5 text-right font-mono font-semibold tabular-nums ${
                                                            pr
                                                              ? pr.finalRating >= 1.15
                                                                ? 'text-emerald-400'
                                                                : pr.finalRating < 0.85
                                                                  ? 'text-red-400'
                                                                  : 'text-amber-300'
                                                              : 'text-slate-500'
                                                          }`}
                                                        >
                                                          {pr ? formatDecimal(pr.finalRating, 2) : '—'}
                                                        </td>
                                                      </tr>
                                                    );
                                                  })}
                                                </tbody>
                                              </table>
                                            </div>
                                          </div>
                                        );
                                      })}
                                    </div>
                                  </>
                                );
                              })()}
                            </div>
                          ) : null}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
