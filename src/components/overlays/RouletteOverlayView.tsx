import { CheckCircle2, Dices, ShieldCheck, XCircle } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import {
  fetchRouletteOverlay,
  type RouletteOptionDto,
  type RouletteSpinDto,
} from '../../lib/hubApi';

interface RouletteOverlayViewProps {
  streamerId: number;
  token: string;
}

export function RouletteOverlayView({ streamerId, token }: RouletteOverlayViewProps) {
  const [options, setOptions] = useState<RouletteOptionDto[]>([]);
  const [activeSpin, setActiveSpin] = useState<RouletteSpinDto | null>(null);
  const [isSpinning, setIsSpinning] = useState(false);
  const [reelIndex, setReelIndex] = useState(0);
  const [authError, setAuthError] = useState<string | null>(null);
  const seenSpinIdRef = useRef<number>(0);

  useEffect(() => {
    const prevBg = document.body.style.background;
    document.documentElement.style.background = 'transparent';
    document.body.style.background = 'transparent';
    return () => {
      document.body.style.background = prevBg;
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
        const res = await fetchRouletteOverlay(streamerId, token);
        if (cancelled) return;
        setAuthError(null);
        setOptions(res.options);
        const incoming = res.activeSpin;

        if (incoming && incoming.id !== seenSpinIdRef.current) {
          seenSpinIdRef.current = incoming.id;
          setActiveSpin(incoming);
          // Animate slot-wheel reel only when a newly active spin arrives
          if (incoming.status === 'active') {
            setIsSpinning(true);
            window.setTimeout(() => {
              if (!cancelled) setIsSpinning(false);
            }, 2600);
          }
        } else {
          setActiveSpin(incoming);
        }
      } catch (err) {
        if (!cancelled) {
          const msg = err instanceof Error ? err.message : 'Unable to load Roulette overlay.';
          if (msg.toLowerCase().includes('token') || msg.toLowerCase().includes('403')) {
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

  // Rapid reel ticker during spin animation
  useEffect(() => {
    if (!isSpinning || options.length === 0) return;
    const ticker = window.setInterval(() => {
      setReelIndex((prev) => (prev + 1) % options.length);
    }, 95);
    return () => window.clearInterval(ticker);
  }, [isSpinning, options.length]);

  if (authError) {
    return (
      <div className="min-h-screen w-full p-4 bg-transparent">
        <div className="inline-block rounded-lg border border-red-500/40 bg-[#0A0D12]/90 px-4 py-2.5 text-xs text-red-300">
          Chat Roulette Overlay: {authError}
        </div>
      </div>
    );
  }

  // Hidden cleanly when idle (no active or freshly resolved spin)
  const showCard = Boolean(activeSpin && activeSpin.status !== 'dismissed');
  const isPassed = activeSpin?.status === 'passed';
  const isFailed = activeSpin?.status === 'failed';

  const displayedLabel = isSpinning
    ? options[reelIndex]?.label ?? activeSpin?.option.label ?? 'Spinning...'
    : activeSpin?.option.label ?? '';

  const accentHex = isPassed ? '#10B981' : isFailed ? '#EF4444' : '#EC4899';

  return (
    <div className="min-h-screen w-full bg-transparent p-5 flex items-start justify-start pointer-events-none select-none overflow-hidden">
      <AnimatePresence mode="wait">
        {showCard && activeSpin && (
          <motion.div
            key={`spin-${activeSpin.id}-${activeSpin.status}`}
            initial={{ opacity: 0, x: -36, scale: 0.94 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, x: -24, scale: 0.95 }}
            transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
            className="w-full max-w-[400px] overflow-hidden rounded-xl border border-white/15 bg-[#090D14]/94 shadow-[0_20px_55px_rgba(0,0,0,0.85)] backdrop-blur-md"
          >
            <div className="h-1 w-full" style={{ backgroundColor: accentHex }} />

            <div className="p-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Dices
                    className={`h-4 w-4 ${isSpinning ? 'animate-spin' : ''}`}
                    style={{ color: accentHex }}
                  />
                  <span
                    className="font-mono text-[10px] font-bold uppercase tracking-widest"
                    style={{ color: accentHex }}
                  >
                    {isSpinning
                      ? 'SPINNING CHAT ROULETTE...'
                      : isPassed
                        ? 'CHALLENGE PASSED'
                        : isFailed
                          ? 'CHALLENGE FAILED'
                          : 'ACTIVE LOADOUT CHALLENGE'}
                  </span>
                </div>
                <span className="font-mono text-[10px] text-slate-400">
                  by {activeSpin.triggeredByName}
                </span>
              </div>

              {/* Reel / Challenge Banner */}
              <div className="mt-2.5 rounded-lg border border-white/10 bg-white/[0.04] px-3.5 py-3">
                <div className="font-display text-lg font-bold leading-snug text-white">
                  {displayedLabel}
                </div>
              </div>

              {/* Verification Status Line */}
              <div className="mt-2.5 flex items-center justify-between text-[11px] font-mono">
                {isPassed ? (
                  <span className="flex items-center gap-1.5 text-emerald-400 font-bold">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    AUTO-VERIFIED VIA MATCH STATS
                  </span>
                ) : isFailed ? (
                  <span className="flex items-center gap-1.5 text-red-400 font-bold">
                    <XCircle className="h-3.5 w-3.5" />
                    FAILED ON LAST MATCH
                  </span>
                ) : (
                  <span className="flex items-center gap-1.5 text-slate-300">
                    <ShieldCheck className="h-3.5 w-3.5 text-amber-400" />
                    {activeSpin.option.verify_type === 'manual'
                      ? 'Manual Streamer Verification'
                      : 'Auto-Proof Armed for Next Match'}
                  </span>
                )}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
