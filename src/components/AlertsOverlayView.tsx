import {
  Award,
  Flame,
  Radio,
  Ticket,
  TrendingDown,
  Trophy,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  DEFAULT_ALERTS_OVERLAY_CONFIG,
  fetchOverlayAlerts,
  type AlertsOverlayConfig,
  type OverlayAlertEventItem,
} from '../lib/hubApi';

interface AlertsOverlayViewProps {
  streamerId: number;
  token: string;
  configOverride?: Partial<AlertsOverlayConfig>;
  previewAlert?: OverlayAlertEventItem | null;
  isPreview?: boolean;
}

function playSynthesizedChime(volumePct: number) {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const gain = ctx.createGain();
    const vol = Math.min(1, Math.max(0, volumePct / 100)) * 0.22;
    gain.gain.setValueAtTime(0.001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.002, vol), ctx.currentTime + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.45);
    gain.connect(ctx.destination);

    const osc1 = ctx.createOscillator();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(587.33, ctx.currentTime); // D5
    osc1.frequency.setValueAtTime(880, ctx.currentTime + 0.09); // A5
    osc1.connect(gain);
    osc1.start(ctx.currentTime);
    osc1.stop(ctx.currentTime + 0.46);
  } catch {
    // ignore audio autoplay restrictions
  }
}

function isEventEnabled(eventType: string, enabled: AlertsOverlayConfig['enabledEvents']): boolean {
  switch (eventType) {
    case 'post_match_recap':
    case 'match_recap':
    case 'big_match':
      return enabled.match_recap;
    case 'rank_up':
      return enabled.rank_up;
    case 'rank_down':
      return enabled.rank_down;
    case 'win_streak':
      return enabled.win_streak;
    case 'new_peak_mmr':
    case 'peak_mmr':
      return enabled.peak_mmr;
    case 'viewer_picked':
      return enabled.viewer_picked;
    default:
      return true;
  }
}

function AlertBannerContent({
  alert,
  accent,
}: {
  alert: OverlayAlertEventItem;
  accent: string;
}) {
  const payload = (alert.payload ?? {}) as Record<string, unknown>;
  const type = alert.eventType;

  // 1. match_recap / post_match_recap / big_match
  if (type === 'post_match_recap' || type === 'match_recap' || type === 'big_match') {
    const won = payload.won === true;
    const draw = payload.draw === true;
    const score = typeof payload.score === 'string' ? payload.score : '';
    const mapName = typeof payload.mapName === 'string' ? payload.mapName : '';
    const k = typeof payload.kills === 'number' ? payload.kills : null;
    const d = typeof payload.deaths === 'number' ? payload.deaths : null;
    const a = typeof payload.assists === 'number' ? payload.assists : null;
    const mmrDelta = typeof payload.mmrDelta === 'number' ? payload.mmrDelta : null;
    const outcomeLabel = draw ? 'DRAW' : won ? 'VICTORY' : 'DEFEAT';
    const outcomeColor = draw
      ? 'text-slate-300'
      : won
        ? 'text-emerald-400'
        : 'text-red-400';

    return (
      <div className="flex items-center gap-3.5 font-mono tabular-nums">
        <span className={`text-sm font-extrabold tracking-tight ${outcomeColor}`}>
          {outcomeLabel} {score}
        </span>
        {mapName && <span className="text-xs text-slate-300">{mapName}</span>}
        {k !== null && d !== null && (
          <span className="rounded bg-white/10 px-2 py-0.5 text-xs font-semibold text-white">
            {k}/{d}/{a ?? 0}
          </span>
        )}
        {mmrDelta !== null && (
          <span
            className={`rounded px-2 py-0.5 text-xs font-bold ${
              mmrDelta >= 0
                ? 'bg-emerald-500/20 text-emerald-400'
                : 'bg-red-500/20 text-red-400'
            }`}
          >
            {mmrDelta >= 0 ? `+${mmrDelta}` : mmrDelta} MMR
          </span>
        )}
      </div>
    );
  }

  // 2. rank_up / rank_down
  if (type === 'rank_up' || type === 'rank_down') {
    const isUp = type === 'rank_up';
    const Icon = isUp ? Award : TrendingDown;
    return (
      <div className="flex items-center gap-3 font-mono tabular-nums">
        <span
          className="grid size-7 place-items-center rounded-lg"
          style={{
            backgroundColor: isUp ? `${accent}26` : 'rgba(239,68,68,0.2)',
            color: isUp ? accent : '#f87171',
          }}
        >
          <Icon className="size-4" />
        </span>
        <span
          className={`text-sm font-extrabold uppercase tracking-tight ${
            isUp ? 'text-emerald-400' : 'text-red-400'
          }`}
        >
          {alert.title}
        </span>
        {alert.message && <span className="text-xs text-slate-300">{alert.message}</span>}
      </div>
    );
  }

  // 3. win_streak
  if (type === 'win_streak') {
    return (
      <div className="flex items-center gap-3 font-mono tabular-nums">
        <span
          className="grid size-7 place-items-center rounded-lg"
          style={{ backgroundColor: `${accent}26`, color: accent }}
        >
          <Flame className="size-4" />
        </span>
        <span className="text-sm font-extrabold uppercase tracking-tight text-white">
          {alert.title}
        </span>
        <span
          className="rounded px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider"
          style={{ backgroundColor: `${accent}26`, color: accent }}
        >
          {alert.message || 'UNSTOPPABLE'}
        </span>
      </div>
    );
  }

  // 4. new_peak_mmr / peak_mmr
  if (type === 'new_peak_mmr' || type === 'peak_mmr') {
    return (
      <div className="flex items-center gap-3 font-mono tabular-nums">
        <span className="grid size-7 place-items-center rounded-lg bg-amber-500/20 text-amber-400">
          <Trophy className="size-4" />
        </span>
        <span className="text-sm font-extrabold uppercase tracking-tight text-amber-300">
          {alert.title || 'NEW SEASON PEAK'}
        </span>
        <span className="text-xs font-bold text-white">{alert.message}</span>
      </div>
    );
  }

  // 5. viewer_picked
  if (type === 'viewer_picked') {
    const ign =
      typeof payload.viewerIgn === 'string'
        ? payload.viewerIgn
        : alert.title.replace(/^@/, '').split(' ')[0];
    return (
      <div className="flex items-center gap-3 font-mono tabular-nums">
        <span
          className="grid size-7 place-items-center rounded-lg"
          style={{ backgroundColor: `${accent}26`, color: accent }}
        >
          <Ticket className="size-4" />
        </span>
        <span className="text-sm font-extrabold uppercase tracking-tight text-white">
          @{ign} PICKED FOR NEXT MATCH
        </span>
      </div>
    );
  }

  // Fallback for other live events
  return (
    <div className="flex items-center gap-3 font-mono tabular-nums">
      <span
        className="grid size-7 place-items-center rounded-lg"
        style={{ backgroundColor: `${accent}26`, color: accent }}
      >
        <Radio className="size-4" />
      </span>
      <span className="text-sm font-bold text-white">{alert.title}</span>
      {alert.message && <span className="text-xs text-slate-300">{alert.message}</span>}
    </div>
  );
}

/**
 * Standalone transparent OBS Browser Source for live stream alerts & Broadcast Post-Match Recaps.
 * Renders completely isolated outside App Shell & AuthProvider.
 */
export function AlertsOverlayView({
  streamerId,
  token,
  configOverride,
  previewAlert,
  isPreview = false,
}: AlertsOverlayViewProps) {
  const [queue, setQueue] = useState<OverlayAlertEventItem[]>([]);
  const [activeAlert, setActiveAlert] = useState<OverlayAlertEventItem | null>(null);
  const [savedConfig, setSavedConfig] = useState<Partial<AlertsOverlayConfig> | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  const storageKey = `copshub_alerts_last_id_${streamerId}`;
  const afterIdRef = useRef<number>(0);

  useEffect(() => {
    if (isPreview) return;
    try {
      const raw = window.sessionStorage.getItem(storageKey);
      const parsed = Number(raw ?? 0);
      if (Number.isFinite(parsed) && parsed > 0) {
        afterIdRef.current = parsed;
      }
    } catch {
      // ignore storage errors
    }
  }, [isPreview, storageKey]);

  // Force transparent background on document body for OBS browser source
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

  const cfg: AlertsOverlayConfig = useMemo(
    () => ({
      ...DEFAULT_ALERTS_OVERLAY_CONFIG,
      ...(savedConfig ?? {}),
      ...(configOverride ?? {}),
      enabledEvents: {
        ...DEFAULT_ALERTS_OVERLAY_CONFIG.enabledEvents,
        ...(savedConfig?.enabledEvents ?? {}),
        ...(configOverride?.enabledEvents ?? {}),
      },
    }),
    [savedConfig, configOverride]
  );

  // Poll every 4s (with silent backoff on failure)
  useEffect(() => {
    if (isPreview) return;
    if (!streamerId || !token) {
      setAuthError('Missing streamer ID or overlay token.');
      return;
    }

    let active = true;
    let timerId: number | undefined;
    const backoffSteps = [4_000, 10_000, 20_000];
    let failureCount = 0;

    const scheduleNext = (delayMs: number) => {
      if (!active) return;
      timerId = window.setTimeout(poll, delayMs);
    };

    const poll = async () => {
      try {
        const res = await fetchOverlayAlerts(streamerId, token, afterIdRef.current);
        if (!active) return;
        failureCount = 0;
        setAuthError(null);
        if (res.config) setSavedConfig(res.config);

        if (res.latestId > afterIdRef.current) {
          afterIdRef.current = res.latestId;
          try {
            window.sessionStorage.setItem(storageKey, String(res.latestId));
          } catch {
            // ignore
          }
        }

        if (res.alerts.length > 0) {
          const cutoffMs = Date.now() - 90_000;
          const fresh = res.alerts.filter((a) => {
            const createdMs = Date.parse(a.createdAt);
            const isRecent = !Number.isFinite(createdMs) || createdMs >= cutoffMs;
            return isRecent && isEventEnabled(a.eventType, cfg.enabledEvents);
          });
          if (fresh.length > 0) {
            setQueue((prev) => [...prev, ...fresh]);
          }
        }
        scheduleNext(4_000);
      } catch (err) {
        if (!active) return;
        const msg = err instanceof Error ? err.message : 'Unable to load alerts';
        if (msg.toLowerCase().includes('token') || msg.toLowerCase().includes('403')) {
          setAuthError(msg);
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
  }, [streamerId, token, isPreview, storageKey, cfg.enabledEvents]);

  // FIFO queue with 1000ms gap between alerts
  useEffect(() => {
    if (isPreview) return;
    if (activeAlert || queue.length === 0) return;
    const [next, ...rest] = queue;
    setActiveAlert(next);
    setQueue(rest);
    if (cfg.sound) {
      playSynthesizedChime(cfg.volume);
    }
  }, [activeAlert, queue, isPreview, cfg.sound, cfg.volume]);

  useEffect(() => {
    if (isPreview || !activeAlert) return;
    const durationMs = cfg.durationSec * 1000;
    const t = window.setTimeout(() => {
      setActiveAlert(null);
    }, durationMs);
    return () => window.clearTimeout(t);
  }, [activeAlert, cfg.durationSec, isPreview]);

  const displayedAlert = isPreview ? previewAlert ?? null : activeAlert;
  const surfaceBg = `rgba(17, 17, 19, ${Math.min(100, Math.max(0, cfg.opacity)) / 100})`;
  const scaleFactor = Math.min(1.5, Math.max(0.75, cfg.scale / 100));

  const positionClass =
    cfg.position === 'top-right'
      ? 'items-start justify-end'
      : cfg.position === 'bottom-center'
        ? 'items-end justify-center'
        : 'items-start justify-center';

  const motionVariants =
    cfg.animation === 'expand'
      ? {
          initial: { opacity: 0, scaleX: 0.85 },
          animate: { opacity: 1, scaleX: 1 },
          exit: { opacity: 0, scaleX: 0.85 },
        }
      : cfg.animation === 'pop'
        ? {
            initial: { opacity: 0, scale: 0.88 },
            animate: { opacity: 1, scale: 1 },
            exit: { opacity: 0, scale: 0.88 },
          }
        : {
            initial: { opacity: 0, y: -18, scale: 0.96 },
            animate: { opacity: 1, y: 0, scale: 1 },
            exit: { opacity: 0, y: -12, scale: 0.96 },
          };

  return (
    <div
      className={
        isPreview
          ? 'relative flex min-h-[96px] w-full items-center justify-center p-2'
          : `flex min-h-screen w-full overflow-hidden bg-transparent p-6 ${positionClass}`
      }
    >
      {authError && !isPreview ? (
        <div
          className="rounded-lg border border-red-500/30 px-4 py-2 font-mono text-xs text-red-200"
          style={{ backgroundColor: surfaceBg }}
        >
          {authError}
        </div>
      ) : (
        <AnimatePresence mode="wait">
          {displayedAlert && (
            <motion.div
              key={displayedAlert.id}
              initial={motionVariants.initial}
              animate={motionVariants.animate}
              exit={motionVariants.exit}
              transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
              style={{
                transform: `scale(${scaleFactor})`,
                backgroundColor: surfaceBg,
              }}
              className="relative overflow-hidden rounded-xl border border-white/15 px-5 py-3 text-white shadow-2xl backdrop-blur-md"
            >
              {/* Thin animated accent sweep */}
              <div
                className="absolute inset-x-0 top-0 h-[2px]"
                style={{ backgroundColor: cfg.accent }}
              />

              <AlertBannerContent alert={displayedAlert} accent={cfg.accent} />

              {/* Slim bottom countdown progress bar */}
              {!isPreview && (
                <motion.div
                  initial={{ scaleX: 1 }}
                  animate={{ scaleX: 0 }}
                  transition={{ duration: cfg.durationSec, ease: 'linear' }}
                  style={{
                    transformOrigin: 'left',
                    backgroundColor: cfg.accent,
                  }}
                  className="absolute inset-x-0 bottom-0 h-[2px] opacity-80"
                />
              )}
            </motion.div>
          )}
        </AnimatePresence>
      )}
    </div>
  );
}
