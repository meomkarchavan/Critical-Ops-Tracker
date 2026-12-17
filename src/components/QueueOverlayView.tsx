import { Users } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  DEFAULT_QUEUE_OVERLAY_CONFIG,
  fetchQueueOverlay,
  type QueueOverlayConfig,
} from '../lib/hubApi';

interface QueueOverlayViewProps {
  streamerId: number;
  overlayToken: string;
  configOverride?: Partial<QueueOverlayConfig>;
  isPreview?: boolean;
}

type QueueOverlayPayload = Awaited<ReturnType<typeof fetchQueueOverlay>>;

const memoryQueueCache = new Map<number, QueueOverlayPayload>();

function readCachedQueue(streamerId: number): QueueOverlayPayload | null {
  const mem = memoryQueueCache.get(streamerId);
  if (mem) return mem;
  try {
    const raw = window.sessionStorage.getItem(`copshub_queue_overlay_cache_${streamerId}`);
    if (raw) {
      const parsed = JSON.parse(raw) as QueueOverlayPayload;
      if (parsed && typeof parsed === 'object') {
        memoryQueueCache.set(streamerId, parsed);
        return parsed;
      }
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

function writeCachedQueue(streamerId: number, payload: QueueOverlayPayload) {
  memoryQueueCache.set(streamerId, payload);
  try {
    window.sessionStorage.setItem(
      `copshub_queue_overlay_cache_${streamerId}`,
      JSON.stringify(payload)
    );
  } catch {
    // ignore storage errors
  }
}

export function QueueOverlayView({
  streamerId,
  overlayToken,
  configOverride,
  isPreview = false,
}: QueueOverlayViewProps) {
  const [data, setData] = useState<QueueOverlayPayload | null>(() =>
    isPreview ? null : readCachedQueue(streamerId)
  );
  const [authError, setAuthError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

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
    if (!overlayToken) {
      if (!isPreview) setAuthError('Missing overlay token.');
      return;
    }

    let active = true;
    let timerId: number | undefined;
    const backoffSteps = [5_000, 15_000, 30_000];
    let failureCount = 0;

    const scheduleNext = (delayMs: number) => {
      if (!active) return;
      timerId = window.setTimeout(load, delayMs);
    };

    const load = async () => {
      try {
        const payload = await fetchQueueOverlay(streamerId, overlayToken);
        if (!active) return;
        failureCount = 0;
        setData(payload);
        writeCachedQueue(streamerId, payload);
        setAuthError(null);
        scheduleNext(5_000);
      } catch (err) {
        if (!active) return;
        const status = (err as { status?: number })?.status;
        const msg = err instanceof Error ? err.message : 'Unable to load queue overlay.';
        if (
          status === 401 ||
          status === 403 ||
          msg.toLowerCase().includes('token') ||
          msg.toLowerCase().includes('403')
        ) {
          setAuthError(msg);
        }
        const step = backoffSteps[Math.min(failureCount, backoffSteps.length - 1)];
        failureCount += 1;
        scheduleNext(step);
      }
    };

    void load();
    return () => {
      active = false;
      if (timerId !== undefined) window.clearTimeout(timerId);
    };
  }, [streamerId, overlayToken, isPreview]);

  const cfg: QueueOverlayConfig = useMemo(
    () => ({
      ...DEFAULT_QUEUE_OVERLAY_CONFIG,
      ...(data?.config ?? {}),
      ...(configOverride ?? {}),
    }),
    [data?.config, configOverride]
  );

  const surfaceBg = `rgba(17, 17, 19, ${Math.min(100, Math.max(0, cfg.opacity)) / 100})`;
  const scaleFactor = Math.min(1.5, Math.max(0.75, cfg.scale / 100));

  const wrapperClass = isPreview
    ? 'inline-block'
    : 'min-h-screen w-full overflow-hidden bg-transparent p-4';

  if (authError && !isPreview) {
    return (
      <div className={wrapperClass}>
        <div
          className="inline-block rounded-xl border border-red-500/35 px-4 py-3 font-mono text-xs text-red-200"
          style={{ backgroundColor: surfaceBg }}
        >
          {authError}
        </div>
      </div>
    );
  }

  if (!data) {
    if (isPreview) {
      return (
        <div className="rounded-xl border border-white/10 bg-[#111113]/85 px-4 py-3 font-mono text-xs text-slate-300">
          Loading Queue Preview…
        </div>
      );
    }
    return null;
  }

  const statusUpper = (data.status || 'closed').toUpperCase();
  const isOpen = data.status === 'open';
  const isPaused = data.status === 'paused';
  if (!isPreview && cfg.autoHideWhenClosed && data.status === 'closed') {
    return <div className={wrapperClass} />;
  }

  const formatReadyCountdown = (readyExpiresAt?: string | null) => {
    if (!readyExpiresAt) return null;
    const diffSec = Math.max(0, Math.floor((new Date(readyExpiresAt).getTime() - nowMs) / 1000));
    const mins = Math.floor(diffSec / 60);
    const secs = diffSec % 60;
    return {
      text: `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`,
      urgent: diffSec <= 30,
      expired: diffSec <= 0,
    };
  };

  const platformTag = (platform?: string) => {
    const p = (platform ?? 'web').toLowerCase();
    if (p === 'youtube') return { label: 'YT', cls: 'bg-red-500/20 text-red-300' };
    if (p === 'twitch') return { label: 'TTV', cls: 'bg-purple-500/20 text-purple-300' };
    if (p === 'kick') return { label: 'KICK', cls: 'bg-emerald-500/20 text-emerald-300' };
    return { label: 'WEB', cls: 'bg-sky-500/20 text-sky-300' };
  };

  const visibleWaiting = data.upNext.slice(0, cfg.maxVisible);
  const overflowCount = Math.max(0, data.totalWaiting - visibleWaiting.length);
  const joinHintText =
    cfg.joinHintMode === 'command'
      ? 'Type !join in chat'
      : `Join at copshub.in/live/${data.slug || streamerId}`;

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
            className="inline-flex items-center gap-3 rounded-full border border-white/15 px-4 py-2 text-white shadow-2xl backdrop-blur-md font-mono tabular-nums"
            style={{ backgroundColor: surfaceBg }}
          >
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                isOpen
                  ? 'bg-emerald-500/20 text-emerald-400'
                  : 'bg-slate-500/20 text-slate-300'
              }`}
            >
              <span
                className={`size-1.5 rounded-full ${isOpen ? 'bg-emerald-400' : 'bg-slate-400'}`}
              />
              {isOpen ? 'QUEUE OPEN' : 'CLOSED'}
            </span>
            <span className="text-xs font-bold text-white">{data.totalWaiting} WAITING</span>
            {visibleWaiting.length > 0 && (
              <>
                <span className="h-4 w-px bg-white/15" />
                <span className="text-xs text-slate-200">
                  Next:{' '}
                  {visibleWaiting
                    .slice(0, 3)
                    .map((p) => `#${p.position} ${p.ign}`)
                    .join(', ')}
                </span>
              </>
            )}
          </div>
        ) : cfg.layout === 'minimal' ? (
          <div
            className="w-[320px] max-w-full overflow-hidden rounded-xl border border-white/15 text-white shadow-2xl backdrop-blur-md"
            style={{ backgroundColor: surfaceBg }}
          >
            <div className="h-1 w-full" style={{ backgroundColor: cfg.accent }} />
            <div className="p-3.5 space-y-2.5">
              <div className="flex items-center justify-between font-mono tabular-nums">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
                  IN PARTY
                </span>
                <span className="rounded bg-white/10 px-2 py-0.5 text-[11px] font-bold text-white">
                  {data.nowPlaying.length}/{data.maxSlotsPerLobby}
                </span>
              </div>
              {data.nowPlaying.length === 0 ? (
                <p className="font-mono text-xs text-slate-400">No players picked yet</p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {data.nowPlaying.map((p, idx) => (
                    <span
                      key={`${p.ign}-${idx}`}
                      className="rounded-md bg-emerald-500/15 px-2 py-1 font-mono text-xs font-semibold text-emerald-300 ring-1 ring-emerald-500/30"
                    >
                      {p.clanTag ? `[${p.clanTag}] ` : ''}
                      {p.ign}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : (
          /* Default: Card (Vertical List) */
          <div
            className="w-[360px] max-w-full overflow-hidden rounded-xl border border-white/15 text-white shadow-2xl backdrop-blur-md"
            style={{ backgroundColor: surfaceBg }}
          >
            <div className="h-1 w-full" style={{ backgroundColor: cfg.accent }} />
            <div className="space-y-3 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Users className="size-4 shrink-0" style={{ color: cfg.accent }} />
                  <span className="truncate font-display text-sm font-bold uppercase tracking-wide text-white">
                    {cfg.label || 'VIEWER GAMES'}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0 font-mono tabular-nums">
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                      isOpen
                        ? 'bg-emerald-500/20 text-emerald-400'
                        : isPaused
                          ? 'bg-amber-500/20 text-amber-300'
                          : 'bg-slate-500/20 text-slate-300'
                    }`}
                  >
                    {statusUpper}
                  </span>
                  <span className="text-[11px] font-semibold text-slate-300">
                    {data.totalWaiting} WAITING
                  </span>
                </div>
              </div>

              {cfg.showPicked && data.nowPlaying.length > 0 && (
                <div className="space-y-1.5">
                  <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-emerald-400">
                    CURRENT LOBBY ({data.nowPlaying.length}/{data.maxSlotsPerLobby})
                  </p>
                  <div className="space-y-1 font-mono tabular-nums">
                    {data.nowPlaying.map((p, idx) => {
                      const pTag = platformTag(p.platform);
                      const cd = p.status === 'selected' ? formatReadyCountdown(p.readyExpiresAt) : null;
                      return (
                        <div
                          key={`${p.ign}-${idx}`}
                          className="flex items-center justify-between gap-2 rounded-md bg-white/[0.06] px-2.5 py-1.5 text-xs"
                        >
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className={`shrink-0 rounded px-1 py-0.5 text-[9px] font-bold ${pTag.cls}`}>
                              {pTag.label}
                            </span>
                            <span className="truncate font-semibold text-white">
                              {p.clanTag ? `[${p.clanTag}] ` : ''}
                              {p.ign}
                            </span>
                          </div>
                          {p.status === 'playing' ? (
                            <span className="shrink-0 rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
                              IN LOBBY
                            </span>
                          ) : cd ? (
                            <span
                              className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold ${
                                cd.expired
                                  ? 'bg-red-500/25 text-red-300'
                                  : cd.urgent
                                    ? 'bg-amber-500/25 text-amber-300'
                                    : 'bg-sky-500/20 text-sky-300'
                              }`}
                            >
                              READY UP · {cd.text}
                            </span>
                          ) : (
                            <span className="shrink-0 rounded bg-sky-500/20 px-1.5 py-0.5 text-[10px] font-bold text-sky-300">
                              READY UP
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="space-y-1 font-mono tabular-nums">
                {visibleWaiting.length === 0 ? (
                  <p className="py-1 text-xs text-slate-400">Queue is currently empty</p>
                ) : (
                  visibleWaiting.map((p) => {
                    const pTag = platformTag(p.platform);
                    return (
                      <div
                        key={`${p.position}-${p.ign}`}
                        className="flex items-center justify-between rounded-md bg-white/[0.04] px-2.5 py-1 text-xs"
                      >
                        <span className="flex items-center gap-1.5 truncate font-semibold text-white">
                          <span className="text-slate-400">#{p.position}</span>
                          <span className={`shrink-0 rounded px-1 py-0.5 text-[9px] font-bold ${pTag.cls}`}>
                            {pTag.label}
                          </span>
                          <span className="truncate">
                            {p.clanTag ? `[${p.clanTag}] ` : ''}
                            {p.ign}
                          </span>
                        </span>
                        <span className="shrink-0 text-[10px] text-slate-400">{p.rankLabel}</span>
                      </div>
                    );
                  })
                )}
                {overflowCount > 0 && (
                  <p className="pt-0.5 text-right text-[10px] font-semibold text-slate-400">
                    +{overflowCount} more in queue
                  </p>
                )}
              </div>

              {cfg.showJoinHint && (
                <div className="border-t border-white/10 pt-2 font-mono text-[10px] font-semibold text-slate-300">
                  {joinHintText}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
