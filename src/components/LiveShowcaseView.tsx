import {
  Bell,
  BellRing,
  Check,
  Clock,
  Coins,
  Copy,
  Dices,
  ExternalLink,
  Eye,
  Flag,
  Flame,
  Lock,
  Radio,
  RefreshCw,
  ShieldCheck,
  ShoppingBag,
  Star,
  Swords,
  Tv,
  Users,
  Zap,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../lib/AuthContext';
import { formatNumber } from '../lib/constants';
import {
  fetchChallenges,
  fetchLiveDirectory,
  fetchLiveDuels,
  fetchMyFollows,
  fetchPredictionsFeed,
  fetchPublicShopItems,
  fetchQueueRoomCode,
  fetchRouletteConfig,
  fetchStreamerQueue,
  followPlayerApi,
  joinChallengeApi,
  joinViewerQueueApi,
  leaveViewerQueueApi,
  placeDuelBetApi,
  placePredictionBet,
  redeemShopItemApi,
  reportStreamerApi,
  triggerRouletteSpinApi,
  unfollowPlayerApi,
  type LiveDuelDto,
  type LiveStreamerItem,
  type PredictionItem,
  type PublicShopItem,
  type RouletteConfigResponse,
  type StreamerChallengeDetail,
  type ViewerQueueStateResponse,
} from '../lib/hubApi';
import { RankEmblem } from './RankEmblem';

interface LiveShowcaseViewProps {
  onSelectPlayerId: (copsUserId: number) => void;
  onOpenAccount: () => void;
  onOpenStreamerStudio: () => void;
  onNotify: (msg: string) => void;
}

const PLATFORM_OPTIONS = [
  { value: 'all', label: 'All Platforms' },
  { value: 'twitch', label: 'Twitch' },
  { value: 'youtube', label: 'YouTube' },
  { value: 'kick', label: 'Kick' },
  { value: 'custom', label: 'Custom' },
];

const LANGUAGE_OPTIONS = ['ALL', 'EN', 'HI', 'ES', 'PT', 'RU', 'TR'];

function isSafeExternalUrl(url: string | null | undefined): url is string {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function getPlatformBadgeClass(platform: string) {
  switch (platform) {
    case 'twitch':
      return 'border-purple-500/35 bg-purple-500/15 text-purple-300';
    case 'youtube':
      return 'border-red-500/35 bg-red-500/15 text-red-300';
    case 'kick':
      return 'border-emerald-500/35 bg-emerald-500/15 text-emerald-300';
    default:
      return 'border-sky-500/35 bg-sky-500/15 text-sky-300';
  }
}

function resolveWatchUrl(streamer: LiveStreamerItem): string | null {
  if (isSafeExternalUrl(streamer.liveState.streamUrl)) return streamer.liveState.streamUrl;
  if (streamer.twitchLogin) return `https://twitch.tv/${encodeURIComponent(streamer.twitchLogin)}`;
  if (streamer.youtubeHandle) {
    const clean = streamer.youtubeHandle.replace(/^@/, '');
    return `https://www.youtube.com/@${encodeURIComponent(clean)}/live`;
  }
  if (streamer.youtubeChannelId) {
    return `https://www.youtube.com/channel/${encodeURIComponent(streamer.youtubeChannelId)}/live`;
  }
  if (streamer.kickSlug) return `https://kick.com/${encodeURIComponent(streamer.kickSlug)}`;
  if (isSafeExternalUrl(streamer.customStreamUrl)) return streamer.customStreamUrl;
  return null;
}

export function LiveShowcaseView({
  onSelectPlayerId,
  onOpenAccount,
  onOpenStreamerStudio,
  onNotify,
}: LiveShowcaseViewProps) {
  const { firebaseUser, account, myPlayers, getIdToken, signInWithGoogle, refreshAccount } = useAuth();
  const hasVerifiedIgn = useMemo(() => myPlayers.some((p) => p.isVerified), [myPlayers]);

  const [platformFilter, setPlatformFilter] = useState('all');
  const [languageFilter, setLanguageFilter] = useState('ALL');
  const [queueOpenOnly, setQueueOpenOnly] = useState(false);

  const [liveList, setLiveList] = useState<LiveStreamerItem[]>([]);
  const [offlineList, setOfflineList] = useState<LiveStreamerItem[]>([]);
  const [totalApproved, setTotalApproved] = useState(0);
  const [loading, setLoading] = useState(true);
  const [spotlightId, setSpotlightId] = useState<number | null>(null);

  // Queue state for spotlighted streamer
  const [queueState, setQueueState] = useState<ViewerQueueStateResponse | null>(null);
  const [queueBusy, setQueueBusy] = useState(false);
  const [revealedRoom, setRevealedRoom] = useState<{
    queueId: number;
    roomCode: string | null;
    roomNotes: string | null;
  } | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [reportingId, setReportingId] = useState<number | null>(null);

  // Active streamer predictions state
  const [openPredictions, setOpenPredictions] = useState<PredictionItem[]>([]);
  const [predStake, setPredStake] = useState<number>(100);
  const [predBusyId, setPredBusyId] = useState<number | null>(null);

  // Phase 2: Follow toggle, Points Shop & Active Challenges for spotlighted streamer
  const [followedIds, setFollowedIds] = useState<Set<number>>(new Set());
  const [followBusy, setFollowBusy] = useState(false);
  const [spotlightShopItems, setSpotlightShopItems] = useState<PublicShopItem[]>([]);
  const [shopNote, setShopNote] = useState('');
  const [redeemBusyId, setRedeemBusyId] = useState<number | null>(null);
  const [spotlightChallenges, setSpotlightChallenges] = useState<StreamerChallengeDetail[]>([]);
  const [challengeBusyId, setChallengeBusyId] = useState<number | null>(null);
  const [spotlightDuels, setSpotlightDuels] = useState<LiveDuelDto[]>([]);
  const [duelBusyId, setDuelBusyId] = useState<number | null>(null);
  const [spotlightRoulette, setSpotlightRoulette] = useState<RouletteConfigResponse | null>(null);
  const [rouletteSpinning, setRouletteSpinning] = useState(false);

  const loadDirectory = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchLiveDirectory({
        platform: platformFilter,
        language: languageFilter,
        queueOpen: queueOpenOnly,
      });
      setLiveList(res.live);
      setOfflineList(res.offline);
      setTotalApproved(res.totalApproved);
      setSpotlightId((prev) => {
        if (prev && res.live.some((s) => s.id === prev)) return prev;
        return res.live[0]?.id ?? null;
      });
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to load live creators.');
    } finally {
      setLoading(false);
    }
  }, [platformFilter, languageFilter, queueOpenOnly, onNotify]);

  useEffect(() => {
    loadDirectory();
    const timer = window.setInterval(loadDirectory, 45_000);
    return () => window.clearInterval(timer);
  }, [loadDirectory]);

  const spotlight = useMemo(
    () => liveList.find((s) => s.id === spotlightId) ?? liveList[0] ?? null,
    [liveList, spotlightId]
  );

  const loadSpotlightQueue = useCallback(async () => {
    if (!spotlight) {
      setQueueState(null);
      return;
    }
    try {
      const token = firebaseUser ? await getIdToken() : null;
      const res = await fetchStreamerQueue(spotlight.id, token);
      setQueueState(res);
    } catch {
      setQueueState(null);
    }
  }, [spotlight, firebaseUser, getIdToken]);

  const loadPredictions = useCallback(async () => {
    try {
      const feed = await fetchPredictionsFeed();
      setOpenPredictions(feed.predictions.filter((p) => p.status === 'open'));
    } catch {
      // Non-fatal
    }
  }, []);

  useEffect(() => {
    loadPredictions();
    const timer = window.setInterval(loadPredictions, 25_000);
    return () => window.clearInterval(timer);
  }, [loadPredictions]);

  const spotlightPredictions = useMemo(() => {
    if (!spotlight) return [];
    return openPredictions.filter((p) => p.copsUserId === spotlight.copsUserId);
  }, [openPredictions, spotlight]);

  const handleQuickBet = async (predictionId: number, choice: 'win' | 'loss') => {
    if (!firebaseUser) {
      await signInWithGoogle();
      return;
    }
    const token = await getIdToken();
    if (!token) return;
    setPredBusyId(predictionId);
    try {
      await placePredictionBet(token, predictionId, { choice, amount: predStake });
      onNotify(`Wagered ${formatNumber(predStake)} pts on ${choice.toUpperCase()}!`);
      await Promise.all([loadPredictions(), refreshAccount()]);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to place wager.');
    } finally {
      setPredBusyId(null);
    }
  };

  useEffect(() => {
    setRevealedRoom(null);
    loadSpotlightQueue();
    if (!spotlight) return;
    const timer = window.setInterval(loadSpotlightQueue, 12_000);
    return () => window.clearInterval(timer);
  }, [spotlight, loadSpotlightQueue]);

  // Load user's followed player IDs
  useEffect(() => {
    let active = true;
    if (!firebaseUser) {
      setFollowedIds(new Set());
      return;
    }
    (async () => {
      try {
        const token = await getIdToken();
        if (!token || !active) return;
        const res = await fetchMyFollows(token);
        if (active) {
          setFollowedIds(new Set(res.follows.map((f) => f.targetCopsUserId)));
        }
      } catch {
        // Non-fatal
      }
    })();
    return () => {
      active = false;
    };
  }, [firebaseUser, getIdToken]);

  // Load spotlighted streamer's Points Shop, Challenges, Live Duels & Chat Roulette
  const loadSpotlightEconomy = useCallback(async () => {
    if (!spotlight) {
      setSpotlightShopItems([]);
      setSpotlightChallenges([]);
      setSpotlightDuels([]);
      setSpotlightRoulette(null);
      return;
    }
    try {
      const token = firebaseUser ? await getIdToken() : null;
      const [shopRes, chRes, duelsRes, rouletteRes] = await Promise.all([
        fetchPublicShopItems(spotlight.id),
        fetchChallenges(token),
        fetchLiveDuels(token).catch(() => ({ duels: [] })),
        fetchRouletteConfig(spotlight.id).catch(() => null),
      ]);
      setSpotlightShopItems(shopRes.items.filter((i) => i.isActive));
      setSpotlightChallenges(
        chRes.challenges.filter((c) => c.streamerId === spotlight.id && c.status === 'active')
      );
      setSpotlightDuels(
        duelsRes.duels.filter(
          (d) =>
            (d.status === 'active' || d.status === 'pending') &&
            (d.playerACopsId === spotlight.copsUserId || d.playerBCopsId === spotlight.copsUserId)
        )
      );
      setSpotlightRoulette(rouletteRes);
    } catch {
      // Non-fatal
    }
  }, [spotlight, firebaseUser, getIdToken]);

  useEffect(() => {
    loadSpotlightEconomy();
  }, [loadSpotlightEconomy]);

  const handleDuelBet = async (duel: LiveDuelDto, side: 'a' | 'b') => {
    if (!firebaseUser) {
      await signInWithGoogle();
      return;
    }
    const token = await getIdToken();
    if (!token) return;
    setDuelBusyId(duel.id);
    try {
      await placeDuelBetApi(token, duel.id, side, predStake);
      const target = side === 'a' ? duel.playerAIgn : duel.playerBIgn;
      onNotify(`Wagered ${formatNumber(predStake)} pts on ${target} in "${duel.title}"!`);
      await Promise.all([loadSpotlightEconomy(), refreshAccount()]);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to place duel wager.');
    } finally {
      setDuelBusyId(null);
    }
  };

  const handleViewerRouletteSpin = async () => {
    if (!spotlight) return;
    if (!firebaseUser) {
      await signInWithGoogle();
      return;
    }
    const token = await getIdToken();
    if (!token) return;
    setRouletteSpinning(true);
    try {
      const res = await triggerRouletteSpinApi(token, spotlight.id);
      onNotify(
        `Chat Roulette spun for ${spotlight.displayName}: "${res.spin.option.label}"${
          res.costPaid > 0 ? ` (-${formatNumber(res.costPaid)} pts)` : ''
        }!`
      );
      await Promise.all([loadSpotlightEconomy(), refreshAccount()]);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to spin Chat Roulette.');
    } finally {
      setRouletteSpinning(false);
    }
  };

  const handleToggleFollow = async (copsUserId: number, displayName: string) => {
    if (!firebaseUser) {
      await signInWithGoogle();
      return;
    }
    const token = await getIdToken();
    if (!token) return;
    setFollowBusy(true);
    try {
      const isFollowing = followedIds.has(copsUserId);
      if (isFollowing) {
        await unfollowPlayerApi(token, copsUserId);
        setFollowedIds((prev) => {
          const next = new Set(prev);
          next.delete(copsUserId);
          return next;
        });
        onNotify(`Unfollowed ${displayName}.`);
      } else {
        await followPlayerApi(token, copsUserId);
        setFollowedIds((prev) => new Set(prev).add(copsUserId));
        onNotify(`Following ${displayName} for live & rank-up alerts.`);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to update follow state.');
    } finally {
      setFollowBusy(false);
    }
  };

  const handleQuickRedeem = async (item: PublicShopItem) => {
    if (!firebaseUser) {
      await signInWithGoogle();
      return;
    }
    const token = await getIdToken();
    if (!token) return;
    setRedeemBusyId(item.id);
    try {
      const res = await redeemShopItemApi(token, item.id, shopNote.trim());
      setShopNote('');
      await Promise.all([refreshAccount(), loadSpotlightQueue()]);
      onNotify(
        res.priorityAppliedNow
          ? `Redeemed ${item.title}! +10 priority applied to your active queue spot.`
          : res.priorityPassSaved
            ? `Redeemed ${item.title}! Priority Pass saved for your next queue join.`
            : `Redeemed ${item.title} for ${formatNumber(item.costPoints)} pts!`
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to redeem reward.');
    } finally {
      setRedeemBusyId(null);
    }
  };

  const handleJoinChallenge = async (challengeId: number) => {
    if (!firebaseUser) {
      await signInWithGoogle();
      return;
    }
    if (!hasVerifiedIgn) {
      onNotify('Verify your Critical Ops IGN in Account before joining challenges.');
      onOpenAccount();
      return;
    }
    const token = await getIdToken();
    if (!token) return;
    setChallengeBusyId(challengeId);
    try {
      await joinChallengeApi(token, challengeId);
      await loadSpotlightEconomy();
      onNotify('Joined Beat the Streamer challenge! Your archived ranked matches now count.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to join challenge.');
    } finally {
      setChallengeBusyId(null);
    }
  };

  const handleJoinQueue = async () => {
    if (!queueState) return;
    if (!firebaseUser) {
      await signInWithGoogle();
      return;
    }
    if (!hasVerifiedIgn) {
      onNotify('Verify your Critical Ops IGN in Account before joining viewer queues.');
      onOpenAccount();
      return;
    }
    const token = await getIdToken();
    if (!token) return;
    setQueueBusy(true);
    try {
      const updated = await joinViewerQueueApi(token, queueState.queue.id);
      setQueueState(updated);
      onNotify('Joined viewer queue!');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to join viewer queue.');
    } finally {
      setQueueBusy(false);
    }
  };

  const handleLeaveQueue = async () => {
    if (!queueState) return;
    const token = await getIdToken();
    if (!token) return;
    setQueueBusy(true);
    try {
      const updated = await leaveViewerQueueApi(token, queueState.queue.id);
      setQueueState(updated);
      setRevealedRoom(null);
      onNotify('Left viewer queue.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to leave viewer queue.');
    } finally {
      setQueueBusy(false);
    }
  };

  const handleRevealRoomCode = async () => {
    if (!queueState) return;
    const token = await getIdToken();
    if (!token) return;
    setQueueBusy(true);
    try {
      const res = await fetchQueueRoomCode(token, queueState.queue.id);
      setRevealedRoom({
        queueId: res.queueId,
        roomCode: res.roomCode,
        roomNotes: res.roomNotes,
      });
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Room code is only visible to selected players.');
    } finally {
      setQueueBusy(false);
    }
  };

  const handleCopyRoomCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1800);
      onNotify('Private room code copied.');
    } catch {
      // Ignore
    }
  };

  const handleReportStreamer = async (streamerId: number) => {
    setReportingId(streamerId);
    try {
      await reportStreamerApi(streamerId);
      onNotify('Report submitted for admin review.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to submit report.');
    } finally {
      setReportingId(null);
    }
  };

  const twitchParent =
    (import.meta.env.VITE_TWITCH_PARENT as string | undefined)?.trim() ||
    window.location.hostname;

  const renderEmbedPlayer = (streamer: LiveStreamerItem) => {
    const { platform, embedId } = streamer.liveState;
    const externalUrl = resolveWatchUrl(streamer);

    if (platform === 'twitch' && embedId) {
      const src = `https://player.twitch.tv/?channel=${encodeURIComponent(embedId)}&parent=${encodeURIComponent(twitchParent)}&muted=true`;
      return (
        <iframe
          src={src}
          title={`${streamer.displayName} on Twitch`}
          allowFullScreen
          className="h-full w-full border-0"
        />
      );
    }

    if (platform === 'youtube' && embedId && embedId.length >= 8 && !embedId.startsWith('http')) {
      const src = `https://www.youtube.com/embed/${encodeURIComponent(embedId)}?autoplay=0&rel=0`;
      return (
        <iframe
          src={src}
          title={`${streamer.displayName} on YouTube`}
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen
          className="h-full w-full border-0"
        />
      );
    }

    if (platform === 'kick' && embedId) {
      const src = `https://player.kick.com/${encodeURIComponent(embedId)}`;
      return (
        <iframe
          src={src}
          title={`${streamer.displayName} on Kick`}
          allowFullScreen
          className="h-full w-full border-0"
        />
      );
    }

    return (
      <div className="flex h-full w-full flex-col items-center justify-center bg-[#080B10] p-6 text-center">
        <Tv className="h-10 w-10 text-amber-400" />
        <p className="mt-3 font-display text-xl font-bold text-white">
          {streamer.displayName} is Live
        </p>
        <p className="mt-1 max-w-md text-xs text-slate-400">
          {streamer.liveState.streamTitle || 'Watch live Critical Ops gameplay on the creator’s channel.'}
        </p>
        {externalUrl && (
          <a
            href={externalUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-4 inline-flex items-center gap-1.5 rounded-md bg-amber-500 px-4 py-2 text-xs font-semibold text-[#0A0D12] hover:bg-amber-400"
          >
            Watch Stream
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-8 pb-16">
      {/* Header */}
      <section className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
        <div>
          <div className="inline-flex items-center gap-2 font-mono text-xs font-semibold uppercase tracking-wider text-amber-400">
            <Radio className="h-3.5 w-3.5" />
            Live Critical Ops Showcase
          </div>
          <h1 className="mt-1 font-display text-4xl font-bold tracking-tight text-white">
            Live Streamers &amp; Viewer Queues
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-400">
            Watch verified Critical Ops creators across Twitch, YouTube, and Kick with real-time MMR, C-Ops Rating, and fair anti-snipe viewer queues.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={loadDirectory}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-md border border-white/15 bg-[#121720] px-3 py-2 text-xs font-medium text-slate-200 hover:border-amber-500/40 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={onOpenStreamerStudio}
            className="inline-flex items-center gap-1.5 rounded-md bg-amber-500 px-3.5 py-2 text-xs font-semibold text-[#0A0D12] hover:bg-amber-400 cursor-pointer"
          >
            <Tv className="h-3.5 w-3.5" />
            Streamer Studio
          </button>
        </div>
      </section>

      {/* Filters */}
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#121720] px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          {PLATFORM_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => setPlatformFilter(opt.value)}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                platformFilter === opt.value
                  ? 'bg-amber-500 text-[#0A0D12]'
                  : 'border border-white/10 bg-[#0A0D12] text-slate-300 hover:text-white'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            value={languageFilter}
            onChange={(e) => setLanguageFilter(e.target.value)}
            aria-label="Filter by stream language"
            className="h-8 rounded-md border border-white/10 bg-[#0A0D12] px-2.5 text-xs text-white"
          >
            {LANGUAGE_OPTIONS.map((langCode) => (
              <option key={langCode} value={langCode}>
                {langCode === 'ALL' ? 'All Languages' : langCode}
              </option>
            ))}
          </select>

          <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={queueOpenOnly}
              onChange={(e) => setQueueOpenOnly(e.target.checked)}
              className="h-3.5 w-3.5 accent-amber-500"
            />
            Viewer Queue Open
          </label>
        </div>
      </section>

      {/* Theater Spotlight + Live C-Ops Stats & Queue Sidebar */}
      {spotlight ? (
        <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Theater Player */}
          <div className="lg:col-span-8 space-y-4">
            <div className="overflow-hidden rounded-xl border border-white/[0.08] bg-[#080B10]">
              <div className="aspect-video w-full">{renderEmbedPlayer(spotlight)}</div>

              <div className="flex flex-col justify-between gap-3 border-t border-white/[0.08] bg-[#121720] p-4 sm:flex-row sm:items-center">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded bg-red-500/20 px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-red-400">
                      LIVE
                    </span>
                    <span
                      className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase ${getPlatformBadgeClass(
                        spotlight.liveState.platform
                      )}`}
                    >
                      {spotlight.liveState.platform}
                    </span>
                    {spotlight.isFeatured && (
                      <span className="inline-flex items-center gap-1 font-mono text-[10px] font-semibold text-amber-400">
                        <Star className="h-3 w-3" />
                        FEATURED
                      </span>
                    )}
                    {spotlight.liveState.viewerCount > 0 && (
                      <span className="inline-flex items-center gap-1 font-mono text-xs text-slate-300 tabular-nums">
                        <Eye className="h-3.5 w-3.5 text-slate-400" />
                        {formatNumber(spotlight.liveState.viewerCount)}
                      </span>
                    )}
                  </div>
                  <h2 className="truncate font-display text-2xl font-bold text-white">
                    {spotlight.displayName}
                  </h2>
                  <p className="truncate text-xs text-slate-400">
                    {spotlight.liveState.streamTitle || 'Playing Critical Ops'}
                  </p>
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={followBusy}
                    onClick={() => handleToggleFollow(spotlight.copsUserId, spotlight.displayName)}
                    className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      followedIds.has(spotlight.copsUserId)
                        ? 'border-amber-500/45 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25'
                        : 'border-white/15 bg-[#0A0D12] text-slate-200 hover:border-amber-500/40 hover:text-white'
                    }`}
                  >
                    {followedIds.has(spotlight.copsUserId) ? (
                      <>
                        <BellRing className="h-3.5 w-3.5" />
                        Following
                      </>
                    ) : (
                      <>
                        <Bell className="h-3.5 w-3.5" />
                        Follow Alerts
                      </>
                    )}
                  </button>
                  {resolveWatchUrl(spotlight) && (
                    <a
                      href={resolveWatchUrl(spotlight)!}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-md border border-white/15 bg-[#0A0D12] px-3 py-1.5 text-xs font-medium text-white hover:border-amber-500/40"
                    >
                      Watch on {spotlight.liveState.platform}
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  )}
                  <button
                    type="button"
                    disabled={reportingId === spotlight.id}
                    onClick={() => handleReportStreamer(spotlight.id)}
                    className="inline-flex items-center gap-1 rounded-md border border-white/10 px-2.5 py-1.5 text-[11px] text-slate-400 hover:border-red-500/35 hover:text-red-300 cursor-pointer"
                    title="Report if streamer is not playing Critical Ops"
                  >
                    <Flag className="h-3 w-3" />
                    Not Playing C-Ops?
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Live C-Ops Stats + Viewer Queue Sidebar */}
          <div className="lg:col-span-4 space-y-5">
            {/* Live C-Ops Stats */}
            <div className="rounded-xl border border-white/[0.08] bg-[#121720] p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <RankEmblem rank={spotlight.copsStats?.rank ?? 0} size={38} />
                  <div className="min-w-0">
                    <button
                      type="button"
                      onClick={() => onSelectPlayerId(spotlight.copsUserId)}
                      className="truncate text-left font-display text-lg font-bold text-white hover:text-amber-400 cursor-pointer"
                    >
                      {spotlight.copsStats?.clanTag ? `[${spotlight.copsStats.clanTag}] ` : ''}
                      {spotlight.copsStats?.username ?? spotlight.displayName}
                    </button>
                    <p className="font-mono text-xs text-slate-400 tabular-nums">
                      {spotlight.copsStats?.rankLabel ?? 'Unranked'} ·{' '}
                      {formatNumber(spotlight.copsStats?.mmr ?? 0)} MMR
                    </p>
                  </div>
                </div>
                <span title="Verified IGN" className="shrink-0">
                  <ShieldCheck className="h-4 w-4 text-emerald-400" />
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2 rounded-lg border border-white/[0.06] bg-[#0A0D12] p-3 text-center">
                <div>
                  <p className="text-[10px] uppercase text-slate-500">Rating</p>
                  <p className="mt-0.5 font-mono text-base font-bold text-amber-400 tabular-nums">
                    {spotlight.copsStats?.avgCopsRating != null
                      ? spotlight.copsStats.avgCopsRating.toFixed(2)
                      : '—'}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] uppercase text-slate-500">Consistency</p>
                  <p className="mt-0.5 font-mono text-base font-bold text-white tabular-nums">
                    {spotlight.copsStats?.consistencyScore != null
                      ? `${spotlight.copsStats.consistencyScore}`
                      : '—'}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] uppercase text-slate-500">Today W-L</p>
                  <p className="mt-0.5 font-mono text-base font-bold tabular-nums">
                    <span className="text-emerald-400">{spotlight.copsStats?.todayWins ?? 0}</span>
                    <span className="text-slate-600">-</span>
                    <span className="text-red-400">{spotlight.copsStats?.todayLosses ?? 0}</span>
                  </p>
                </div>
              </div>

              {(spotlight.copsStats?.recentMatches ?? []).length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Last 5 Matches
                  </p>
                  <div className="space-y-1">
                    {spotlight.copsStats!.recentMatches.slice(0, 5).map((m) => (
                      <div
                        key={m.matchId}
                        className="flex items-center justify-between rounded-md bg-[#0A0D12] px-2.5 py-1.5 font-mono text-[11px] tabular-nums"
                      >
                        <span className="flex items-center gap-2 truncate">
                          <span
                            className={`font-bold ${m.won ? 'text-emerald-400' : 'text-red-400'}`}
                          >
                            {m.won ? 'W' : 'L'}
                          </span>
                          <span className="truncate font-sans text-slate-200">{m.mapName}</span>
                          <span className="text-slate-500">{m.score}</span>
                        </span>
                        <span className="shrink-0 text-slate-300">
                          {m.kills}/{m.deaths}/{m.assists}
                          {m.rating != null && (
                            <span className="ml-2 font-semibold text-amber-400">
                              {m.rating.toFixed(2)}
                            </span>
                          )}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={() => onSelectPlayerId(spotlight.copsUserId)}
                className="w-full rounded-md border border-white/15 bg-[#0A0D12] py-2 text-xs font-semibold text-slate-200 hover:border-amber-500/40 hover:text-white cursor-pointer"
              >
                Inspect Full C-Ops Profile
              </button>
            </div>

            {/* Interactive Viewer Queue */}
            {queueState && (
              <div className="rounded-xl border border-white/[0.08] bg-[#121720] p-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Users className="h-4 w-4 text-amber-400" />
                    <h3 className="font-display text-lg font-bold text-white">Viewer Queue</h3>
                  </div>
                  <span
                    className={`font-mono text-[11px] font-bold uppercase ${
                      queueState.queue.status === 'open'
                        ? 'text-emerald-400'
                        : queueState.queue.status === 'paused'
                          ? 'text-amber-400'
                          : 'text-slate-500'
                    }`}
                  >
                    {queueState.queue.status}
                  </span>
                </div>

                {/* Now Playing */}
                {queueState.nowPlaying.length > 0 && (
                  <div className="space-y-1">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-400">
                      In Lobby ({queueState.nowPlaying.length}/{queueState.queue.maxSlotsPerLobby})
                    </p>
                    <div className="space-y-1">
                      {queueState.nowPlaying.map((p) => (
                        <div
                          key={p.id}
                          className="flex items-center justify-between rounded bg-emerald-500/10 px-2.5 py-1 text-xs"
                        >
                          <span className="truncate font-medium text-white">{p.ign}</span>
                          <span className="font-mono text-[10px] text-emerald-300">
                            {p.rankLabel}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Waiting summary */}
                <div className="flex items-center justify-between rounded-md bg-[#0A0D12] px-3 py-2 text-xs">
                  <span className="text-slate-400">Waiting in line</span>
                  <span className="font-mono font-bold text-white tabular-nums">
                    {queueState.totalWaiting} players
                  </span>
                </div>

                {queueState.callerAccess.myEntry && (
                  <div className="rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                    Your status:{' '}
                    <strong className="uppercase">{queueState.callerAccess.myEntry.status}</strong>
                    {queueState.callerAccess.myPosition != null && (
                      <span className="ml-1 font-mono font-bold">
                        (Position #{queueState.callerAccess.myPosition})
                      </span>
                    )}
                  </div>
                )}

                {/* Anti-Snipe Private Room Code Reveal (ONLY for owner or selected/playing) */}
                {queueState.callerAccess.canViewRoomCode && queueState.queue.hasRoomCode && (
                  <div className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 p-3 space-y-2">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
                      <Lock className="h-3.5 w-3.5" />
                      You’re Selected — Private Lobby Access
                    </div>
                    {revealedRoom && revealedRoom.queueId === queueState.queue.id ? (
                      <div className="space-y-1.5">
                        <div className="flex items-center gap-2">
                          <code className="flex-1 rounded bg-[#0A0D12] px-2.5 py-1.5 font-mono text-sm font-bold text-white">
                            {revealedRoom.roomCode || 'No code set'}
                          </code>
                          {revealedRoom.roomCode && (
                            <button
                              type="button"
                              onClick={() => handleCopyRoomCode(revealedRoom.roomCode!)}
                              className="inline-flex h-8 items-center gap-1 rounded-md border border-white/15 bg-[#0A0D12] px-2.5 text-xs text-white hover:border-amber-500/40 cursor-pointer"
                            >
                              {copiedCode ? (
                                <Check className="h-3.5 w-3.5 text-emerald-400" />
                              ) : (
                                <Copy className="h-3.5 w-3.5" />
                              )}
                              Copy
                            </button>
                          )}
                        </div>
                        {revealedRoom.roomNotes && (
                          <p className="text-[11px] text-emerald-200/90">{revealedRoom.roomNotes}</p>
                        )}
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={queueBusy}
                        onClick={handleRevealRoomCode}
                        className="w-full rounded-md bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-[#0A0D12] hover:bg-emerald-400 disabled:opacity-50 cursor-pointer"
                      >
                        Reveal Private Room Code
                      </button>
                    )}
                  </div>
                )}

                {/* Join / Leave CTA */}
                {!queueState.callerAccess.isOwner && (
                  <div className="pt-1">
                    {queueState.callerAccess.myEntry ? (
                      <button
                        type="button"
                        disabled={queueBusy}
                        onClick={handleLeaveQueue}
                        className="w-full rounded-md border border-red-500/35 bg-red-500/10 py-2 text-xs font-semibold text-red-300 hover:bg-red-500/20 disabled:opacity-50 cursor-pointer"
                      >
                        Leave Viewer Queue
                      </button>
                    ) : queueState.queue.status === 'open' ? (
                      <button
                        type="button"
                        disabled={queueBusy}
                        onClick={handleJoinQueue}
                        className="w-full rounded-md bg-amber-500 py-2 text-xs font-semibold text-[#0A0D12] hover:bg-amber-400 disabled:opacity-50 cursor-pointer"
                      >
                        {!firebaseUser
                          ? 'Sign In to Join Queue'
                          : !hasVerifiedIgn
                            ? 'Verify IGN to Join Queue'
                            : 'Join Viewer Queue'}
                      </button>
                    ) : (
                      <p className="text-center text-xs text-slate-500">
                        Queue is currently {queueState.queue.status}.
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Active Streamer Predictions Widget */}
            {spotlightPredictions.length > 0 && (
              <div className="rounded-xl border border-amber-500/30 bg-[#121720] p-5 space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Coins className="h-4 w-4 text-amber-400" />
                    <h3 className="font-display text-lg font-bold text-white">
                      Active Prediction
                    </h3>
                  </div>
                  <Link
                    to="/community/predictions"
                    className="text-[11px] font-medium text-amber-400 hover:text-amber-300"
                  >
                    All Markets →
                  </Link>
                </div>

                {account && (
                  <div className="flex items-center justify-between rounded-md bg-[#0A0D12] px-3 py-1.5 text-[11px]">
                    <span className="text-slate-400">Your balance</span>
                    <span className="font-mono font-semibold text-amber-400 tabular-nums">
                      {formatNumber(account.points)} pts
                    </span>
                  </div>
                )}

                <div className="flex items-center gap-1.5">
                  {[50, 100, 250, 500].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setPredStake(amt)}
                      className={`flex-1 rounded py-1 font-mono text-[11px] font-semibold transition-colors cursor-pointer ${
                        predStake === amt
                          ? 'bg-amber-500 text-[#0A0D12]'
                          : 'border border-white/10 bg-[#0A0D12] text-slate-300 hover:text-white'
                      }`}
                    >
                      {amt}
                    </button>
                  ))}
                </div>

                <div className="space-y-3">
                  {spotlightPredictions.map((pred) => {
                    const total = pred.winPool + pred.lossPool;
                    const winPct = total > 0 ? Math.round((pred.winPool / total) * 100) : 50;
                    return (
                      <div
                        key={pred.id}
                        className="rounded-lg border border-white/[0.07] bg-[#0A0D12] p-3 space-y-2.5"
                      >
                        <p className="text-xs font-semibold text-white">{pred.title}</p>

                        <div className="space-y-1">
                          <div className="flex items-center justify-between font-mono text-[10px] tabular-nums">
                            <span className="text-emerald-400">
                              WIN {winPct}% ({formatNumber(pred.winPool)})
                            </span>
                            <span className="text-red-400">
                              LOSS {100 - winPct}% ({formatNumber(pred.lossPool)})
                            </span>
                          </div>
                          <div className="flex h-1.5 overflow-hidden rounded-full bg-red-500/35">
                            <div
                              className="bg-emerald-400 transition-all"
                              style={{ width: `${winPct}%` }}
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            disabled={predBusyId === pred.id}
                            onClick={() => handleQuickBet(pred.id, 'win')}
                            className="rounded-md bg-emerald-500/20 border border-emerald-500/40 py-1.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/30 disabled:opacity-50 cursor-pointer"
                          >
                            Bet WIN ({predStake})
                          </button>
                          <button
                            type="button"
                            disabled={predBusyId === pred.id}
                            onClick={() => handleQuickBet(pred.id, 'loss')}
                            className="rounded-md bg-red-500/20 border border-red-500/40 py-1.5 text-xs font-semibold text-red-300 hover:bg-red-500/30 disabled:opacity-50 cursor-pointer"
                          >
                            Bet LOSS ({predStake})
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Live Duel Betting Widget */}
            {spotlightDuels.length > 0 && (
              <div className="rounded-xl border border-amber-500/30 bg-[#121720] p-5 space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Swords className="h-4 w-4 text-amber-400" />
                    <h3 className="font-display text-lg font-bold text-white">Live Duel</h3>
                  </div>
                  <Link
                    to="/community/predictions"
                    className="text-[11px] font-medium text-amber-400 hover:text-amber-300"
                  >
                    All Duels →
                  </Link>
                </div>

                {spotlightDuels.map((duel) => (
                  <div
                    key={duel.id}
                    className="rounded-lg border border-white/[0.07] bg-[#0A0D12] p-3 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-semibold text-white truncate">{duel.title}</p>
                      <span className="font-mono text-[10px] uppercase text-amber-400 shrink-0">
                        {duel.metric.replace(/_/g, ' ')}
                      </span>
                    </div>

                    <div className="flex items-center justify-between font-mono text-xs font-bold tabular-nums">
                      <span className="text-amber-300">
                        {duel.playerAIgn}: {duel.scoreA}
                      </span>
                      <span className="text-sky-300">
                        {duel.playerBIgn}: {duel.scoreB}
                      </span>
                    </div>

                    <div className="space-y-1">
                      <div className="flex justify-between font-mono text-[10px] tabular-nums text-slate-400">
                        <span>{duel.pctA}%</span>
                        <span>Pool {formatNumber(duel.totalPool)} pts</span>
                        <span>{duel.pctB}%</span>
                      </div>
                      <div className="flex h-1.5 overflow-hidden rounded-full bg-sky-500/50">
                        <div className="bg-amber-400" style={{ width: `${duel.pctA}%` }} />
                      </div>
                    </div>

                    {duel.myBet ? (
                      <p className="font-mono text-[11px] text-emerald-400">
                        Backed {duel.myBet.pickedSide === 'a' ? duel.playerAIgn : duel.playerBIgn} (
                        {formatNumber(duel.myBet.amount)} pts)
                      </p>
                    ) : (
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          disabled={duelBusyId === duel.id}
                          onClick={() => handleDuelBet(duel, 'a')}
                          className="rounded-md border border-amber-500/40 bg-amber-500/15 py-1.5 text-[11px] font-semibold text-amber-300 hover:bg-amber-500/25 truncate px-2 cursor-pointer"
                        >
                          Bet {duel.playerAIgn} ({predStake})
                        </button>
                        <button
                          type="button"
                          disabled={duelBusyId === duel.id}
                          onClick={() => handleDuelBet(duel, 'b')}
                          className="rounded-md border border-sky-500/40 bg-sky-500/15 py-1.5 text-[11px] font-semibold text-sky-300 hover:bg-sky-500/25 truncate px-2 cursor-pointer"
                        >
                          Bet {duel.playerBIgn} ({predStake})
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* Chat Roulette Spin Wheel Panel */}
            {spotlightRoulette && spotlight && (
              <div className="rounded-xl border border-pink-500/25 bg-[#121720] p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Dices className="h-4 w-4 text-pink-400" />
                    <h3 className="font-display text-lg font-bold text-white">Chat Roulette</h3>
                  </div>
                  <span className="font-mono text-[11px] font-semibold text-pink-300 tabular-nums">
                    {formatNumber(spotlightRoulette.spinCostPoints)} pts
                  </span>
                </div>
                <p className="text-[11px] text-slate-400">
                  Spin {spotlight.displayName}&apos;s live loadout wheel ({spotlightRoulette.options.length}{' '}
                  challenges). Auto-verified on their next match.
                </p>
                {spotlightRoulette.recentSpins[0] &&
                  spotlightRoulette.recentSpins[0].status === 'active' && (
                    <div className="rounded-md border border-pink-500/30 bg-pink-500/10 px-3 py-2 text-xs">
                      <span className="font-mono text-[10px] uppercase text-pink-300 block">
                        Current Challenge (by {spotlightRoulette.recentSpins[0].triggeredByName})
                      </span>
                      <span className="font-semibold text-white">
                        {spotlightRoulette.recentSpins[0].option.label}
                      </span>
                    </div>
                  )}
                <button
                  type="button"
                  disabled={rouletteSpinning}
                  onClick={handleViewerRouletteSpin}
                  className="w-full rounded-md bg-pink-500 py-2 text-xs font-semibold text-white hover:bg-pink-400 disabled:opacity-50 cursor-pointer"
                >
                  {rouletteSpinning
                    ? 'Spinning Loadout Wheel...'
                    : !firebaseUser
                      ? 'Sign In to Spin Roulette'
                      : `Spin Wheel (${formatNumber(spotlightRoulette.spinCostPoints)} pts)`}
                </button>
              </div>
            )}

            {/* Compact Spend Points Shop Panel */}
            {spotlightShopItems.length > 0 && (
              <div className="rounded-xl border border-white/[0.08] bg-[#121720] p-5 space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ShoppingBag className="h-4 w-4 text-amber-400" />
                    <h3 className="font-display text-lg font-bold text-white">Spend Points</h3>
                  </div>
                  <Link
                    to="/community/shop"
                    className="text-[11px] font-medium text-amber-400 hover:text-amber-300 whitespace-nowrap"
                  >
                    Full Shop →
                  </Link>
                </div>

                {account && (
                  <div className="flex items-center justify-between rounded-md bg-[#0A0D12] px-3 py-1.5 text-[11px]">
                    <span className="text-slate-400">Your balance</span>
                    <span className="font-mono font-semibold text-amber-400 tabular-nums">
                      {formatNumber(account.points)} pts
                    </span>
                  </div>
                )}

                <input
                  type="text"
                  maxLength={120}
                  value={shopNote}
                  onChange={(e) => setShopNote(e.target.value)}
                  placeholder="Optional note (e.g. map or weapon pick)"
                  className="h-8 w-full rounded-md border border-white/10 bg-[#0A0D12] px-2.5 text-[11px] text-white placeholder:text-slate-500 focus:border-amber-500 focus:outline-none"
                />

                <div className="space-y-2">
                  {spotlightShopItems.slice(0, 4).map((item) => {
                    const canAfford = !account || account.points >= item.costPoints;
                    return (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-white/[0.06] bg-[#0A0D12] px-3 py-2.5"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <p className="truncate text-xs font-semibold text-white">
                              {item.title}
                            </p>
                            {item.itemType === 'priority_queue' && (
                              <Zap className="h-3 w-3 shrink-0 text-amber-400" />
                            )}
                          </div>
                          <p className="font-mono text-[11px] text-amber-400 tabular-nums">
                            {formatNumber(item.costPoints)} pts
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={redeemBusyId === item.id || (Boolean(account) && !canAfford)}
                          onClick={() => handleQuickRedeem(item)}
                          className="shrink-0 rounded-md bg-amber-500 px-2.5 py-1.5 text-[11px] font-semibold text-[#0A0D12] hover:bg-amber-400 disabled:opacity-40 cursor-pointer whitespace-nowrap"
                        >
                          {redeemBusyId === item.id ? '...' : 'Redeem'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Compact Active Challenge Widget */}
            {spotlightChallenges.length > 0 && (
              <div className="rounded-xl border border-white/[0.08] bg-[#121720] p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Flame className="h-4 w-4 text-amber-400" />
                    <h3 className="font-display text-lg font-bold text-white">Active Challenge</h3>
                  </div>
                  <Link
                    to="/community/challenges"
                    className="text-[11px] font-medium text-amber-400 hover:text-amber-300 whitespace-nowrap"
                  >
                    Standings →
                  </Link>
                </div>

                {spotlightChallenges.slice(0, 2).map((ch) => (
                  <div
                    key={ch.id}
                    className="rounded-lg border border-white/[0.06] bg-[#0A0D12] p-3 space-y-2.5"
                  >
                    <div>
                      <p className="text-xs font-semibold text-white">{ch.title}</p>
                      <p className="mt-0.5 font-mono text-[11px] text-slate-400 tabular-nums">
                        Reward: +{formatNumber(ch.rewardPoints)} pts · {ch.participantCount} joined
                        · Min {ch.minMatches} matches
                      </p>
                    </div>
                    {ch.isJoined ? (
                      <div className="rounded bg-emerald-500/15 px-2.5 py-1.5 text-center font-mono text-[11px] font-semibold text-emerald-300">
                        Joined — Play ranked matches to beat {ch.streamerIgn}!
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={challengeBusyId === ch.id}
                        onClick={() => handleJoinChallenge(ch.id)}
                        className="w-full rounded-md bg-amber-500 py-1.5 text-xs font-semibold text-[#0A0D12] hover:bg-amber-400 disabled:opacity-50 cursor-pointer"
                      >
                        {challengeBusyId === ch.id ? 'Joining...' : 'Join Challenge'}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      ) : (
        <section className="rounded-xl border border-white/[0.08] bg-[#121720] p-10 text-center space-y-3">
          <Tv className="mx-auto h-9 w-9 text-slate-500" />
          <h2 className="font-display text-2xl font-bold text-white">
            {loading ? 'Checking live Critical Ops streams...' : 'No Verified Creators Live Right Now'}
          </h2>
          <p className="mx-auto max-w-md text-xs text-slate-400">
            {totalApproved === 0
              ? 'Are you a Critical Ops creator? Verify your IGN, enable Streamer Mode in Streamer Studio, and go live here.'
              : 'All approved Critical Ops creators are currently offline. Check the creator directory below or adjust your filters.'}
          </p>
        </section>
      )}

      {/* Live Streamers Grid */}
      {liveList.length > 1 && (
        <section className="space-y-4">
          <h2 className="font-display text-2xl font-bold text-white">
            More Live Creators ({liveList.length})
          </h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {liveList.map((s) => {
              const isSelected = spotlight?.id === s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setSpotlightId(s.id)}
                  className={`rounded-xl border p-4 text-left transition-colors cursor-pointer ${
                    isSelected
                      ? 'border-amber-500/60 bg-[#171E2A]'
                      : 'border-white/[0.08] bg-[#121720] hover:border-white/20'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase ${getPlatformBadgeClass(
                        s.liveState.platform
                      )}`}
                    >
                      {s.liveState.platform}
                    </span>
                    <div className="flex items-center gap-2 font-mono text-[11px] tabular-nums">
                      {s.queue?.isOpen && (
                        <span className="text-emerald-400">Queue Open ({s.queue.activeCount})</span>
                      )}
                      {s.liveState.viewerCount > 0 && (
                        <span className="text-slate-300">
                          {formatNumber(s.liveState.viewerCount)} watching
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="mt-3 flex items-center gap-3">
                    <RankEmblem rank={s.copsStats?.rank ?? 0} size={34} />
                    <div className="min-w-0">
                      <p className="truncate font-display text-lg font-bold text-white">
                        {s.displayName}
                      </p>
                      <p className="truncate font-mono text-xs text-slate-400 tabular-nums">
                        {s.copsStats?.rankLabel ?? 'Unranked'} ·{' '}
                        {formatNumber(s.copsStats?.mmr ?? 0)} MMR
                      </p>
                    </div>
                  </div>

                  <p className="mt-2 truncate text-xs text-slate-400">
                    {s.liveState.streamTitle || 'Live Critical Ops stream'}
                  </p>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Offline Approved Creators Directory */}
      {offlineList.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-2xl font-bold text-white">
              Verified Creator Directory
            </h2>
            <span className="font-mono text-xs text-slate-400 tabular-nums">
              {offlineList.length} offline
            </span>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {offlineList.map((s) => {
              const watchUrl = resolveWatchUrl(s);
              return (
                <div
                  key={s.id}
                  className="flex flex-col justify-between rounded-xl border border-white/[0.08] bg-[#121720] p-4 space-y-3"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <RankEmblem rank={s.copsStats?.rank ?? 0} size={34} />
                        <div className="min-w-0">
                          <p className="truncate font-display text-lg font-bold text-white">
                            {s.displayName}
                          </p>
                          <p className="font-mono text-xs text-slate-400 tabular-nums">
                            {s.copsStats?.rankLabel ?? 'Unranked'} ·{' '}
                            {formatNumber(s.copsStats?.mmr ?? 0)} MMR
                          </p>
                        </div>
                      </div>
                      <span className="font-mono text-[10px] uppercase text-slate-500">
                        {s.region}
                      </span>
                    </div>

                    {s.bio && <p className="line-clamp-2 text-xs text-slate-400">{s.bio}</p>}

                    {s.nextStreamAt && (
                      <p className="inline-flex items-center gap-1.5 font-mono text-[11px] text-amber-400">
                        <Clock className="h-3 w-3" />
                        Next stream: {new Date(s.nextStreamAt).toLocaleString()}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center justify-between border-t border-white/[0.06] pt-3 text-xs">
                    <button
                      type="button"
                      onClick={() => onSelectPlayerId(s.copsUserId)}
                      className="font-semibold text-amber-400 hover:text-amber-300 cursor-pointer"
                    >
                      View C-Ops Stats
                    </button>
                    {watchUrl && (
                      <a
                        href={watchUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-slate-300 hover:text-white"
                      >
                        Channel
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
