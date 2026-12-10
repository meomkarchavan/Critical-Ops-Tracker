import {
  Award,
  CheckCircle2,
  Crosshair,
  Dices,
  Flame,
  Gift,
  Radio,
  Shield,
  Sparkles,
  Swords,
  TrendingUp,
  Trophy,
  UserPlus,
  Users,
  XCircle,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { fetchOverlayAlerts, type OverlayAlertEventItem } from '../lib/hubApi';

interface AlertsOverlayViewProps {
  streamerId: number;
  token: string;
}

function getAlertStyle(eventType: string) {
  switch (eventType) {
    case 'rank_up':
      return { accent: '#F59E0B', badge: 'RANK UP', Icon: Award };
    case 'new_peak_mmr':
      return { accent: '#10B981', badge: 'NEW PEAK MMR', Icon: TrendingUp };
    case 'win_streak':
      return { accent: '#EF4444', badge: 'WIN STREAK', Icon: Flame };
    case 'big_match':
      return { accent: '#38BDF8', badge: 'BIG MATCH', Icon: Sparkles };
    case 'post_match_recap':
      return { accent: '#10B981', badge: 'POST-MATCH RECAP', Icon: Trophy };
    case 'marathon_complete':
      return { accent: '#F59E0B', badge: 'WEAPON MARATHON', Icon: Crosshair };
    case 'duel_complete':
      return { accent: '#A855F7', badge: 'LIVE DUEL RESULT', Icon: Swords };
    case 'roulette_result':
      return { accent: '#EC4899', badge: 'CHAT ROULETTE', Icon: Dices };
    case 'gauntlet_complete':
      return { accent: '#10B981', badge: 'GAUNTLET CLEARED', Icon: Shield };
    case 'shop_redemption':
      return { accent: '#FBBF24', badge: 'POINTS SHOP', Icon: Gift };
    case 'queue_join':
      return { accent: '#22D3EE', badge: 'VIEWER QUEUE', Icon: Users };
    case 'new_registration':
      return { accent: '#818CF8', badge: 'NEW PLAYER', Icon: UserPlus };
    default:
      return { accent: '#A855F7', badge: 'LIVE ALERT', Icon: Radio };
  }
}

interface PostMatchPayload {
  mapName?: string;
  score?: string;
  won?: boolean;
  kills?: number;
  deaths?: number;
  assists?: number;
  adr?: number;
  copsRating?: number;
  lobbyAvgMmr?: number;
  mmrDelta?: number;
}

/**
 * Standalone transparent OBS Browser Source for live stream alerts & Broadcast Post-Match Recaps.
 * Renders completely isolated outside App Shell & AuthProvider.
 * Polls GET /api/overlay/alerts/:streamerId?token=...&afterId=... every 4s.
 */
export function AlertsOverlayView({ streamerId, token }: AlertsOverlayViewProps) {
  const [queue, setQueue] = useState<OverlayAlertEventItem[]>([]);
  const [activeAlert, setActiveAlert] = useState<OverlayAlertEventItem | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const afterIdRef = useRef<number>(0);

  // Force transparent background on document body for OBS browser source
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

  // Poll every 4s for new alerts after cursor ID
  useEffect(() => {
    if (!streamerId || !token) {
      setAuthError('Missing streamer ID or overlay token.');
      return;
    }

    let cancelled = false;
    const poll = async () => {
      try {
        const res = await fetchOverlayAlerts(streamerId, token, afterIdRef.current);
        if (cancelled) return;
        setAuthError(null);
        if (res.latestId > afterIdRef.current) {
          afterIdRef.current = res.latestId;
        }
        if (res.alerts.length > 0) {
          setQueue((prev) => [...prev, ...res.alerts]);
        }
      } catch (err) {
        if (cancelled) return;
        const status = (err as { status?: number })?.status;
        const msg = err instanceof Error ? err.message : 'Invalid overlay token.';
        if (
          status === 401 ||
          status === 403 ||
          msg.toLowerCase().includes('token') ||
          msg.toLowerCase().includes('403')
        ) {
          setAuthError(msg);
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

  // Sequential pop-up queue (12s for Broadcast Post-Match Recaps, 6s for standard alerts)
  useEffect(() => {
    if (activeAlert || queue.length === 0) return;
    const [next, ...rest] = queue;
    setActiveAlert(next);
    setQueue(rest);
  }, [activeAlert, queue]);

  const activeDurationSec = activeAlert?.eventType === 'post_match_recap' ? 12 : 6;

  useEffect(() => {
    if (!activeAlert) return;
    const timeout = window.setTimeout(() => {
      setActiveAlert(null);
    }, activeDurationSec * 1000);
    return () => window.clearTimeout(timeout);
  }, [activeAlert, activeDurationSec]);

  if (authError) {
    return (
      <div className="min-h-screen w-full overflow-hidden p-4 flex items-start justify-center bg-transparent">
        <div className="rounded-lg border border-red-500/40 bg-[#0A0D12]/90 px-4 py-3 text-xs text-red-300 shadow-2xl">
          OBS Alert Widget Error: {authError}
        </div>
      </div>
    );
  }

  const isPostMatch = activeAlert?.eventType === 'post_match_recap';
  const recap: PostMatchPayload | null = isPostMatch
    ? ((activeAlert?.payload ?? {}) as PostMatchPayload)
    : null;
  const style = activeAlert ? getAlertStyle(activeAlert.eventType) : null;

  return (
    <div className="min-h-screen w-full bg-transparent p-6 flex items-start justify-center pointer-events-none select-none overflow-hidden">
      <AnimatePresence mode="wait">
        {activeAlert && isPostMatch && recap && (
          <motion.div
            key={`recap-${activeAlert.id}`}
            initial={{ opacity: 0, y: -40, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -24, scale: 0.96 }}
            transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
            className="relative w-full max-w-[540px] overflow-hidden rounded-xl border border-white/15 bg-[#090D14]/95 shadow-[0_24px_64px_rgba(0,0,0,0.85)] backdrop-blur-md"
          >
            {/* Top broadcast accent bar */}
            <div
              className="h-1 w-full"
              style={{ backgroundColor: recap.won !== false ? '#10B981' : '#EF4444' }}
            />

            <div className="px-5 py-4">
              {/* Header row: Victory/Defeat + Map + Score + Big C-Ops Rating */}
              <div className="flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    {recap.won !== false ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                    ) : (
                      <XCircle className="h-4 w-4 text-red-400 shrink-0" />
                    )}
                    <span
                      className={`font-mono text-[11px] font-bold uppercase tracking-widest ${
                        recap.won !== false ? 'text-emerald-400' : 'text-red-400'
                      }`}
                    >
                      {recap.won !== false ? 'VICTORY' : 'DEFEAT'} · BROADCAST RECAP
                    </span>
                  </div>
                  <div className="mt-1 flex items-baseline gap-2.5">
                    <h2 className="font-display text-2xl font-bold tracking-tight text-white truncate">
                      {recap.mapName || 'Ranked Match'}
                    </h2>
                    <span className="font-mono text-lg font-bold tabular-nums text-amber-400">
                      {recap.score || '—'}
                    </span>
                  </div>
                </div>

                <div className="shrink-0 rounded-lg border border-white/10 bg-white/[0.04] px-3.5 py-2 text-right">
                  <div className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
                    C-OPS RATING
                  </div>
                  <div
                    className={`font-mono text-2xl font-bold tabular-nums leading-none mt-0.5 ${
                      (recap.copsRating ?? 1) >= 1.2
                        ? 'text-emerald-400'
                        : (recap.copsRating ?? 1) >= 0.95
                          ? 'text-amber-300'
                          : 'text-red-400'
                    }`}
                  >
                    {Number(recap.copsRating ?? 1).toFixed(2)}
                  </div>
                </div>
              </div>

              {/* 4-metric telemetry strip */}
              <div className="mt-3.5 grid grid-cols-4 gap-2 border-t border-white/10 pt-3">
                <div>
                  <div className="font-mono text-[10px] uppercase text-slate-400">K / D / A</div>
                  <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-white">
                    {recap.kills ?? 0}/{recap.deaths ?? 0}/{recap.assists ?? 0}
                  </div>
                </div>
                <div>
                  <div className="font-mono text-[10px] uppercase text-slate-400">ADR</div>
                  <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-sky-300">
                    {Math.round(recap.adr ?? 0)}
                  </div>
                </div>
                <div>
                  <div className="font-mono text-[10px] uppercase text-slate-400">LOBBY MMR</div>
                  <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-slate-200">
                    {(recap.lobbyAvgMmr ?? 0).toLocaleString('en-US')}
                  </div>
                </div>
                <div>
                  <div className="font-mono text-[10px] uppercase text-slate-400">MMR DELTA</div>
                  <div
                    className={`mt-0.5 font-mono text-sm font-bold tabular-nums ${
                      (recap.mmrDelta ?? 0) >= 0 ? 'text-emerald-400' : 'text-red-400'
                    }`}
                  >
                    {(recap.mmrDelta ?? 0) >= 0 ? '+' : ''}
                    {recap.mmrDelta ?? 0}
                  </div>
                </div>
              </div>
            </div>

            {/* 12s depletion bar */}
            <motion.div
              initial={{ scaleX: 1 }}
              animate={{ scaleX: 0 }}
              transition={{ duration: 12, ease: 'linear' }}
              className="absolute inset-x-0 bottom-0 h-[3px] origin-left"
              style={{ backgroundColor: recap.won !== false ? '#10B981' : '#EF4444' }}
            />
          </motion.div>
        )}

        {activeAlert && !isPostMatch && style && (
          <motion.div
            key={activeAlert.id}
            initial={{ opacity: 0, y: -36, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -24, scale: 0.96 }}
            transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
            className="relative w-full max-w-[460px] overflow-hidden rounded-xl border border-white/15 bg-[#0A0D12]/95 px-5 py-4 shadow-[0_18px_50px_rgba(0,0,0,0.75)] backdrop-blur-md"
            style={{
              borderLeftWidth: 4,
              borderLeftColor: style.accent,
            }}
          >
            <div className="flex items-start gap-3.5">
              <div
                className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-white/10"
                style={{ backgroundColor: `${style.accent}22`, color: style.accent }}
              >
                <style.Icon className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <p
                  className="font-mono text-[10px] font-bold uppercase tracking-widest"
                  style={{ color: style.accent }}
                >
                  {style.badge}
                </p>
                <h2 className="mt-0.5 font-display text-xl font-bold leading-tight text-white">
                  {activeAlert.title}
                </h2>
                <p className="mt-1 text-xs leading-snug text-slate-300">{activeAlert.message}</p>
              </div>
            </div>

            {/* 6s depletion progress line */}
            <motion.div
              initial={{ scaleX: 1 }}
              animate={{ scaleX: 0 }}
              transition={{ duration: 6, ease: 'linear' }}
              className="absolute inset-x-0 bottom-0 h-[3px] origin-left"
              style={{ backgroundColor: style.accent }}
            />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
