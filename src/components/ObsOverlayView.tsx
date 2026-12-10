import { useEffect, useState } from 'react';
import { formatDecimal, formatNumber } from '../lib/constants';
import { fetchStreamOverlay, type StreamOverlayPayload } from '../lib/hubApi';
import { RankEmblem } from './RankEmblem';

interface ObsOverlayViewProps {
  copsUserId: number;
  transparent?: boolean;
}

export function ObsOverlayView({ copsUserId, transparent = false }: ObsOverlayViewProps) {
  const [data, setData] = useState<StreamOverlayPayload | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!transparent) return;
    const prevHtmlBg = document.documentElement.style.backgroundColor;
    const prevBodyBg = document.body.style.backgroundColor;
    document.documentElement.style.backgroundColor = 'transparent';
    document.body.style.backgroundColor = 'transparent';
    return () => {
      document.documentElement.style.backgroundColor = prevHtmlBg;
      document.body.style.backgroundColor = prevBodyBg;
    };
  }, [transparent]);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const res = await fetchStreamOverlay(copsUserId);
        if (active) {
          setData(res);
          setError(null);
        }
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to load overlay');
        }
      }
    };
    void load();
    const timer = window.setInterval(load, 15_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [copsUserId]);

  const accent = data?.session?.themeAccent ?? '#F59E0B';
  const goalTarget = data?.session?.goalTarget ?? 100;
  const goalPct = Math.min(100, Math.round(((data?.stats.kills ?? 0) / Math.max(1, goalTarget)) * 100));

  return (
    <div
      className={`overflow-hidden p-4 ${transparent ? 'min-h-screen w-full bg-transparent' : 'min-h-screen bg-[#0A0D12]'}`}
    >
      {!data && error ? (
        <div className="inline-block rounded-lg border border-amber-500/30 bg-[#0A0D12]/90 px-4 py-3 text-xs text-amber-200">
          Reconnecting CopsHub HUD… ({error})
        </div>
      ) : !data ? (
        <div className="inline-block rounded-lg border border-white/10 bg-[#0A0D12]/90 px-4 py-3 text-xs text-slate-300">
          Loading CopsHub HUD...
        </div>
      ) : !data.player ? (
        <div className="w-[420px] max-w-full overflow-hidden rounded-xl border border-white/15 bg-[#0A0D12]/92 shadow-2xl backdrop-blur-md">
          <div className="h-1 w-full" style={{ backgroundColor: accent }} />
          <div className="p-4 space-y-2">
            <div className="flex items-center justify-between gap-3">
              <p className="truncate font-display text-lg font-bold text-white">
                Player #{copsUserId}
              </p>
              <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-400 shrink-0">
                {data.session?.brandHandle ?? 'COPSHUB'}
              </span>
            </div>
            <p className="text-xs text-slate-300">
              Not yet archived on CopsHub. Search or register this player on copshub.in to stream live ranked stats.
            </p>
          </div>
        </div>
      ) : (
        <div className="w-[420px] max-w-full overflow-hidden rounded-xl border border-white/15 bg-[#0A0D12]/92 shadow-2xl backdrop-blur-md">
          <div className="h-1 w-full" style={{ backgroundColor: accent }} />

          <div className="p-4 space-y-3">
            {/* Top Row: Rank + Player + MMR */}
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <RankEmblem
                  rank={data.player.rank}
                  globalPosition={data.player.globalPosition}
                  size={44}
                />
                <div className="min-w-0">
                  <p className="truncate font-display text-2xl font-bold leading-none text-white">
                    {data.player.clanTag ? `[${data.player.clanTag}] ` : ''}
                    {data.player.username}
                  </p>
                  <p className="mt-1 font-mono text-xs text-slate-400 tabular-nums">
                    {data.player.rankLabel} · {formatNumber(data.player.mmr)} MMR
                    {data.stats.mmrDelta !== 0 && (
                      <span
                        className={`ml-1.5 font-semibold ${
                          data.stats.mmrDelta > 0 ? 'text-emerald-400' : 'text-red-400'
                        }`}
                      >
                        ({data.stats.mmrDelta > 0 ? `+${data.stats.mmrDelta}` : data.stats.mmrDelta})
                      </span>
                    )}
                  </p>
                </div>
              </div>
              <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-400 shrink-0">
                {data.session?.brandHandle ?? 'COPSHUB'}
              </span>
            </div>

            {/* Session Stats Strip */}
            <div className="grid grid-cols-3 gap-2 border-y border-white/[0.08] py-2.5 text-center">
              <div>
                <p className="text-[10px] uppercase tracking-wider text-slate-500">Session W/L</p>
                <p className="font-mono text-base font-bold text-white tabular-nums">
                  <span className="text-emerald-400">{data.stats.wins}</span>
                  <span className="text-slate-600"> - </span>
                  <span className="text-red-400">{data.stats.losses}</span>
                </p>
              </div>
              <div>
                <p className="text-[10px] uppercase tracking-wider text-slate-500">Session K/D</p>
                <p className="font-mono text-base font-bold text-white tabular-nums">
                  {formatDecimal(data.stats.kd)}
                </p>
              </div>
              <div>
                <p className="text-[10px] uppercase tracking-wider text-slate-500">Today Kills</p>
                <p className="font-mono text-base font-bold tabular-nums" style={{ color: accent }}>
                  {formatNumber(data.stats.kills)}
                </p>
              </div>
            </div>

            {/* Stream Goal Bar */}
            {data.session && (
              <div>
                <div className="flex items-center justify-between text-[11px] font-mono text-slate-300 tabular-nums">
                  <span className="truncate">{data.session.goalTitle}</span>
                  <span>
                    {formatNumber(data.stats.kills)} / {formatNumber(goalTarget)}
                  </span>
                </div>
                <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full transition-all duration-500"
                    style={{ width: `${goalPct}%`, backgroundColor: accent }}
                  />
                </div>
              </div>
            )}

            {/* Latest Match Result Strip */}
            {data.latestMatch && (
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-400">
                  Last:{' '}
                  <strong className={data.latestMatch.won ? 'text-emerald-400' : 'text-red-400'}>
                    {data.latestMatch.won ? 'WIN' : 'LOSS'}
                  </strong>{' '}
                  {data.latestMatch.score} · {data.latestMatch.mapName}
                </span>
                <span className="font-mono text-slate-300 tabular-nums">
                  {data.latestMatch.kills}/{data.latestMatch.deaths}/{data.latestMatch.assists}
                </span>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
