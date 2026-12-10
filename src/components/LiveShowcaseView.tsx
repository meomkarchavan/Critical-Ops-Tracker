import {
 ArrowLeft,
 ArrowUpRight,
 ExternalLink,
 Radio,
 ShieldCheck,
 Tv,
 Youtube,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useAuth } from '../lib/AuthContext';
import { formatNumber } from '../lib/constants';
import {
 fetchLiveDirectory,
 fetchQueueRoomCode,
 fetchStreamerQueue,
 joinViewerQueueApi,
 leaveViewerQueueApi,
 type LiveStreamerItem,
 type ViewerQueueStateResponse,
} from '../lib/hubApi';
import { ComingSoonView } from './ui/ComingSoonView';
import { PebbleCard } from './ui/PebbleCard';
import { SkeletonBlock } from './ui/SkeletonBlock';
import { SpecRow } from './ui/SpecRow';
import { StatusPill } from './ui/StatusPill';

interface LiveShowcaseViewProps {
 onSelectPlayerId: (copsUserId: number) => void;
 onOpenAccount: () => void;
 onOpenStreamerStudio: () => void;
 onNotify: (msg: string) => void;
}

function slugifyDisplayName(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

function getTwitchParentsQuery(): string {
  const host = typeof window !== 'undefined' ? window.location.hostname : '';
  const extra = (import.meta.env.VITE_TWITCH_PARENT || '').split(',');
  const unique = Array.from(
    new Set(
      [host, 'copshub.in', ...extra]
        .map((item) => item.trim())
        .filter(Boolean)
    )
  );
  return unique.map((p) => `parent=${encodeURIComponent(p)}`).join('&');
}

export function LiveShowcaseView(props: LiveShowcaseViewProps) {
  if (import.meta.env.VITE_ENABLE_LIVE !== 'true') {
    return (
      <ComingSoonView
        badge="Coming Soon · Phase 2"
        title="Live Creators & Viewer Queues"
        description="Discover live Critical Ops creators, join sniper-proof encrypted viewer queues, and power your stream with transparent OBS overlays."
        highlights={[
          'Twitch, YouTube & Kick Live Directory',
          'Sniper-Proof Encrypted Viewer Queues',
          '4 Transparent OBS Overlays',
          'Nightbot & Streamlabs Commands',
        ]}
      />
    );
  }
  return <LiveShowcaseViewInner {...props} />;
}

function LiveShowcaseViewInner({
  onSelectPlayerId,
  onOpenAccount,
  onOpenStreamerStudio,
  onNotify,
}: LiveShowcaseViewProps) {
  const { streamerSlug } = useParams<{ streamerSlug?: string }>();
  const { firebaseUser, signInWithGoogle, getIdToken } = useAuth();

  const [streamers, setStreamers] = useState<LiveStreamerItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [queueOpenOnly, setQueueOpenOnly] = useState(false);

  const [queueData, setQueueData] = useState<ViewerQueueStateResponse | null>(null);
  const [revealedCode, setRevealedCode] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);
  const [leaving, setLeaving] = useState(false);

 const loadStreamers = useCallback(async () => {
 setLoading(true);
 try {
 const res = await fetchLiveDirectory();
 setStreamers([...(res.live ?? []), ...(res.offline ?? [])]);
 } catch {
 setStreamers([]);
 } finally {
 setLoading(false);
 }
 }, []);

 useEffect(() => {
 loadStreamers();
 }, [loadStreamers]);

 const activeStreamer = useMemo(() => {
  if (!streamerSlug) return null;
  const q = streamerSlug.toLowerCase();
  const qSlug = slugifyDisplayName(streamerSlug);
  return (
   streamers.find(
    (s) =>
     s.displayName.toLowerCase() === q ||
     slugifyDisplayName(s.displayName) === qSlug ||
     String(s.copsUserId ?? '') === q
   ) ?? null
  );
 }, [streamers, streamerSlug]);

 const refreshQueue = useCallback(
  async (streamerId: number) => {
   try {
    const token = firebaseUser ? await getIdToken() : null;
    const res = await fetchStreamerQueue(streamerId, token);
    setQueueData(res);
   } catch {
    setQueueData(null);
   }
  },
  [firebaseUser, getIdToken]
 );

 useEffect(() => {
  if (!activeStreamer) {
   setQueueData(null);
   setRevealedCode(null);
   return;
  }
  void refreshQueue(activeStreamer.id);
 }, [activeStreamer, refreshQueue]);

 const handleJoinQueue = async () => {
  if (!activeStreamer || !queueData?.queue?.id) return;
  const token = await getIdToken();
  if (!token) {
   await signInWithGoogle();
   return;
  }
  setJoining(true);
  try {
   await joinViewerQueueApi(token, queueData.queue.id);
   onNotify('Joined viewer queue.');
   const res = await fetchStreamerQueue(activeStreamer.id, token);
   setQueueData(res);
  } catch (err) {
   onNotify(err instanceof Error ? err.message : 'Unable to join queue.');
  } finally {
   setJoining(false);
  }
 };

 const handleLeaveQueue = async () => {
  if (!activeStreamer || !queueData?.queue?.id) return;
  const token = await getIdToken();
  if (!token) return;
  setLeaving(true);
  try {
   await leaveViewerQueueApi(token, queueData.queue.id);
   setRevealedCode(null);
   onNotify('Left viewer queue.');
   const res = await fetchStreamerQueue(activeStreamer.id, token);
   setQueueData(res);
  } catch (err) {
   onNotify(err instanceof Error ? err.message : 'Unable to leave queue.');
  } finally {
   setLeaving(false);
  }
 };

 const handleRevealRoomCode = async () => {
  if (!activeStreamer || !queueData?.queue?.id || !queueData?.callerAccess?.canViewRoomCode) return;
  const token = await getIdToken();
  if (!token) {
   await signInWithGoogle();
   return;
  }
  try {
   const res = await fetchQueueRoomCode(token, queueData.queue.id);
   setRevealedCode(res.roomCode || 'Hidden');
  } catch (err) {
   onNotify(
    err instanceof Error ? err.message : 'Unable to reveal room code.'
   );
  }
 };

 const filteredStreamers = useMemo(() => {
 if (!queueOpenOnly) return streamers;
 return streamers.filter((s) => s.queue?.status === 'open');
 }, [streamers, queueOpenOnly]);

 // Dedicated /live/:streamerSlug watch view
 if (streamerSlug) {
 const streamUrl = activeStreamer?.customStreamUrl || null;

 return (
 <div className="space-y-4 pb-16">
 <div className="flex flex-wrap items-center justify-between gap-3">
 <Link
 to="/live"
 className="inline-flex items-center gap-1.5 rounded-full bg-inset px-3.5 py-1.5 text-[12px] font-medium text-ink-2 hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
 >
 <ArrowLeft className="size-3.5" strokeWidth={1.75} />
 Back to Live Creators
 </Link>
 {import.meta.env.VITE_ENABLE_ARENA === 'true' && (
 <Link
 to="/arena"
 className="inline-flex items-center gap-1.5 rounded-full bg-inset px-3.5 py-1.5 text-[12px] font-medium text-ink hover:text-accent-text focus-visible:outline-2 focus-visible:outline-accent"
 >
 Open Arena Challenges &amp; Shop
 <ArrowUpRight className="size-3.5" strokeWidth={1.75} />
 </Link>
 )}
 </div>

 <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
 {/* Embedded Stream Left */}
 <div className="space-y-4 lg:col-span-8">
 <PebbleCard className="space-y-4">
 <div className="flex flex-wrap items-center justify-between gap-3">
 <div className="flex items-center gap-2.5">
 <StatusPill variant={activeStreamer?.isLive ? 'win' : 'neutral'}>
 {activeStreamer?.isLive ? 'Live' : 'Offline'}
 </StatusPill>
 <h1 className="font-display text-[22px] font-semibold text-ink">
 {activeStreamer?.displayName ?? streamerSlug}
 </h1>
 </div>
 {activeStreamer?.copsUserId && (
 <button
 type="button"
 onClick={() => onSelectPlayerId(activeStreamer.copsUserId!)}
 className="rounded-full bg-inset px-3 py-1 text-[12px] font-medium text-ink-2 hover:text-ink cursor-pointer"
 >
 View Player Profile
 </button>
 )}
 </div>

 <div className="aspect-video overflow-hidden rounded-row bg-inset">
 {(() => {
 const twitchChannel = activeStreamer?.twitchLogin?.trim();
 const kickSlug = activeStreamer?.kickSlug?.trim();
 const youtubeUrl = activeStreamer?.customStreamUrl?.trim();
 const ytMatch = youtubeUrl?.match(
 /(?:youtube\.com\/(?:watch\?v=|live\/|embed\/)|youtu\.be\/)([A-Za-z0-9_-]{6,})/
 );
 const ytId = ytMatch?.[1];

 if (ytId) {
 return (
 <iframe
 title={`${activeStreamer?.displayName ?? 'Stream'} YouTube`}
 src={`https://www.youtube.com/embed/${ytId}`}
 className="h-full w-full border-0"
 allow="autoplay; encrypted-media; picture-in-picture"
 allowFullScreen
 />
 );
 }
 if (twitchChannel) {
 return (
 <iframe
 title={`${activeStreamer?.displayName ?? 'Stream'} Twitch`}
 src={`https://player.twitch.tv/?channel=${encodeURIComponent(twitchChannel)}&${getTwitchParentsQuery()}`}
 className="h-full w-full border-0"
 allowFullScreen
 />
 );
 }
 if (kickSlug) {
 return (
 <iframe
 title={`${activeStreamer?.displayName ?? 'Stream'} Kick`}
 src={`https://player.kick.com/${encodeURIComponent(kickSlug)}`}
 className="h-full w-full border-0"
 allowFullScreen
 />
 );
 }
 if (streamUrl) {
 return (
 <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
 <Tv className="mx-auto size-8 text-ink-2" strokeWidth={1.75} />
 <p className="text-[13px] text-ink-2">
 Stream broadcast active on external platform
 </p>
 <a
 href={streamUrl}
 target="_blank"
 rel="noopener noreferrer"
 className="inline-flex items-center gap-1.5 rounded-full bg-accent-btn px-4 py-2 text-[12px] font-medium text-accent-btn-fg"
 >
 Watch on Platform ↗
 <ExternalLink className="size-3.5" strokeWidth={1.75} />
 </a>
 </div>
 );
 }
 return (
 <div className="flex h-full items-center justify-center p-6 text-center">
 <p className="text-[13px] text-ink-2">
 Stream offline or embed URL not configured.
 </p>
 </div>
 );
 })()}
 </div>
 </PebbleCard>
 </div>

 {/* Viewer Queue & Room Code Right */}
 <div className="space-y-4 lg:col-span-4">
 <PebbleCard className="space-y-4">
 <div className="flex items-center justify-between gap-2">
 <h2 className="text-[15px] font-medium text-ink">
 Viewer Queue
 </h2>
 <StatusPill
 variant={queueData?.queue?.status === 'open' ? 'win' : 'neutral'}
 >
 {queueData?.queue?.status === 'open' ? 'Open' : 'Closed'}
 </StatusPill>
 </div>

 <div className="flex flex-wrap items-center gap-2">
 {queueData?.callerAccess?.myEntry ? (
 <button
 type="button"
 disabled={leaving}
 onClick={handleLeaveQueue}
 className="inline-flex flex-1 items-center justify-center rounded-full bg-inset px-4 py-2 text-[12px] font-medium text-ink hover:bg-inset/80 disabled:opacity-50 cursor-pointer"
 >
 {leaving ? 'Leaving...' : 'Leave Queue'}
 </button>
 ) : (
 <button
 type="button"
 disabled={joining || queueData?.queue?.status !== 'open'}
 onClick={handleJoinQueue}
 className="inline-flex flex-1 items-center justify-center rounded-full bg-accent-btn px-4 py-2 text-[12px] font-medium text-accent-btn-fg disabled:opacity-50 cursor-pointer"
 >
 {joining ? 'Joining...' : 'Join Queue'}
 </button>
 )}
 {queueData?.callerAccess?.canViewRoomCode === true && (
 <button
 type="button"
 onClick={handleRevealRoomCode}
 className="inline-flex items-center justify-center rounded-full bg-inset px-3.5 py-2 text-[12px] font-medium text-ink hover:bg-inset/80 cursor-pointer"
 >
 Reveal Code
 </button>
 )}
 </div>

 <SpecRow
 label="Room Code"
 value={
 <span data-clarity-mask="true" className="font-mono text-[12px]">
 {queueData?.callerAccess?.canViewRoomCode
 ? revealedCode ?? 'Click Reveal Code'
 : 'Locked until picked'}
 </span>
 }
 />

 <div className="space-y-2">
 {(queueData?.waiting ?? []).slice(0, 8).map((entry, idx) => (
 <SpecRow
 key={entry.id}
 label={`#${idx + 1} ${entry.ign}`}
 value={entry.status}
 />
 ))}
 {(queueData?.waiting ?? []).length === 0 && (
 <p className="rounded-row bg-inset p-3 text-[12px] text-ink-2">
 Queue is currently empty.
 </p>
 )}
 </div>
 </PebbleCard>
 </div>
 </div>
 </div>
 );
 }

 return (
 <div className="space-y-4 pb-16">
 <PebbleCard className="flex flex-wrap items-center justify-between gap-4">
 <div className="space-y-1">
 <div className="flex items-center gap-2">
 <Radio className="size-4 text-accent-text" strokeWidth={1.75} />
 <h1 className="font-display text-[22px] font-semibold tracking-tight text-ink">
 Live Creators
 </h1>
 </div>
 <p className="text-[13px] text-ink-2">
 {import.meta.env.VITE_ENABLE_ARENA === 'true' ? (
 <>
 Watch verified Critical Ops creators, join viewer queues, or{' '}
 <Link to="/arena" className="text-accent-text hover:underline">
 open Arena Challenges &amp; Shop
 </Link>
 .
 </>
 ) : (
 'Watch verified Critical Ops creators, check live MMR cards, and join sniper-proof viewer queues.'
 )}
 </p>
 </div>

 <div className="flex flex-wrap items-center gap-2">
 <button
 type="button"
 onClick={() => setQueueOpenOnly((prev) => !prev)}
 className={`rounded-full px-3.5 py-1.5 text-[12px] font-medium transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-accent ${
 queueOpenOnly
 ? 'bg-accent-btn text-accent-btn-fg'
 : 'bg-inset text-ink-2 hover:text-ink'
 }`}
 >
 Queue Open Now
 </button>

 {firebaseUser ? (
 <button
 type="button"
 onClick={onOpenStreamerStudio}
 className="rounded-full bg-inset px-3.5 py-1.5 text-[12px] font-medium text-ink hover:bg-inset/80 cursor-pointer"
 >
 Streamer Studio
 </button>
 ) : (
 <button
 type="button"
 onClick={onOpenAccount}
 className="rounded-full bg-inset px-3.5 py-1.5 text-[12px] font-medium text-ink hover:bg-inset/80 cursor-pointer"
 >
 Creator Sign In
 </button>
 )}
 </div>
 </PebbleCard>

 {loading ? (
 <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
 {Array.from({ length: 6 }).map((_, i) => (
 <SkeletonBlock key={i} className="h-40 rounded-card" />
 ))}
 </div>
 ) : filteredStreamers.length === 0 ? (
 <PebbleCard className="p-8 text-center text-[13px] text-ink-2">
 {queueOpenOnly
 ? 'No creators currently have an open viewer queue.'
 : 'No verified creators are live right now.'}
 </PebbleCard>
 ) : (
 <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
 {filteredStreamers.map((s) => (
 <PebbleCard key={s.copsUserId} className="flex flex-col justify-between gap-4">
 <div className="space-y-2">
 <div className="flex items-center justify-between gap-2">
 <div className="flex items-center gap-2 min-w-0">
 <h2 className="truncate font-display text-[17px] font-semibold text-ink">
 {s.displayName || 'Creator'}
 </h2>
 <ShieldCheck
 className="size-4 shrink-0 text-accent-text"
 strokeWidth={1.75}
 />
 </div>
 <StatusPill variant={s.isLive ? 'win' : 'neutral'}>
 {s.isLive ? 'Live' : 'Offline'}
 </StatusPill>
 </div>

 <div className="flex flex-wrap items-center gap-2 text-[11px] text-ink-2">
 {s.youtubeHandle && (
 <span className="inline-flex items-center gap-1">
 <Youtube className="size-3.5" strokeWidth={1.75} />
 YouTube
 </span>
 )}
 {s.twitchLogin && (
 <span className="inline-flex items-center gap-1">
 <Tv className="size-3.5" strokeWidth={1.75} />
 Twitch
 </span>
 )}
 <span className="font-mono tabular-nums">
 ID {formatNumber(s.copsUserId)}
 </span>
 </div>
 </div>

 <div className="flex items-center justify-between gap-2">
 <StatusPill
 variant={s.queue?.status === 'open' ? 'win' : 'neutral'}
 >
 {s.queue?.status === 'open' ? 'Queue Open' : 'Queue Closed'}
 </StatusPill>
 <Link
 to={`/live/${encodeURIComponent(String(s.copsUserId))}`}
 className="inline-flex items-center gap-1 rounded-full bg-accent-btn px-3.5 py-1.5 text-[12px] font-medium text-accent-btn-fg"
 >
 Watch
 <ArrowUpRight className="size-3.5" strokeWidth={1.75} />
 </Link>
 </div>
 </PebbleCard>
 ))}
 </div>
 )}
 </div>
 );
}
