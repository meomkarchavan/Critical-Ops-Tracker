import { Flame, RotateCcw, Shield, Skull, Trophy } from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { fetchPublicGauntletOverlay, type StreamGauntletDto } from '../../lib/hubApi';

interface GauntletOverlayViewProps {
  slug: string;
}

export function GauntletOverlayView({ slug }: GauntletOverlayViewProps) {
  const [gauntlet, setGauntlet] = useState<StreamGauntletDto | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const prevBg = document.body.style.background;
    document.documentElement.style.background = 'transparent';
    document.body.style.background = 'transparent';
    return () => {
      document.body.style.background = prevBg;
    };
  }, []);

  useEffect(() => {
    if (!slug) return;
    let cancelled = false;
    const poll = async () => {
      try {
        const res = await fetchPublicGauntletOverlay(slug);
        if (!cancelled) {
          setGauntlet(res.gauntlet);
          setError(null);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to load Gauntlet overlay.');
        }
      }
    };
    void poll();
    const timer = window.setInterval(poll, 5000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [slug]);

  if (error) {
    return (
      <div className="min-h-screen w-full p-4 bg-transparent">
        <div className="inline-block rounded-lg border border-red-500/40 bg-[#0A0D12]/90 px-4 py-2.5 text-xs text-red-300">
          Gauntlet Overlay: {error}
        </div>
      </div>
    );
  }

  if (!gauntlet) return null;

  const isDeathTax = gauntlet.gauntletType === 'death_tax';
  const debtTotal = gauntlet.debtTotal ?? gauntlet.sessionDeaths * gauntlet.taxPerDeath;
  const segments = Math.max(1, Math.min(20, gauntlet.targetCount));
  const isCompleted = gauntlet.status === 'completed';

  return (
    <div className="min-h-screen w-full bg-transparent p-4 select-none pointer-events-none">
      {isDeathTax ? (
        /* Session Death-Tax Counter Card */
        <div className="w-full max-w-[380px] overflow-hidden rounded-xl border border-white/15 bg-[#090D14]/94 shadow-[0_20px_50px_rgba(0,0,0,0.85)] backdrop-blur-md">
          <div className="h-1 w-full bg-gradient-to-r from-red-500 via-orange-500 to-amber-500" />
          <div className="p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Skull className="h-4 w-4 text-red-400 shrink-0" />
                <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-red-400 truncate">
                  DEATH-TAX COUNTER
                </span>
              </div>
              <span className="font-mono text-[10px] text-slate-400 shrink-0">
                {gauntlet.taxPerDeath} {gauntlet.taxLabel} / death
              </span>
            </div>

            <h1 className="mt-1 font-display text-base font-bold text-white truncate">
              {gauntlet.title}
            </h1>

            <div className="mt-3 grid grid-cols-2 gap-2.5">
              <div className="rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2.5">
                <div className="font-mono text-[10px] uppercase text-slate-400">SESSION DEATHS</div>
                <div className="mt-0.5 font-mono text-2xl font-bold tabular-nums text-red-400">
                  {gauntlet.sessionDeaths}
                </div>
              </div>
              <div className="rounded-lg border border-amber-400/25 bg-amber-500/10 px-3 py-2.5">
                <div className="font-mono text-[10px] uppercase text-amber-300">TOTAL DEBT</div>
                <div className="mt-0.5 font-mono text-2xl font-bold tabular-nums text-white truncate">
                  {debtTotal.toLocaleString('en-US')}{' '}
                  <span className="text-xs font-semibold text-amber-300">{gauntlet.taxLabel}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* High-Stakes Win / Rating Streak Gauntlet */
        <div className="w-full max-w-[420px] overflow-hidden rounded-xl border border-white/15 bg-[#090D14]/94 shadow-[0_20px_50px_rgba(0,0,0,0.85)] backdrop-blur-md">
          <div
            className={`h-1 w-full ${
              isCompleted
                ? 'bg-emerald-400'
                : 'bg-gradient-to-r from-amber-400 via-orange-500 to-red-500'
            }`}
          />
          <div className="p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                {isCompleted ? (
                  <Trophy className="h-4 w-4 text-emerald-400 shrink-0" />
                ) : gauntlet.gauntletType === 'rating_streak' ? (
                  <Shield className="h-4 w-4 text-amber-400 shrink-0" />
                ) : (
                  <Flame className="h-4 w-4 text-orange-400 shrink-0" />
                )}
                <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-amber-400 truncate">
                  {gauntlet.gauntletType === 'rating_streak'
                    ? `RATING >= ${gauntlet.minRating.toFixed(2)} GAUNTLET`
                    : 'WIN-OR-RESET GAUNTLET'}
                </span>
              </div>

              <span className="flex items-center gap-1 font-mono text-[11px] tabular-nums text-slate-300 shrink-0">
                <RotateCcw className="h-3 w-3 text-slate-400" />
                Resets: <strong className="text-white">{gauntlet.resetCount}</strong>
              </span>
            </div>

            <div className="mt-1 flex items-baseline justify-between gap-3">
              <h1 className="font-display text-lg font-bold text-white truncate">
                {gauntlet.title}
              </h1>
              <span className="font-mono text-base font-bold tabular-nums text-amber-400 shrink-0">
                {gauntlet.currentProgress} / {gauntlet.targetCount}
              </span>
            </div>

            {/* Segmented Glowing Streak Bar */}
            <div
              className="mt-3 grid gap-1.5"
              style={{ gridTemplateColumns: `repeat(${segments}, minmax(0, 1fr))` }}
            >
              {Array.from({ length: segments }).map((_, idx) => {
                const filled = idx < gauntlet.currentProgress;
                return (
                  <motion.div
                    key={idx}
                    initial={false}
                    animate={{
                      opacity: filled ? 1 : 0.25,
                      scaleY: filled ? 1 : 0.85,
                    }}
                    transition={{ duration: 0.3 }}
                    className={`h-3 rounded-sm ${
                      filled
                        ? isCompleted
                          ? 'bg-emerald-400 shadow-[0_0_12px_rgba(16,185,129,0.7)]'
                          : 'bg-gradient-to-r from-amber-400 to-orange-500 shadow-[0_0_12px_rgba(245,158,11,0.65)]'
                        : 'bg-white/20'
                    }`}
                  />
                );
              })}
            </div>

            {isCompleted && (
              <div className="mt-2.5 text-center font-mono text-xs font-bold uppercase tracking-widest text-emerald-400">
                GAUNTLET CONQUERED
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
