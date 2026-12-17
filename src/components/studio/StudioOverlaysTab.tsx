import {
  ArrowUpRight,
  Bell,
  Check,
  Copy,
  ExternalLink,
  Flame,
  Layers,
  Send,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { useAuth } from '../../lib/AuthContext';
import {
  adjustHypeMeterApi,
  DEFAULT_ALERTS_OVERLAY_CONFIG,
  DEFAULT_HYPE_OVERLAY_CONFIG,
  DEFAULT_QUEUE_OVERLAY_CONFIG,
  DEFAULT_STATS_OVERLAY_CONFIG,
  fetchHypeOverlay,
  fetchOverlayAlerts,
  fetchQueueOverlay,
  fetchStreamOverlay,
  saveAlertsOverlayConfigApi,
  saveHypeOverlayConfigApi,
  saveQueueOverlayConfigApi,
  saveStreamerOverlayConfigApi,
  sendAlertsTestTriggerApi,
  sendStudioTestAlertApi,
  type AlertsAnimation,
  type AlertsDurationSec,
  type AlertsOverlayConfig,
  type AlertsPosition,
  type HypeDecayPerMin,
  type HypeOverlayConfig,
  type HypeOverlayLayout,
  type OverlayAlertEventItem,
  type OverlayFormStyle,
  type OverlayLayout,
  type OverlayScope,
  type QueueJoinHintMode,
  type QueueOverlayConfig,
  type QueueOverlayLayout,
  type StatsOverlayConfig,
  type TestAlertType,
} from '../../lib/hubApi';
import { AlertsOverlayView } from '../AlertsOverlayView';
import { ObsOverlayView } from '../ObsOverlayView';
import { HypeOverlayView } from '../overlays/HypeOverlayView';
import { QueueOverlayView } from '../QueueOverlayView';
import { PebbleCard } from '../ui/PebbleCard';
import { SpecRow } from '../ui/SpecRow';
import { StatusPill } from '../ui/StatusPill';
import type { StudioOutletContext } from './StudioLayout';
import { HypeStudioPanel } from './StudioLiveEventsPanels';

type OverlayId = 'stats' | 'alerts' | 'queue' | 'hype';

interface OverlayGalleryItem {
  id: OverlayId;
  title: string;
  dimensions: string;
  description: string;
  Icon: typeof Bell;
  buildPath: (copsId: number, streamerId: number | null, overlayToken: string) => string;
}

const OVERLAY_GALLERY: OverlayGalleryItem[] = [
  {
    id: 'stats',
    title: 'Stats & Rank',
    dimensions: '1920×1080',
    description: 'Compact transparent MMR, K/D, and division badge.',
    Icon: Layers,
    buildPath: (copsId) => `/overlay/${copsId}?transparent=1`,
  },
  {
    id: 'alerts',
    title: 'Alerts & Recap',
    dimensions: '1920×1080',
    description: 'Post-match recaps, rank ups, and win streak popups.',
    Icon: Bell,
    buildPath: (_copsId, streamerId, overlayToken) =>
      streamerId && overlayToken
        ? `/overlay/alerts/${streamerId}?token=${encodeURIComponent(overlayToken)}`
        : '',
  },
  {
    id: 'queue',
    title: 'Viewer Queue',
    dimensions: '1920×1080',
    description: 'Live lobby queue list for viewers waiting to play.',
    Icon: Users,
    buildPath: (_copsId, streamerId, overlayToken) =>
      streamerId && overlayToken
        ? `/overlay/queue/${streamerId}?token=${encodeURIComponent(overlayToken)}`
        : '',
  },
  {
    id: 'hype',
    title: 'Hype Meter',
    dimensions: '1920×1080',
    description: 'Real-time chat & match momentum bar.',
    Icon: Flame,
    buildPath: (_copsId, streamerId, overlayToken) =>
      streamerId && overlayToken
        ? `/overlay/hype/${streamerId}?token=${encodeURIComponent(overlayToken)}`
        : '',
  },
];

export function StudioOverlaysTab() {
  const { selectedPlayerId, streamerProfile, onNotify } =
    useOutletContext<StudioOutletContext>();
  const { getIdToken } = useAuth();

  const [selectedId, setSelectedId] = useState<OverlayId | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [testingAlert, setTestingAlert] = useState(false);
  const [statsConfig, setStatsConfig] = useState<StatsOverlayConfig>(DEFAULT_STATS_OVERLAY_CONFIG);
  const [savingConfig, setSavingConfig] = useState(false);
  const [alertsConfig, setAlertsConfig] = useState<AlertsOverlayConfig>(DEFAULT_ALERTS_OVERLAY_CONFIG);
  const [savingAlertsConfig, setSavingAlertsConfig] = useState(false);
  const [previewAlertType, setPreviewAlertType] = useState<TestAlertType>('match_recap');
  const [queueConfig, setQueueConfig] = useState<QueueOverlayConfig>(DEFAULT_QUEUE_OVERLAY_CONFIG);
  const [savingQueueConfig, setSavingQueueConfig] = useState(false);
  const [hypeConfig, setHypeConfig] = useState<HypeOverlayConfig>(DEFAULT_HYPE_OVERLAY_CONFIG);
  const [savingHypeConfig, setSavingHypeConfig] = useState(false);
  const [hypePreviewPercent, setHypePreviewPercent] = useState<number>(65);
  const [adjustingHype, setAdjustingHype] = useState(false);

  const copsId = typeof selectedPlayerId === 'number' ? selectedPlayerId : (streamerProfile?.copsUserId ?? 1);
  const streamerId = streamerProfile?.id ?? null;
  const overlayToken = streamerProfile?.overlayToken ?? '';

  useEffect(() => {
    if (selectedId !== 'alerts' || !streamerId || !overlayToken) return;
    let active = true;
    fetchOverlayAlerts(streamerId, overlayToken, 0)
      .then((res) => {
        if (active && res.config) {
          setAlertsConfig({
            ...DEFAULT_ALERTS_OVERLAY_CONFIG,
            ...res.config,
            enabledEvents: {
              ...DEFAULT_ALERTS_OVERLAY_CONFIG.enabledEvents,
              ...(res.config.enabledEvents ?? {}),
            },
          });
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [selectedId, streamerId, overlayToken]);

  useEffect(() => {
    if (selectedId !== 'hype' || !streamerId || !overlayToken) return;
    let active = true;
    fetchHypeOverlay(streamerId, overlayToken)
      .then((res) => {
        if (!active) return;
        if (res.config) {
          setHypeConfig({ ...DEFAULT_HYPE_OVERLAY_CONFIG, ...res.config });
        }
        if (typeof res.percent === 'number') {
          setHypePreviewPercent(res.percent);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [selectedId, streamerId, overlayToken]);

  const handleSaveHypeConfig = async () => {
    setSavingHypeConfig(true);
    try {
      const token = await getIdToken();
      if (!token) {
        onNotify('Please sign in to save hype overlay settings.');
        return;
      }
      const res = await saveHypeOverlayConfigApi(token, hypeConfig);
      setHypeConfig(res.config);
      onNotify('Hype overlay config saved & synced live to OBS.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to save hype overlay config.');
    } finally {
      setSavingHypeConfig(false);
    }
  };

  const handleAdjustHype = async (payload: { delta?: number; setPercent?: number }) => {
    setAdjustingHype(true);
    try {
      const token = await getIdToken();
      if (!token) {
        onNotify('Please sign in to adjust live hype.');
        return;
      }
      const res = await adjustHypeMeterApi(token, payload);
      setHypePreviewPercent(res.percent);
      onNotify(`Live Hype updated to ${res.percent}%.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to adjust hype.');
    } finally {
      setAdjustingHype(false);
    }
  };

  useEffect(() => {
    if (selectedId !== 'queue' || !streamerId || !overlayToken) return;
    let active = true;
    fetchQueueOverlay(streamerId, overlayToken)
      .then((res) => {
        if (active && res.config) {
          setQueueConfig({ ...DEFAULT_QUEUE_OVERLAY_CONFIG, ...res.config });
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [selectedId, streamerId, overlayToken]);

  const handleSaveQueueConfig = async () => {
    setSavingQueueConfig(true);
    try {
      const token = await getIdToken();
      if (!token) {
        onNotify('Please sign in to save queue overlay settings.');
        return;
      }
      const res = await saveQueueOverlayConfigApi(token, queueConfig);
      setQueueConfig(res.config);
      onNotify('Queue overlay config saved & synced live to OBS.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to save queue overlay config.');
    } finally {
      setSavingQueueConfig(false);
    }
  };

  const handleSaveAlertsConfig = async () => {
    setSavingAlertsConfig(true);
    try {
      const token = await getIdToken();
      if (!token) {
        onNotify('Please sign in to save alerts overlay settings.');
        return;
      }
      const res = await saveAlertsOverlayConfigApi(token, alertsConfig);
      setAlertsConfig(res.config);
      onNotify('Alerts overlay config saved & synced live to OBS.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to save alerts overlay config.');
    } finally {
      setSavingAlertsConfig(false);
    }
  };

  const handleObsTestAlert = async (type: TestAlertType) => {
    setPreviewAlertType(type);
    setTestingAlert(true);
    try {
      const token = await getIdToken();
      if (!token) {
        onNotify('Please sign in to send OBS test alerts.');
        return;
      }
      await sendAlertsTestTriggerApi(token, type);
      onNotify(`Sent ${type.replace('_', ' ')} test alert to live OBS.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to send test alert.');
    } finally {
      setTestingAlert(false);
    }
  };

  useEffect(() => {
    if (selectedId !== 'stats' || !copsId) return;
    let active = true;
    fetchStreamOverlay(copsId)
      .then((res) => {
        if (active && res.config) {
          setStatsConfig({ ...DEFAULT_STATS_OVERLAY_CONFIG, ...res.config });
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [selectedId, copsId]);

  const handleSaveStatsConfig = async () => {
    setSavingConfig(true);
    try {
      const token = await getIdToken();
      if (!token) {
        onNotify('Please sign in to save overlay settings.');
        return;
      }
      const res = await saveStreamerOverlayConfigApi(token, statsConfig);
      setStatsConfig(res.config);
      onNotify('Overlay config saved & synced live to OBS.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to save overlay config.');
    } finally {
      setSavingConfig(false);
    }
  };

  const triggerRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const closeButtonRef = useRef<HTMLButtonElement>(null);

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
    if (id !== 'alerts') return;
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
  };

  const isLive = Boolean(
    streamerProfile?.liveState?.isLive || streamerProfile?.queue?.status === 'open'
  );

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
              4 transparent browser sources ready for OBS Studio.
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
            {(() => {
              const overlayPath = selectedOverlay.buildPath(
                copsId,
                streamerId,
                overlayToken
              );
              return (
                <div className="space-y-2" data-clarity-mask="true">
                  <SpecRow
                    label="OBS Browser Source URL"
                    value={
                      <span data-clarity-mask="true" className="font-mono text-[11px]">
                        {overlayPath || 'Complete Streamer Profile to generate URL'}
                      </span>
                    }
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={!overlayPath}
                      onClick={() => handleCopyUrl(overlayPath)}
                      className="inline-flex items-center gap-1.5 rounded-full bg-accent-btn px-4 py-2 text-[12px] font-medium text-accent-btn-fg transition-opacity hover:opacity-90 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
                    >
                      {copiedUrl ? (
                        <Check className="size-3.5" strokeWidth={1.75} />
                      ) : (
                        <Copy className="size-3.5" strokeWidth={1.75} />
                      )}
                      {copiedUrl ? 'Copied URL' : 'Copy OBS URL'}
                    </button>

                    {selectedOverlay.id === 'alerts' && (
                      <button
                        type="button"
                        disabled={testingAlert}
                        onClick={() => handleTestTrigger(selectedOverlay.id)}
                        className="inline-flex items-center gap-1.5 rounded-full bg-inset px-4 py-2 text-[12px] font-medium text-ink transition-colors hover:bg-inset/80 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
                      >
                        <Send className="size-3.5" strokeWidth={1.75} />
                        {testingAlert ? 'Sending...' : 'Test Trigger'}
                      </button>
                    )}

                    {overlayPath ? (
                      <a
                        href={overlayPath}
                        data-clarity-mask="true"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-full bg-inset px-3.5 py-2 text-[12px] font-medium text-ink-2 hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
                      >
                        Open
                        <ExternalLink className="size-3.5" strokeWidth={1.75} />
                      </a>
                    ) : (
                      <Link
                        to="/studio/profile"
                        className="inline-flex items-center gap-1.5 rounded-full bg-inset px-3.5 py-2 text-[12px] font-medium text-accent-text hover:opacity-90 focus-visible:outline-2 focus-visible:outline-accent"
                      >
                        Set Up Profile →
                      </Link>
                    )}
                  </div>
                </div>
              );
            })()}

            {/* Live Preview & FleetX Customizer */}
            {selectedOverlay.id === 'stats' && (
              <div className="space-y-4">
                <PebbleCard className="space-y-2.5 bg-inset">
                  <div className="flex items-center justify-between">
                    <p className="text-[11px] font-medium text-ink-2">
                      Live Interactive Preview
                    </p>
                    <span className="font-mono text-[10px] text-ink-3">
                      {statsConfig.layout.toUpperCase()} · {statsConfig.scope.toUpperCase()}
                    </span>
                  </div>
                  <div
                    data-clarity-mask="true"
                    className="flex min-h-[120px] items-center justify-start overflow-x-auto rounded-lg border border-white/10 p-4"
                    style={{
                      backgroundColor: '#0b0e14',
                      backgroundImage:
                        'radial-gradient(rgba(255,255,255,0.06) 1px, transparent 1px)',
                      backgroundSize: '14px 14px',
                    }}
                  >
                    <ObsOverlayView
                      copsUserId={copsId}
                      configOverride={statsConfig}
                      isPreview
                    />
                  </div>
                </PebbleCard>

                <PebbleCard className="space-y-4 bg-inset">
                  <div className="grid gap-3 sm:grid-cols-2">
                    {/* Stats Scope */}
                    <div className="space-y-1.5">
                      <span className="block text-[11px] font-medium text-ink-2">
                        Stats Scope
                      </span>
                      <div className="grid grid-cols-2 gap-1 rounded-lg bg-surface p-1">
                        {(['stream', 'overall'] as OverlayScope[]).map((s) => (
                          <button
                            key={s}
                            type="button"
                            onClick={() => setStatsConfig((c) => ({ ...c, scope: s }))}
                            className={`rounded-md px-2.5 py-1.5 text-[11px] font-medium transition-colors cursor-pointer ${
                              statsConfig.scope === s
                                ? 'bg-accent-btn text-accent-btn-fg'
                                : 'text-ink-2 hover:text-ink'
                            }`}
                          >
                            {s === 'stream' ? 'This Stream' : 'Overall'}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Layout */}
                    <div className="space-y-1.5">
                      <span className="block text-[11px] font-medium text-ink-2">
                        Layout Preset
                      </span>
                      <div className="grid grid-cols-3 gap-1 rounded-lg bg-surface p-1">
                        {(
                          [
                            ['pill', 'Pill'],
                            ['card', 'Card'],
                            ['bar', 'Bar'],
                          ] as Array<[OverlayLayout, string]>
                        ).map(([val, label]) => (
                          <button
                            key={val}
                            type="button"
                            onClick={() => setStatsConfig((c) => ({ ...c, layout: val }))}
                            className={`rounded-md px-2 py-1.5 text-[11px] font-medium transition-colors cursor-pointer ${
                              statsConfig.layout === val
                                ? 'bg-accent-btn text-accent-btn-fg'
                                : 'text-ink-2 hover:text-ink'
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Form Style & Count */}
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <span className="block text-[11px] font-medium text-ink-2">
                        Form Strip
                      </span>
                      <div className="grid grid-cols-3 gap-1 rounded-lg bg-surface p-1">
                        {(
                          [
                            ['letters', 'W/L'],
                            ['dots', 'Dots'],
                            ['off', 'Off'],
                          ] as Array<[OverlayFormStyle, string]>
                        ).map(([val, label]) => (
                          <button
                            key={val}
                            type="button"
                            onClick={() => setStatsConfig((c) => ({ ...c, form: val }))}
                            className={`rounded-md px-2 py-1.5 text-[11px] font-medium transition-colors cursor-pointer ${
                              statsConfig.form === val
                                ? 'bg-accent-btn text-accent-btn-fg'
                                : 'text-ink-2 hover:text-ink'
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <span className="block text-[11px] font-medium text-ink-2">
                        Form Matches
                      </span>
                      <div className="grid grid-cols-2 gap-1 rounded-lg bg-surface p-1">
                        {([5, 10] as const).map((cnt) => (
                          <button
                            key={cnt}
                            type="button"
                            onClick={() => setStatsConfig((c) => ({ ...c, formCount: cnt }))}
                            className={`rounded-md px-2.5 py-1.5 font-mono text-[11px] font-medium transition-colors cursor-pointer ${
                              statsConfig.formCount === cnt
                                ? 'bg-accent-btn text-accent-btn-fg'
                                : 'text-ink-2 hover:text-ink'
                            }`}
                          >
                            Last {cnt}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Custom Label */}
                  <div className="space-y-1.5">
                    <label
                      htmlFor="stats-overlay-label"
                      className="block text-[11px] font-medium text-ink-2"
                    >
                      Custom Label (optional, max 28 chars)
                    </label>
                    <input
                      id="stats-overlay-label"
                      type="text"
                      maxLength={28}
                      value={statsConfig.label}
                      onChange={(e) =>
                        setStatsConfig((c) => ({ ...c, label: e.target.value.slice(0, 28) }))
                      }
                      placeholder="ROAD TO ELITE OPS"
                      className="w-full rounded-lg border border-white/10 bg-surface px-3 py-1.5 font-mono text-xs text-ink placeholder:text-ink-3 focus:border-accent focus:outline-none"
                    />
                  </div>

                  {/* Toggles */}
                  <div className="flex flex-wrap gap-3">
                    {(
                      [
                        ['kd', 'Show K/D & Win %'],
                        ['delta', 'Show MMR Delta'],
                        ['streak', 'Show Win Streak'],
                      ] as const
                    ).map(([key, text]) => (
                      <label
                        key={key}
                        className="inline-flex items-center gap-2 text-xs text-ink cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={statsConfig[key]}
                          onChange={(e) =>
                            setStatsConfig((c) => ({ ...c, [key]: e.target.checked }))
                          }
                          className="rounded border-white/20 bg-surface text-accent focus:ring-accent"
                        />
                        {text}
                      </label>
                    ))}
                  </div>

                  {/* Opacity, Scale, Accent */}
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="space-y-1 text-[11px] font-medium text-ink-2">
                      <div className="flex justify-between">
                        <span>Background Opacity</span>
                        <span className="font-mono text-ink">{statsConfig.opacity}%</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={statsConfig.opacity}
                        onChange={(e) =>
                          setStatsConfig((c) => ({ ...c, opacity: Number(e.target.value) }))
                        }
                        className="w-full accent-accent"
                      />
                    </label>

                    <label className="space-y-1 text-[11px] font-medium text-ink-2">
                      <div className="flex justify-between">
                        <span>Scale</span>
                        <span className="font-mono text-ink">{statsConfig.scale}%</span>
                      </div>
                      <input
                        type="range"
                        min={75}
                        max={150}
                        value={statsConfig.scale}
                        onChange={(e) =>
                          setStatsConfig((c) => ({ ...c, scale: Number(e.target.value) }))
                        }
                        className="w-full accent-accent"
                      />
                    </label>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-medium text-ink-2">Accent:</span>
                      {['#ff5733', '#22c55e', '#38bdf8', '#eab308', '#f4f4f5'].map((hex) => (
                        <button
                          key={hex}
                          type="button"
                          aria-label={`Accent ${hex}`}
                          onClick={() => setStatsConfig((c) => ({ ...c, accent: hex }))}
                          className={`size-5 rounded-full transition-transform cursor-pointer ${
                            statsConfig.accent.toLowerCase() === hex
                              ? 'scale-110 ring-2 ring-white ring-offset-2 ring-offset-surface'
                              : 'opacity-80 hover:opacity-100'
                          }`}
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                    </div>

                    <button
                      type="button"
                      disabled={savingConfig}
                      onClick={handleSaveStatsConfig}
                      className="inline-flex items-center gap-1.5 rounded-full bg-accent-btn px-4 py-2 text-[12px] font-medium text-accent-btn-fg transition-opacity hover:opacity-90 disabled:opacity-50 cursor-pointer"
                    >
                      {savingConfig ? 'Saving…' : 'Save & Sync Live'}
                    </button>
                  </div>
                </PebbleCard>
              </div>
            )}

            {/* Live Preview & FleetX Customizer for Alerts & Recap */}
            {selectedOverlay.id === 'alerts' && (() => {
              const sampleAlerts: Record<TestAlertType, OverlayAlertEventItem> = {
                match_recap: {
                  id: 9001,
                  eventType: 'post_match_recap',
                  title: 'VICTORY 13–9',
                  message: 'Bureau · 24/11/4 (+19 MMR)',
                  payload: { won: true, score: '13–9', mapName: 'Bureau', kills: 24, deaths: 11, assists: 4, mmrDelta: 19 },
                  createdAt: new Date().toISOString(),
                },
                rank_up: {
                  id: 9002,
                  eventType: 'rank_up',
                  title: 'RANK UP → ELITE OPS',
                  message: '2,140 MMR (+24)',
                  payload: { newRankLabel: 'ELITE OPS', newMmr: 2140, mmrDelta: 24 },
                  createdAt: new Date().toISOString(),
                },
                rank_down: {
                  id: 9003,
                  eventType: 'rank_down',
                  title: 'DEMOTED → MASTER IV',
                  message: '1,980 MMR (-18)',
                  payload: { newRankLabel: 'MASTER IV', newMmr: 1980, mmrDelta: -18 },
                  createdAt: new Date().toISOString(),
                },
                win_streak: {
                  id: 9004,
                  eventType: 'win_streak',
                  title: '5 WIN STREAK',
                  message: 'UNSTOPPABLE',
                  payload: { streak: 5 },
                  createdAt: new Date().toISOString(),
                },
                peak_mmr: {
                  id: 9005,
                  eventType: 'new_peak_mmr',
                  title: 'NEW SEASON PEAK',
                  message: '2,164 MMR',
                  payload: { peakMmr: 2164 },
                  createdAt: new Date().toISOString(),
                },
                viewer_picked: {
                  id: 9006,
                  eventType: 'viewer_picked',
                  title: '@ViewerIGN PICKED FOR NEXT MATCH',
                  message: 'Check Discord/Queue for lobby invite',
                  payload: { viewerIgn: 'ViewerIGN' },
                  createdAt: new Date().toISOString(),
                },
              };

              return (
                <div className="space-y-4">
                  <PebbleCard className="space-y-2.5 bg-inset">
                    <div className="flex items-center justify-between">
                      <p className="text-[11px] font-medium text-ink-2">
                        Live Interactive Preview
                      </p>
                      <span className="font-mono text-[10px] text-ink-3">
                        {alertsConfig.position.toUpperCase()} · {alertsConfig.animation.toUpperCase()} · {alertsConfig.durationSec}S
                      </span>
                    </div>
                    <div
                      data-clarity-mask="true"
                      className="flex min-h-[110px] items-center justify-center overflow-hidden rounded-lg border border-white/10 p-3"
                      style={{
                        backgroundColor: '#0b0e14',
                        backgroundImage:
                          'radial-gradient(rgba(255,255,255,0.06) 1px, transparent 1px)',
                        backgroundSize: '14px 14px',
                      }}
                    >
                      <AlertsOverlayView
                        streamerId={streamerId ?? 1}
                        token={overlayToken}
                        configOverride={alertsConfig}
                        previewAlert={sampleAlerts[previewAlertType]}
                        isPreview
                      />
                    </div>
                  </PebbleCard>

                  <PebbleCard className="space-y-4 bg-inset">
                    {/* Position & Animation */}
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="space-y-1.5">
                        <span className="block text-[11px] font-medium text-ink-2">Position</span>
                        <div className="grid grid-cols-3 gap-1 rounded-lg bg-surface p-1">
                          {(
                            [
                              ['top-center', 'Top Center'],
                              ['top-right', 'Top Right'],
                              ['bottom-center', 'Bottom'],
                            ] as Array<[AlertsPosition, string]>
                          ).map(([val, label]) => (
                            <button
                              key={val}
                              type="button"
                              onClick={() => setAlertsConfig((c) => ({ ...c, position: val }))}
                              className={`rounded-md px-2 py-1.5 text-[11px] font-medium transition-colors cursor-pointer ${
                                alertsConfig.position === val
                                  ? 'bg-accent-btn text-accent-btn-fg'
                                  : 'text-ink-2 hover:text-ink'
                              }`}
                            >
                              {label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <span className="block text-[11px] font-medium text-ink-2">Style / Animation</span>
                        <div className="grid grid-cols-3 gap-1 rounded-lg bg-surface p-1">
                          {(
                            [
                              ['drop', 'Drop'],
                              ['expand', 'Expand'],
                              ['pop', 'Pop'],
                            ] as Array<[AlertsAnimation, string]>
                          ).map(([val, label]) => (
                            <button
                              key={val}
                              type="button"
                              onClick={() => setAlertsConfig((c) => ({ ...c, animation: val }))}
                              className={`rounded-md px-2 py-1.5 text-[11px] font-medium transition-colors cursor-pointer ${
                                alertsConfig.animation === val
                                  ? 'bg-accent-btn text-accent-btn-fg'
                                  : 'text-ink-2 hover:text-ink'
                              }`}
                            >
                              {label}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    {/* Duration & Sound */}
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="space-y-1.5">
                        <span className="block text-[11px] font-medium text-ink-2">Duration</span>
                        <div className="grid grid-cols-3 gap-1 rounded-lg bg-surface p-1">
                          {([4, 6, 8] as AlertsDurationSec[]).map((sec) => (
                            <button
                              key={sec}
                              type="button"
                              onClick={() => setAlertsConfig((c) => ({ ...c, durationSec: sec }))}
                              className={`rounded-md px-2 py-1.5 font-mono text-[11px] font-medium transition-colors cursor-pointer ${
                                alertsConfig.durationSec === sec
                                  ? 'bg-accent-btn text-accent-btn-fg'
                                  : 'text-ink-2 hover:text-ink'
                              }`}
                            >
                              {sec}s
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="flex items-end pb-1">
                        <label className="inline-flex items-center gap-2 text-xs text-ink cursor-pointer">
                          <input
                            type="checkbox"
                            checked={alertsConfig.sound}
                            onChange={(e) =>
                              setAlertsConfig((c) => ({ ...c, sound: e.target.checked }))
                            }
                            className="rounded border-white/20 bg-surface text-accent focus:ring-accent"
                          />
                          Sound Chime (Web Audio)
                        </label>
                      </div>
                    </div>

                    {/* Per-Event Toggles */}
                    <div className="space-y-1.5">
                      <span className="block text-[11px] font-medium text-ink-2">
                        Enabled Alert Events
                      </span>
                      <div className="flex flex-wrap gap-3">
                        {(
                          [
                            ['match_recap', 'Match Recap'],
                            ['rank_up', 'Rank Up'],
                            ['rank_down', 'Rank Down'],
                            ['win_streak', 'Win Streak'],
                            ['peak_mmr', 'Peak MMR'],
                            ['viewer_picked', 'Viewer Picked'],
                          ] as const
                        ).map(([key, label]) => (
                          <label
                            key={key}
                            className="inline-flex items-center gap-1.5 text-xs text-ink cursor-pointer"
                          >
                            <input
                              type="checkbox"
                              checked={alertsConfig.enabledEvents[key]}
                              onChange={(e) =>
                                setAlertsConfig((c) => ({
                                  ...c,
                                  enabledEvents: {
                                    ...c.enabledEvents,
                                    [key]: e.target.checked,
                                  },
                                }))
                              }
                              className="rounded border-white/20 bg-surface text-accent focus:ring-accent"
                            />
                            {label}
                          </label>
                        ))}
                      </div>
                    </div>

                    {/* Opacity & Scale */}
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="space-y-1 text-[11px] font-medium text-ink-2">
                        <div className="flex justify-between">
                          <span>Background Opacity</span>
                          <span className="font-mono text-ink">{alertsConfig.opacity}%</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={alertsConfig.opacity}
                          onChange={(e) =>
                            setAlertsConfig((c) => ({ ...c, opacity: Number(e.target.value) }))
                          }
                          className="w-full accent-accent"
                        />
                      </label>

                      <label className="space-y-1 text-[11px] font-medium text-ink-2">
                        <div className="flex justify-between">
                          <span>Scale</span>
                          <span className="font-mono text-ink">{alertsConfig.scale}%</span>
                        </div>
                        <input
                          type="range"
                          min={75}
                          max={150}
                          value={alertsConfig.scale}
                          onChange={(e) =>
                            setAlertsConfig((c) => ({ ...c, scale: Number(e.target.value) }))
                          }
                          className="w-full accent-accent"
                        />
                      </label>
                    </div>

                    {/* Test in OBS & Save */}
                    <div className="space-y-2 border-t border-white/10 pt-3">
                      <span className="block text-[11px] font-medium text-ink-2">
                        Test in OBS (fires live in your Browser Source)
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {(
                          [
                            ['match_recap', 'Test Match Recap'],
                            ['rank_up', 'Test Rank Up'],
                            ['win_streak', 'Test Win Streak'],
                            ['viewer_picked', 'Test Viewer Picked'],
                          ] as Array<[TestAlertType, string]>
                        ).map(([type, label]) => (
                          <button
                            key={type}
                            type="button"
                            disabled={testingAlert}
                            onClick={() => handleObsTestAlert(type)}
                            className="inline-flex items-center gap-1 rounded-full bg-surface px-3 py-1.5 text-[11px] font-medium text-ink hover:bg-surface/80 disabled:opacity-50 cursor-pointer"
                          >
                            <Send className="size-3" strokeWidth={1.75} />
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] font-medium text-ink-2">Accent:</span>
                        {['#ff5733', '#22c55e', '#38bdf8', '#eab308', '#f4f4f5'].map((hex) => (
                          <button
                            key={hex}
                            type="button"
                            aria-label={`Alerts Accent ${hex}`}
                            onClick={() => setAlertsConfig((c) => ({ ...c, accent: hex }))}
                            className={`size-5 rounded-full transition-transform cursor-pointer ${
                              alertsConfig.accent.toLowerCase() === hex
                                ? 'scale-110 ring-2 ring-white ring-offset-2 ring-offset-surface'
                                : 'opacity-80 hover:opacity-100'
                            }`}
                            style={{ backgroundColor: hex }}
                          />
                        ))}
                      </div>

                      <button
                        type="button"
                        disabled={savingAlertsConfig}
                        onClick={handleSaveAlertsConfig}
                        className="inline-flex items-center gap-1.5 rounded-full bg-accent-btn px-4 py-2 text-[12px] font-medium text-accent-btn-fg transition-opacity hover:opacity-90 disabled:opacity-50 cursor-pointer"
                      >
                        {savingAlertsConfig ? 'Saving…' : 'Save & Sync Live'}
                      </button>
                    </div>
                  </PebbleCard>
                </div>
              );
            })()}

            {/* Live Preview & FleetX Customizer for Viewer Queue */}
            {selectedOverlay.id === 'queue' && (
              <div className="space-y-4">
                <PebbleCard className="space-y-2.5 bg-inset">
                  <div className="flex items-center justify-between">
                    <p className="text-[11px] font-medium text-ink-2">
                      Live Interactive Preview
                    </p>
                    <span className="font-mono text-[10px] text-ink-3">
                      {queueConfig.layout.toUpperCase()} · MAX {queueConfig.maxVisible}
                    </span>
                  </div>
                  <div
                    data-clarity-mask="true"
                    className="flex min-h-[120px] items-center justify-start overflow-x-auto rounded-lg border border-white/10 p-4"
                    style={{
                      backgroundColor: '#0b0e14',
                      backgroundImage:
                        'radial-gradient(rgba(255,255,255,0.06) 1px, transparent 1px)',
                      backgroundSize: '14px 14px',
                    }}
                  >
                    <QueueOverlayView
                      streamerId={streamerId ?? 1}
                      overlayToken={overlayToken}
                      configOverride={queueConfig}
                      isPreview
                    />
                  </div>
                </PebbleCard>

                <PebbleCard className="space-y-4 bg-inset">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <span className="block text-[11px] font-medium text-ink-2">Layout</span>
                      <div className="grid grid-cols-3 gap-1 rounded-lg bg-surface p-1">
                        {(
                          [
                            ['card', 'Card'],
                            ['pill', 'Pill'],
                            ['minimal', 'Squad'],
                          ] as Array<[QueueOverlayLayout, string]>
                        ).map(([val, label]) => (
                          <button
                            key={val}
                            type="button"
                            onClick={() => setQueueConfig((c) => ({ ...c, layout: val }))}
                            className={`rounded-md px-2 py-1.5 text-[11px] font-medium transition-colors cursor-pointer ${
                              queueConfig.layout === val
                                ? 'bg-accent-btn text-accent-btn-fg'
                                : 'text-ink-2 hover:text-ink'
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <span className="block text-[11px] font-medium text-ink-2">Max Visible</span>
                      <div className="grid grid-cols-3 gap-1 rounded-lg bg-surface p-1">
                        {([3, 5, 8] as const).map((cnt) => (
                          <button
                            key={cnt}
                            type="button"
                            onClick={() => setQueueConfig((c) => ({ ...c, maxVisible: cnt }))}
                            className={`rounded-md px-2 py-1.5 font-mono text-[11px] font-medium transition-colors cursor-pointer ${
                              queueConfig.maxVisible === cnt
                                ? 'bg-accent-btn text-accent-btn-fg'
                                : 'text-ink-2 hover:text-ink'
                            }`}
                          >
                            {cnt}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <label
                        htmlFor="queue-overlay-label"
                        className="block text-[11px] font-medium text-ink-2"
                      >
                        Custom Label (max 28 chars)
                      </label>
                      <input
                        id="queue-overlay-label"
                        type="text"
                        maxLength={28}
                        value={queueConfig.label}
                        onChange={(e) =>
                          setQueueConfig((c) => ({ ...c, label: e.target.value.slice(0, 28) }))
                        }
                        placeholder="VIEWER GAMES"
                        className="w-full rounded-lg border border-white/10 bg-surface px-3 py-1.5 font-mono text-xs text-ink placeholder:text-ink-3 focus:border-accent focus:outline-none"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <span className="block text-[11px] font-medium text-ink-2">Join Hint</span>
                      <div className="grid grid-cols-2 gap-1 rounded-lg bg-surface p-1">
                        {(
                          [
                            ['url', 'Live URL'],
                            ['command', '!join'],
                          ] as Array<[QueueJoinHintMode, string]>
                        ).map(([val, label]) => (
                          <button
                            key={val}
                            type="button"
                            onClick={() => setQueueConfig((c) => ({ ...c, joinHintMode: val }))}
                            className={`rounded-md px-2 py-1.5 text-[11px] font-medium transition-colors cursor-pointer ${
                              queueConfig.joinHintMode === val
                                ? 'bg-accent-btn text-accent-btn-fg'
                                : 'text-ink-2 hover:text-ink'
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-3">
                    {(
                      [
                        ['autoHideWhenClosed', 'Auto-hide when closed'],
                        ['showPicked', 'Show Picked Squad'],
                        ['showJoinHint', 'Show Join Hint'],
                      ] as const
                    ).map(([key, text]) => (
                      <label
                        key={key}
                        className="inline-flex items-center gap-2 text-xs text-ink cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={queueConfig[key]}
                          onChange={(e) =>
                            setQueueConfig((c) => ({ ...c, [key]: e.target.checked }))
                          }
                          className="rounded border-white/20 bg-surface text-accent focus:ring-accent"
                        />
                        {text}
                      </label>
                    ))}
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="space-y-1 text-[11px] font-medium text-ink-2">
                      <div className="flex justify-between">
                        <span>Background Opacity</span>
                        <span className="font-mono text-ink">{queueConfig.opacity}%</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={queueConfig.opacity}
                        onChange={(e) =>
                          setQueueConfig((c) => ({ ...c, opacity: Number(e.target.value) }))
                        }
                        className="w-full accent-accent"
                      />
                    </label>

                    <label className="space-y-1 text-[11px] font-medium text-ink-2">
                      <div className="flex justify-between">
                        <span>Scale</span>
                        <span className="font-mono text-ink">{queueConfig.scale}%</span>
                      </div>
                      <input
                        type="range"
                        min={75}
                        max={150}
                        value={queueConfig.scale}
                        onChange={(e) =>
                          setQueueConfig((c) => ({ ...c, scale: Number(e.target.value) }))
                        }
                        className="w-full accent-accent"
                      />
                    </label>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-medium text-ink-2">Accent:</span>
                      {['#ff5733', '#22c55e', '#38bdf8', '#eab308', '#f4f4f5'].map((hex) => (
                        <button
                          key={hex}
                          type="button"
                          aria-label={`Queue Accent ${hex}`}
                          onClick={() => setQueueConfig((c) => ({ ...c, accent: hex }))}
                          className={`size-5 rounded-full transition-transform cursor-pointer ${
                            queueConfig.accent.toLowerCase() === hex
                              ? 'scale-110 ring-2 ring-white ring-offset-2 ring-offset-surface'
                              : 'opacity-80 hover:opacity-100'
                          }`}
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                    </div>

                    <button
                      type="button"
                      disabled={savingQueueConfig}
                      onClick={handleSaveQueueConfig}
                      className="inline-flex items-center gap-1.5 rounded-full bg-accent-btn px-4 py-2 text-[12px] font-medium text-accent-btn-fg transition-opacity hover:opacity-90 disabled:opacity-50 cursor-pointer"
                    >
                      {savingQueueConfig ? 'Saving…' : 'Save & Sync Live'}
                    </button>
                  </div>
                </PebbleCard>
              </div>
            )}

            {/* Live Preview & FleetX Customizer for Hype Meter */}
            {selectedOverlay.id === 'hype' && (
              <div className="space-y-4">
                <PebbleCard className="space-y-2.5 bg-inset">
                  <div className="flex items-center justify-between">
                    <p className="text-[11px] font-medium text-ink-2">
                      Live Interactive Preview
                    </p>
                    <button
                      type="button"
                      onClick={() => setHypePreviewPercent((p) => (p >= 100 ? 65 : 100))}
                      className="font-mono text-[10px] font-semibold text-accent-text hover:underline cursor-pointer"
                    >
                      {hypePreviewPercent >= 100 ? 'Preview 65%' : 'Preview 100% Overdrive'}
                    </button>
                  </div>
                  <div
                    data-clarity-mask="true"
                    className="flex min-h-[120px] items-center justify-start overflow-x-auto rounded-lg border border-white/10 p-4"
                    style={{
                      backgroundColor: '#0b0e14',
                      backgroundImage:
                        'radial-gradient(rgba(255,255,255,0.06) 1px, transparent 1px)',
                      backgroundSize: '14px 14px',
                    }}
                  >
                    <HypeOverlayView
                      streamerId={streamerId ?? 1}
                      token={overlayToken}
                      configOverride={hypeConfig}
                      previewPercent={hypePreviewPercent}
                      isPreview
                    />
                  </div>
                </PebbleCard>

                <PebbleCard className="space-y-4 bg-inset">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <span className="block text-[11px] font-medium text-ink-2">Layout</span>
                      <div className="grid grid-cols-3 gap-1 rounded-lg bg-surface p-1">
                        {(
                          [
                            ['bar', 'Bar'],
                            ['pill', 'Pill'],
                            ['vertical', 'Vertical'],
                          ] as Array<[HypeOverlayLayout, string]>
                        ).map(([val, label]) => (
                          <button
                            key={val}
                            type="button"
                            onClick={() => setHypeConfig((c) => ({ ...c, layout: val }))}
                            className={`rounded-md px-2 py-1.5 text-[11px] font-medium transition-colors cursor-pointer ${
                              hypeConfig.layout === val
                                ? 'bg-accent-btn text-accent-btn-fg'
                                : 'text-ink-2 hover:text-ink'
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <span className="block text-[11px] font-medium text-ink-2">Decay Rate</span>
                      <div className="grid grid-cols-3 gap-1 rounded-lg bg-surface p-1">
                        {(
                          [
                            [0, 'Off (Goal)'],
                            [2, 'Slow 2%/m'],
                            [5, 'Fast 5%/m'],
                          ] as Array<[HypeDecayPerMin, string]>
                        ).map(([val, label]) => (
                          <button
                            key={val}
                            type="button"
                            onClick={() => setHypeConfig((c) => ({ ...c, decayPerMin: val }))}
                            className={`rounded-md px-1.5 py-1.5 text-[10px] font-medium transition-colors cursor-pointer ${
                              hypeConfig.decayPerMin === val
                                ? 'bg-accent-btn text-accent-btn-fg'
                                : 'text-ink-2 hover:text-ink'
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <label htmlFor="hype-label" className="block text-[11px] font-medium text-ink-2">
                        Label (max 24 chars)
                      </label>
                      <input
                        id="hype-label"
                        type="text"
                        maxLength={24}
                        value={hypeConfig.label}
                        onChange={(e) =>
                          setHypeConfig((c) => ({ ...c, label: e.target.value.slice(0, 24) }))
                        }
                        placeholder="STREAM HYPE"
                        className="w-full rounded-lg border border-white/10 bg-surface px-3 py-1.5 font-mono text-xs text-ink placeholder:text-ink-3 focus:border-accent focus:outline-none"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label htmlFor="hype-goal-label" className="block text-[11px] font-medium text-ink-2">
                        Goal Label (max 36 chars)
                      </label>
                      <input
                        id="hype-goal-label"
                        type="text"
                        maxLength={36}
                        value={hypeConfig.goalLabel}
                        onChange={(e) =>
                          setHypeConfig((c) => ({ ...c, goalLabel: e.target.value.slice(0, 36) }))
                        }
                        placeholder="CUSTOM ROOM AT 100%"
                        className="w-full rounded-lg border border-white/10 bg-surface px-3 py-1.5 font-mono text-xs text-ink placeholder:text-ink-3 focus:border-accent focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-3">
                    {(
                      [
                        ['autoMomentum', 'Auto-Momentum (Wins +25%, Queue +10%)'],
                        ['autoHideWhenIdle', 'Auto-Hide at 0%'],
                      ] as const
                    ).map(([key, text]) => (
                      <label
                        key={key}
                        className="inline-flex items-center gap-2 text-xs text-ink cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={hypeConfig[key]}
                          onChange={(e) =>
                            setHypeConfig((c) => ({ ...c, [key]: e.target.checked }))
                          }
                          className="rounded border-white/20 bg-surface text-accent focus:ring-accent"
                        />
                        {text}
                      </label>
                    ))}
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="space-y-1 text-[11px] font-medium text-ink-2">
                      <div className="flex justify-between">
                        <span>Background Opacity</span>
                        <span className="font-mono text-ink">{hypeConfig.opacity}%</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={hypeConfig.opacity}
                        onChange={(e) =>
                          setHypeConfig((c) => ({ ...c, opacity: Number(e.target.value) }))
                        }
                        className="w-full accent-accent"
                      />
                    </label>

                    <label className="space-y-1 text-[11px] font-medium text-ink-2">
                      <div className="flex justify-between">
                        <span>Scale</span>
                        <span className="font-mono text-ink">{hypeConfig.scale}%</span>
                      </div>
                      <input
                        type="range"
                        min={75}
                        max={150}
                        value={hypeConfig.scale}
                        onChange={(e) =>
                          setHypeConfig((c) => ({ ...c, scale: Number(e.target.value) }))
                        }
                        className="w-full accent-accent"
                      />
                    </label>
                  </div>

                  {/* Live OBS Controls */}
                  <div className="space-y-2 border-t border-white/10 pt-3">
                    <span className="block text-[11px] font-medium text-ink-2">
                      Live OBS Controls
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        disabled={adjustingHype}
                        onClick={() => handleAdjustHype({ delta: 10 })}
                        className="rounded-full bg-surface px-3 py-1.5 font-mono text-[11px] font-medium text-ink hover:bg-surface/80 disabled:opacity-50 cursor-pointer"
                      >
                        +10%
                      </button>
                      <button
                        type="button"
                        disabled={adjustingHype}
                        onClick={() => handleAdjustHype({ delta: 25 })}
                        className="rounded-full bg-surface px-3 py-1.5 font-mono text-[11px] font-medium text-ink hover:bg-surface/80 disabled:opacity-50 cursor-pointer"
                      >
                        +25%
                      </button>
                      <button
                        type="button"
                        disabled={adjustingHype}
                        onClick={() => handleAdjustHype({ setPercent: 100 })}
                        className="rounded-full bg-surface px-3 py-1.5 font-mono text-[11px] font-medium text-amber-400 hover:bg-surface/80 disabled:opacity-50 cursor-pointer"
                      >
                        Test 100% Overdrive
                      </button>
                      <button
                        type="button"
                        disabled={adjustingHype}
                        onClick={() => handleAdjustHype({ setPercent: 0 })}
                        className="rounded-full bg-surface px-3 py-1.5 font-mono text-[11px] font-medium text-ink-2 hover:bg-surface/80 disabled:opacity-50 cursor-pointer"
                      >
                        Reset 0%
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-medium text-ink-2">Accent:</span>
                      {['#ff5733', '#22c55e', '#38bdf8', '#eab308', '#f4f4f5'].map((hex) => (
                        <button
                          key={hex}
                          type="button"
                          aria-label={`Hype Accent ${hex}`}
                          onClick={() => setHypeConfig((c) => ({ ...c, accent: hex }))}
                          className={`size-5 rounded-full transition-transform cursor-pointer ${
                            hypeConfig.accent.toLowerCase() === hex
                              ? 'scale-110 ring-2 ring-white ring-offset-2 ring-offset-surface'
                              : 'opacity-80 hover:opacity-100'
                          }`}
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                    </div>

                    <button
                      type="button"
                      disabled={savingHypeConfig}
                      onClick={handleSaveHypeConfig}
                      className="inline-flex items-center gap-1.5 rounded-full bg-accent-btn px-4 py-2 text-[12px] font-medium text-accent-btn-fg transition-opacity hover:opacity-90 disabled:opacity-50 cursor-pointer"
                    >
                      {savingHypeConfig ? 'Saving…' : 'Save & Sync Live'}
                    </button>
                  </div>
                </PebbleCard>
              </div>
            )}

            {/* Event-specific Studio Panel */}
            {selectedOverlay.id === 'hype' && <HypeStudioPanel streamerProfile={streamerProfile} onNotify={onNotify} />}
          </div>
        </div>
      )}
    </div>
  );
}
