import { useEffect, useMemo, useRef, useState } from 'react';
import { formatNumber } from '../lib/constants';
import {
  DEFAULT_STATS_OVERLAY_CONFIG,
  fetchStreamOverlay,
  type OverlayFormStyle,
  type OverlayLayout,
  type OverlayScope,
  type StatsOverlayConfig,
  type StreamOverlayPayload,
} from '../lib/hubApi';
import { RankEmblem } from './RankEmblem';

interface ObsOverlayViewProps {
  copsUserId: number;
  transparent?: boolean;
  configOverride?: Partial<StatsOverlayConfig>;
  isPreview?: boolean;
}

const memoryCache = new Map<number, StreamOverlayPayload>();

function readCachedPayload(copsUserId: number): StreamOverlayPayload | null {
  const mem = memoryCache.get(copsUserId);
  if (mem) return mem;
  try {
    const raw = window.sessionStorage.getItem(`copshub_overlay_cache_${copsUserId}`);
    if (raw) {
      const parsed = JSON.parse(raw) as StreamOverlayPayload;
      if (parsed && typeof parsed === 'object') {
        memoryCache.set(copsUserId, parsed);
        return parsed;
      }
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

function writeCachedPayload(copsUserId: number, payload: StreamOverlayPayload) {
  memoryCache.set(copsUserId, payload);
  try {
    window.sessionStorage.setItem(`copshub_overlay_cache_${copsUserId}`, JSON.stringify(payload));
  } catch {
    // ignore storage errors
  }
}

function parseQueryOverrides(): Partial<StatsOverlayConfig> {
  if (typeof window === 'undefined') return {};
  const qs = new URLSearchParams(window.location.search);
  const out: Partial<StatsOverlayConfig> = {};

  const layout = qs.get('layout');
  if (layout === 'pill' || layout === 'card' || layout === 'bar') out.layout = layout;

  const scope = qs.get('scope');
  if (scope === 'stream' || scope === 'overall') out.scope = scope;

  const form = qs.get('form');
  if (form === 'letters' || form === 'dots' || form === 'off') out.form = form;

  const formCount = qs.get('formCount');
  if (formCount === '5' || formCount === '10') out.formCount = Number(formCount) as 5 | 10;

  const opacity = qs.get('opacity');
  if (opacity !== null && opacity !== '' && Number.isFinite(Number(opacity))) {
    out.opacity = Math.min(100, Math.max(0, Math.round(Number(opacity))));
  }

  const scale = qs.get('scale');
  if (scale !== null && scale !== '' && Number.isFinite(Number(scale))) {
    out.scale = Math.min(150, Math.max(75, Math.round(Number(scale))));
  }

  const accent = qs.get('accent');
  if (accent && /^#[0-9a-fA-F]{6}$/.test(accent)) out.accent = accent;

  const kd = qs.get('kd');
  if (kd === '0' || kd === 'false') out.kd = false;
  else if (kd === '1' || kd === 'true') out.kd = true;

  const delta = qs.get('delta');
  if (delta === '0' || delta === 'false') out.delta = false;
  else if (delta === '1' || delta === 'true') out.delta = true;

  const streak = qs.get('streak');
  if (streak === '0' || streak === 'false') out.streak = false;
  else if (streak === '1' || streak === 'true') out.streak = true;

  const label = qs.get('label');
  if (label !== null) out.label = label.slice(0, 28);

  return out;
}

function useAnimatedNumber(target: number, durationMs = 600): number {
  const [display, setDisplay] = useState(target);
  const prevRef = useRef(target);

  useEffect(() => {
    const startVal = prevRef.current;
    if (startVal === target) return;
    const startTime = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplay(Math.round(startVal + (target - startVal) * eased));
      if (t < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        prevRef.current = target;
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      prevRef.current = target;
    };
  }, [target, durationMs]);

  return display;
}

function FormStrip({
  form,
  style,
  count,
}: {
  form: Array<'W' | 'L' | 'D'>;
  style: OverlayFormStyle;
  count: 5 | 10;
}) {
  if (style === 'off' || form.length === 0) return null;
  const items = form.slice(-count);

  if (style === 'dots') {
    return (
      <div className="flex items-center gap-1" aria-label="Recent form">
        {items.map((res, idx) => (
          <span
            key={idx}
            className={`h-2 w-2 rounded-full ${
              res === 'W'
                ? 'bg-emerald-400'
                : res === 'L'
                  ? 'bg-red-400'
                  : 'bg-slate-400'
            }`}
          />
        ))}
      </div>
    );
  }

  return (
    <div className="flex items-center gap-1 font-mono tabular-nums" aria-label="Recent form">
      {items.map((res, idx) => (
        <span
          key={idx}
          className={`inline-flex h-5 min-w-[20px] items-center justify-center rounded px-1 text-[11px] font-bold uppercase tracking-tight ${
            res === 'W'
              ? 'bg-emerald-500/20 text-emerald-400 ring-1 ring-emerald-500/40'
              : res === 'L'
                ? 'bg-red-500/20 text-red-400 ring-1 ring-red-500/40'
                : 'bg-slate-500/20 text-slate-300 ring-1 ring-slate-500/35'
          }`}
        >
          {res}
        </span>
      ))}
    </div>
  );
}

export function ObsOverlayView({
  copsUserId,
  transparent = false,
  configOverride,
  isPreview = false,
}: ObsOverlayViewProps) {
  const [data, setData] = useState<StreamOverlayPayload | null>(() =>
    readCachedPayload(copsUserId)
  );
  const [error, setError] = useState<string | null>(null);
  const [rankPulse, setRankPulse] = useState(false);
  const prevDivisionRef = useRef<string | null>(null);

  useEffect(() => {
    if (!transparent || isPreview) return;
    const prevHtmlBg = document.documentElement.style.backgroundColor;
    const prevBodyBg = document.body.style.backgroundColor;
    document.documentElement.style.backgroundColor = 'transparent';
    document.body.style.backgroundColor = 'transparent';
    return () => {
      document.documentElement.style.backgroundColor = prevHtmlBg;
      document.body.style.backgroundColor = prevBodyBg;
    };
  }, [transparent, isPreview]);

  useEffect(() => {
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
        const res = await fetchStreamOverlay(copsUserId);
        if (!active) return;
        failureCount = 0;
        setData(res);
        writeCachedPayload(copsUserId, res);
        setError(null);
        scheduleNext(15_000);
      } catch (err) {
        if (!active) return;
        const step = backoffSteps[Math.min(failureCount, backoffSteps.length - 1)];
        failureCount += 1;
        setError(err instanceof Error ? err.message : 'Unable to load overlay');
        scheduleNext(step);
      }
    };

    void load();
    return () => {
      active = false;
      if (timerId !== undefined) window.clearTimeout(timerId);
    };
  }, [copsUserId]);

  const queryOverrides = useMemo(() => (isPreview ? {} : parseQueryOverrides()), [isPreview]);

  const cfg: StatsOverlayConfig = useMemo(
    () => ({
      ...DEFAULT_STATS_OVERLAY_CONFIG,
      ...(data?.config ?? {}),
      ...queryOverrides,
      ...(configOverride ?? {}),
    }),
    [data?.config, queryOverrides, configOverride]
  );

  const division = data?.division ?? data?.player?.rankLabel ?? 'Unranked';
  useEffect(() => {
    if (prevDivisionRef.current && prevDivisionRef.current !== division) {
      setRankPulse(true);
      const t = window.setTimeout(() => setRankPulse(false), 1200);
      prevDivisionRef.current = division;
      return () => window.clearTimeout(t);
    }
    prevDivisionRef.current = division;
  }, [division]);

  const rawMmr = data?.mmr ?? data?.player?.mmr ?? 0;
  const animatedMmr = useAnimatedNumber(rawMmr, 600);

  const scope: OverlayScope = cfg.scope;
  const layout: OverlayLayout = cfg.layout;
  const surfaceBg = `rgba(17, 17, 19, ${Math.min(100, Math.max(0, cfg.opacity)) / 100})`;
  const scaleFactor = Math.min(1.5, Math.max(0.75, cfg.scale / 100));

  const ign = data?.ign ?? data?.player?.username ?? `Player #${copsUserId}`;
  const rankIcon = data?.rankIcon ?? data?.player?.rank ?? 0;
  const globalPos = data?.player?.globalPosition ?? 0;

  const streamStats = data?.stream ?? {
    deltaMmr: data?.stats?.mmrDelta ?? 0,
    wins: data?.stats?.wins ?? 0,
    losses: data?.stats?.losses ?? 0,
    draws: 0,
    kd: data?.stats?.kd ?? 0,
    winRate: 0,
  };
  const overallStats = data?.overall ?? {
    wins: 0,
    losses: 0,
    kd: 0,
    winRate: 0,
    peakMmr: rawMmr,
  };

  const activeWins = scope === 'stream' ? streamStats.wins : overallStats.wins;
  const activeLosses = scope === 'stream' ? streamStats.losses : overallStats.losses;
  const activeKd = scope === 'stream' ? streamStats.kd : overallStats.kd;
  const activeWinRate = scope === 'stream' ? streamStats.winRate : overallStats.winRate;
  const deltaMmr = streamStats.deltaMmr;
  const recentForm = data?.recentForm ?? [];
  const winStreak = data?.winStreak ?? 0;

  const deltaText = deltaMmr > 0 ? `+${deltaMmr}` : `${deltaMmr}`;
  const deltaColor =
    deltaMmr > 0 ? 'text-emerald-400' : deltaMmr < 0 ? 'text-red-400' : 'text-slate-400';

  const wrapperClass = isPreview
    ? 'inline-block'
    : `overflow-hidden p-4 ${transparent ? 'min-h-screen w-full bg-transparent' : 'min-h-screen bg-[#0A0D12]'}`;

  if (!data && error) {
    return (
      <div className={wrapperClass}>
        <div
          className="inline-block rounded-lg border border-white/15 px-4 py-2.5 font-mono text-xs text-amber-200"
          style={{ backgroundColor: surfaceBg }}
        >
          Reconnecting CopsHub HUD…
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className={wrapperClass}>
        <div
          className="inline-block rounded-lg border border-white/10 px-4 py-2.5 font-mono text-xs text-slate-300"
          style={{ backgroundColor: surfaceBg }}
        >
          Loading CopsHub HUD…
        </div>
      </div>
    );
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
        {layout === 'bar' ? (
          <div
            className="flex h-[44px] items-center gap-4 rounded-lg border border-white/15 px-3.5 text-white shadow-xl backdrop-blur-md"
            style={{
              backgroundColor: surfaceBg,
              boxShadow: rankPulse ? `0 0 0 2px ${cfg.accent}` : undefined,
            }}
          >
            <div className="flex items-center gap-2">
              <span
                className="h-5 w-1 rounded-full"
                style={{ backgroundColor: cfg.accent }}
              />
              <RankEmblem rank={rankIcon} globalPosition={globalPos} size={26} />
              <span className="font-display text-sm font-bold tracking-tight">{ign}</span>
              <span className="font-mono text-xs text-slate-300 tabular-nums">
                {division} · {formatNumber(animatedMmr)}
              </span>
              {cfg.delta && scope === 'stream' && (
                <span className={`font-mono text-xs font-bold tabular-nums ${deltaColor}`}>
                  {deltaText}
                </span>
              )}
            </div>

            <div className="h-4 w-px bg-white/15" />

            <div className="flex items-center gap-3 font-mono text-xs tabular-nums">
              <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-300">
                {scope === 'stream' ? 'STREAM' : 'OVERALL'}
              </span>
              <span className="font-semibold text-white">
                {activeWins}W-{activeLosses}L
              </span>
              {cfg.kd && (
                <span className="text-slate-300">
                  {activeKd.toFixed(2)} K/D
                  {scope === 'overall' ? ` · ${activeWinRate}%` : ''}
                </span>
              )}
            </div>

            {cfg.form !== 'off' && recentForm.length > 0 && (
              <>
                <div className="h-4 w-px bg-white/15" />
                <FormStrip form={recentForm} style={cfg.form} count={cfg.formCount} />
              </>
            )}

            {cfg.streak && winStreak !== 0 && (
              <span
                className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase ${
                  winStreak > 0
                    ? 'bg-emerald-500/20 text-emerald-400'
                    : 'bg-red-500/20 text-red-400'
                }`}
              >
                {winStreak > 0 ? `${winStreak}W STREAK` : `${Math.abs(winStreak)}L STREAK`}
              </span>
            )}

            {cfg.label && (
              <span
                className="ml-1 font-mono text-[10px] font-bold uppercase tracking-wider"
                style={{ color: cfg.accent }}
              >
                {cfg.label}
              </span>
            )}
          </div>
        ) : layout === 'card' ? (
          <div
            className="w-[340px] max-w-full overflow-hidden rounded-xl border border-white/15 text-white shadow-2xl backdrop-blur-md transition-shadow duration-300"
            style={{
              backgroundColor: surfaceBg,
              boxShadow: rankPulse ? `0 0 0 2px ${cfg.accent}` : undefined,
            }}
          >
            <div className="h-1 w-full" style={{ backgroundColor: cfg.accent }} />
            <div className="space-y-3 p-3.5">
              {(cfg.label || scope) && (
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="truncate font-mono text-[10px] font-bold uppercase tracking-wider"
                    style={{ color: cfg.label ? cfg.accent : '#94a3b8' }}
                  >
                    {cfg.label || 'COPSHUB LIVE'}
                  </span>
                  <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-300">
                    {scope === 'stream' ? 'STREAM' : 'OVERALL'}
                  </span>
                </div>
              )}

              <div className="flex items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-2.5">
                  <RankEmblem rank={rankIcon} globalPosition={globalPos} size={40} />
                  <div className="min-w-0">
                    <p className="truncate font-display text-lg font-bold leading-tight text-white">
                      {ign}
                    </p>
                    <p className="font-mono text-xs text-slate-300 tabular-nums">
                      {division} · {formatNumber(animatedMmr)} MMR
                    </p>
                  </div>
                </div>
                {cfg.delta && scope === 'stream' && (
                  <span className={`shrink-0 font-mono text-sm font-bold tabular-nums ${deltaColor}`}>
                    {deltaText}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2 rounded-lg border border-white/10 bg-black/25 px-3 py-2 font-mono tabular-nums">
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-slate-400">Record</p>
                  <p className="text-sm font-bold text-white">
                    {activeWins}W - {activeLosses}L
                  </p>
                </div>
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-slate-400">
                    {cfg.kd ? 'K/D · Win%' : 'Win %'}
                  </p>
                  <p className="text-sm font-bold text-white">
                    {cfg.kd ? `${activeKd.toFixed(2)} · ` : ''}
                    {activeWinRate}%
                  </p>
                </div>
              </div>

              {(cfg.form !== 'off' && recentForm.length > 0) || (cfg.streak && winStreak !== 0) ? (
                <div className="flex items-center justify-between gap-2">
                  <FormStrip form={recentForm} style={cfg.form} count={cfg.formCount} />
                  {cfg.streak && winStreak !== 0 && (
                    <span
                      className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase ${
                        winStreak > 0
                          ? 'bg-emerald-500/20 text-emerald-400'
                          : 'bg-red-500/20 text-red-400'
                      }`}
                    >
                      {winStreak > 0 ? `${winStreak}W` : `${Math.abs(winStreak)}L`}
                    </span>
                  )}
                </div>
              ) : null}
            </div>
          </div>
        ) : (
          /* Default: Compact Pill */
          <div
            className="inline-flex items-center gap-3.5 rounded-full border border-white/15 px-4 py-2 text-white shadow-2xl backdrop-blur-md transition-shadow duration-300"
            style={{
              backgroundColor: surfaceBg,
              boxShadow: rankPulse ? `0 0 0 2px ${cfg.accent}` : undefined,
            }}
          >
            <div className="flex items-center gap-2.5">
              <RankEmblem rank={rankIcon} globalPosition={globalPos} size={34} />
              <div className="leading-tight">
                <div className="flex items-center gap-1.5">
                  <span className="font-display text-sm font-bold text-white">{ign}</span>
                  {cfg.label && (
                    <span
                      className="font-mono text-[10px] font-bold uppercase tracking-wider"
                      style={{ color: cfg.accent }}
                    >
                      · {cfg.label}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1.5 font-mono text-xs text-slate-300 tabular-nums">
                  <span>{division}</span>
                  <span>·</span>
                  <span className="font-semibold text-white">{formatNumber(animatedMmr)}</span>
                  {cfg.delta && scope === 'stream' && (
                    <span className={`font-bold ${deltaColor}`}>({deltaText})</span>
                  )}
                </div>
              </div>
            </div>

            <div className="h-6 w-px bg-white/15" />

            <div className="flex items-center gap-2.5 font-mono text-xs tabular-nums">
              <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-300">
                {scope === 'stream' ? 'STREAM' : 'OVERALL'}
              </span>
              <span className="font-bold text-white">
                {activeWins}W-{activeLosses}L
              </span>
              {cfg.kd && (
                <span className="text-slate-300">
                  {activeKd.toFixed(2)} K/D
                  {scope === 'overall' ? ` · ${activeWinRate}%` : ''}
                </span>
              )}
            </div>

            {cfg.form !== 'off' && recentForm.length > 0 && (
              <>
                <div className="h-6 w-px bg-white/15" />
                <FormStrip form={recentForm} style={cfg.form} count={cfg.formCount} />
              </>
            )}

            {cfg.streak && winStreak !== 0 && (
              <span
                className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${
                  winStreak > 0
                    ? 'bg-emerald-500/20 text-emerald-400'
                    : 'bg-red-500/20 text-red-400'
                }`}
              >
                {winStreak > 0 ? `${winStreak}W` : `${Math.abs(winStreak)}L`}
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
