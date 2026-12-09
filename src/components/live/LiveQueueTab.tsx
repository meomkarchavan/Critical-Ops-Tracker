import { Check, Copy, Lock, Users } from 'lucide-react';
import type { ViewerQueueStateResponse } from '../../lib/hubApi';

interface LiveQueueTabProps {
 queueState: ViewerQueueStateResponse | null;
 queueBusy: boolean;
 revealedRoom: { queueId: number; roomCode: string | null; roomNotes: string | null } | null;
 copiedCode: boolean;
 isSignedIn: boolean;
 hasVerifiedIgn: boolean;
 onJoinQueue: () => void;
 onLeaveQueue: () => void;
 onRevealRoomCode: () => void;
 onCopyRoomCode: (code: string) => void;
}

export function LiveQueueTab({
 queueState,
 queueBusy,
 revealedRoom,
 copiedCode,
 isSignedIn,
 hasVerifiedIgn,
 onJoinQueue,
 onLeaveQueue,
 onRevealRoomCode,
 onCopyRoomCode,
}: LiveQueueTabProps) {
 if (!queueState) {
 return (
 <div className="rounded-xl bg-surface pebble-card p-5 text-center text-xs text-ink-2">
 No viewer queue is active for this creator right now.
 </div>
 );
 }

 return (
 <div className="rounded-xl bg-surface pebble-card p-5 space-y-4">
 <div className="flex items-center justify-between gap-2">
 <div className="flex items-center gap-2">
 <Users className="h-4 w-4 text-accent-text" />
 <h3 className="font-display text-lg font-bold text-white">Viewer Queue</h3>
 </div>
 <span
 className={`font-mono text-[11px] font-bold uppercase ${
 queueState.queue.status === 'open'
 ? 'text-emerald-400'
 : queueState.queue.status === 'paused'
 ? 'text-accent-text'
 : 'text-ink-2'
 }`}
 >
 {queueState.queue.status}
 </span>
 </div>

 {/* Now Playing */}
 {queueState.nowPlaying.length > 0 && (
 <div className="space-y-1">
 <p className="text-xs font-medium text-emerald-400">
 In lobby ({queueState.nowPlaying.length}/{queueState.queue.maxSlotsPerLobby})
 </p>
 <div className="space-y-1">
 {queueState.nowPlaying.map((p) => (
 <div
 key={p.id}
 className="flex items-center justify-between rounded bg-emerald-500/10 px-2.5 py-1 text-xs"
 >
 <span className="truncate font-medium text-white">{p.ign}</span>
 <span className="font-mono text-[10px] text-emerald-300">{p.rankLabel}</span>
 </div>
 ))}
 </div>
 </div>
 )}

 {/* Waiting summary */}
 <div className="flex items-center justify-between rounded-md bg-inset px-3 py-2 text-xs">
 <span className="text-ink-2">Waiting in line</span>
 <span className="font-mono font-bold text-white tabular-nums">
 {queueState.totalWaiting} players
 </span>
 </div>

 {queueState.callerAccess.myEntry && (
 <div className="rounded-md border border-transparent bg-inset px-3 py-2 text-xs text-accent-text">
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
 <code className="flex-1 rounded bg-inset px-2.5 py-1.5 font-mono text-sm font-bold text-white">
 {revealedRoom.roomCode || 'No code set'}
 </code>
 {revealedRoom.roomCode && (
 <button
 type="button"
 onClick={() => onCopyRoomCode(revealedRoom.roomCode!)}
 className="inline-flex h-8 items-center gap-1 rounded-md border border-transparent bg-inset px-2.5 text-xs text-white hover:opacity-90 cursor-pointer"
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
 onClick={onRevealRoomCode}
 className="w-full rounded-md bg-emerald-500 px-3 py-1.5 text-xs font-semibold hover:bg-emerald-400 disabled:opacity-50 cursor-pointer"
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
 onClick={onLeaveQueue}
 className="w-full rounded-md border border-red-500/35 bg-red-500/10 py-2 text-xs font-semibold text-red-300 hover:bg-red-500/20 disabled:opacity-50 cursor-pointer"
 >
 Leave Viewer Queue
 </button>
 ) : queueState.queue.status === 'open' ? (
 <button
 type="button"
 disabled={queueBusy}
 onClick={onJoinQueue}
 className="w-full rounded-md bg-accent-btn text-accent-btn-fg py-2 text-xs font-semibold hover:opacity-90 disabled:opacity-50 cursor-pointer"
 >
 {!isSignedIn
 ? 'Sign In to Join Queue'
 : !hasVerifiedIgn
 ? 'Verify IGN to Join Queue'
 : 'Join Viewer Queue'}
 </button>
 ) : (
 <p className="text-center text-xs text-ink-2">
 Queue is currently {queueState.queue.status}.
 </p>
 )}
 </div>
 )}
 </div>
 );
}
