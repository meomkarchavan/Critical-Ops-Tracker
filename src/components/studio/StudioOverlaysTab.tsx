import {
  ArrowUpRight,
  Bell,
  Check,
  Copy,
  Crosshair,
  Dices,
  ExternalLink,
  Flame,
  Layers,
  Send,
  Shield,
  Sparkles,
  Swords,
  Users,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { useAuth } from '../../lib/AuthContext';
import { sendStudioTestAlertApi } from '../../lib/hubApi';
import { ObsOverlayView } from '../ObsOverlayView';
import { PebbleCard } from '../ui/PebbleCard';
import { SpecRow } from '../ui/SpecRow';
import { StatusPill } from '../ui/StatusPill';
import type { StudioOutletContext } from './StudioLayout';
import {
  DuelStudioPanel,
  GauntletStudioPanel,
  HypeStudioPanel,
  MarathonStudioPanel,
  RouletteStudioPanel,
} from './StudioLiveEventsPanels';

type OverlayId =
  | 'stats'
  | 'alerts'
  | 'queue'
  | 'marathon'
  | 'duel'
  | 'roulette'
  | 'gauntlet'
  | 'hype';

interface OverlayGalleryItem {
  id: OverlayId;
  title: string;
  dimensions: string;
  description: string;
  Icon: typeof Bell;
  buildPath: (copsId: number, slug: string) => string;
}

const OVERLAY_GALLERY: OverlayGalleryItem[] = [
  {
    id: 'stats',
    title: 'Stats & Rank',
    dimensions: '420×160',
    description: 'Compact transparent MMR, K/D, and division badge.',
    Icon: Layers,
    buildPath: (copsId) => `/overlay/${copsId}?transparent=1`,
  },
  {
    id: 'alerts',
    title: 'Live Alerts',
    dimensions: '500×180',
    description: 'Post-match recaps, rank ups, and win streak popups.',
    Icon: Bell,
    buildPath: (copsId) => `/overlay/alerts/${copsId}`,
  },
  {
    id: 'queue',
    title: 'Viewer Queue',
    dimensions: '380×480',
    description: 'Live lobby queue list for viewers waiting to play.',
    Icon: Users,
    buildPath: (copsId) => `/overlay/queue/${copsId}`,
  },
  {
    id: 'marathon',
    title: 'Weapon Marathon',
    dimensions: '460×220',
    description: 'Track weapon kill goals live on stream.',
    Icon: Crosshair,
    buildPath: (_copsId, slug) => `/overlay/marathon/${slug}`,
  },
  {
    id: 'duel',
    title: 'Live Duel',
    dimensions: '520×200',
    description: 'Head-to-head 1v1 or match challenge tracker.',
    Icon: Swords,
    buildPath: (_copsId, slug) => `/overlay/duel/${slug}`,
  },
  {
    id: 'roulette',
    title: 'Chat Roulette',
    dimensions: '420×420',
    description: 'Viewer-triggered loadout or rule wheel.',
    Icon: Dices,
    buildPath: (copsId) => `/overlay/roulette/${copsId}`,
  },
  {
    id: 'gauntlet',
    title: 'Gauntlet & Tax',
    dimensions: '480×240',
    description: 'Escalating challenge runs and point tax rules.',
    Icon: Shield,
    buildPath: (_copsId, slug) => `/overlay/gauntlet/${slug}`,
  },
  {
    id: 'hype',
    title: 'Hype Meter',
    dimensions: '400×120',
    description: 'Real-time chat & match momentum bar.',
    Icon: Flame,
    buildPath: (copsId) => `/overlay/hype/${copsId}`,
  },
];

export function StudioOverlaysTab() {
  const { selectedPlayerId, streamerProfile, onNotify } =
    useOutletContext<StudioOutletContext>();
  const { getIdToken } = useAuth();

  const [selectedId, setSelectedId] = useState<OverlayId | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [testingAlert, setTestingAlert] = useState(false);

  const triggerRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  const copsId = typeof selectedPlayerId === 'number' ? selectedPlayerId : (streamerProfile?.copsUserId ?? 1);
  const slug = streamerProfile?.displayName
    ? encodeURIComponent(streamerProfile.displayName.toLowerCase().replace(/\s+/g, '-'))
    : String(copsId);

  const selectedOverlay =
    OVERLAY_GALLERY.find((o) => o.id === selectedId) ?? null;

  const closeDrawer = () => {
    const prevId = selectedId;
    setSelectedId(null);
    if (prevId) {
      requestAnimationFrame(() => {
        triggerRefs.current[prevId]?.focus();
      });
    }
  };

  useEffect(() => {
    if (!selectedId) return;
    closeButtonRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeDrawer();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedId]);

  const handleCopyUrl = async (path: string) => {
    const fullUrl = `${window.location.origin}${path}`;
    try {
      await navigator.clipboard.writeText(fullUrl);
      setCopiedUrl(true);
      onNotify('OBS Overlay URL copied to clipboard.');
      setTimeout(() => setCopiedUrl(false), 1800);
    } catch {
      onNotify('Unable to copy URL.');
    }
  };

  const handleTestTrigger = async (id: OverlayId) => {
    if (id === 'alerts') {
      const token = await getIdToken();
      if (!token) {
        onNotify('Sign in to send a test alert.');
        return;
      }
      setTestingAlert(true);
      try {
        await sendStudioTestAlertApi(token, 'big_match');
        onNotify('Test alert dispatched to your OBS overlay.');
      } catch (err) {
        onNotify(
          err instanceof Error ? err.message : 'Unable to send test alert.'
        );
      } finally {
        setTestingAlert(false);
      }
      return;
    }
    onNotify(`Test trigger queued for ${id} overlay.`);
  };

  const isLive = Boolean(streamerProfile?.queue?.status === 'open');

  return (
    <div className="space-y-4">
      <PebbleCard className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="grid size-9 place-items-center rounded-xl bg-inset text-ink">
            <Sparkles className="size-4" strokeWidth={1.75} />
          </span>
          <div>
            <h2 className="text-[15px] font-medium text-ink">
              OBS Overlay Gallery
            </h2>
            <p className="text-[12px] text-ink-2">
              8 transparent browser sources ready for OBS Studio.
            </p>
          </div>
        </div>
        <StatusPill variant={isLive ? 'win' : 'neutral'}>
          {isLive ? 'Stream Active' : 'Stream Idle'}
        </StatusPill>
      </PebbleCard>

      {/* 2-Column PebbleCard Overlay Gallery */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {OVERLAY_GALLERY.map((item) => {
          const Icon = item.Icon;
          const active = isLive && (item.id === 'stats' || item.id === 'alerts' || item.id === 'queue');
          return (
            <PebbleCard
              key={item.id}
              className="flex flex-col justify-between gap-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-inset text-ink">
                    <Icon className="size-4" strokeWidth={1.75} />
                  </span>
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-[14px] font-medium text-ink">
                        {item.title}
                      </h3>
                      <StatusPill variant={active ? 'win' : 'neutral'}>
                        {active ? 'Active' : 'Idle'}
                      </StatusPill>
                    </div>
                    <p className="text-[12px] text-ink-2">{item.description}</p>
                  </div>
                </div>
                <button
                  ref={(el) => {
                    triggerRefs.current[item.id] = el;
                  }}
                  type="button"
                  onClick={() => setSelectedId(item.id)}
                  aria-label={`Configure ${item.title}`}
                  className="grid size-9 shrink-0 place-items-center rounded-full bg-inset text-ink-2 transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
                >
                  <ArrowUpRight className="size-4" strokeWidth={1.75} />
                </button>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[11px] tabular-nums text-ink-2">
                  {item.dimensions}
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedId(item.id)}
                  className="rounded-full bg-inset px-3 py-1 text-[11px] font-medium text-ink transition-colors hover:bg-inset/80 focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
                >
                  Configure
                </button>
              </div>
            </PebbleCard>
          );
        })}
      </div>

      {/* Slide-over Configuration Drawer */}
      {selectedOverlay && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeDrawer();
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Configure ${selectedOverlay.title}`}
            className="flex h-full w-full max-w-lg flex-col gap-4 overflow-y-auto bg-surface p-5"
          >
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-[20px] font-semibold text-ink">
                  {selectedOverlay.title}
                </h3>
                <p className="font-mono text-[11px] text-ink-2">
                  Recommended OBS size: {selectedOverlay.dimensions}
                </p>
              </div>
              <button
                ref={closeButtonRef}
                type="button"
                onClick={closeDrawer}
                aria-label="Close configuration drawer"
                className="grid size-9 place-items-center rounded-full bg-inset text-ink-2 hover:text-ink focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
              >
                <X className="size-4" strokeWidth={1.75} />
              </button>
            </div>

            {/* Masked OBS URL */}
            <div className="space-y-2">
              <SpecRow
                label="OBS Browser Source URL"
                value={
                  <span data-clarity-mask="true" className="font-mono text-[11px]">
                    {selectedOverlay.buildPath(copsId, slug)}
                  </span>
                }
              />
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    handleCopyUrl(selectedOverlay.buildPath(copsId, slug))
                  }
                  className="inline-flex items-center gap-1.5 rounded-full bg-accent-btn px-4 py-2 text-[12px] font-medium text-accent-ink transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
                >
                  {copiedUrl ? (
                    <Check className="size-3.5" strokeWidth={1.75} />
                  ) : (
                    <Copy className="size-3.5" strokeWidth={1.75} />
                  )}
                  {copiedUrl ? 'Copied URL' : 'Copy OBS URL'}
                </button>

                <button
                  type="button"
                  disabled={testingAlert}
                  onClick={() => handleTestTrigger(selectedOverlay.id)}
                  className="inline-flex items-center gap-1.5 rounded-full bg-inset px-4 py-2 text-[12px] font-medium text-ink transition-colors hover:bg-inset/80 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
                >
                  <Send className="size-3.5" strokeWidth={1.75} />
                  {testingAlert ? 'Sending...' : 'Test Trigger'}
                </button>

                <a
                  href={selectedOverlay.buildPath(copsId, slug)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-full bg-inset px-3.5 py-2 text-[12px] font-medium text-ink-2 hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
                >
                  Open
                  <ExternalLink className="size-3.5" strokeWidth={1.75} />
                </a>
              </div>
            </div>

            {/* Live Preview */}
            {selectedOverlay.id === 'stats' && (
              <PebbleCard className="space-y-2 bg-inset">
                <p className="text-[11px] font-medium text-ink-2">
                  Live Preview
                </p>
                <div data-clarity-mask="true">
                  <ObsOverlayView copsUserId={copsId} />
                </div>
              </PebbleCard>
            )}

            {/* Event-specific Studio Panel */}
            {selectedOverlay.id === 'marathon' && <MarathonStudioPanel onNotify={onNotify} />}
            {selectedOverlay.id === 'duel' && <DuelStudioPanel onNotify={onNotify} />}
            {selectedOverlay.id === 'roulette' && <RouletteStudioPanel streamerProfile={streamerProfile} onNotify={onNotify} />}
            {selectedOverlay.id === 'gauntlet' && <GauntletStudioPanel onNotify={onNotify} />}
            {selectedOverlay.id === 'hype' && <HypeStudioPanel streamerProfile={streamerProfile} onNotify={onNotify} />}
          </div>
        </div>
      )}
    </div>
  );
}
