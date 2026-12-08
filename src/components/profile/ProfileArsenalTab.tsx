import { ArrowUpDown, Award, Clock, Map as MapIcon, Users } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import {
  computeHeadshotPct,
  formatDecimal,
  formatNumber,
  formatRelativeTimestamp,
} from '../../lib/constants';
import { fetchWeaponStats, getHumanErrorMessage } from '../../lib/copsApi';
import {
  computeWeaponMasteryTier,
  type WeaponMasteryTier,
} from '../../lib/phase2Helpers';
import type { WeaponStats } from '../../lib/types';
import { ApiBanner } from '../ApiBanner';
import type { PlayerProfileOutletContext } from './PlayerProfileLayout';

type WeaponSortKey = 'k' | 'h' | 'hsPct' | 'a' | 'name' | 'mastery';
const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const MASTERY_TIERS_ORDER: WeaponMasteryTier[] = [
  'Platinum',
  'Gold',
  'Silver',
  'Bronze',
  'Unranked',
];

const TIER_RANK: Record<WeaponMasteryTier, number> = {
  Platinum: 4,
  Gold: 3,
  Silver: 2,
  Bronze: 1,
  Unranked: 0,
};

function getMasteryBadgeStyle(tier: WeaponMasteryTier): {
  badge: string;
  bar: string;
} {
  switch (tier) {
    case 'Platinum':
      return {
        badge: 'border-cyan-400/45 bg-cyan-400/15 text-cyan-200',
        bar: 'bg-cyan-400',
      };
    case 'Gold':
      return {
        badge: 'border-amber-400/45 bg-amber-400/15 text-amber-300',
        bar: 'bg-amber-400',
      };
    case 'Silver':
      return {
        badge: 'border-slate-300/40 bg-slate-300/15 text-slate-200',
        bar: 'bg-slate-300',
      };
    case 'Bronze':
      return {
        badge: 'border-orange-500/45 bg-orange-500/15 text-orange-300',
        bar: 'bg-orange-400',
      };
    default:
      return {
        badge: 'border-white/10 bg-white/[0.04] text-slate-400',
        bar: 'bg-slate-500',
      };
  }
}

export function ProfileArsenalTab() {
  const { profile, arsenalInsights, arsenalLoading, ensureArsenalLoaded } =
    useOutletContext<PlayerProfileOutletContext>();
  const userId = profile.basic_info.user_id;

  const [weaponGameType, setWeaponGameType] = useState<1 | 2>(1);
  const [weaponsCache, setWeaponsCache] = useState<Record<string, WeaponStats[]>>({});
  const [weaponsLoading, setWeaponsLoading] = useState(false);
  const [weaponsError, setWeaponsError] = useState<{ title: string; message: string; code: string } | null>(null);
  const [weaponSearch, setWeaponSearch] = useState('');
  const [tierFilter, setTierFilter] = useState<'ALL' | WeaponMasteryTier>('ALL');
  const [weaponSortKey, setWeaponSortKey] = useState<WeaponSortKey>('k');
  const [weaponSortDir, setWeaponSortDir] = useState<'asc' | 'desc'>('desc');

  useEffect(() => {
    ensureArsenalLoaded();
  }, [ensureArsenalLoaded]);

  useEffect(() => {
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

  const enrichedWeapons = useMemo(() => {
    const raw = weaponsCache[`${userId}:${weaponGameType}`] ?? [];
    return raw.map((w) => ({
      ...w,
      mastery: computeWeaponMasteryTier(w.name, w.k, w.h),
    }));
  }, [weaponsCache, userId, weaponGameType]);

  const tierCounts = useMemo(() => {
    const counts: Record<WeaponMasteryTier, number> = {
      Platinum: 0,
      Gold: 0,
      Silver: 0,
      Bronze: 0,
      Unranked: 0,
    };
    for (const w of enrichedWeapons) {
      counts[w.mastery.tier] += 1;
    }
    return counts;
  }, [enrichedWeapons]);

  const currentWeapons = useMemo(() => {
    const q = weaponSearch.trim().toLowerCase();
    const filtered = enrichedWeapons.filter((w) => {
      if (tierFilter !== 'ALL' && w.mastery.tier !== tierFilter) return false;
      if (q && !w.name.toLowerCase().includes(q)) return false;
      return true;
    });
    return [...filtered].sort((a, b) => {
      let diff = 0;
      if (weaponSortKey === 'name') diff = a.name.localeCompare(b.name);
      else if (weaponSortKey === 'hsPct') {
        diff = computeHeadshotPct(a.h, a.k) - computeHeadshotPct(b.h, b.k);
      } else if (weaponSortKey === 'mastery') {
        const tierDiff = TIER_RANK[a.mastery.tier] - TIER_RANK[b.mastery.tier];
        diff = tierDiff !== 0 ? tierDiff : a.mastery.progressPct - b.mastery.progressPct;
      } else {
        diff = a[weaponSortKey] - b[weaponSortKey];
      }
      return weaponSortDir === 'desc' ? -diff : diff;
    });
  }, [enrichedWeapons, tierFilter, weaponSearch, weaponSortKey, weaponSortDir]);

  const weaponSummary = useMemo(() => {
    const raw = weaponsCache[`${userId}:${weaponGameType}`] ?? [];
    const kills = raw.reduce((s, w) => s + w.k, 0);
    const headshots = raw.reduce((s, w) => s + w.h, 0);
    return { kills, headshots, hsPct: computeHeadshotPct(headshots, kills) };
  }, [weaponsCache, userId, weaponGameType]);

  const toggleSort = (key: WeaponSortKey) => {
    if (weaponSortKey === key) {
      setWeaponSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setWeaponSortKey(key);
      setWeaponSortDir(key === 'name' ? 'asc' : 'desc');
    }
  };

  const peakDay = useMemo(() => {
    const days = arsenalInsights?.playtime?.byDay ?? [];
    if (days.length === 0) return null;
    return [...days].sort((a, b) => b.games - a.games)[0];
  }, [arsenalInsights]);

  return (
    <div className="space-y-8">
      {/* Weapon Mastery Table */}
      <section className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="font-display text-2xl font-bold tracking-tight text-white">
              Weapon Mastery
            </h2>
            <p className="text-xs text-slate-400 font-mono tabular-nums">
              {formatNumber(weaponSummary.kills)} kills · {formatNumber(weaponSummary.headshots)}{' '}
              headshots · {formatDecimal(weaponSummary.hsPct, 1)}% HS rate
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1 rounded-lg border border-white/[0.08] bg-[#121720] p-1">
              <button
                type="button"
                onClick={() => setWeaponGameType(1)}
                className={`rounded-md px-3 py-1 text-xs font-semibold cursor-pointer ${
                  weaponGameType === 1 ? 'bg-amber-500 text-[#0A0D12]' : 'text-slate-400 hover:text-white'
                }`}
              >
                Ranked
              </button>
              <button
                type="button"
                onClick={() => setWeaponGameType(2)}
                className={`rounded-md px-3 py-1 text-xs font-semibold cursor-pointer ${
                  weaponGameType === 2 ? 'bg-amber-500 text-[#0A0D12]' : 'text-slate-400 hover:text-white'
                }`}
              >
                Casual &amp; Custom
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

        {/* Mastery Tier Summary & Filter Bar */}
        {!weaponsError && enrichedWeapons.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-white/[0.08] bg-[#121720] px-3.5 py-2.5">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400 mr-1 whitespace-nowrap">
              <Award className="h-3.5 w-3.5 text-amber-400" />
              Mastery Tiers
            </span>
            <button
              type="button"
              onClick={() => setTierFilter('ALL')}
              className={`rounded-md px-2.5 py-1 font-mono text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 tabular-nums ${
                tierFilter === 'ALL'
                  ? 'bg-amber-500 text-[#0A0D12]'
                  : 'border border-white/10 bg-[#0A0D12] text-slate-300 hover:text-white'
              }`}
            >
              All ({enrichedWeapons.length})
            </button>
            {MASTERY_TIERS_ORDER.map((tier) => {
              const style = getMasteryBadgeStyle(tier);
              const active = tierFilter === tier;
              return (
                <button
                  key={tier}
                  type="button"
                  onClick={() => setTierFilter(tier)}
                  className={`rounded-md border px-2.5 py-1 font-mono text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 tabular-nums ${
                    active
                      ? 'border-amber-500 bg-amber-500 text-[#0A0D12]'
                      : `${style.badge} hover:brightness-110`
                  }`}
                >
                  {tier} ({tierCounts[tier]})
                </button>
              );
            })}
          </div>
        )}

        {weaponsError ? (
          <ApiBanner
            title={weaponsError.title}
            message={weaponsError.message}
            code={weaponsError.code}
          />
        ) : (
          <>
            {/* Mobile Cards */}
            <div className="block sm:hidden rounded-xl border border-white/[0.08] bg-[#121720] divide-y divide-white/[0.06]">
              {weaponsLoading ? (
                Array.from({ length: 5 }).map((_, i) => (
                  <div key={i} className="p-4">
                    <div className="h-14 animate-pulse rounded bg-white/10" />
                  </div>
                ))
              ) : currentWeapons.length === 0 ? (
                <div className="px-4 py-10 text-center text-sm text-slate-400">
                  No matching weapon statistics for this filter.
                </div>
              ) : (
                currentWeapons.map((w) => {
                  const hsPct = computeHeadshotPct(w.h, w.k);
                  const { mastery } = w;
                  const style = getMasteryBadgeStyle(mastery.tier);
                  return (
                    <div key={w.weapon_id} className="p-4 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-sm text-white truncate">{w.name}</span>
                        <span
                          className={`inline-flex items-center rounded border px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase shrink-0 ${style.badge}`}
                        >
                          {mastery.tier}
                        </span>
                      </div>

                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06]">
                        <div
                          className={`h-full rounded-full ${style.bar}`}
                          style={{ width: `${Math.min(100, Math.max(0, mastery.progressPct))}%` }}
                        />
                      </div>

                      <div className="grid grid-cols-4 gap-2 rounded-lg bg-[#0F141C] px-3 py-2 text-xs">
                        <div>
                          <div className="text-[10px] uppercase tracking-wider text-slate-500">
                            Kills
                          </div>
                          <div className="font-mono font-semibold text-white tabular-nums">
                            {formatNumber(w.k)}
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] uppercase tracking-wider text-slate-500">
                            HS
                          </div>
                          <div className="font-mono text-slate-300 tabular-nums">
                            {formatNumber(w.h)}
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] uppercase tracking-wider text-slate-500">
                            HS%
                          </div>
                          <div className="font-mono text-amber-400 tabular-nums">
                            {formatDecimal(hsPct, 1)}%
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="text-[10px] uppercase tracking-wider text-slate-500">
                            Assists
                          </div>
                          <div className="font-mono text-slate-300 tabular-nums">
                            {formatNumber(w.a)}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Desktop Table */}
            <div className="hidden sm:block overflow-x-auto rounded-xl border border-white/[0.08] bg-[#121720]">
            <table className="w-full min-w-[680px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-white/[0.08] text-xs font-medium text-slate-400">
                  <th className="py-3 pl-4 pr-3">
                    <button
                      type="button"
                      onClick={() => toggleSort('name')}
                      className="inline-flex items-center gap-1 hover:text-white cursor-pointer"
                    >
                      Weapon <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="px-3 py-3">
                    <button
                      type="button"
                      onClick={() => toggleSort('mastery')}
                      className="inline-flex items-center gap-1 hover:text-white cursor-pointer"
                    >
                      Mastery <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="px-3 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => toggleSort('k')}
                      className="inline-flex items-center gap-1 hover:text-white cursor-pointer"
                    >
                      Kills <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="px-3 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => toggleSort('h')}
                      className="inline-flex items-center gap-1 hover:text-white cursor-pointer"
                    >
                      Headshots <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="px-3 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => toggleSort('hsPct')}
                      className="inline-flex items-center gap-1 hover:text-white cursor-pointer"
                    >
                      Headshot % <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="py-3 pl-3 pr-4 text-right">
                    <button
                      type="button"
                      onClick={() => toggleSort('a')}
                      className="inline-flex items-center gap-1 hover:text-white cursor-pointer"
                    >
                      Assists <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {weaponsLoading ? (
                  Array.from({ length: 5 }).map((_, i) => (
                    <tr key={i}>
                      <td colSpan={6} className="px-4 py-3.5">
                        <span className="inline-block h-4 w-full animate-pulse rounded bg-white/10" />
                      </td>
                    </tr>
                  ))
                ) : currentWeapons.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-sm text-slate-400">
                      No matching weapon statistics for this filter.
                    </td>
                  </tr>
                ) : (
                  currentWeapons.map((w) => {
                    const hsPct = computeHeadshotPct(w.h, w.k);
                    const { mastery } = w;
                    const style = getMasteryBadgeStyle(mastery.tier);
                    return (
                      <tr key={w.weapon_id} className="transition-colors hover:bg-white/[0.03]">
                        <td className="py-3 pl-4 pr-3 font-medium text-white">{w.name}</td>
                        <td className="px-3 py-3">
                          <div className="flex flex-col gap-1 min-w-[170px]">
                            <div className="flex items-center justify-between gap-2">
                              <span
                                className={`inline-flex items-center rounded border px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase ${style.badge}`}
                              >
                                {mastery.tier}
                              </span>
                              <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                                {mastery.progressPct}%
                              </span>
                            </div>
                            <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                              <div
                                className={`h-full transition-all ${style.bar}`}
                                style={{ width: `${mastery.progressPct}%` }}
                              />
                            </div>
                            <span className="text-[10px] text-slate-500">
                              {mastery.nextRequirementText}
                            </span>
                          </div>
                        </td>
                        <td className="px-3 py-3 text-right font-mono text-white tabular-nums">
                          {formatNumber(w.k)}
                        </td>
                        <td className="px-3 py-3 text-right font-mono text-slate-300 tabular-nums">
                          {formatNumber(w.h)}
                        </td>
                        <td className="px-3 py-3 text-right">
                          <div className="inline-flex items-center justify-end gap-3">
                            <div className="hidden h-1.5 w-20 overflow-hidden rounded-full bg-white/[0.08] sm:block">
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
          </>
        )}
      </section>

      {/* Map Performance + Duo Synergy + Sessions */}
      {arsenalLoading ? (
        <div className="h-44 animate-pulse rounded-xl border border-white/[0.08] bg-[#121720]" />
      ) : arsenalInsights?.isRegistered ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Map Performance */}
          <section className="rounded-xl border border-white/[0.08] bg-[#121720] p-6 lg:col-span-6 space-y-4">
            <div className="flex items-center gap-2">
              <MapIcon className="h-4 w-4 text-amber-400" />
              <h3 className="font-display text-xl font-bold text-white">
                Map Performance Breakdown
              </h3>
            </div>
            {arsenalInsights.mapStats.length === 0 ? (
              <p className="py-6 text-xs text-slate-500">No archived map history yet.</p>
            ) : (
              <div className="divide-y divide-white/[0.06]">
                {arsenalInsights.mapStats.map((m) => (
                  <div key={m.mapId} className="flex items-center justify-between py-2.5 text-xs">
                    <div>
                      <p className="font-semibold text-white">{m.mapName}</p>
                      <p className="font-mono text-[11px] text-slate-400 tabular-nums">
                        {m.games}g · {m.wins}W / {m.games - m.wins}L · Avg {formatNumber(m.avgDamage)} dmg
                      </p>
                    </div>
                    <div className="text-right font-mono tabular-nums">
                      <p className={m.winRate >= 50 ? 'font-semibold text-emerald-400' : 'font-semibold text-red-400'}>
                        {m.winRate}% WR
                      </p>
                      <p className="text-[11px] text-slate-400">{m.kd} K/D</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Duo Synergy & Recent Sessions */}
          <div className="space-y-6 lg:col-span-6">
            <section className="rounded-xl border border-white/[0.08] bg-[#121720] p-6 space-y-4">
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-sky-400" />
                <h3 className="font-display text-xl font-bold text-white">
                  Duo &amp; Teammate Synergy
                </h3>
              </div>
              {arsenalInsights.duoSynergy.length === 0 ? (
                <p className="py-4 text-xs text-slate-500">
                  Play multiple archived matches with teammates to unlock synergy stats.
                </p>
              ) : (
                <div className="divide-y divide-white/[0.06]">
                  {arsenalInsights.duoSynergy.map((t) => (
                    <div key={t.copsUserId} className="flex items-center justify-between py-2.5 text-xs">
                      <Link
                        to={`/p/${t.copsUserId}`}
                        className="font-semibold text-white hover:text-amber-400"
                      >
                        {t.username}
                      </Link>
                      <div className="flex items-center gap-3 font-mono tabular-nums">
                        <span className="text-slate-400">{t.games}g</span>
                        <span className={t.winRate >= 50 ? 'text-emerald-400 font-semibold' : 'text-red-400 font-semibold'}>
                          {t.winRate}% WR
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="rounded-xl border border-white/[0.08] bg-[#121720] p-6 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Clock className="h-4 w-4 text-amber-400" />
                  <h3 className="font-display text-xl font-bold text-white">
                    Recent Sessions &amp; Peak Times
                  </h3>
                </div>
                {peakDay && (
                  <span className="font-mono text-[11px] text-slate-400">
                    Peak: {DAY_NAMES[peakDay.day]} ({peakDay.games}g)
                  </span>
                )}
              </div>
              {arsenalInsights.sessions.length === 0 ? (
                <p className="py-4 text-xs text-slate-500">No session history yet.</p>
              ) : (
                <div className="divide-y divide-white/[0.06]">
                  {arsenalInsights.sessions.slice(0, 5).map((s, idx) => (
                    <div key={idx} className="flex items-center justify-between py-2.5 text-xs">
                      <div>
                        <p className="font-semibold text-white">
                          {s.games} matches · {s.wins}W / {s.losses}L
                        </p>
                        <p className="text-[11px] text-slate-400">
                          Best map: {s.bestMap} · {formatRelativeTimestamp(s.endedAt)}
                        </p>
                      </div>
                      <span className="font-mono text-slate-300 tabular-nums">
                        {s.kills}K / {s.deaths}D
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      ) : null}
    </div>
  );
}
