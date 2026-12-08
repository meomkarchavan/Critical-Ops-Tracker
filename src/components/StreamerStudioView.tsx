import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Film,
  Lock,
  MessageSquare,
  Play,
  Radio,
  SkipForward,
  Square,
  Star,
  Trophy,
  UserMinus,
  Users,
  Youtube,
} from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useAuth } from '../lib/AuthContext';
import { formatNumber } from '../lib/constants';
import {
  createPrediction,
  endStreamSession,
  fetchClipSyncExportJson,
  fetchMyStreamerProfile,
  fetchPredictionsFeed,
  fetchStreamerQueue,
  fetchStreamOverlay,
  fetchVodSessions,
  manageQueueEntryApi,
  markQueueMatchDoneApi,
  placePredictionBet,
  pullNextQueuePlayersApi,
  resolvePrediction,
  runBotCommand,
  saveStreamerProfileApi,
  saveVodSessionApi,
  startStreamSession,
  toggleManualLiveApi,
  updateQueueSettingsApi,
  type MyStreamerProfileResponse,
  type PredictionsFeedResponse,
  type StreamOverlayPayload,
  type ViewerQueueStateResponse,
  type VodSessionItem,
} from '../lib/hubApi';
import { t, type UiLang } from '../lib/i18n';
import { ObsOverlayView } from './ObsOverlayView';

interface StreamerStudioViewProps {
  lang: UiLang;
  onNotify: (msg: string) => void;
  onOpenCommunity: () => void;
  onOpenAccount: () => void;
}

const ACCENT_PRESETS = ['#F59E0B', '#38BDF8', '#10B981', '#EF4444', '#A855F7'];

const STREAMER_REGIONS = [
  { code: 'IN', label: 'India (IN)' },
  { code: 'SG', label: 'Singapore / SEA' },
  { code: 'EU', label: 'Europe' },
  { code: 'NA', label: 'North America' },
  { code: 'SA', label: 'South America' },
  { code: 'ME', label: 'Middle East' },
  { code: 'AS', label: 'East Asia' },
  { code: 'OC', label: 'Oceania' },
];

export function StreamerStudioView({
  lang,
  onNotify,
  onOpenAccount,
}: StreamerStudioViewProps) {
  const { firebaseUser, account, myPlayers, signInWithGoogle, getIdToken, refreshAccount } = useAuth();
  const verifiedPlayers = myPlayers.filter((p) => p.isVerified);

  // Streamer & Overlay configuration
  const [selectedPlayerId, setSelectedPlayerId] = useState<number | ''>('');
  const [brandHandle, setBrandHandle] = useState('@COpsTracker');
  const [themeAccent, setThemeAccent] = useState('#F59E0B');
  const [goalTitle, setGoalTitle] = useState('100 Kills This Stream');
  const [goalTarget, setGoalTarget] = useState(100);
  const [overlayData, setOverlayData] = useState<StreamOverlayPayload | null>(null);
  const [sessionSaving, setSessionSaving] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Viewer Predictions state
  const [predsFeed, setPredsFeed] = useState<PredictionsFeedResponse | null>(null);
  const [predTitle, setPredTitle] = useState('Will we win the next Ranked Defuse match?');
  const [predCreating, setPredCreating] = useState(false);
  const [betAmounts, setBetAmounts] = useState<Record<number, number>>({});
  const [betBusyId, setBetBusyId] = useState<number | null>(null);

  // Chat Bot command tester state
  const [botInput, setBotInput] = useState('!top');
  const [botScope, setBotScope] = useState<'ranked' | 'all'>('ranked');
  const [botLoading, setBotLoading] = useState(false);
  const [botHistory, setBotHistory] = useState<Array<{ cmd: string; scope: 'ranked' | 'all'; reply: string }>>([]);

  // Viewer Queue & Streamer Showcase Profile state
  const [streamerProfile, setStreamerProfile] = useState<MyStreamerProfileResponse['profile']>(null);
  const [spDisplayName, setSpDisplayName] = useState('');
  const [spBio, setSpBio] = useState('');
  const [spLanguages, setSpLanguages] = useState('EN, HI');
  const [spRegion, setSpRegion] = useState('IN');
  const [spTwitch, setSpTwitch] = useState('');
  const [spYtHandle, setSpYtHandle] = useState('');
  const [spYtChannelId, setSpYtChannelId] = useState('');
  const [spKick, setSpKick] = useState('');
  const [spCustomUrl, setSpCustomUrl] = useState('');
  const [spNextStream, setSpNextStream] = useState('');
  const [spSaving, setSpSaving] = useState(false);
  const [manualTitle, setManualTitle] = useState('');
  const [manualUrl, setManualUrl] = useState('');
  const [manualPlatform, setManualPlatform] = useState<'youtube' | 'twitch' | 'kick' | 'custom'>('youtube');
  const [liveToggling, setLiveToggling] = useState(false);

  const [queueState, setQueueState] = useState<ViewerQueueStateResponse | null>(null);
  const [queueMaxSlots, setQueueMaxSlots] = useState(4);
  const [queueCooldown, setQueueCooldown] = useState(1);
  const [queueRoomCodeInput, setQueueRoomCodeInput] = useState('');
  const [queueRoomNotesInput, setQueueRoomNotesInput] = useState('');
  const [queueBusy, setQueueBusy] = useState(false);

  // Match-to-VOD & ClipSync Export state
  const [vodSessions, setVodSessions] = useState<VodSessionItem[]>([]);
  const [vodPlatform, setVodPlatform] = useState('youtube');
  const [vodTitle, setVodTitle] = useState('');
  const [vodUrl, setVodUrl] = useState('');
  const [vodStartedAt, setVodStartedAt] = useState('');
  const [vodEndedAt, setVodEndedAt] = useState('');
  const [vodSaving, setVodSaving] = useState(false);
  const [clipDownloadingId, setClipDownloadingId] = useState<number | null>(null);

  useEffect(() => {
    if (myPlayers.length > 0 && selectedPlayerId === '') {
      setSelectedPlayerId(myPlayers[0].copsUserId);
    }
  }, [myPlayers, selectedPlayerId]);

  const loadOverlay = useCallback(async (id: number) => {
    try {
      const res = await fetchStreamOverlay(id);
      setOverlayData(res);
      if (res.session) {
        setBrandHandle(res.session.brandHandle);
        setThemeAccent(res.session.themeAccent);
        setGoalTitle(res.session.goalTitle);
        setGoalTarget(res.session.goalTarget);
      }
    } catch {
      setOverlayData(null);
    }
  }, []);

  const loadVodSessions = useCallback(async (id: number) => {
    try {
      const res = await fetchVodSessions(id);
      setVodSessions(res.sessions);
    } catch {
      setVodSessions([]);
    }
  }, []);

  useEffect(() => {
    if (selectedPlayerId) {
      loadOverlay(Number(selectedPlayerId));
      loadVodSessions(Number(selectedPlayerId));
    }
  }, [selectedPlayerId, loadOverlay, loadVodSessions]);

  const loadStreamerQueue = useCallback(async () => {
    const token = await getIdToken();
    if (!token) {
      setStreamerProfile(null);
      setQueueState(null);
      return;
    }
    try {
      const res = await fetchMyStreamerProfile(token);
      setStreamerProfile(res.profile);
      if (res.profile) {
        setSpDisplayName(res.profile.displayName);
        setSpBio(res.profile.bio);
        setSpLanguages(res.profile.languages.join(', '));
        setSpRegion(res.profile.region);
        setSpTwitch(res.profile.twitchLogin ?? '');
        setSpYtHandle(res.profile.youtubeHandle ?? '');
        setSpYtChannelId(res.profile.youtubeChannelId ?? '');
        setSpKick(res.profile.kickSlug ?? '');
        setSpCustomUrl(res.profile.customStreamUrl ?? '');
        setSpNextStream(
          res.profile.nextStreamAt
            ? new Date(res.profile.nextStreamAt).toISOString().slice(0, 16)
            : ''
        );
        setManualTitle(res.profile.liveState?.streamTitle ?? '');
        setManualUrl(res.profile.liveState?.streamUrl ?? '');
        const q = await fetchStreamerQueue(res.profile.id, token);
        setQueueState(q);
        setQueueMaxSlots(q.queue.maxSlotsPerLobby);
        setQueueCooldown(q.queue.cooldownGames);
        setQueueRoomNotesInput(q.queue.roomNotes ?? '');
      } else {
        setQueueState(null);
      }
    } catch {
      // Non-fatal
    }
  }, [getIdToken]);

  useEffect(() => {
    if (firebaseUser) {
      loadStreamerQueue();
    } else {
      setStreamerProfile(null);
      setQueueState(null);
    }
  }, [firebaseUser, loadStreamerQueue]);

  const loadPredictions = useCallback(async () => {
    try {
      const feed = await fetchPredictionsFeed();
      setPredsFeed(feed);
    } catch {
      // Non-fatal
    }
  }, []);

  useEffect(() => {
    loadPredictions();
  }, [loadPredictions]);

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
      onNotify('Copied to clipboard.');
    } catch {
      // Ignore
    }
  };

  const handleStartSession = async (e: FormEvent) => {
    e.preventDefault();
    const token = await getIdToken();
    if (!token) {
      await signInWithGoogle();
      return;
    }
    if (!selectedPlayerId) return;
    setSessionSaving(true);
    try {
      await startStreamSession(token, {
        copsUserId: Number(selectedPlayerId),
        brandHandle,
        themeAccent,
        goalTitle,
        goalTarget,
      });
      await loadOverlay(Number(selectedPlayerId));
      onNotify('Live stream session started · OBS baseline MMR & VOD chapter timer reset.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to start stream session.');
    } finally {
      setSessionSaving(false);
    }
  };

  const handleEndSession = async () => {
    const token = await getIdToken();
    if (!token || !overlayData?.session?.id) return;
    setSessionSaving(true);
    try {
      await endStreamSession(token, overlayData.session.id);
      if (selectedPlayerId) await loadOverlay(Number(selectedPlayerId));
      onNotify('Stream session ended.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to end session.');
    } finally {
      setSessionSaving(false);
    }
  };

  const handleCreatePrediction = async (e: FormEvent) => {
    e.preventDefault();
    const token = await getIdToken();
    if (!token) {
      await signInWithGoogle();
      return;
    }
    if (!selectedPlayerId || !predTitle.trim()) return;
    setPredCreating(true);
    try {
      await createPrediction(token, {
        copsUserId: Number(selectedPlayerId),
        title: predTitle.trim(),
      });
      await loadPredictions();
      onNotify('Viewer prediction opened · Auto-resolves on the next synced match.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to create prediction.');
    } finally {
      setPredCreating(false);
    }
  };

  const handlePlaceBet = async (predictionId: number, choice: 'win' | 'loss') => {
    const token = await getIdToken();
    if (!token) {
      await signInWithGoogle();
      return;
    }
    const amount = betAmounts[predictionId] ?? 100;
    setBetBusyId(predictionId);
    try {
      await placePredictionBet(token, predictionId, { choice, amount });
      await Promise.all([loadPredictions(), refreshAccount()]);
      onNotify(`Placed ${formatNumber(amount)} pts on ${choice.toUpperCase()}.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to place bet.');
    } finally {
      setBetBusyId(null);
    }
  };

  const handleResolvePrediction = async (predictionId: number, outcome: 'win' | 'loss') => {
    const token = await getIdToken();
    if (!token) return;
    setBetBusyId(predictionId);
    try {
      await resolvePrediction(token, predictionId, outcome);
      await Promise.all([loadPredictions(), refreshAccount()]);
      onNotify(`Prediction resolved as ${outcome.toUpperCase()} and points distributed.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to resolve prediction.');
    } finally {
      setBetBusyId(null);
    }
  };

  const handleRunBot = async (cmdOverride?: string, scopeOverride?: 'ranked' | 'all') => {
    const cmd = (cmdOverride ?? botInput).trim();
    const activeScope = scopeOverride ?? botScope;
    if (!cmd) return;
    setBotLoading(true);
    try {
      const token = firebaseUser ? await getIdToken() : null;
      const res = await runBotCommand(cmd, activeScope, token);
      setBotHistory((prev) =>
        [{ cmd, scope: activeScope, reply: res.reply }, ...prev].slice(0, 6)
      );
    } catch (err) {
      setBotHistory((prev) => [
        { cmd, scope: activeScope, reply: err instanceof Error ? err.message : 'Command error' },
        ...prev,
      ]);
    } finally {
      setBotLoading(false);
    }
  };

  const handleSaveStreamerProfile = async (e: FormEvent) => {
    e.preventDefault();
    const token = await getIdToken();
    if (!token) return;
    setSpSaving(true);
    try {
      const langs = spLanguages
        .split(',')
        .map((s) => s.trim().toUpperCase())
        .filter(Boolean);
      const res = await saveStreamerProfileApi(token, {
        displayName: spDisplayName,
        bio: spBio,
        languages: langs.length > 0 ? langs : ['EN'],
        region: spRegion,
        twitchLogin: spTwitch || null,
        youtubeHandle: spYtHandle || null,
        youtubeChannelId: spYtChannelId || null,
        kickSlug: spKick || null,
        customStreamUrl: spCustomUrl || null,
        nextStreamAt: spNextStream ? new Date(spNextStream).toISOString() : null,
      });
      setStreamerProfile(res.profile);
      await loadStreamerQueue();
      onNotify(
        res.profile?.isApproved
          ? 'Streamer profile saved & active on /live!'
          : 'Streamer profile submitted! Pending admin approval for the public /live showcase.'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to save streamer profile.');
    } finally {
      setSpSaving(false);
    }
  };

  const handleManualGoLive = async (nextLive: boolean) => {
    const token = await getIdToken();
    if (!token) return;
    setLiveToggling(true);
    try {
      const res = await toggleManualLiveApi(token, {
        isLive: nextLive,
        platform: manualPlatform,
        streamTitle: manualTitle || undefined,
        streamUrl: manualUrl || null,
      });
      setStreamerProfile(res.profile);
      onNotify(
        nextLive
          ? 'You are now LIVE on the Showcase (4-hour auto-expiry enabled).'
          : 'Live status ended and stream session saved for VOD matching.'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to toggle live state.');
    } finally {
      setLiveToggling(false);
    }
  };

  const handleUpdateQueueStatus = async (status: 'open' | 'paused' | 'closed') => {
    if (!queueState) return;
    const token = await getIdToken();
    if (!token) return;
    setQueueBusy(true);
    try {
      const updated = await updateQueueSettingsApi(token, queueState.queue.id, { status });
      setQueueState(updated);
      onNotify(`Viewer queue set to ${status.toUpperCase()}.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to update queue status.');
    } finally {
      setQueueBusy(false);
    }
  };

  const handleSaveQueueSettings = async (e: FormEvent) => {
    e.preventDefault();
    if (!queueState) return;
    const token = await getIdToken();
    if (!token) return;
    setQueueBusy(true);
    try {
      const payload: {
        maxSlotsPerLobby: number;
        cooldownGames: number;
        roomNotes: string;
        roomCode?: string;
      } = {
        maxSlotsPerLobby: queueMaxSlots,
        cooldownGames: queueCooldown,
        roomNotes: queueRoomNotesInput.trim(),
      };
      if (queueRoomCodeInput.trim()) {
        payload.roomCode = queueRoomCodeInput.trim();
      }
      const updated = await updateQueueSettingsApi(token, queueState.queue.id, payload);
      setQueueState(updated);
      setQueueRoomCodeInput('');
      onNotify('Viewer queue settings & encrypted room code saved.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to save queue settings.');
    } finally {
      setQueueBusy(false);
    }
  };

  const handlePullNext = async () => {
    if (!queueState) return;
    const token = await getIdToken();
    if (!token) return;
    setQueueBusy(true);
    try {
      const res = await pullNextQueuePlayersApi(token, queueState.queue.id);
      setQueueState(res.state);
      onNotify(
        res.selectedCount > 0
          ? `Selected ${res.selectedCount} viewer(s) — they can now reveal the private room code.`
          : 'No eligible waiting players to pull right now.'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to pull next players.');
    } finally {
      setQueueBusy(false);
    }
  };

  const handleMarkMatchDone = async () => {
    if (!queueState) return;
    const token = await getIdToken();
    if (!token) return;
    setQueueBusy(true);
    try {
      const updated = await markQueueMatchDoneApi(token, queueState.queue.id);
      setQueueState(updated);
      onNotify('Match marked done — players rotated and cooldowns applied.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to rotate lobby.');
    } finally {
      setQueueBusy(false);
    }
  };

  const handleManageEntry = async (
    entryId: number,
    action: 'playing' | 'kick' | 'skip' | 'priority'
  ) => {
    if (!queueState) return;
    const token = await getIdToken();
    if (!token) return;
    setQueueBusy(true);
    try {
      const updated = await manageQueueEntryApi(token, queueState.queue.id, entryId, action);
      setQueueState(updated);
      onNotify(`Queue entry updated (${action}).`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to update entry.');
    } finally {
      setQueueBusy(false);
    }
  };

  const handleSaveVodSession = async (e: FormEvent) => {
    e.preventDefault();
    const token = await getIdToken();
    if (!token) {
      await signInWithGoogle();
      return;
    }
    if (!vodUrl.trim() || !vodStartedAt) {
      onNotify('Provide a VOD URL and stream start date/time.');
      return;
    }
    const startSec = Math.floor(new Date(vodStartedAt).getTime() / 1000);
    const endSec = vodEndedAt ? Math.floor(new Date(vodEndedAt).getTime() / 1000) : null;
    if (!Number.isFinite(startSec) || startSec <= 0) {
      onNotify('Invalid start timestamp.');
      return;
    }
    setVodSaving(true);
    try {
      await saveVodSessionApi(token, {
        platform: vodPlatform,
        streamTitle: vodTitle.trim() || 'Critical Ops Stream VOD',
        vodUrl: vodUrl.trim(),
        startedAt: startSec,
        endedAt: endSec,
      });
      setVodTitle('');
      setVodUrl('');
      setVodStartedAt('');
      setVodEndedAt('');
      if (selectedPlayerId) await loadVodSessions(Number(selectedPlayerId));
      onNotify('VOD session linked — matching archived C-Ops games now have timestamp deep links.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to save VOD session.');
    } finally {
      setVodSaving(false);
    }
  };

  const handleDownloadClipSync = async (sessionId: number) => {
    setClipDownloadingId(sessionId);
    try {
      const payload = await fetchClipSyncExportJson(sessionId);
      const blob = new Blob([JSON.stringify(payload, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `clipsync-session-${sessionId}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      onNotify(`Exported ClipSync JSON (${payload.clips.length} highlight clip timestamps).`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to export ClipSync JSON.');
    } finally {
      setClipDownloadingId(null);
    }
  };

  const overlayUrl = selectedPlayerId
    ? `${window.location.origin}/overlay/${selectedPlayerId}?transparent=1`
    : '';
  const chaptersText =
    overlayData?.youtubeChapters.map((c) => c.line).join('\n') ||
    '00:00 – Stream Start (Chapters appear automatically as archived matches finish during your session)';

  return (
    <div className="space-y-8 pb-16">
      {/* Header */}
      <section className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
        <div>
          <h1 className="font-display text-4xl font-bold tracking-tight text-white">
            {t(lang, 'streamer_title')}
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-400">
            {t(lang, 'streamer_subtitle')}
          </p>
        </div>
        {account && (
          <div className="font-mono text-xs text-slate-300 tabular-nums">
            Prediction Balance:{' '}
            <span className="font-semibold text-amber-400">{formatNumber(account.points)} pts</span>
          </div>
        )}
      </section>

      {/* Streamer Mode & /live Showcase Onboarding */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {!firebaseUser || verifiedPlayers.length === 0 ? (
          <div className="rounded-xl border border-white/[0.08] bg-[#121720] p-8 text-center lg:col-span-12 space-y-3">
            <Radio className="mx-auto h-8 w-8 text-amber-400" />
            <h2 className="font-display text-2xl font-bold text-white">
              Enable Streamer Mode for the /live Showcase
            </h2>
            <p className="mx-auto max-w-lg text-xs text-slate-400">
              Link your Twitch, YouTube, Kick, or custom stream to appear on the C-Ops Tracker Live
              Showcase with real-time rank stats, Viewer Queues, and ClipSync VOD exports. A
              verified Critical Ops IGN is required first.
            </p>
            <button
              type="button"
              onClick={firebaseUser ? onOpenAccount : signInWithGoogle}
              className="rounded-md bg-amber-500 px-4 py-2 text-xs font-semibold text-[#0A0D12] hover:bg-amber-400 cursor-pointer"
            >
              {firebaseUser ? 'Verify IGN in Account Page' : 'Sign In with Google'}
            </button>
          </div>
        ) : (
          <>
            <form
              onSubmit={handleSaveStreamerProfile}
              className="rounded-xl border border-white/[0.08] bg-[#121720] p-6 lg:col-span-7 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-2xl font-bold text-white">
                    Streamer Showcase Profile
                  </h2>
                  <p className="text-xs text-slate-400">
                    Linked to verified IGN:{' '}
                    <span className="font-semibold text-white">{verifiedPlayers[0].username}</span>
                  </p>
                </div>
                {streamerProfile && (
                  <span
                    className={`font-mono text-xs font-semibold ${
                      streamerProfile.isApproved ? 'text-emerald-400' : 'text-amber-400'
                    }`}
                  >
                    {streamerProfile.isApproved ? 'APPROVED FOR /LIVE' : 'PENDING ADMIN APPROVAL'}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-[11px] text-slate-400">Creator Display Name</label>
                  <input
                    type="text"
                    maxLength={48}
                    value={spDisplayName}
                    onChange={(e) => setSpDisplayName(e.target.value)}
                    placeholder={verifiedPlayers[0].username}
                    className="mt-1 h-9 w-full rounded-md border border-white/10 bg-[#0A0D12] px-3 text-xs text-white focus:border-amber-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400">Region</label>
                  <select
                    value={spRegion}
                    onChange={(e) => setSpRegion(e.target.value)}
                    className="mt-1 h-9 w-full rounded-md border border-white/10 bg-[#0A0D12] px-2.5 text-xs text-white"
                  >
                    {STREAMER_REGIONS.map((r) => (
                      <option key={r.code} value={r.code}>
                        {r.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] text-slate-400">Short Bio</label>
                <textarea
                  rows={2}
                  maxLength={240}
                  value={spBio}
                  onChange={(e) => setSpBio(e.target.value)}
                  placeholder="Daily Elite Ops ranked grind + viewer custom lobbies!"
                  className="mt-1 w-full rounded-md border border-white/10 bg-[#0A0D12] p-2.5 text-xs text-white focus:border-amber-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-[11px] text-slate-400">
                    Languages (comma-separated)
                  </label>
                  <input
                    type="text"
                    value={spLanguages}
                    onChange={(e) => setSpLanguages(e.target.value)}
                    placeholder="EN, HI"
                    className="mt-1 h-9 w-full rounded-md border border-white/10 bg-[#0A0D12] px-3 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400">
                    Next Scheduled Stream (Optional)
                  </label>
                  <input
                    type="datetime-local"
                    value={spNextStream}
                    onChange={(e) => setSpNextStream(e.target.value)}
                    className="mt-1 h-9 w-full rounded-md border border-white/10 bg-[#0A0D12] px-3 text-xs text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-[11px] text-slate-400">Twitch Login</label>
                  <input
                    type="text"
                    value={spTwitch}
                    onChange={(e) => setSpTwitch(e.target.value)}
                    placeholder="channel_login"
                    className="mt-1 h-9 w-full rounded-md border border-white/10 bg-[#0A0D12] px-3 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400">YouTube Handle</label>
                  <input
                    type="text"
                    value={spYtHandle}
                    onChange={(e) => setSpYtHandle(e.target.value)}
                    placeholder="Kat2uraYTLive"
                    className="mt-1 h-9 w-full rounded-md border border-white/10 bg-[#0A0D12] px-3 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400">
                    YouTube Channel ID (Optional UC...)
                  </label>
                  <input
                    type="text"
                    value={spYtChannelId}
                    onChange={(e) => setSpYtChannelId(e.target.value)}
                    placeholder="UCxxxxxxxxxxxxxxxxxxxxxx"
                    className="mt-1 h-9 w-full rounded-md border border-white/10 bg-[#0A0D12] px-3 font-mono text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400">Kick Channel Slug</label>
                  <input
                    type="text"
                    value={spKick}
                    onChange={(e) => setSpKick(e.target.value)}
                    placeholder="channel-slug"
                    className="mt-1 h-9 w-full rounded-md border border-white/10 bg-[#0A0D12] px-3 text-xs text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] text-slate-400">
                  Custom HTTPS Stream URL (Facebook / TikTok / Loco / Rooter)
                </label>
                <input
                  type="url"
                  value={spCustomUrl}
                  onChange={(e) => setSpCustomUrl(e.target.value)}
                  placeholder="https://..."
                  className="mt-1 h-9 w-full rounded-md border border-white/10 bg-[#0A0D12] px-3 text-xs text-white"
                />
              </div>

              <button
                type="submit"
                disabled={spSaving || spDisplayName.trim().length < 2}
                className="rounded-md bg-amber-500 px-5 py-2 text-xs font-semibold text-[#0A0D12] hover:bg-amber-400 disabled:opacity-50 cursor-pointer"
              >
                {spSaving ? 'Saving...' : 'Save Streamer Profile'}
              </button>
            </form>

            {/* Manual Go Live Toggle (4-hour auto-expiry) */}
            <div className="rounded-xl border border-white/[0.08] bg-[#121720] p-6 lg:col-span-5 self-start space-y-4">
              <div>
                <h3 className="font-display text-xl font-bold text-white">
                  Manual &ldquo;Go Live&rdquo; Toggle
                </h3>
                <p className="mt-1 text-xs text-slate-400">
                  YouTube, Kick, and Twitch are polled automatically every 90s. Use this toggle for
                  instant live status or custom platforms (auto-expires after 4 hours).
                </p>
              </div>

              {!streamerProfile ? (
                <p className="text-xs text-slate-500">
                  Save your Streamer Profile first to use Go Live.
                </p>
              ) : (
                <div className="space-y-3">
                  <div>
                    <label className="block text-[11px] text-slate-400">Platform</label>
                    <select
                      value={manualPlatform}
                      onChange={(e) => setManualPlatform(e.target.value as typeof manualPlatform)}
                      className="mt-1 h-9 w-full rounded-md border border-white/10 bg-[#0A0D12] px-2.5 text-xs text-white"
                    >
                      <option value="youtube">YouTube</option>
                      <option value="twitch">Twitch</option>
                      <option value="kick">Kick</option>
                      <option value="custom">Custom URL</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400">Stream Title</label>
                    <input
                      type="text"
                      maxLength={140}
                      value={manualTitle}
                      onChange={(e) => setManualTitle(e.target.value)}
                      placeholder="Ranked Grind + Viewer Queue Open!"
                      className="mt-1 h-9 w-full rounded-md border border-white/10 bg-[#0A0D12] px-3 text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400">
                      Live Watch URL (Optional HTTPS override)
                    </label>
                    <input
                      type="url"
                      value={manualUrl}
                      onChange={(e) => setManualUrl(e.target.value)}
                      placeholder="https://www.youtube.com/watch?v=..."
                      className="mt-1 h-9 w-full rounded-md border border-white/10 bg-[#0A0D12] px-3 text-xs text-white"
                    />
                  </div>

                  {streamerProfile.liveState?.isLive ? (
                    <button
                      type="button"
                      disabled={liveToggling}
                      onClick={() => handleManualGoLive(false)}
                      className="w-full rounded-md bg-red-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-red-500 disabled:opacity-50 cursor-pointer"
                    >
                      {liveToggling ? 'Updating...' : 'End Live Broadcast'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={liveToggling}
                      onClick={() => handleManualGoLive(true)}
                      className="w-full rounded-md bg-emerald-500 px-4 py-2.5 text-xs font-semibold text-[#0A0D12] hover:bg-emerald-400 disabled:opacity-50 cursor-pointer"
                    >
                      {liveToggling ? 'Going Live...' : 'Go Live Now (4h Timer)'}
                    </button>
                  )}
                </div>
              )}
            </div>
          </>
        )}
      </section>

      {/* OBS Browser-Source Overlay & Session Config */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-white/[0.08] bg-[#121720] p-6 lg:col-span-6 space-y-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Radio className="h-4 w-4 text-amber-400" />
              <h2 className="font-display text-2xl font-bold text-white">
                OBS Browser-Source Overlay
              </h2>
            </div>
            {overlayData?.session?.isLive && (
              <span className="font-mono text-xs font-semibold text-emerald-400">
                SESSION LIVE
              </span>
            )}
          </div>

          {!firebaseUser ? (
            <div className="space-y-3">
              <p className="text-xs text-slate-400">
                Sign in with Google and register your Critical Ops IGN to configure your live OBS HUD and session baseline.
              </p>
              <button
                type="button"
                onClick={signInWithGoogle}
                className="rounded-md bg-amber-500 px-4 py-2 text-xs font-semibold text-[#0A0D12] hover:bg-amber-400 cursor-pointer"
              >
                Sign In with Google
              </button>
            </div>
          ) : myPlayers.length === 0 ? (
            <div className="space-y-3">
              <p className="text-xs text-slate-400">
                Verify your Critical Ops IGN in your Account page first so your overlay tracks live MMR &amp; matches.
              </p>
              <button
                type="button"
                onClick={onOpenAccount}
                className="rounded-md bg-amber-500 px-4 py-2 text-xs font-semibold text-[#0A0D12] hover:bg-amber-400 cursor-pointer"
              >
                Verify IGN in Account
              </button>
            </div>
          ) : (
            <form onSubmit={handleStartSession} className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs text-slate-400">Streamer Profile</label>
                  <select
                    value={selectedPlayerId}
                    onChange={(e) => setSelectedPlayerId(Number(e.target.value))}
                    className="mt-1 h-9 w-full rounded-md border border-white/10 bg-[#0A0D12] px-3 text-xs text-white"
                  >
                    {myPlayers.map((p) => (
                      <option key={p.copsUserId} value={p.copsUserId}>
                        {p.username} ({formatNumber(p.currentMmr)} MMR)
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-slate-400">Brand Handle</label>
                  <input
                    type="text"
                    maxLength={40}
                    value={brandHandle}
                    onChange={(e) => setBrandHandle(e.target.value)}
                    className="mt-1 h-9 w-full rounded-md border border-white/10 bg-[#0A0D12] px-3 text-xs text-white focus:border-amber-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs text-slate-400">Stream Goal Widget Title</label>
                  <input
                    type="text"
                    maxLength={60}
                    value={goalTitle}
                    onChange={(e) => setGoalTitle(e.target.value)}
                    className="mt-1 h-9 w-full rounded-md border border-white/10 bg-[#0A0D12] px-3 text-xs text-white focus:border-amber-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400">Kill Target</label>
                  <input
                    type="number"
                    min={5}
                    max={10000}
                    value={goalTarget}
                    onChange={(e) => setGoalTarget(Number(e.target.value) || 100)}
                    className="mt-1 h-9 w-full rounded-md border border-white/10 bg-[#0A0D12] px-3 font-mono text-xs text-white"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <span className="text-xs text-slate-400">Accent Theme:</span>
                {ACCENT_PRESETS.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => setThemeAccent(hex)}
                    aria-label={`Select accent color ${hex}`}
                    className={`h-6 w-6 rounded-full border-2 transition-transform cursor-pointer ${
                      themeAccent === hex ? 'scale-110 border-white' : 'border-transparent'
                    }`}
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="submit"
                  disabled={sessionSaving}
                  className="inline-flex items-center gap-1.5 rounded-md bg-amber-500 px-4 py-2 text-xs font-semibold text-[#0A0D12] hover:bg-amber-400 disabled:opacity-50 cursor-pointer"
                >
                  <Play className="h-3.5 w-3.5" />
                  {overlayData?.session?.isLive ? 'Reset Baseline & Update' : 'Go Live / Start Session'}
                </button>
                {overlayData?.session?.isLive && (
                  <button
                    type="button"
                    disabled={sessionSaving}
                    onClick={handleEndSession}
                    className="inline-flex items-center gap-1.5 rounded-md border border-red-500/30 bg-red-500/10 px-3.5 py-2 text-xs font-semibold text-red-300 hover:bg-red-500/20 cursor-pointer"
                  >
                    <Square className="h-3.5 w-3.5" />
                    End Session
                  </button>
                )}
              </div>

              {overlayUrl && (
                <div className="space-y-1.5 border-t border-white/[0.08] pt-4">
                  <label className="block text-xs font-semibold text-slate-300">
                    OBS Browser-Source URL (Recommended: 450×240 px, Transparent)
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      readOnly
                      value={overlayUrl}
                      className="h-9 flex-1 rounded-md border border-white/10 bg-[#0A0D12] px-3 font-mono text-xs text-slate-300"
                    />
                    <button
                      type="button"
                      onClick={() => copyText('obs', overlayUrl)}
                      className="inline-flex h-9 items-center gap-1.5 rounded-md border border-white/15 px-3 text-xs text-white hover:border-amber-500/40 cursor-pointer"
                    >
                      {copiedKey === 'obs' ? (
                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      Copy
                    </button>
                    <a
                      href={overlayUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex h-9 items-center gap-1 rounded-md border border-white/15 px-2.5 text-xs text-slate-300 hover:text-white"
                      title="Open overlay preview in new tab"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </div>
                </div>
              )}
            </form>
          )}
        </div>

        {/* Live Preview + Auto YouTube VOD Chapters */}
        <div className="space-y-6 lg:col-span-6">
          <div className="rounded-xl border border-white/[0.08] bg-[#121720] p-5">
            <p className="mb-3 text-xs font-semibold text-slate-300">Live OBS Overlay Preview</p>
            {selectedPlayerId ? (
              <div className="overflow-x-auto rounded-lg border border-dashed border-white/15 bg-[#080A0E] p-2">
                <div className="min-h-0 [&>div]:min-h-0 [&>div]:p-2">
                  <ObsOverlayView copsUserId={Number(selectedPlayerId)} transparent />
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-500">
                Select or register a player to preview the transparent OBS overlay.
              </p>
            )}
          </div>

          <div className="rounded-xl border border-white/[0.08] bg-[#121720] p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Youtube className="h-4 w-4 text-red-400" />
                <h3 className="font-display text-xl font-bold text-white">
                  Auto YouTube VOD Chapters & Clip Timestamps
                </h3>
              </div>
              <button
                type="button"
                onClick={() => copyText('chapters', chaptersText)}
                className="inline-flex items-center gap-1.5 rounded-md border border-white/15 px-3 py-1 text-xs text-white hover:border-amber-500/40 cursor-pointer"
              >
                {copiedKey === 'chapters' ? (
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                Copy Chapters
              </button>
            </div>
            <pre className="max-h-44 overflow-y-auto rounded-md border border-white/[0.06] bg-[#0A0D12] p-3 font-mono text-xs leading-relaxed text-slate-300 whitespace-pre-wrap">
              {chaptersText}
            </pre>
          </div>
        </div>
      </section>

      {/* Viewer Queue Control Center (No Autohost Required) */}
      <section className="rounded-xl border border-white/[0.08] bg-[#121720] p-6 space-y-5">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-amber-400" />
              <h2 className="font-display text-2xl font-bold text-white">
                Viewer Queue Control Center
              </h2>
            </div>
            <p className="mt-0.5 text-xs text-slate-400">
              Fair rotation queue with cooldowns and AES-256 encrypted room codes—only players you pull into the lobby can reveal the code.
            </p>
          </div>
          {queueState && (
            <div className="flex items-center gap-1.5 rounded-md border border-white/10 bg-[#0A0D12] p-1">
              {(['open', 'paused', 'closed'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  disabled={queueBusy}
                  onClick={() => handleUpdateQueueStatus(st)}
                  className={`rounded px-3 py-1 font-mono text-xs font-semibold uppercase cursor-pointer ${
                    queueState.queue.status === st
                      ? st === 'open'
                        ? 'bg-emerald-500 text-[#0A0D12]'
                        : st === 'paused'
                          ? 'bg-amber-500 text-[#0A0D12]'
                          : 'bg-slate-600 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          )}
        </div>

        {!firebaseUser ? (
          <p className="text-xs text-slate-400">
            Sign in with Google and enable Streamer Mode to host a Viewer Queue.
          </p>
        ) : !streamerProfile || !queueState ? (
          <div className="rounded-lg border border-white/[0.06] bg-[#0A0D12] p-4">
            <p className="text-xs text-slate-300">
              Save your Streamer Showcase Profile above (requires a verified IGN) to unlock your Viewer Queue and OBS Queue Overlay.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Queue Settings + Encrypted Room Code + OBS Overlay URL */}
            <form onSubmit={handleSaveQueueSettings} className="space-y-4 lg:col-span-5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-400">Lobby Slots (1–9)</label>
                  <input
                    type="number"
                    min={1}
                    max={9}
                    value={queueMaxSlots}
                    onChange={(e) => setQueueMaxSlots(Number(e.target.value) || 4)}
                    className="mt-1 h-9 w-full rounded-md border border-white/10 bg-[#0A0D12] px-3 font-mono text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400">Cooldown Rounds (0–5)</label>
                  <input
                    type="number"
                    min={0}
                    max={5}
                    value={queueCooldown}
                    onChange={(e) => setQueueCooldown(Number(e.target.value) || 0)}
                    className="mt-1 h-9 w-full rounded-md border border-white/10 bg-[#0A0D12] px-3 font-mono text-xs text-white"
                  />
                </div>
              </div>

              <div>
                <label className="flex items-center gap-1.5 text-xs text-slate-400">
                  <Lock className="h-3 w-3 text-emerald-400" />
                  Private Room Code (AES-256 Encrypted)
                </label>
                <input
                  type="text"
                  maxLength={64}
                  value={queueRoomCodeInput}
                  onChange={(e) => setQueueRoomCodeInput(e.target.value)}
                  placeholder={
                    queueState.queue.hasRoomCode
                      ? 'Code stored encrypted — enter new code to rotate'
                      : 'Enter custom room code or password'
                  }
                  className="mt-1 h-9 w-full rounded-md border border-white/10 bg-[#0A0D12] px-3 font-mono text-xs text-white focus:border-amber-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs text-slate-400">Lobby Notes (shown only to selected players)</label>
                <input
                  type="text"
                  maxLength={140}
                  value={queueRoomNotesInput}
                  onChange={(e) => setQueueRoomNotesInput(e.target.value)}
                  placeholder="e.g. Server: SG-1 · Defuse · No snipers"
                  className="mt-1 h-9 w-full rounded-md border border-white/10 bg-[#0A0D12] px-3 text-xs text-white focus:border-amber-500 focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={queueBusy}
                className="rounded-md bg-amber-500 px-4 py-2 text-xs font-semibold text-[#0A0D12] hover:bg-amber-400 disabled:opacity-50 cursor-pointer"
              >
                Save Queue Settings
              </button>

              {/* OBS Queue Overlay URL */}
              <div className="space-y-1.5 border-t border-white/[0.08] pt-4">
                <label className="block text-xs font-semibold text-slate-300">
                  OBS Queue Overlay URL (Never exposes room code)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    readOnly
                    value={`${window.location.origin}/overlay/queue/${streamerProfile.id}?token=${streamerProfile.overlayToken}`}
                    className="h-9 flex-1 rounded-md border border-white/10 bg-[#0A0D12] px-3 font-mono text-[11px] text-slate-300"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      copyText(
                        'queue-obs',
                        `${window.location.origin}/overlay/queue/${streamerProfile.id}?token=${streamerProfile.overlayToken}`
                      )
                    }
                    className="inline-flex h-9 items-center gap-1 rounded-md border border-white/15 px-3 text-xs text-white hover:border-amber-500/40 cursor-pointer"
                  >
                    {copiedKey === 'queue-obs' ? (
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    Copy
                  </button>
                  <a
                    href={`${window.location.origin}/overlay/queue/${streamerProfile.id}?token=${streamerProfile.overlayToken}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex h-9 items-center rounded-md border border-white/15 px-2.5 text-slate-300 hover:text-white"
                    title="Open queue overlay preview"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </div>
              </div>
            </form>

            {/* Live Lobby & Waiting Roster */}
            <div className="space-y-4 lg:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-xs text-slate-400 tabular-nums">
                  Round #{queueState.queue.roundCounter} · In Lobby: {queueState.nowPlaying.length}/
                  {queueState.queue.maxSlotsPerLobby} · Waiting: {queueState.totalWaiting}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={queueBusy || queueState.totalWaiting === 0}
                    onClick={handlePullNext}
                    className="inline-flex items-center gap-1.5 rounded-md bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-[#0A0D12] hover:bg-emerald-400 disabled:opacity-40 cursor-pointer"
                  >
                    <Users className="h-3.5 w-3.5" />
                    Pull Next
                  </button>
                  <button
                    type="button"
                    disabled={queueBusy || queueState.nowPlaying.length === 0}
                    onClick={handleMarkMatchDone}
                    className="inline-flex items-center gap-1.5 rounded-md border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-300 hover:bg-amber-500/25 disabled:opacity-40 cursor-pointer"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Mark Match Done
                  </button>
                </div>
              </div>

              {/* Now Playing */}
              <div className="space-y-1.5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-400">
                  Selected / Playing
                </p>
                {queueState.nowPlaying.length === 0 ? (
                  <p className="rounded-md bg-[#0A0D12] px-3 py-2.5 text-xs text-slate-500">
                    No players pulled yet. Click “Pull Next” when ready for the next custom room.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {queueState.nowPlaying.map((entry) => (
                      <div
                        key={entry.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-emerald-500/25 bg-emerald-500/10 px-3 py-2 text-xs"
                      >
                        <div>
                          <span className="font-semibold text-white">
                            {entry.clanTag ? `[${entry.clanTag}] ` : ''}
                            {entry.ign}
                          </span>
                          <span className="ml-2 font-mono text-[11px] text-emerald-300">
                            {entry.rankLabel} · {entry.status.toUpperCase()}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          {entry.status !== 'playing' && (
                            <button
                              type="button"
                              disabled={queueBusy}
                              onClick={() => handleManageEntry(entry.id, 'playing')}
                              className="rounded border border-emerald-400/40 px-2 py-0.5 text-[11px] text-emerald-200 hover:bg-emerald-500/20 cursor-pointer"
                            >
                              In Room
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={queueBusy}
                            onClick={() => handleManageEntry(entry.id, 'kick')}
                            className="inline-flex items-center gap-1 rounded border border-red-500/35 px-2 py-0.5 text-[11px] text-red-300 hover:bg-red-500/20 cursor-pointer"
                          >
                            <UserMinus className="h-3 w-3" />
                            Kick
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Waiting Queue */}
              <div className="space-y-1.5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Waiting Line (Fairness Sorted)
                </p>
                {queueState.waiting.length === 0 ? (
                  <p className="rounded-md bg-[#0A0D12] px-3 py-2.5 text-xs text-slate-500">
                    Waiting list is empty. Viewers can join from /live or with !join.
                  </p>
                ) : (
                  <div className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
                    {queueState.waiting.map((entry, idx) => (
                      <div
                        key={entry.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-white/[0.06] bg-[#0A0D12] px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <span className="mr-2 font-mono font-bold text-amber-400 tabular-nums">
                            #{entry.position ?? idx + 1}
                          </span>
                          <span className="font-semibold text-white">{entry.ign}</span>
                          <span className="ml-2 font-mono text-[11px] text-slate-400 tabular-nums">
                            {entry.rankLabel} · {entry.gamesPlayedToday}g today
                            {entry.priorityScore > 0 ? ` · +${entry.priorityScore} prio` : ''}
                            {entry.onCooldown ? ' · COOLDOWN' : ''}
                          </span>
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={queueBusy}
                            onClick={() => handleManageEntry(entry.id, 'priority')}
                            className="inline-flex items-center gap-0.5 rounded border border-amber-500/35 px-2 py-0.5 text-[11px] text-amber-300 hover:bg-amber-500/15 cursor-pointer"
                            title="Boost priority"
                          >
                            <Star className="h-3 w-3" />
                            +1
                          </button>
                          <button
                            type="button"
                            disabled={queueBusy}
                            onClick={() => handleManageEntry(entry.id, 'skip')}
                            className="inline-flex items-center gap-0.5 rounded border border-white/15 px-2 py-0.5 text-[11px] text-slate-300 hover:text-white cursor-pointer"
                            title="Skip this turn"
                          >
                            <SkipForward className="h-3 w-3" />
                            Skip
                          </button>
                          <button
                            type="button"
                            disabled={queueBusy}
                            onClick={() => handleManageEntry(entry.id, 'kick')}
                            className="rounded border border-red-500/35 px-2 py-0.5 text-[11px] text-red-300 hover:bg-red-500/15 cursor-pointer"
                          >
                            Kick
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Match-to-VOD Links & ClipSync JSON Export */}
      <section className="rounded-xl border border-white/[0.08] bg-[#121720] p-6 space-y-5">
        <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
          <div>
            <div className="flex items-center gap-2">
              <Film className="h-4 w-4 text-amber-400" />
              <h2 className="font-display text-2xl font-bold text-white">
                Match-to-VOD Links &amp; ClipSync Export
              </h2>
            </div>
            <p className="mt-0.5 text-xs text-slate-400">
              Automatically matches archived Critical Ops games to your stream timestamps with 10s pre/post-roll and exports ClipSync JSON highlight lists.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Manual VOD Session Form */}
          <form onSubmit={handleSaveVodSession} className="space-y-3 rounded-lg border border-white/[0.06] bg-[#0A0D12] p-4 lg:col-span-5">
            <p className="text-xs font-semibold text-white">Link a Stream VOD Session</p>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] text-slate-400">Platform</label>
                <select
                  value={vodPlatform}
                  onChange={(e) => setVodPlatform(e.target.value)}
                  className="mt-1 h-9 w-full rounded-md border border-white/10 bg-[#121720] px-2.5 text-xs text-white"
                >
                  <option value="youtube">YouTube</option>
                  <option value="twitch">Twitch</option>
                  <option value="kick">Kick</option>
                  <option value="custom">Custom</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-slate-400">Stream Title</label>
                <input
                  type="text"
                  maxLength={120}
                  value={vodTitle}
                  onChange={(e) => setVodTitle(e.target.value)}
                  placeholder="Ranked Grind to Spec Ops"
                  className="mt-1 h-9 w-full rounded-md border border-white/10 bg-[#121720] px-2.5 text-xs text-white focus:border-amber-500 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] text-slate-400">VOD URL (YouTube / Twitch)</label>
              <input
                type="url"
                required
                value={vodUrl}
                onChange={(e) => setVodUrl(e.target.value)}
                placeholder="https://www.youtube.com/watch?v=..."
                className="mt-1 h-9 w-full rounded-md border border-white/10 bg-[#121720] px-2.5 font-mono text-xs text-white focus:border-amber-500 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div>
                <label className="block text-[11px] text-slate-400">Stream Start Time</label>
                <input
                  type="datetime-local"
                  required
                  value={vodStartedAt}
                  onChange={(e) => setVodStartedAt(e.target.value)}
                  className="mt-1 h-9 w-full rounded-md border border-white/10 bg-[#121720] px-2.5 font-mono text-[11px] text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400">End Time (Optional)</label>
                <input
                  type="datetime-local"
                  value={vodEndedAt}
                  onChange={(e) => setVodEndedAt(e.target.value)}
                  className="mt-1 h-9 w-full rounded-md border border-white/10 bg-[#121720] px-2.5 font-mono text-[11px] text-white"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={vodSaving || !firebaseUser}
              className="w-full rounded-md bg-amber-500 py-2 text-xs font-semibold text-[#0A0D12] hover:bg-amber-400 disabled:opacity-50 cursor-pointer"
            >
              {vodSaving ? 'Linking VOD...' : 'Save VOD & Match Timestamps'}
            </button>
          </form>

          {/* Linked VOD Sessions & ClipSync Downloads */}
          <div className="space-y-3 lg:col-span-7">
            {vodSessions.length === 0 ? (
              <div className="rounded-lg border border-white/[0.06] bg-[#0A0D12] p-6 text-center text-xs text-slate-500">
                No stream VOD sessions linked yet. Start a live session or add a past VOD URL to generate match timestamps and ClipSync JSON exports.
              </div>
            ) : (
              vodSessions.map((sess) => (
                <div
                  key={sess.id}
                  className="rounded-lg border border-white/[0.08] bg-[#0A0D12] p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-white">
                        {sess.streamTitle}
                      </p>
                      <p className="font-mono text-[11px] text-slate-400">
                        {sess.platform.toUpperCase()} ·{' '}
                        {new Date(sess.startedAt * 1000).toLocaleString()} ·{' '}
                        {sess.matchedMatches.length} matched games
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={clipDownloadingId === sess.id}
                      onClick={() => handleDownloadClipSync(sess.id)}
                      className="inline-flex items-center gap-1.5 rounded-md border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-300 hover:bg-amber-500/25 disabled:opacity-50 cursor-pointer"
                    >
                      <Download className="h-3.5 w-3.5" />
                      {clipDownloadingId === sess.id ? 'Exporting...' : 'Download ClipSync JSON'}
                    </button>
                  </div>

                  {sess.matchedMatches.length > 0 && (
                    <div className="space-y-1 border-t border-white/[0.06] pt-2.5">
                      {sess.matchedMatches.slice(0, 6).map((m) => (
                        <div
                          key={m.matchId}
                          className="flex flex-wrap items-center justify-between gap-2 rounded bg-[#121720] px-2.5 py-1.5 font-mono text-[11px] tabular-nums"
                        >
                          <span className="flex items-center gap-2">
                            <span className="text-amber-400">{m.offsetFormatted}</span>
                            <span className={m.won ? 'text-emerald-400' : 'text-red-400'}>
                              {m.won ? 'W' : 'L'}
                            </span>
                            <span className="font-sans text-slate-200">{m.mapName}</span>
                            <span className="text-slate-500">{m.score}</span>
                            <span className="text-slate-300">
                              {m.kills}/{m.deaths}/{m.assists}
                            </span>
                            {m.copsRating != null && (
                              <span className="text-amber-300">{m.copsRating.toFixed(2)}</span>
                            )}
                          </span>
                          {m.deepLink && (
                            <a
                              href={m.deepLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-sky-400 hover:text-sky-300"
                            >
                              Watch
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      </section>

      {/* Viewer Predictions Arena + Points Leaderboard */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-white/[0.08] bg-[#121720] p-6 lg:col-span-8 space-y-5">
          <div>
            <h2 className="font-display text-2xl font-bold text-white">
              Viewer Match Predictions
            </h2>
            <p className="text-xs text-slate-400">
              Viewers wager community points on Win or Loss before the match starts. Open predictions resolve automatically when the next archived match completes.
            </p>
          </div>

          {firebaseUser && myPlayers.length > 0 && (
            <form onSubmit={handleCreatePrediction} className="flex flex-col gap-2 sm:flex-row">
              <input
                type="text"
                maxLength={120}
                value={predTitle}
                onChange={(e) => setPredTitle(e.target.value)}
                placeholder="Will we win the next ranked match?"
                className="h-9 flex-1 rounded-md border border-white/10 bg-[#0A0D12] px-3 text-xs text-white focus:border-amber-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={predCreating || !predTitle.trim()}
                className="h-9 rounded-md bg-amber-500 px-4 text-xs font-semibold text-[#0A0D12] hover:bg-amber-400 disabled:opacity-50 whitespace-nowrap cursor-pointer"
              >
                {predCreating ? 'Opening...' : 'Open Prediction'}
              </button>
            </form>
          )}

          {!predsFeed || predsFeed.predictions.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500">
              No active viewer predictions yet. Open one before queuing your next game.
            </p>
          ) : (
            <div className="divide-y divide-white/[0.06]">
              {predsFeed.predictions.map((pred) => {
                const totalPool = pred.winPool + pred.lossPool;
                const winPct = totalPool > 0 ? Math.round((pred.winPool / totalPool) * 100) : 50;
                const wager = betAmounts[pred.id] ?? 100;
                const isHost = firebaseUser && pred.ownerUid === firebaseUser.uid;

                return (
                  <div key={pred.id} className="py-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-sm font-semibold text-white">{pred.title}</p>
                        <p className="font-mono text-xs text-slate-400 tabular-nums">
                          {pred.totalBettors} bets · Pool: {formatNumber(totalPool)} pts · Status:{' '}
                          <span
                            className={
                              pred.status === 'open'
                                ? 'text-amber-400'
                                : pred.outcome === 'win'
                                  ? 'text-emerald-400'
                                  : 'text-red-400'
                            }
                          >
                            {pred.status === 'open' ? 'OPEN' : `RESOLVED (${pred.outcome?.toUpperCase()})`}
                          </span>
                        </p>
                      </div>

                      {pred.status === 'open' && isHost && (
                        <div className="flex items-center gap-1.5 text-xs">
                          <span className="text-slate-500">Manual resolve:</span>
                          <button
                            type="button"
                            disabled={betBusyId === pred.id}
                            onClick={() => handleResolvePrediction(pred.id, 'win')}
                            className="rounded border border-emerald-500/35 px-2.5 py-1 text-emerald-300 hover:bg-emerald-500/15 cursor-pointer"
                          >
                            Win
                          </button>
                          <button
                            type="button"
                            disabled={betBusyId === pred.id}
                            onClick={() => handleResolvePrediction(pred.id, 'loss')}
                            className="rounded border border-red-500/35 px-2.5 py-1 text-red-300 hover:bg-red-500/15 cursor-pointer"
                          >
                            Loss
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Split Pool Bar */}
                    <div className="space-y-1">
                      <div className="flex justify-between font-mono text-[11px] tabular-nums">
                        <span className="text-emerald-400">WIN · {formatNumber(pred.winPool)} pts ({winPct}%)</span>
                        <span className="text-red-400">LOSS · {formatNumber(pred.lossPool)} pts ({100 - winPct}%)</span>
                      </div>
                      <div className="flex h-2 w-full overflow-hidden rounded-full bg-red-500/40">
                        <div className="h-full bg-emerald-500" style={{ width: `${winPct}%` }} />
                      </div>
                    </div>

                    {pred.status === 'open' && (
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="number"
                          min={10}
                          max={50000}
                          step={50}
                          value={wager}
                          onChange={(e) =>
                            setBetAmounts((prev) => ({
                              ...prev,
                              [pred.id]: Number(e.target.value) || 100,
                            }))
                          }
                          className="h-8 w-24 rounded-md border border-white/10 bg-[#0A0D12] px-2.5 font-mono text-xs text-white"
                        />
                        <button
                          type="button"
                          disabled={betBusyId === pred.id}
                          onClick={() => handlePlaceBet(pred.id, 'win')}
                          className="h-8 rounded-md bg-emerald-500/20 border border-emerald-500/40 px-3 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/30 cursor-pointer"
                        >
                          Bet WIN
                        </button>
                        <button
                          type="button"
                          disabled={betBusyId === pred.id}
                          onClick={() => handlePlaceBet(pred.id, 'loss')}
                          className="h-8 rounded-md bg-red-500/20 border border-red-500/40 px-3 text-xs font-semibold text-red-300 hover:bg-red-500/30 cursor-pointer"
                        >
                          Bet LOSS
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Points Leaderboard + Chat Bot Tester */}
        <div className="space-y-6 lg:col-span-4">
          <div className="rounded-xl border border-white/[0.08] bg-[#121720] p-5">
            <div className="flex items-center gap-2">
              <Trophy className="h-4 w-4 text-amber-400" />
              <h3 className="font-display text-xl font-bold text-white">
                Top Predictors
              </h3>
            </div>
            <div className="mt-3 divide-y divide-white/[0.06]">
              {(predsFeed?.pointsLeaderboard ?? []).length === 0 ? (
                <p className="text-xs text-slate-500">Sign in to claim your starting 1,000 pts.</p>
              ) : (
                predsFeed!.pointsLeaderboard.map((u, idx) => (
                  <div key={u.uid} className="flex items-center justify-between py-2 text-xs">
                    <span className="text-slate-200">
                      <span className="mr-2 font-mono text-slate-500">#{idx + 1}</span>
                      {u.displayName}
                    </span>
                    <span className="font-mono font-semibold text-amber-400 tabular-nums">
                      {formatNumber(u.points)} pts
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="rounded-xl border border-white/[0.08] bg-[#121720] p-5 space-y-3">
            <div className="flex items-center gap-2">
              <MessageSquare className="h-4 w-4 text-sky-400" />
              <h3 className="font-display text-xl font-bold text-white">
                Twitch / YouTube / Discord Bot
              </h3>
            </div>
            <p className="text-xs text-slate-400">
              Current season stats only · served strictly from PostgreSQL &amp; cache (`POST /api/bot/command`) so active stream chats never burn Critical Ops API quota.
            </p>

            {/* Bot Data Scope Toggle: Ranked Only vs Include Casual */}
            <div className="flex items-center justify-between gap-2 rounded-md border border-white/[0.08] bg-[#0A0D12] p-1">
              <button
                type="button"
                onClick={() => setBotScope('ranked')}
                className={`flex-1 rounded px-2.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  botScope === 'ranked'
                    ? 'bg-amber-500 text-[#0A0D12]'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Ranked Only
              </button>
              <button
                type="button"
                onClick={() => setBotScope('all')}
                className={`flex-1 rounded px-2.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  botScope === 'all'
                    ? 'bg-amber-500 text-[#0A0D12]'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Include Casual
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5 text-[11px]">
              {['!top', '!rank', '!stats', '!lastmatch', '!weapon', '!session', '!queue', '!join'].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => {
                    setBotInput(preset);
                    handleRunBot(preset);
                  }}
                  className="rounded border border-white/10 bg-[#0A0D12] px-2 py-1 font-mono text-slate-300 hover:border-amber-500/40 hover:text-amber-400 cursor-pointer"
                >
                  {preset}
                </button>
              ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleRunBot();
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                value={botInput}
                onChange={(e) => setBotInput(e.target.value)}
                placeholder="!rank <username>"
                className="h-9 flex-1 rounded-md border border-white/10 bg-[#0A0D12] px-3 font-mono text-xs text-white focus:border-amber-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={botLoading}
                className="h-9 rounded-md bg-amber-500 px-3 text-xs font-semibold text-[#0A0D12] hover:bg-amber-400 cursor-pointer"
              >
                Run
              </button>
            </form>

            {botHistory.length > 0 && (
              <div className="space-y-2 border-t border-white/[0.06] pt-3">
                {botHistory.map((item, idx) => (
                  <div key={idx} className="rounded-md bg-[#0A0D12] p-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-amber-400">{item.cmd}</span>
                      <span className="font-mono text-[10px] text-slate-500">
                        {item.scope === 'ranked' ? 'Ranked Only' : 'Ranked + Casual'}
                      </span>
                    </div>
                    <p className="mt-1 text-slate-200">{item.reply}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
