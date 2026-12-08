import { CheckCircle2, Clock, Crosshair, Crown, Trophy } from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { fetchPublicMarathonOverlay, type WeaponMarathonDto } from '../../lib/hubApi';

interface MarathonOverlayViewProps {
  slug: string;
}

function formatElapsed(startedAt: string | null, endedAt: string | null, nowMs: number): string {
  if (!startedAt) return '00:00';
  const startMs = new Date(startedAt).getTime();
  const endMs = endedAt ? new Date(endedAt).getTime() : nowMs;
  const totalSec = Math.max(0, Math.floor((endMs - startMs) / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function MarathonOverlayView({ slug }: MarathonOverlayViewProps) {
  const [marathon, setMarathon] = useState<WeaponMarathonDto | null>(null);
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
        const res = await fetchPublicMarathonOverlay(slug);
        if (!cancelled) {
          setMarathon(res.marathon);
          setError(null);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to load marathon overlay.');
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
          Marathon Overlay: {error}
        </div>
      </div>
    );
  }

  if (!marathon) return null;

  const isRace = marathon.mode === 'race' && marathon.participants.length >= 2;
  const elapsed = formatElapsed(marathon.startedAt, marathon.completedAt, nowMs);

  return (
    <div className="min-h-screen w-full bg-transparent p-4 select-none pointer-events-none">
      <div
        className={`rounded-xl border border-white/15 bg-[#090D14]/92 shadow-[0_20px_50px_rgba(0,0,0,0.8)] backdrop-blur-md overflow-hidden ${
          isRace ? 'w-full max-w-[660px]' : 'w-full max-w-[360px]'
        }`}
      >
        <div className="h-1 w-full bg-gradient-to-r from-amber-400 via-orange-500 to-amber-400" />

        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3">
          <div className="min-w-0 flex items-center gap-2">
            <Crosshair className="h-4 w-4 text-amber-400 shrink-0" />
            <div className="min-w-0">
              <div className="font-mono text-[10px] font-bold uppercase tracking-widest text-amber-400">
                {isRace ? '2-PLAYER WEAPON RACE' : 'WEAPON MARATHON'} ·{' '}
                {marathon.gameType === 2 ? 'CASUAL' : 'RANKED'}
              </div>
              <h1 className="font-display text-base font-bold text-white truncate">
                {marathon.title}
              </h1>
            </div>
          </div>

          <div className="shrink-0 flex items-center gap-1.5 rounded-md border border-white/10 bg-white/[0.04] px-2.5 py-1 font-mono text-xs font-bold tabular-nums text-white">
            <Clock className="h-3.5 w-3.5 text-amber-400" />
            <span>{marathon.status === 'setup' ? 'READY' : elapsed}</span>
          </div>
        </div>

        {/* Race Mode: Split-screen comparison */}
        {isRace ? (
          <div className="p-4 space-y-3">
            {/* Scoreboard strip */}
            <div className="grid grid-cols-2 gap-3">
              {marathon.participants.slice(0, 2).map((p, idx) => {
                const isWinner = marathon.winnerCopsUserId === p.copsUserId;
                const accent = idx === 0 ? 'text-amber-400' : 'text-sky-400';
                return (
                  <div
                    key={p.id}
                    className={`rounded-lg border px-3 py-2 flex items-center justify-between ${
                      isWinner
                        ? 'border-emerald-400/60 bg-emerald-500/15'
                        : 'border-white/10 bg-white/[0.03]'
                    }`}
                  >
                    <div className="min-w-0 flex items-center gap-1.5">
                      {isWinner && <Crown className="h-4 w-4 text-amber-400 shrink-0" />}
                      <span className={`font-display text-sm font-bold truncate ${accent}`}>
                        {p.ign}
                      </span>
                    </div>
                    <span className="font-mono text-sm font-bold tabular-nums text-white shrink-0">
                      {p.completedCount}/{marathon.targets.length}
                    </span>
                  </div>
                );
              })}
            </div>

            {/* Per-weapon split checklist */}
            <div className="space-y-2">
              {marathon.targets.map((target, idx) => {
                const p1 = marathon.participants[0]?.progress[idx];
                const p2 = marathon.participants[1]?.progress[idx];
                const p1Pct = p1 ? Math.min(100, Math.round((p1.current / p1.target) * 100)) : 0;
                const p2Pct = p2 ? Math.min(100, Math.round((p2.current / p2.target) * 100)) : 0;
                return (
                  <div
                    key={`${target.weapon}-${idx}`}
                    className="grid grid-cols-[1fr_130px_1fr] items-center gap-2 rounded-lg border border-white/10 bg-white/[0.02] px-3 py-2"
                  >
                    {/* Left Player (A) */}
                    <div>
                      <div className="flex items-center justify-between text-[11px] font-mono tabular-nums">
                        <span
                          className={p1?.completed ? 'text-emerald-400 font-bold' : 'text-amber-300'}
                        >
                          {p1?.current ?? 0}/{target.target}
                        </span>
                        {p1?.completed && <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />}
                      </div>
                      <div className="mt-1 h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                        <motion.div
                          className={p1?.completed ? 'h-full bg-emerald-400' : 'h-full bg-amber-400'}
                          initial={false}
                          animate={{ width: `${p1Pct}%` }}
                          transition={{ duration: 0.4 }}
                        />
                      </div>
                    </div>

                    {/* Center Weapon Label */}
                    <div className="text-center">
                      <div className="font-display text-xs font-bold text-white truncate">
                        {target.weapon}
                      </div>
                      <div className="font-mono text-[9px] uppercase text-slate-400">
                        {target.target} {target.metric === 'headshots' ? 'HS' : 'KILLS'}
                      </div>
                    </div>

                    {/* Right Player (B) */}
                    <div>
                      <div className="flex items-center justify-between text-[11px] font-mono tabular-nums">
                        {p2?.completed ? (
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                        ) : (
                          <span />
                        )}
                        <span
                          className={p2?.completed ? 'text-emerald-400 font-bold' : 'text-sky-300'}
                        >
                          {p2?.current ?? 0}/{target.target}
                        </span>
                      </div>
                      <div className="mt-1 h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                        <motion.div
                          className={p2?.completed ? 'h-full bg-emerald-400' : 'h-full bg-sky-400'}
                          initial={false}
                          animate={{ width: `${p2Pct}%` }}
                          transition={{ duration: 0.4 }}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          /* Solo Mode Checklist */
          <div className="p-3.5 space-y-2">
            {marathon.participants[0] && (
              <div className="flex items-center justify-between text-xs pb-1">
                <span className="font-semibold text-slate-300 truncate">
                  {marathon.participants[0].ign}
                </span>
                <span className="font-mono font-bold tabular-nums text-amber-400">
                  {marathon.participants[0].completedCount}/{marathon.targets.length} CLEARED
                </span>
              </div>
            )}

            {(marathon.participants[0]?.progress ?? []).map((item, idx) => {
              const pct = Math.min(100, Math.round((item.current / Math.max(1, item.target)) * 100));
              return (
                <div
                  key={`${item.weapon}-${idx}`}
                  className={`rounded-lg border px-3 py-2 ${
                    item.completed
                      ? 'border-emerald-500/35 bg-emerald-500/10'
                      : 'border-white/10 bg-white/[0.03]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      {item.completed ? (
                        <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                      ) : (
                        <span className="font-mono text-[11px] font-bold text-slate-400 w-4 text-center">
                          {idx + 1}
                        </span>
                      )}
                      <span
                        className={`font-display text-sm font-bold truncate ${
                          item.completed ? 'text-emerald-300 line-through' : 'text-white'
                        }`}
                      >
                        {item.weapon}
                      </span>
                    </div>
                    <span className="font-mono text-xs font-bold tabular-nums text-slate-200 shrink-0">
                      {item.current}/{item.target}{' '}
                      <span className="text-[10px] uppercase text-slate-400">
                        {item.metric === 'headshots' ? 'HS' : 'K'}
                      </span>
                    </span>
                  </div>
                  <div className="mt-1.5 h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                    <motion.div
                      className={item.completed ? 'h-full bg-emerald-400' : 'h-full bg-amber-400'}
                      initial={false}
                      animate={{ width: `${pct}%` }}
                      transition={{ duration: 0.4 }}
                    />
                  </div>
                </div>
              );
            })}

            {marathon.status === 'completed' && (
              <div className="mt-2 flex items-center justify-center gap-2 rounded-lg border border-emerald-400/40 bg-emerald-500/15 px-3 py-2 font-mono text-xs font-bold uppercase tracking-wider text-emerald-300">
                <Trophy className="h-4 w-4" />
                MARATHON COMPLETE · {elapsed}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
