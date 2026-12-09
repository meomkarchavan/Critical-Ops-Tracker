import { Check, Copy, Layers, Radio, Users } from 'lucide-react';
import { useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { PebbleCard } from '@/src/components/ui/PebbleCard';
import type { StudioOutletContext } from '../StudioShell';

export function StudioDashboardTab() {
  const {
    selectedPlayerId,
    streamerProfile,
    queueState,
    onNotify,
  } = useOutletContext<StudioOutletContext>();
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const origin =
    typeof window !== 'undefined' ? window.location.origin : 'https://copshub.app';
  const streamerId = streamerProfile?.id;
  const overlayToken = streamerProfile?.overlayToken || '';

  const obsUrls = [
    {
      key: 'stats',
      label: 'Player Stats Overlay',
      url: selectedPlayerId
        ? `${origin}/overlay/${selectedPlayerId}?transparent=1`
        : '',
    },
    {
      key: 'alerts',
      label: 'Live Alerts Overlay',
      url: streamerId
        ? `${origin}/overlay/alerts/${streamerId}?token=${overlayToken}`
        : '',
    },
    {
      key: 'queue',
      label: 'Viewer Queue Overlay',
      url: streamerId
        ? `${origin}/overlay/queue/${streamerId}?token=${overlayToken}`
        : '',
    },
  ];

  const handleCopy = async (key: string, url: string) => {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedKey(key);
      onNotify('OBS URL copied to clipboard.');
      window.setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      onNotify('Could not copy URL.');
    }
  };

  const isLive = Boolean(streamerProfile?.isApproved);
  const queueOpen = queueState?.queue?.status === 'open';
  const queueCount = queueState?.waiting?.length ?? 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-ink">
            Studio Overview
          </h1>
          <p className="text-xs text-ink-2">
            Broadcast controls, live viewer queue status, and quick-copy OBS URLs.
          </p>
        </div>
        <Link
          to="/studio/profile"
          className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold transition-opacity ${
            isLive
              ? 'bg-accent text-white accent-glow'
              : 'pebble-card bg-surface text-ink hover:bg-inset'
          }`}
        >
          <Radio className="size-3.5" strokeWidth={1.75} />
          <span>{isLive ? 'LIVE ON /LIVE' : 'Go Live in Profile →'}</span>
        </Link>
      </div>

      {/* Status Cards */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <PebbleCard className="flex items-center justify-between gap-4 p-5">
          <div className="flex items-center gap-3">
            <span className="grid size-10 place-items-center rounded-row bg-inset text-accent-text">
              <Users className="size-5" strokeWidth={1.75} />
            </span>
            <div>
              <p className="text-xs font-medium text-ink-2">Viewer Queue</p>
              <p className="text-base font-semibold text-ink">
                {queueOpen ? `Open · ${queueCount} waiting` : 'Closed'}
              </p>
            </div>
          </div>
          <Link
            to="/studio/queue"
            className="rounded-full bg-inset px-3 py-1.5 text-xs font-medium text-ink hover:bg-surface"
          >
            Manage Queue →
          </Link>
        </PebbleCard>

        <PebbleCard className="flex items-center justify-between gap-4 p-5">
          <div className="flex items-center gap-3">
            <span className="grid size-10 place-items-center rounded-row bg-inset text-accent-text">
              <Layers className="size-5" strokeWidth={1.75} />
            </span>
            <div>
              <p className="text-xs font-medium text-ink-2">OBS Overlays</p>
              <p className="text-base font-semibold text-ink">
                8 Broadcast Widgets Ready
              </p>
            </div>
          </div>
          <Link
            to="/studio/overlays"
            className="rounded-full bg-inset px-3 py-1.5 text-xs font-medium text-ink hover:bg-surface"
          >
            Open Gallery →
          </Link>
        </PebbleCard>
      </div>

      {/* Quick-Copy OBS URLs */}
      <PebbleCard className="space-y-4 p-5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-ink">
            Quick-Copy OBS Browser Sources
          </h2>
          <span className="text-[11px] text-ink-2">
            Keep these URLs private
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
          {obsUrls.map((item) => (
            <div
              key={item.key}
              className="flex flex-col justify-between gap-2 rounded-row bg-inset p-3.5"
            >
              <span className="text-xs font-medium text-ink">{item.label}</span>
              <code
                data-clarity-mask="true"
                className="truncate rounded bg-surface px-2 py-1 font-mono text-[11px] text-ink-2"
              >
                {item.url || 'Complete Streamer Profile to generate URL'}
              </code>
              <button
                type="button"
                disabled={!item.url}
                onClick={() => void handleCopy(item.key, item.url)}
                className="inline-flex w-fit items-center gap-1.5 rounded-full bg-surface px-3 py-1 text-[11px] font-medium text-ink hover:bg-bg disabled:opacity-40"
              >
                {copiedKey === item.key ? (
                  <>
                    <Check className="size-3 text-chart-sage" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="size-3" />
                    <span>Copy OBS URL</span>
                  </>
                )}
              </button>
            </div>
          ))}
        </div>
      </PebbleCard>
    </div>
  );
}
