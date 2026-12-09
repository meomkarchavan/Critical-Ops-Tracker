import { motion, useReducedMotion } from 'motion/react';
import { ShieldCheck, TrendingUp, Crosshair, ArrowUpRight } from 'lucide-react';
import { Link, useOutletContext } from 'react-router-dom';
import { formatDecimal, formatNumber } from '../../lib/constants';
import { HatchedBarChart, type HatchedBarItem } from '../ui/HatchedBarChart';
import { PebbleCard } from '../ui/PebbleCard';
import { SkeletonBlock } from '../ui/SkeletonBlock';
import { SpecRow } from '../ui/SpecRow';
import { StatusPill } from '../ui/StatusPill';
import type { PlayerProfileOutletContext } from './PlayerProfileLayout';

export function ProfileOverviewTab() {
  const { profile, overviewInsights: insights, overviewLoading } =
    useOutletContext<PlayerProfileOutletContext>();
  const prefersReducedMotion = useReducedMotion();

  const pts = insights?.mmrHistory ?? [];
  const minMmr = pts.length > 0 ? Math.min(...pts.map((p) => p.mmr)) - 20 : 0;
  const maxMmr = pts.length > 0 ? Math.max(...pts.map((p) => p.mmr)) + 20 : 100;
  const mmrSpan = Math.max(1, maxMmr - minMmr);
  const chartW = 560;
  const chartH = 160;
  const polylinePoints = pts
    .map((p, i) => {
      const x =
        pts.length === 1 ? chartW / 2 : 16 + (i / (pts.length - 1)) * (chartW - 32);
      const y = chartH - 16 - ((p.mmr - minMmr) / mmrSpan) * (chartH - 32);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  // Build Weapon HS% items for HatchedBarChart from rated matches if available
  const weaponItems: HatchedBarItem[] = [];

  const ratingOverview = insights?.ratingOverview;

  const motionProps = (delay: number) =>
    prefersReducedMotion
      ? {}
      : {
          initial: { opacity: 0, y: 8 },
          animate: { opacity: 1, y: 0 },
          transition: { duration: 0.35, ease: [0.16, 1, 0.3, 1] as const, delay },
        };

  if (overviewLoading) {
    return (
      <div className="space-y-4">
        <SkeletonBlock className="h-52 rounded-card" />
        <SkeletonBlock className="h-52 rounded-card" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Unclaimed Profile Funnel or MMR Progression Graph */}
      {!insights || !insights.isRegistered ? (
        <motion.div {...motionProps(0)}>
          <PebbleCard className="space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <ShieldCheck
                    className="size-4 text-accent-text"
                    strokeWidth={1.75}
                  />
                  <h2 className="text-[15px] font-medium text-ink">
                    Unclaimed Profile
                  </h2>
                </div>
                <p className="text-[13px] text-ink-2">
                  Claim this IGN in 30s to auto-archive every match &amp; unlock
                  MMR graphs.
                </p>
              </div>
            </div>
            <Link
              to="/account"
              className="inline-flex items-center gap-1.5 rounded-full bg-accent-btn px-4 py-2 text-[12px] font-medium text-accent-ink transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-accent"
            >
              Claim {profile.basic_info.name}
              <ArrowUpRight className="size-3.5" strokeWidth={1.75} />
            </Link>
          </PebbleCard>
        </motion.div>
      ) : (
        <motion.div {...motionProps(0)}>
          <PebbleCard className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="grid size-8 place-items-center rounded-lg bg-inset text-ink">
                  <TrendingUp className="size-4" strokeWidth={1.75} />
                </span>
                <div>
                  <h2 className="text-[14px] font-medium text-ink">
                    MMR Progression
                  </h2>
                  <p className="text-[11px] text-ink-2">
                    {pts.length} archived snapshots
                  </p>
                </div>
              </div>
              {ratingOverview?.avgCopsRating != null && (
                <StatusPill variant="win">
                  Rating {formatDecimal(ratingOverview.avgCopsRating, 2)}
                </StatusPill>
              )}
            </div>

            {pts.length >= 2 ? (
              <div className="rounded-row bg-inset p-3">
                <svg
                  viewBox={`0 0 ${chartW} ${chartH}`}
                  className="h-36 w-full overflow-visible"
                  role="img"
                  aria-label="MMR progression graph"
                >
                  <polyline
                    fill="none"
                    stroke="var(--accent-btn)"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    points={polylinePoints}
                  />
                </svg>
                <div className="mt-1 flex items-center justify-between font-mono text-[11px] tabular-nums text-ink-2">
                  <span>Min {formatNumber(Math.round(minMmr + 20))}</span>
                  <span>Max {formatNumber(Math.round(maxMmr - 20))}</span>
                </div>
              </div>
            ) : (
              <p className="rounded-row bg-inset p-3 text-[12px] text-ink-2">
                Play and sync at least 2 ranked matches to plot your MMR curve.
              </p>
            )}

            {ratingOverview && ratingOverview.ratedMatchesCount > 0 && (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <SpecRow
                  label="Consistency"
                  value={
                    ratingOverview.consistencyScore != null
                      ? `${ratingOverview.consistencyScore}/100`
                      : '—'
                  }
                  highlightValue
                />
                <SpecRow
                  label="Rated Matches"
                  value={formatNumber(ratingOverview.ratedMatchesCount)}
                />
              </div>
            )}
          </PebbleCard>
        </motion.div>
      )}

      {/* Weapon HS% HatchedBarChart */}
      {weaponItems.length > 0 && (
        <motion.div {...motionProps(0.09)}>
          <PebbleCard className="space-y-3">
            <div className="flex items-center gap-2">
              <span className="grid size-8 place-items-center rounded-lg bg-inset text-ink">
                <Crosshair className="size-4" strokeWidth={1.75} />
              </span>
              <div>
                <h2 className="text-[14px] font-medium text-ink">
                  Weapon Headshot %
                </h2>
                <p className="text-[11px] text-ink-2">
                  Top weapon highlighted
                </p>
              </div>
            </div>
            <HatchedBarChart items={weaponItems} maxValue={100} />
          </PebbleCard>
        </motion.div>
      )}
    </div>
  );
}
