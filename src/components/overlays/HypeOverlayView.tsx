import { Crown, Flame, Sparkles } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { fetchHypeOverlay, type HypeOverlayStateDto } from '../../lib/hubApi';

interface HypeOverlayViewProps {
  streamerId: number;
  token: string;
}

export function HypeOverlayView({ streamerId, token }: HypeOverlayViewProps) {
  const [state, setState] = useState<HypeOverlayStateDto | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    const prevHtmlBg = document.documentElement.style.backgroundColor;
    const prevBodyBg = document.body.style.backgroundColor;
    document.documentElement.style.backgroundColor = 'transparent';
    document.body.style.backgroundColor = 'transparent';
    return () => {
      document.documentElement.style.backgroundColor = prevHtmlBg;
      document.body.style.backgroundColor = prevBodyBg;
    };
  }, []);

  useEffect(() => {
    if (!streamerId || !token) {
      setAuthError('Missing streamer ID or overlay token.');
      return;
    }
    let cancelled = false;
    const poll = async () => {
      try {
        const res = await fetchHypeOverlay(streamerId, token);
        if (!cancelled) {
          setState(res);
          setAuthError(null);
        }
      } catch (err) {
        if (!cancelled) {
          const status = (err as { status?: number })?.status;
          const msg = err instanceof Error ? err.message : 'Unable to load Hype Meter overlay.';
          if (
            status === 401 ||
            status === 403 ||
            msg.toLowerCase().includes('token') ||
            msg.toLowerCase().includes('403')
          ) {
            setAuthError(msg);
          }
        }
      }
    };
    void poll();
    const timer = window.setInterval(poll, 4000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [streamerId, token]);

  if (authError) {
    return (
      <div className="min-h-screen w-full overflow-hidden p-4 bg-transparent">
        <div className="inline-block rounded-lg border border-red-500/40 bg-[#0A0D12]/90 px-4 py-2.5 text-xs text-red-300">
          Hype Meter Overlay: {authError}
        </div>
      </div>
    );
  }

  if (!state) return null;

  const isBurst = state.triggered || state.percent >= 100;

  return (
    <div className="min-h-screen w-full overflow-hidden bg-transparent p-4 select-none pointer-events-none">
      <div className="w-full max-w-[400px] overflow-hidden rounded-xl border border-white/15 bg-[#090D14]/94 shadow-[0_20px_55px_rgba(0,0,0,0.85)] backdrop-blur-md">
        <div
          className={`h-1 w-full ${
            isBurst
              ? 'bg-gradient-to-r from-amber-300 via-pink-500 to-amber-300'
              : 'bg-gradient-to-r from-orange-500 via-amber-400 to-yellow-300'
          }`}
        />

        <div className="p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Flame
                className={`h-4 w-4 ${isBurst ? 'text-pink-400' : 'text-amber-400'}`}
              />
              <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-amber-400">
                LIVE CHAT HYPE METER
              </span>
            </div>

            <span className="font-mono text-sm font-bold tabular-nums text-white">
              {state.percent}%
              <span className="ml-1.5 text-[11px] font-normal text-slate-400">
                ({state.currentScore}/{state.threshold})
              </span>
            </span>
          </div>

          {/* Animated Fill Bar */}
          <div className="mt-2.5 h-3.5 w-full rounded-full bg-white/10 overflow-hidden p-0.5">
            <motion.div
              className={`h-full rounded-full ${
                isBurst
                  ? 'bg-gradient-to-r from-amber-400 via-pink-500 to-purple-500 shadow-[0_0_18px_rgba(236,72,153,0.75)]'
                  : 'bg-gradient-to-r from-orange-500 via-amber-400 to-yellow-300 shadow-[0_0_14px_rgba(245,158,11,0.55)]'
              }`}
              initial={false}
              animate={{ width: `${Math.max(4, Math.min(100, state.percent))}%` }}
              transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
            />
          </div>

          {/* 100% Burst Celebration or Top Chatter Footer */}
          <AnimatePresence mode="wait">
            {isBurst ? (
              <motion.div
                key="burst"
                initial={{ opacity: 0, y: 8, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -6 }}
                className="mt-3 rounded-lg border border-pink-400/45 bg-gradient-to-r from-amber-500/20 via-pink-500/20 to-purple-500/20 px-3.5 py-2.5"
              >
                <div className="flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-widest text-pink-300">
                  <Sparkles className="h-3.5 w-3.5" />
                  100% HYPE UNLOCKED!
                </div>
                <div className="mt-0.5 font-display text-base font-bold text-white leading-snug">
                  {state.unlockChallengeText}
                </div>
              </motion.div>
            ) : (
              <motion.div
                key="footer"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="mt-2.5 flex items-center justify-between gap-2 text-[11px] font-mono text-slate-300"
              >
                <span className="text-slate-400 truncate">
                  Type <strong className="text-amber-300">!hype</strong> /{' '}
                  <strong className="text-amber-300">!clutch</strong> in chat
                </span>
                {state.topChatter && (
                  <span className="flex items-center gap-1 text-amber-300 font-bold shrink-0">
                    <Crown className="h-3.5 w-3.5 text-amber-400" />
                    {state.topChatter.name} ({state.topChatter.count}x)
                  </span>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}
