import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';

export interface ServerWakeLoaderProps {
  isLoading: boolean;
  onRetry?: () => void;
}

type WakeStage = 'hidden' | 'waking' | 'almost' | 'stalled';

export function ServerWakeLoader({ isLoading, onRetry }: ServerWakeLoaderProps) {
  const { pathname } = useLocation();
  const prefersReducedMotion = useReducedMotion();
  const [stage, setStage] = useState<WakeStage>('hidden');

  const isExcludedRoute =
    pathname.startsWith('/overlay') || pathname.startsWith('/embed');

  useEffect(() => {
    if (!isLoading || isExcludedRoute) {
      setStage('hidden');
      return;
    }

    const t1 = window.setTimeout(() => setStage('waking'), 1500);
    const t2 = window.setTimeout(() => setStage('almost'), 4500);
    const t3 = window.setTimeout(() => setStage('stalled'), 15000);

    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
    };
  }, [isLoading, isExcludedRoute]);

  if (isExcludedRoute) {
    return null;
  }

  const visible = isLoading && stage !== 'hidden';
  const subtext =
    stage === 'almost' || stage === 'stalled'
      ? 'Almost ready — syncing live Critical Ops data…'
      : 'Idle container spinning up — usually takes 3–5 seconds.';

  const handleRetry = () => {
    if (onRetry) {
      onRetry();
    } else {
      window.location.reload();
    }
  };

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          key="server-wake-loader"
          role="status"
          aria-live="polite"
          initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: -10, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -8, scale: 0.98 }}
          transition={{ duration: prefersReducedMotion ? 0 : 0.22, ease: 'easeOut' }}
          className="pointer-events-none fixed inset-x-0 top-5 z-50 flex justify-center px-4"
        >
          <div className="pointer-events-auto flex w-full max-w-sm flex-col gap-3 rounded-[22px] bg-surface p-4 shadow-2xl">
            <div className="flex items-center gap-3">
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 64 64"
                fill="none"
                className={`h-9 w-9 shrink-0 ${prefersReducedMotion ? '' : 'cops-splash-pulse'}`}
                aria-hidden="true"
              >
                <rect width="64" height="64" rx="16" fill="#FF5733" />
                <path
                  d="M45.1 22.8A16 16 0 1 0 45.1 41.2"
                  stroke="#FAFAFA"
                  strokeWidth="6.5"
                  strokeLinecap="butt"
                />
                <path
                  d="M32 8.5V21.5M32 42.5V55.5M8.5 32H21.5M41.5 32H55.5"
                  stroke="#FAFAFA"
                  strokeWidth="3.8"
                  strokeLinecap="butt"
                />
                <circle cx="32" cy="32" r="4.6" fill="#FAFAFA" />
              </svg>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-ink">
                  Waking up server &amp; database…
                </p>
                <p className="text-xs text-ink-2">{subtext}</p>
              </div>
              {stage === 'stalled' && (
                <button
                  type="button"
                  onClick={handleRetry}
                  className="shrink-0 cursor-pointer rounded-pill bg-inset px-3 py-1.5 text-xs font-medium text-ink transition-opacity hover:opacity-85"
                >
                  Retry
                </button>
              )}
            </div>
            <div className="h-[3px] w-full overflow-hidden rounded-full bg-inset">
              <div
                className={`h-full w-2/5 rounded-full bg-accent ${prefersReducedMotion ? '' : 'cops-splash-slide'}`}
              />
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
