import {
  Bell,
  Check,
  Copy,
  Crosshair,
  Dices,
  ExternalLink,
  Flame,
  Play,
  Send,
  Shield,
  Sparkles,
  Square,
  Swords,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { useOutletContext } from 'react-router-dom';
import { useAuth } from '../../lib/AuthContext';
import {
  endStreamSession,
  sendStudioTestAlertApi,
  startStreamSession,
  updateStudioAlertSettingsApi,
  type StreamerAlertSettingsPayload,
} from '../../lib/hubApi';
import { ObsOverlayView } from '../ObsOverlayView';
import type { StudioOutletContext } from './StudioLayout';
import {
  DuelStudioPanel,
  GauntletStudioPanel,
  HypeStudioPanel,
  MarathonStudioPanel,
  RouletteStudioPanel,
} from './StudioLiveEventsPanels';

const ACCENT_PRESETS = ['#F59E0B', '#38BDF8', '#10B981', '#EF4444', '#A855F7'];

const ALERT_TOGGLE_META: Array<{
  key: keyof StreamerAlertSettingsPayload;
  label: string;
  desc: string;
}> = [
  {
    key: 'post_match_recap',
    label: 'Broadcast Post-Match Recap',
    desc: '12s esports stat card with C-Ops Rating, ADR, Lobby MMR & delta after every match',
  },
  { key: 'rank_up', label: 'Rank Ups', desc: 'Promotions to a higher ranked tier' },
  { key: 'new_peak_mmr', label: 'New Peak MMR', desc: 'Seasonal all-time high MMR broken' },
  { key: 'win_streak', label: 'Win Streaks', desc: '5, 7, and 10+ consecutive wins' },
  { key: 'big_match', label: 'Big Matches', desc: '25+ kills or 1.45+ C-Ops Rating pop-off' },
  { key: 'shop_redemption', label: 'Points Shop Redemptions', desc: 'Viewer rewards redeemed live' },
  { key: 'queue_join', label: 'Viewer Queue Joins', desc: 'Viewers entering your lobby queue' },
  { key: 'new_registration', label: 'New Community Signups', desc: 'New verified players joining' },
];

type OverlaySuiteSubTab = 'core' | 'marathon' | 'duel' | 'roulette' | 'gauntlet' | 'hype';

const SUB_TABS: Array<{ id: OverlaySuiteSubTab; label: string; Icon: typeof Bell }> = [
  { id: 'core', label: 'Stats & Alerts', Icon: Bell },
  { id: 'marathon', label: 'Weapon Marathon', Icon: Crosshair },
  { id: 'duel', label: 'Live Duel', Icon: Swords },
  { id: 'roulette', label: 'Chat Roulette', Icon: Dices },
  { id: 'gauntlet', label: 'Gauntlet & Tax', Icon: Shield },
  { id: 'hype', label: 'Hype Meter', Icon: Flame },
];

export function StudioOverlaysTab() {
  const {
    selectedPlayerId,
    streamerProfile,
    overlayData,
    reloadOverlay,
    reloadStreamerQueue,
    onNotify,
  } = useOutletContext<StudioOutletContext>();
  const { getIdToken } = useAuth();

  const [activeSubTab, setActiveSubTab] = useState<OverlaySuiteSubTab>('core');
  const [brandHandle, setBrandHandle] = useState('copshub.in');
  const [themeAccent, setThemeAccent] = useState('#F59E0B');
  const [goalTitle, setGoalTitle] = useState('100 Kills This Stream');
  const [goalTarget, setGoalTarget] = useState(100);
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copiedAlerts, setCopiedAlerts] = useState(false);
  const [alertSettings, setAlertSettings] = useState<StreamerAlertSettingsPayload>({
    rank_up: true,
    new_peak_mmr: true,
    win_streak: true,
    big_match: true,
    post_match_recap: true,
    shop_redemption: true,
    queue_join: true,
    new_registration: false,
  });
  const [testAlertType, setTestAlertType] =
    useState<keyof StreamerAlertSettingsPayload>('post_match_recap');
  const [sendingTestAlert, setSendingTestAlert] = useState(false);

  useEffect(() => {
    if (streamerProfile?.alertSettings) {
      setAlertSettings({
        post_match_recap: true,
        ...streamerProfile.alertSettings,
      });
    }
  }, [streamerProfile?.alertSettings]);

  useEffect(() => {
    if (!overlayData?.session) return;
    setBrandHandle(overlayData.session.brandHandle);
    setThemeAccent(overlayData.session.themeAccent);
    setGoalTitle(overlayData.session.goalTitle);
    setGoalTarget(overlayData.session.goalTarget);
  }, [overlayData]);

  const overlayUrl = selectedPlayerId
    ? `${window.location.origin}/overlay/${selectedPlayerId}?transparent=1`
    : '';
  const alertsOverlayUrl = streamerProfile
    ? `${window.location.origin}/overlay/alerts/${streamerProfile.id}?token=${encodeURIComponent(streamerProfile.overlayToken)}`
    : '';

  const handleToggleAlert = async (key: keyof StreamerAlertSettingsPayload) => {
    const token = await getIdToken();
    if (!token) return;
    const nextVal = !alertSettings[key];
    setAlertSettings((prev) => ({ ...prev, [key]: nextVal }));
    try {
      const res = await updateStudioAlertSettingsApi(token, { [key]: nextVal });
      setAlertSettings(res.alertSettings);
      await reloadStreamerQueue();
    } catch (err) {
      setAlertSettings((prev) => ({ ...prev, [key]: !nextVal }));
      onNotify(err instanceof Error ? err.message : 'Unable to save alert setting.');
    }
  };

  const handleSendTestAlert = async () => {
    const token = await getIdToken();
    if (!token) return;
    setSendingTestAlert(true);
    try {
      await sendStudioTestAlertApi(token, testAlertType);
      onNotify('Test alert queued! It will pop up inside your OBS Alert Widget within 4 seconds.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to emit test alert.');
    } finally {
      setSendingTestAlert(false);
    }
  };

  const handleCopyAlertsUrl = async () => {
    if (!alertsOverlayUrl) return;
    try {
      await navigator.clipboard.writeText(alertsOverlayUrl);
      setCopiedAlerts(true);
      onNotify('Copied OBS Alert Widget URL (keep token private).');
      setTimeout(() => setCopiedAlerts(false), 1800);
    } catch {
      // ignore
    }
  };

  const handleStart = async (e: FormEvent) => {
    e.preventDefault();
    const token = await getIdToken();
    if (!token || !selectedPlayerId) return;
    setSaving(true);
    try {
      await startStreamSession(token, {
        copsUserId: Number(selectedPlayerId),
        brandHandle,
        themeAccent,
        goalTitle,
        goalTarget,
      });
      await reloadOverlay(Number(selectedPlayerId));
      onNotify('Live stream session started · OBS baseline MMR & VOD chapter timer reset.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to start stream session.');
    } finally {
      setSaving(false);
    }
  };

  const handleEnd = async () => {
    const token = await getIdToken();
    if (!token || !overlayData?.session?.id) return;
    setSaving(true);
    try {
      await endStreamSession(token, overlayData.session.id);
      if (selectedPlayerId) await reloadOverlay(Number(selectedPlayerId));
      onNotify('Stream session ended.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to end session.');
    } finally {
      setSaving(false);
    }
  };

  const handleCopy = async () => {
    if (!overlayUrl) return;
    try {
      await navigator.clipboard.writeText(overlayUrl);
      setCopied(true);
      onNotify('Copied OBS Browser Source URL.');
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  return (
    <div className="space-y-6">
      {/* Segmented Sub-Tab Navigation for the 6-Format OBS Overlay Suite */}
      <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-white/[0.08] bg-[#121720] p-1.5">
        {SUB_TABS.map(({ id, label, Icon }) => {
          const active = activeSubTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setActiveSubTab(id)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                active
                  ? 'bg-amber-500 text-[#0A0D12]'
                  : 'text-slate-300 hover:bg-white/[0.05] hover:text-white'
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              {label}
            </button>
          );
        })}
      </div>

      {activeSubTab === 'marathon' && <MarathonStudioPanel onNotify={onNotify} />}
      {activeSubTab === 'duel' && <DuelStudioPanel onNotify={onNotify} />}
      {activeSubTab === 'roulette' && (
        <RouletteStudioPanel streamerProfile={streamerProfile} onNotify={onNotify} />
      )}
      {activeSubTab === 'gauntlet' && <GauntletStudioPanel onNotify={onNotify} />}
      {activeSubTab === 'hype' && (
        <HypeStudioPanel streamerProfile={streamerProfile} onNotify={onNotify} />
      )}

      {activeSubTab === 'core' && (
        <>
          <section className="rounded-xl border border-white/[0.08] bg-[#121720] p-6 space-y-5">
            <div>
              <h2 className="font-display text-2xl font-bold text-white">
                OBS Stats Browser-Source Overlay
              </h2>
              <p className="text-xs text-slate-400">
                Configure your live MMR delta HUD, session kill goal bar, and transparent
                browser-source URL for OBS Studio.
              </p>
            </div>

            <form onSubmit={handleStart} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Brand / Handle</label>
                <input
                  type="text"
                  value={brandHandle}
                  onChange={(e) => setBrandHandle(e.target.value)}
                  className="h-10 w-full rounded-md border border-white/10 bg-[#0A0D12] px-3 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Theme Accent</label>
                <div className="flex items-center gap-2 pt-1.5">
                  {ACCENT_PRESETS.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => setThemeAccent(hex)}
                      className={`h-7 w-7 rounded-full border-2 cursor-pointer ${
                        themeAccent === hex ? 'border-white scale-110' : 'border-transparent'
                      }`}
                      style={{ backgroundColor: hex }}
                      aria-label={`Select accent ${hex}`}
                    />
                  ))}
                </div>
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Stream Goal Title</label>
                <input
                  type="text"
                  value={goalTitle}
                  onChange={(e) => setGoalTitle(e.target.value)}
                  className="h-10 w-full rounded-md border border-white/10 bg-[#0A0D12] px-3 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Goal Target</label>
                <input
                  type="number"
                  min={1}
                  value={goalTarget}
                  onChange={(e) => setGoalTarget(Number(e.target.value) || 100)}
                  className="h-10 w-full rounded-md border border-white/10 bg-[#0A0D12] px-3 font-mono text-xs text-white"
                />
              </div>

              <div className="sm:col-span-2 flex flex-wrap items-center gap-2">
                <button
                  type="submit"
                  disabled={saving || !selectedPlayerId}
                  className="inline-flex items-center gap-1.5 rounded-md bg-amber-500 px-4 py-2 text-xs font-semibold text-[#0A0D12] hover:bg-amber-400 disabled:opacity-50 cursor-pointer"
                >
                  <Play className="h-3.5 w-3.5" />
                  {overlayData?.session?.isLive ? 'Update / Reset Session' : 'Start Live Session'}
                </button>
                {overlayData?.session?.isLive && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleEnd}
                    className="inline-flex items-center gap-1.5 rounded-md border border-red-500/40 bg-red-500/10 px-4 py-2 text-xs font-semibold text-red-300 hover:bg-red-500/20 cursor-pointer"
                  >
                    <Square className="h-3.5 w-3.5" />
                    End Session
                  </button>
                )}
              </div>
            </form>

            {overlayUrl && (
              <div
                className="rounded-lg border border-white/[0.08] bg-[#0A0D12] p-4 space-y-2"
                data-clarity-mask="true"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-white">
                    OBS Browser Source URL (Recommended: 480×210)
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleCopy}
                      className="inline-flex items-center gap-1 rounded border border-white/15 px-2.5 py-1 text-xs text-slate-200 hover:text-amber-400 cursor-pointer"
                    >
                      {copied ? (
                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      Copy URL
                    </button>
                    <a
                      href={overlayUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs text-amber-400 hover:underline"
                    >
                      Open <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                </div>
                <p className="truncate font-mono text-[11px] text-slate-400">{overlayUrl}</p>
              </div>
            )}
          </section>

          {/* Phase 2 + Broadcast Post-Match Recap OBS Alert Widget */}
          <section className="rounded-xl border border-white/[0.08] bg-[#121720] p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-amber-400" />
                  <h2 className="font-display text-2xl font-bold text-white">
                    OBS Alert Widget & Post-Match Broadcast Recap
                  </h2>
                </div>
                <p className="mt-1 text-xs text-slate-400">
                  Transparent browser source that pops up 12-second Broadcast Post-Match Cards plus
                  6-second alerts for rank-ups, peak MMR, streaks, shop redemptions, and live event
                  completions.
                </p>
              </div>
              {streamerProfile && (
                <div className="flex items-center gap-2">
                  <select
                    value={testAlertType}
                    onChange={(e) =>
                      setTestAlertType(e.target.value as keyof StreamerAlertSettingsPayload)
                    }
                    className="h-9 rounded-md border border-white/10 bg-[#0A0D12] px-2.5 text-xs text-white focus:border-amber-500 focus:outline-none"
                  >
                    {ALERT_TOGGLE_META.map((item) => (
                      <option key={item.key} value={item.key}>
                        {item.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={sendingTestAlert}
                    onClick={handleSendTestAlert}
                    className="inline-flex items-center gap-1.5 rounded-md bg-amber-500 px-3.5 py-2 text-xs font-semibold text-[#0A0D12] hover:bg-amber-400 disabled:opacity-50 whitespace-nowrap cursor-pointer"
                  >
                    <Send className="h-3.5 w-3.5" />
                    {sendingTestAlert ? 'Sending...' : 'Send Test Alert'}
                  </button>
                </div>
              )}
            </div>

            {!streamerProfile ? (
              <p className="rounded-lg border border-white/[0.06] bg-[#0A0D12] p-4 text-xs text-slate-400">
                Save your Streamer Profile first to generate your private OBS Alert Widget token and
                URL.
              </p>
            ) : (
              <>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {ALERT_TOGGLE_META.map((item) => (
                    <label
                      key={item.key}
                      className="flex items-center justify-between gap-3 rounded-lg border border-white/[0.06] bg-[#0A0D12] px-3.5 py-2.5 cursor-pointer hover:border-white/15"
                    >
                      <div>
                        <p className="text-xs font-semibold text-white">{item.label}</p>
                        <p className="text-[11px] text-slate-400">{item.desc}</p>
                      </div>
                      <input
                        type="checkbox"
                        checked={Boolean(alertSettings[item.key])}
                        onChange={() => handleToggleAlert(item.key)}
                        className="h-4 w-4 accent-amber-500 shrink-0"
                      />
                    </label>
                  ))}
                </div>

                <div
                  className="rounded-lg border border-white/[0.08] bg-[#0A0D12] p-4 space-y-2"
                  data-clarity-mask="true"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-white">
                      OBS Alert Browser Source URL (Recommended: 560×220 · Keep Private)
                    </p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleCopyAlertsUrl}
                        className="inline-flex items-center gap-1 rounded border border-white/15 px-2.5 py-1 text-xs text-slate-200 hover:text-amber-400 cursor-pointer"
                      >
                        {copiedAlerts ? (
                          <Check className="h-3.5 w-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        Copy Alert URL
                      </button>
                      <a
                        href={alertsOverlayUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs text-amber-400 hover:underline"
                      >
                        Open <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                  </div>
                  <p className="truncate font-mono text-[11px] text-slate-400">
                    {alertsOverlayUrl}
                  </p>
                </div>
              </>
            )}
          </section>

          {/* Live Preview */}
          {selectedPlayerId && (
            <section className="rounded-xl border border-white/[0.08] bg-[#121720] p-6 space-y-3">
              <h3 className="font-display text-xl font-bold text-white">
                Live Stats Overlay Preview
              </h3>
              <div className="rounded-lg border border-dashed border-white/15 bg-[#0A0D12] p-4">
                <ObsOverlayView copsUserId={Number(selectedPlayerId)} transparent />
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
