import { Radio, Users } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { fetchQueueOverlay } from '../lib/hubApi';

interface QueueOverlayViewProps {
  streamerId: number;
  overlayToken: string;
}

type QueueOverlayPayload = Awaited<ReturnType<typeof fetchQueueOverlay>>;

export function QueueOverlayView({ streamerId, overlayToken }: QueueOverlayViewProps) {
  const [data, setData] = useState<QueueOverlayPayload | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [transientError, setTransientError] = useState<string | null>(null);

  const loadOverlay = useCallback(async () => {
    if (!overlayToken) {
      setAuthError('Missing overlay token.');
      return;
    }
    try {
      const payload = await fetchQueueOverlay(streamerId, overlayToken);
      setData(payload);
      setAuthError(null);
      setTransientError(null);
    } catch (err) {
      const status = (err as { status?: number })?.status;
      const msg = err instanceof Error ? err.message : 'Unable to load queue overlay.';
      if (
        status === 401 ||
        status === 403 ||
        msg.toLowerCase().includes('token') ||
        msg.toLowerCase().includes('403')
      ) {
        setAuthError(msg);
      } else {
        setTransientError(msg);
      }
    }
  }, [streamerId, overlayToken]);

  useEffect(() => {
    const prevHtmlBg = document.documentElement.style.backgroundColor;
    const prevBodyBg = document.body.style.backgroundColor;
    document.documentElement.style.backgroundColor = 'transparent';
    document.body.style.backgroundColor = 'transparent';
    void loadOverlay();
    const timer = window.setInterval(loadOverlay, 5000);
    return () => {
      document.documentElement.style.backgroundColor = prevHtmlBg;
      document.body.style.backgroundColor = prevBodyBg;
      window.clearInterval(timer);
    };
  }, [loadOverlay]);

  if (authError) {
    return (
      <div className="min-h-screen w-full overflow-hidden bg-transparent p-3">
        <div className="w-[380px] rounded-xl border border-red-500/35 bg-[#0A0D12]/90 p-4 text-xs text-red-200">
          {authError}
        </div>
      </div>
    );
  }

  if (!data && transientError) {
    return (
      <div className="min-h-screen w-full overflow-hidden bg-transparent p-3">
        <div className="w-[380px] rounded-xl border border-amber-500/35 bg-[#0A0D12]/90 p-4 text-xs text-amber-200">
          Reconnecting viewer queue… ({transientError})
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="min-h-screen w-full overflow-hidden bg-transparent p-3">
        <div className="w-[380px] rounded-xl border border-white/15 bg-[#0A0D12]/90 p-4 text-xs text-slate-400">
          Loading viewer queue...
        </div>
      </div>
    );
  }

  const statusColor =
    data.status === 'open'
      ? 'text-emerald-400'
      : data.status === 'paused'
        ? 'text-amber-400'
        : 'text-slate-400';

  return (
    <div className="min-h-screen w-full overflow-hidden bg-transparent p-3">
      <div className="w-[390px] overflow-hidden rounded-xl border border-white/15 border-t-2 border-t-amber-500 bg-[#0A0D12]/92 p-4 text-[#EDF2F7] shadow-2xl backdrop-blur-md space-y-3.5">
        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-2.5">
          <div className="min-w-0">
            <p className="truncate font-display text-lg font-bold leading-tight text-white">
              {data.streamerDisplayName}
            </p>
            <p className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
              Viewer Queue · {data.maxSlotsPerLobby} Slots / Lobby
            </p>
          </div>
          <div className="flex items-center gap-1.5 font-mono text-xs font-bold uppercase">
            <Radio className={`h-3.5 w-3.5 ${statusColor}`} />
            <span className={statusColor}>{data.status}</span>
          </div>
        </div>

        {/* Now Playing */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-amber-400">
            <span>Now Playing</span>
            <span className="font-mono tabular-nums text-slate-400">
              {data.nowPlaying.length}/{data.maxSlotsPerLobby}
            </span>
          </div>
          {data.nowPlaying.length === 0 ? (
            <p className="rounded-md bg-white/[0.03] px-2.5 py-2 text-xs text-slate-500">
              Waiting for next lobby pull...
            </p>
          ) : (
            <div className="space-y-1">
              {data.nowPlaying.map((p, idx) => (
                <div
                  key={`${p.ign}-${idx}`}
                  className="flex items-center justify-between rounded-md border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-1.5 text-xs"
                >
                  <span className="truncate font-semibold text-white">
                    {p.clanTag ? `[${p.clanTag}] ` : ''}
                    {p.ign}
                  </span>
                  <span className="ml-2 shrink-0 font-mono text-[10px] text-emerald-300">
                    {p.rankLabel}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Up Next (Top 5) */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-slate-300">
            <span className="inline-flex items-center gap-1.5">
              <Users className="h-3.5 w-3.5 text-sky-400" />
              Up Next
            </span>
            <span className="font-mono tabular-nums text-slate-400">
              {data.totalWaiting} waiting
            </span>
          </div>
          {data.upNext.length === 0 ? (
            <p className="rounded-md bg-white/[0.03] px-2.5 py-2 text-xs text-slate-500">
              Queue is empty — join now to play!
            </p>
          ) : (
            <div className="space-y-1">
              {data.upNext.slice(0, 5).map((entry) => (
                <div
                  key={`${entry.position}-${entry.ign}`}
                  className="flex items-center justify-between rounded-md bg-white/[0.04] px-2.5 py-1.5 text-xs"
                >
                  <span className="truncate text-slate-100">
                    <span className="mr-2 font-mono font-bold text-amber-400 tabular-nums">
                      #{entry.position}
                    </span>
                    {entry.clanTag ? `[${entry.clanTag}] ` : ''}
                    {entry.ign}
                  </span>
                  <span className="ml-2 shrink-0 font-mono text-[10px] text-slate-400 tabular-nums">
                    {entry.rankLabel}
                    {entry.gamesPlayedToday > 0 ? ` · ${entry.gamesPlayedToday}g` : ''}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Footer CTA (never displays room code) */}
        <div className="border-t border-white/10 pt-2 text-center font-mono text-[10px] text-slate-400">
          Join at <span className="text-amber-400">{window.location.host}/live</span> or type{' '}
          <span className="text-white">!join</span>
        </div>
      </div>
    </div>
  );
}
