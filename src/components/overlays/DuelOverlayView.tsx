import { Clock, Crown, Swords, Users } from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { fetchPublicDuelOverlay, type LiveDuelDto } from '../../lib/hubApi';

interface DuelOverlayViewProps {
  slug: string;
}

function formatMetricLabel(metric: string): string {
  switch (metric) {
    case 'headshots':
      return 'HEADSHOTS';
    case 'mmr_gained':
      return 'MMR GAINED';
    case 'avg_rating':
      return 'AVG RATING';
    default:
      return 'TOTAL KILLS';
  }
}

function formatScore(metric: string, val: number): string {
  if (metric === 'avg_rating') return val.toFixed(2);
  if (metric === 'mmr_gained') return `${val >= 0 ? '+' : ''}${Math.round(val)}`;
  return Math.round(val).toLocaleString('en-US');
}

function formatCountdown(endsAt: string | null, nowMs: number): string {
  if (!endsAt) return 'LIVE';
  const diffSec = Math.max(0, Math.floor((new Date(endsAt).getTime() - nowMs) / 1000));
  const mins = Math.floor(diffSec / 60);
  const secs = diffSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function DuelOverlayView({ slug }: DuelOverlayViewProps) {
  const [duel, setDuel] = useState<LiveDuelDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const prevBg = document.body.style.background;
    document.documentElement.style.background = 'transparent';
    document.body.style.background = 'transparent';
    return () => {
      document.body.style.background = prevBg;
    };
  }, []);

  useEffect(() => {
    const tick = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(tick);
  }, []);

  useEffect(() => {
    if (!slug) return;
    let cancelled = false;
    const poll = async () => {
      try {
        const res = await fetchPublicDuelOverlay(slug);
        if (!cancelled) {
          setDuel(res.duel);
          setError(null);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to load Live Duel overlay.');
        }
      }
    };
    void poll();
    const timer = window.setInterval(poll, 4500);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [slug]);

  if (error) {
    return (
      <div className="min-h-screen w-full p-4 bg-transparent">
        <div className="inline-block rounded-lg border border-red-500/40 bg-[#0A0D12]/90 px-4 py-2.5 text-xs text-red-300">
          Live Duel Overlay: {error}
        </div>
      </div>
    );
  }

  if (!duel) return null;

  // Compute tug-of-war fill percentage (handles negative MMR cleanly)
  const shiftedA = duel.metric === 'mmr_gained' ? duel.scoreA + 100 : Math.max(0, duel.scoreA);
  const shiftedB = duel.metric === 'mmr_gained' ? duel.scoreB + 100 : Math.max(0, duel.scoreB);
  const scoreSum = shiftedA + shiftedB;
  const pctA =
    scoreSum > 0 ? Math.max(12, Math.min(88, Math.round((shiftedA / scoreSum) * 100))) : 50;

  const winnerIsA = duel.winnerCopsId != null && duel.winnerCopsId === duel.playerACopsId;
  const winnerIsB = duel.winnerCopsId != null && duel.winnerCopsId === duel.playerBCopsId;

  const statusClock =
    duel.status === 'completed'
      ? winnerIsA
        ? `WINNER: ${duel.playerAIgn}`
        : winnerIsB
          ? `WINNER: ${duel.playerBIgn}`
          : 'DRAW'
      : duel.status === 'pending'
        ? 'STARTING SOON'
        : duel.windowType === 'match_count'
          ? `BEST OF ${duel.matchLimit} MATCHES`
          : formatCountdown(duel.endsAt, nowMs);

  return (
    <div className="min-h-screen w-full bg-transparent p-4 flex items-start justify-center select-none pointer-events-none">
      <div className="w-full max-w-[680px] rounded-xl border border-white/15 bg-[#090D14]/94 shadow-[0_22px_60px_rgba(0,0,0,0.85)] backdrop-blur-md overflow-hidden">
        {/* Top Meta Strip */}
        <div className="flex items-center justify-between gap-3 border-b border-white/10 bg-white/[0.02] px-4 py-2">
          <div className="flex items-center gap-2 min-w-0">
            <Swords className="h-4 w-4 text-amber-400 shrink-0" />
            <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-amber-400 shrink-0">
              {formatMetricLabel(duel.metric)}
            </span>
            <span className="text-slate-600">·</span>
            <span className="font-display text-sm font-bold text-white truncate">
              {duel.title}
            </span>
          </div>

          <div className="shrink-0 flex items-center gap-1.5 font-mono text-xs font-bold tabular-nums text-slate-200">
            <Clock className="h-3.5 w-3.5 text-amber-400" />
            <span>{statusClock}</span>
          </div>
        </div>

        {/* VS Scoreboard & Tug-of-War Bar */}
        <div className="px-5 py-4">
          <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-4">
            {/* Side A */}
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                {winnerIsA && <Crown className="h-4 w-4 text-amber-400 shrink-0" />}
                <span className="font-display text-lg font-bold text-amber-400 truncate">
                  {duel.playerAIgn}
                </span>
              </div>
              <div className="font-mono text-3xl font-bold tabular-nums leading-none text-white mt-1">
                {formatScore(duel.metric, duel.scoreA)}
              </div>
            </div>

            {/* Center VS emblem */}
            <div className="pb-1">
              <div className="rounded-md border border-white/15 bg-white/[0.05] px-2.5 py-1 font-display text-xs font-black tracking-widest text-slate-300">
                VS
              </div>
            </div>

            {/* Side B */}
            <div className="min-w-0 text-right">
              <div className="flex items-center justify-end gap-1.5">
                <span className="font-display text-lg font-bold text-sky-400 truncate">
                  {duel.playerBIgn}
                </span>
                {winnerIsB && <Crown className="h-4 w-4 text-amber-400 shrink-0" />}
              </div>
              <div className="font-mono text-3xl font-bold tabular-nums leading-none text-white mt-1">
                {formatScore(duel.metric, duel.scoreB)}
              </div>
            </div>
          </div>

          {/* Animated Horizontal Tug-of-War Bar */}
          <div className="mt-3.5 h-3 w-full rounded-full bg-sky-500/85 overflow-hidden relative shadow-inner">
            <motion.div
              className="h-full bg-gradient-to-r from-amber-500 to-amber-400"
              initial={false}
              animate={{ width: `${pctA}%` }}
              transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
            />
            <div
              className="absolute inset-y-0 w-0.5 bg-white/90"
              style={{ left: `${pctA}%` }}
            />
          </div>

          {/* Live Viewer Bet Split Footer */}
          <div className="mt-3 flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-300">
            <span className="text-amber-300 font-bold">
              {duel.pctA}% BACKING {duel.playerAIgn.toUpperCase()}
            </span>
            <span className="flex items-center gap-1.5 text-slate-400">
              <Users className="h-3.5 w-3.5" />
              {duel.totalPool.toLocaleString('en-US')} PTS POOL ({duel.totalBettors})
            </span>
            <span className="text-sky-300 font-bold">
              {duel.pctB}% BACKING {duel.playerBIgn.toUpperCase()}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
