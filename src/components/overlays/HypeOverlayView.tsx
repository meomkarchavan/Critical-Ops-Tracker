import { Flame, Sparkles } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  DEFAULT_HYPE_OVERLAY_CONFIG,
  fetchHypeOverlay,
  type HypeOverlayConfig,
  type HypeOverlayStateDto,
} from '../../lib/hubApi';

interface HypeOverlayViewProps {
  streamerId: number;
  token: string;
  configOverride?: Partial<HypeOverlayConfig>;
  previewPercent?: number;
  isPreview?: boolean;
}

const memoryHypeCache = new Map<number, HypeOverlayStateDto>();

function readCachedHype(streamerId: number): HypeOverlayStateDto | null {
  const mem = memoryHypeCache.get(streamerId);
  if (mem) return mem;
  try {
    const raw = window.sessionStorage.getItem(`copshub_hype_overlay_cache_${streamerId}`);
    if (raw) {
      const parsed = JSON.parse(raw) as HypeOverlayStateDto;
      if (parsed && typeof parsed === 'object') {
        memoryHypeCache.set(streamerId, parsed);
        return parsed;
      }
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

function writeCachedHype(streamerId: number, payload: HypeOverlayStateDto) {
  memoryHypeCache.set(streamerId, payload);
  try {
    window.sessionStorage.setItem(
      `copshub_hype_overlay_cache_${streamerId}`,
      JSON.stringify(payload)
    );
  } catch {
    // ignore storage errors
  }
}

export function HypeOverlayView({
  streamerId,
  token,
  configOverride,
  previewPercent,
  isPreview = false,
}: HypeOverlayViewProps) {
  const [data, setData] = useState<HypeOverlayStateDto | null>(() =>
    isPreview ? null : readCachedHype(streamerId)
  );
  const [error, setError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (isPreview) return;
    const prevHtmlBg = document.documentElement.style.backgroundColor;
    const prevBodyBg = document.body.style.backgroundColor;
    document.documentElement.style.backgroundColor = 'transparent';
    document.body.style.backgroundColor = 'transparent';
    return () => {
      document.documentElement.style.backgroundColor = prevHtmlBg;
      document.body.style.backgroundColor = prevBodyBg;
    };
  }, [isPreview]);

  useEffect(() => {
    if (isPreview) return;
    if (!streamerId || !token) {
      setError('Missing streamer ID or overlay token.');
      return;
    }

    let active = true;
    let timerId: number | undefined;
    const backoffSteps = [2_500, 8_000, 20_000];
    let failureCount = 0;

    const scheduleNext = (delayMs: number) => {
      if (!active) return;
      timerId = window.setTimeout(poll, delayMs);
    };

    const poll = async () => {
      try {
        const res = await fetchHypeOverlay(streamerId, token);
        if (!active) return;
        failureCount = 0;
        setData(res);
        writeCachedHype(streamerId, res);
        setError(null);
        setNowMs(Date.now());
        scheduleNext(2_500);
      } catch (err) {
        if (!active) return;
        const msg = err instanceof Error ? err.message : 'Unable to load hype meter';
        if (msg.toLowerCase().includes('token') || msg.toLowerCase().includes('403')) {
          setError(msg);
        }
        const step = backoffSteps[Math.min(failureCount, backoffSteps.length - 1)];
        failureCount += 1;
        scheduleNext(step);
      }
    };

    void poll();
    return () => {
      active = false;
      if (timerId !== undefined) window.clearTimeout(timerId);
    };
  }, [streamerId, token, isPreview]);

  const cfg: HypeOverlayConfig = useMemo(
    () => ({
      ...DEFAULT_HYPE_OVERLAY_CONFIG,
      ...(data?.config ?? {}),
      ...(configOverride ?? {}),
    }),
    [data?.config, configOverride]
  );

  const effectivePercent = useMemo(() => {
    if (typeof previewPercent === 'number') {
      return Math.min(100, Math.max(0, Math.round(previewPercent)));
    }
    const base = data?.percent ?? 0;
    if (cfg.decayPerMin <= 0 || !data?.updatedAt) {
      return Math.min(100, Math.max(0, Math.round(base)));
    }
    const elapsedMin = Math.max(0, (nowMs - data.updatedAt) / 60_000);
    return Math.min(100, Math.max(0, Math.round(base - elapsedMin * cfg.decayPerMin)));
  }, [previewPercent, data?.percent, data?.updatedAt, cfg.decayPerMin, nowMs]);

  const surfaceBg = `rgba(17, 17, 19, ${Math.min(100, Math.max(0, cfg.opacity)) / 100})`;
  const scaleFactor = Math.min(1.5, Math.max(0.75, cfg.scale / 100));
  const isOverdrive = effectivePercent >= 100;

  const wrapperClass = isPreview
    ? 'inline-block'
    : 'min-h-screen w-full overflow-hidden bg-transparent p-4';

  if (error && !isPreview && !data) {
    return (
      <div className={wrapperClass}>
        <div
          className="inline-block rounded-xl border border-red-500/35 px-4 py-2 font-mono text-xs text-red-200"
          style={{ backgroundColor: surfaceBg }}
        >
          {error}
        </div>
      </div>
    );
  }

  if (!isPreview && !data) {
    return null;
  }

  if (!isPreview && cfg.autoHideWhenIdle && effectivePercent <= 0) {
    return <div className={wrapperClass} />;
  }

  return (
    <div className={wrapperClass}>
      <div
        style={{
          transform: `scale(${scaleFactor})`,
          transformOrigin: 'top left',
        }}
        className="inline-block"
      >
        {cfg.layout === 'pill' ? (
          <div
            className={`relative inline-flex flex-col overflow-hidden rounded-full border px-4 py-2 text-white shadow-2xl backdrop-blur-md ${
              isOverdrive ? 'motion-safe:animate-pulse border-white/40' : 'border-white/15'
            }`}
            style={{
              backgroundColor: surfaceBg,
              boxShadow: isOverdrive ? `0 0 18px ${cfg.accent}55` : undefined,
            }}
          >
            <div className="flex items-center gap-2.5 font-mono tabular-nums">
              <Flame className="size-4 shrink-0" style={{ color: cfg.accent }} />
              <span className="text-xs font-bold uppercase tracking-wider text-white">
                {cfg.label || 'STREAM HYPE'}
              </span>
              <span className="text-xs font-extrabold" style={{ color: cfg.accent }}>
                {effectivePercent}%
              </span>
              {isOverdrive && (
                <span
                  className="rounded-full px-2 py-0.5 text-[10px] font-extrabold uppercase text-black"
                  style={{ backgroundColor: cfg.accent }}
                >
                  GOAL REACHED
                </span>
              )}
            </div>
            <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full rounded-full transition-all duration-500"
                style={{ width: `${effectivePercent}%`, backgroundColor: cfg.accent }}
              />
            </div>
          </div>
        ) : cfg.layout === 'vertical' ? (
          <div
            className={`flex w-[52px] flex-col items-center gap-2 overflow-hidden rounded-xl border p-2 text-white shadow-2xl backdrop-blur-md ${
              isOverdrive ? 'motion-safe:animate-pulse border-white/40' : 'border-white/15'
            }`}
            style={{
              backgroundColor: surfaceBg,
              boxShadow: isOverdrive ? `0 0 18px ${cfg.accent}55` : undefined,
            }}
          >
            <Flame className="size-4 shrink-0" style={{ color: cfg.accent }} />
            <div className="relative h-36 w-2.5 overflow-hidden rounded-full bg-white/10">
              <div
                className="absolute inset-x-0 bottom-0 rounded-full transition-all duration-500"
                style={{ height: `${effectivePercent}%`, backgroundColor: cfg.accent }}
              />
            </div>
            <span className="font-mono text-[11px] font-extrabold tabular-nums text-white">
              {effectivePercent}%
            </span>
          </div>
        ) : (
          /* Default: Horizontal Progress Bar */
          <div
            className={`w-[360px] max-w-full overflow-hidden rounded-xl border p-3.5 text-white shadow-2xl backdrop-blur-md ${
              isOverdrive ? 'motion-safe:animate-pulse border-white/40' : 'border-white/15'
            }`}
            style={{
              backgroundColor: surfaceBg,
              boxShadow: isOverdrive ? `0 0 22px ${cfg.accent}55` : undefined,
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <Flame className="size-4 shrink-0" style={{ color: cfg.accent }} />
                <span className="truncate font-display text-sm font-bold uppercase tracking-wide text-white">
                  {cfg.label || 'STREAM HYPE'}
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0 font-mono tabular-nums">
                {isOverdrive && (
                  <span
                    className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-extrabold uppercase text-black"
                    style={{ backgroundColor: cfg.accent }}
                  >
                    <Sparkles className="size-3" />
                    GOAL REACHED
                  </span>
                )}
                <span className="text-sm font-extrabold" style={{ color: cfg.accent }}>
                  {effectivePercent}%
                </span>
              </div>
            </div>

            <div className="mt-2.5 h-2.5 w-full overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full rounded-full transition-all duration-500"
                style={{ width: `${effectivePercent}%`, backgroundColor: cfg.accent }}
              />
            </div>

            {cfg.goalLabel && (
              <p className="mt-2 truncate font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-300">
                {cfg.goalLabel}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
