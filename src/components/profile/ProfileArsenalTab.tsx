import { useEffect, useMemo, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import {
  computeHeadshotPct,
  formatDecimal,
  formatNumber,
} from '../../lib/constants';
import { fetchWeaponStats, getHumanErrorMessage } from '../../lib/copsApi';
import type { WeaponStats } from '../../lib/types';
import { ApiBanner } from '../ApiBanner';
import { HatchedBarChart, type HatchedBarItem } from '../ui/HatchedBarChart';
import { PebbleCard } from '../ui/PebbleCard';
import { SkeletonBlock } from '../ui/SkeletonBlock';
import { SpecRow } from '../ui/SpecRow';
import type { PlayerProfileOutletContext } from './PlayerProfileLayout';

export function ProfileArsenalTab() {
  const { profile, ensureArsenalLoaded } =
    useOutletContext<PlayerProfileOutletContext>();
  const userId = profile.basic_info.user_id;

  const [weaponGameType, setWeaponGameType] = useState<1 | 2>(1);
  const [weapons, setWeapons] = useState<WeaponStats[]>([]);
  const [weaponsLoading, setWeaponsLoading] = useState(true);
  const [weaponsError, setWeaponsError] = useState<{
    title: string;
    message: string;
    code: string;
  } | null>(null);
  const [weaponSearch, setWeaponSearch] = useState('');

  useEffect(() => {
    ensureArsenalLoaded();
  }, [ensureArsenalLoaded]);

  useEffect(() => {
    let cancelled = false;
    setWeaponsLoading(true);
    setWeaponsError(null);

    fetchWeaponStats(userId, weaponGameType)
      .then((res) => {
        if (!cancelled) setWeapons(res);
      })
      .catch((err) => {
        if (!cancelled) {
          setWeapons([]);
          setWeaponsError(getHumanErrorMessage(err));
        }
      })
      .finally(() => {
        if (!cancelled) setWeaponsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [userId, weaponGameType]);

  const weaponSummary = useMemo(() => {
    const kills = weapons.reduce((s, w) => s + w.k, 0);
    const headshots = weapons.reduce((s, w) => s + w.h, 0);
    return {
      kills,
      headshots,
      hsPct: computeHeadshotPct(headshots, kills),
    };
  }, [weapons]);

  const currentWeapons = useMemo(() => {
    const q = weaponSearch.trim().toLowerCase();
    return [...weapons]
      .filter((w) => !q || w.name.toLowerCase().includes(q))
      .sort((a, b) => b.k - a.k);
  }, [weapons, weaponSearch]);

  const topHsItems: HatchedBarItem[] = currentWeapons.slice(0, 6).map((w) => {
    const hs = Math.round(computeHeadshotPct(w.h, w.k));
    return {
      label: w.name,
      value: hs,
      displayValue: `${hs}%`,
    };
  });

  return (
    <div className="space-y-4">
      <PebbleCard className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="font-display text-[20px] font-semibold tracking-tight text-ink">
              Weapon Mastery
            </h2>
            <p className="font-mono text-[12px] tabular-nums text-ink-2">
              {formatNumber(weaponSummary.kills)} kills ·{' '}
              {formatNumber(weaponSummary.headshots)} headshots ·{' '}
              {formatDecimal(weaponSummary.hsPct, 1)}% HS rate
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 rounded-full bg-inset p-1">
              <button
                type="button"
                onClick={() => setWeaponGameType(1)}
                className={`rounded-full px-3 py-1 text-[12px] font-medium cursor-pointer ${
                  weaponGameType === 1
                    ? 'bg-accent-btn text-accent-ink'
                    : 'text-ink-2 hover:text-ink'
                }`}
              >
                Ranked
              </button>
              <button
                type="button"
                onClick={() => setWeaponGameType(2)}
                className={`rounded-full px-3 py-1 text-[12px] font-medium cursor-pointer ${
                  weaponGameType === 2
                    ? 'bg-accent-btn text-accent-ink'
                    : 'text-ink-2 hover:text-ink'
                }`}
              >
                Casual
              </button>
            </div>
            <input
              type="text"
              value={weaponSearch}
              onChange={(e) => setWeaponSearch(e.target.value)}
              placeholder="Filter weapon"
              aria-label="Filter weapon"
              className="h-9 w-40 rounded-full bg-inset px-3 text-[12px] text-ink placeholder:text-ink-2 focus:outline-2 focus:outline-accent"
            />
          </div>
        </div>

        {weaponsLoading ? (
          <div className="space-y-2">
            <SkeletonBlock className="h-40 rounded-row" />
            <SkeletonBlock className="h-12 rounded-row" />
            <SkeletonBlock className="h-12 rounded-row" />
          </div>
        ) : weaponsError ? (
          <ApiBanner
            title={weaponsError.title}
            message={weaponsError.message}
            code={weaponsError.code}
          />
        ) : currentWeapons.length === 0 ? (
          <p className="rounded-row bg-inset p-4 text-center text-[13px] text-ink-2">
            No weapon stats found for this filter.
          </p>
        ) : (
          <div className="space-y-4">
            {topHsItems.length > 0 && (
              <HatchedBarChart items={topHsItems} maxValue={100} />
            )}
            <div className="space-y-2">
              {currentWeapons.slice(0, 12).map((w) => (
                <SpecRow
                  key={w.name}
                  label={`${w.name} (${formatNumber(w.k)} kills)`}
                  value={`${formatDecimal(computeHeadshotPct(w.h, w.k), 1)}% HS`}
                  highlightValue={w.name === currentWeapons[0]?.name}
                />
              ))}
            </div>
          </div>
        )}
      </PebbleCard>
    </div>
  );
}
