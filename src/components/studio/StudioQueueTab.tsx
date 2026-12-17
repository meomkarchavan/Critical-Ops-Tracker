import {
 Check,
 CheckCircle2,
 Clock,
 Copy,
 ExternalLink,
 Lock,
 SkipForward,
 Star,
 UserCheck,
 UserMinus,
 Users,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { useAuth } from '../../lib/AuthContext';
import {
 manageQueueEntryApi,
 markQueueMatchDoneApi,
 pullNextQueuePlayersApi,
 rotateQueueMatchApi,
 updateQueueSettingsApi,
} from '../../lib/hubApi';
import type { StudioOutletContext } from './StudioLayout';

export function StudioQueueTab() {
 const { streamerProfile, queueState, setQueueState, onNotify } =
 useOutletContext<StudioOutletContext>();
 const { getIdToken } = useAuth();

 const [maxSlots, setMaxSlots] = useState(4);
 const [cooldown, setCooldown] = useState(1);
 const [readyTimeoutSeconds, setReadyTimeoutSeconds] = useState(120);
 const [allowGuestChatJoin, setAllowGuestChatJoin] = useState(true);
 const [roomCode, setRoomCode] = useState('');
 const [roomNotes, setRoomNotes] = useState('');
 const [busy, setBusy] = useState(false);
 const [copied, setCopied] = useState(false);
 const [copiedIgnId, setCopiedIgnId] = useState<number | null>(null);
 const [nowMs, setNowMs] = useState(() => Date.now());

 useEffect(() => {
  const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
  return () => window.clearInterval(timer);
 }, []);

 useEffect(() => {
 if (!queueState) return;
 setMaxSlots(queueState.queue.maxSlotsPerLobby);
 setCooldown(queueState.queue.cooldownGames);
 setReadyTimeoutSeconds(queueState.queue.readyTimeoutSeconds ?? 120);
 setAllowGuestChatJoin(queueState.queue.allowGuestChatJoin ?? true);
 setRoomNotes(queueState.queue.roomNotes ?? '');
 }, [queueState]);

 if (!streamerProfile || !queueState) {
 return (
 <section className="rounded-xl bg-surface pebble-card p-6 text-center space-y-3">
 <Users className="mx-auto h-8 w-8 text-accent-text" />
 <h2 className="font-display text-2xl font-bold text-ink">
 Set Up Your Streamer Profile First
 </h2>
 <p className="mx-auto max-w-md text-xs text-ink-2">
 Save your Streamer Profile to initialize your anti-snipe Viewer Queue and OBS Queue Overlay URL.
 </p>
 <Link
 to="/studio/profile"
 className="inline-flex rounded-md bg-accent-btn text-accent-btn-fg px-4 py-2 text-xs font-semibold hover:opacity-90"
 >
 Configure Streamer Profile
 </Link>
 </section>
 );
 }

 const queueOverlayUrl = `${window.location.origin}/overlay/queue/${streamerProfile.id}?token=${encodeURIComponent(
 streamerProfile.overlayToken
 )}`;

 const handleStatus = async (status: 'open' | 'paused' | 'closed') => {
 const token = await getIdToken();
 if (!token) return;
 setBusy(true);
 try {
 const updated = await updateQueueSettingsApi(token, queueState.queue.id, { status });
 setQueueState(updated);
 onNotify(`Viewer queue set to ${status.toUpperCase()}.`);
 } catch (err) {
 onNotify(err instanceof Error ? err.message : 'Unable to update queue status.');
 } finally {
 setBusy(false);
 }
 };

 const handleSaveSettings = async (e: FormEvent) => {
 e.preventDefault();
 const token = await getIdToken();
 if (!token) return;
 setBusy(true);
 try {
 const payload: {
 maxSlotsPerLobby: number;
 cooldownGames: number;
 readyTimeoutSeconds: number;
 allowGuestChatJoin: boolean;
 roomNotes: string;
 roomCode?: string;
 } = {
 maxSlotsPerLobby: maxSlots,
 cooldownGames: cooldown,
 readyTimeoutSeconds,
 allowGuestChatJoin,
 roomNotes: roomNotes.trim(),
 };
 if (roomCode.trim()) payload.roomCode = roomCode.trim();
 const updated = await updateQueueSettingsApi(token, queueState.queue.id, payload);
 setQueueState(updated);
 setRoomCode('');
 onNotify('Viewer queue settings & encrypted room code saved.');
 } catch (err) {
 onNotify(err instanceof Error ? err.message : 'Unable to save queue settings.');
 } finally {
 setBusy(false);
 }
 };

 const handlePullNext = async () => {
 const token = await getIdToken();
 if (!token) return;
 setBusy(true);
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
 setBusy(false);
 }
 };

 const handleRotateMatch = async (autoPick: boolean) => {
 if (!queueState?.queue.id) return;
 setBusy(true);
 try {
 const token = await getIdToken();
 if (!token) return;
 const autoPickCount = autoPick ? queueState.queue.maxSlotsPerLobby : 0;
 const res = await rotateQueueMatchApi(token, queueState.queue.id, autoPickCount);
 setQueueState(res.state);
 onNotify(
 autoPick
 ? `Rotated lobby & picked ${res.selectedCount} next player(s).`
 : 'Cleared picked slots for next match.'
 );
 } catch (err) {
 onNotify(err instanceof Error ? err.message : 'Unable to rotate match.');
 } finally {
 setBusy(false);
 }
 };

 const handleMarkDone = async () => {
 const token = await getIdToken();
 if (!token) return;
 setBusy(true);
 try {
 const updated = await markQueueMatchDoneApi(token, queueState.queue.id);
 setQueueState(updated);
 onNotify('Match marked done — players rotated and cooldowns applied.');
 } catch (err) {
 onNotify(err instanceof Error ? err.message : 'Unable to rotate lobby.');
 } finally {
 setBusy(false);
 }
 };

 const handleEntry = async (
  entryId: number,
  action: 'playing' | 'kick' | 'skip' | 'priority' | 'skip_and_replace'
 ) => {
 const token = await getIdToken();
 if (!token) return;
 setBusy(true);
 try {
 const updated = await manageQueueEntryApi(token, queueState.queue.id, entryId, action);
 setQueueState(updated);
 onNotify(`Queue entry updated (${action}).`);
 } catch (err) {
 onNotify(err instanceof Error ? err.message : 'Unable to update entry.');
 } finally {
 setBusy(false);
 }
 };

 const copyIgn = async (entryId: number, ign: string) => {
  try {
   await navigator.clipboard.writeText(ign);
   setCopiedIgnId(entryId);
   setTimeout(() => {
    setCopiedIgnId((prev) => (prev === entryId ? null : prev));
   }, 1600);
  } catch {
   // ignore
  }
 };

 const formatCountdown = (readyExpiresAt?: string | null) => {
  if (!readyExpiresAt) return null;
  const diffSec = Math.max(0, Math.floor((new Date(readyExpiresAt).getTime() - nowMs) / 1000));
  const mins = Math.floor(diffSec / 60);
  const secs = diffSec % 60;
  return {
   text: `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`,
   expired: diffSec <= 0,
   urgent: diffSec > 0 && diffSec <= 30,
  };
 };

 const platformBadge = (platform?: string) => {
  const p = (platform ?? 'web').toLowerCase();
  if (p === 'youtube') return { label: 'YouTube', cls: 'bg-red-500/15 text-red-400 border-red-500/30' };
  if (p === 'twitch') return { label: 'Twitch', cls: 'bg-purple-500/15 text-purple-300 border-purple-500/30' };
  if (p === 'kick') return { label: 'Kick', cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' };
  return { label: 'Web', cls: 'bg-sky-500/15 text-sky-300 border-sky-500/30' };
 };

 const copyOverlayUrl = async () => {
 try {
 await navigator.clipboard.writeText(queueOverlayUrl);
 setCopied(true);
 onNotify('Copied OBS Queue Overlay URL.');
 setTimeout(() => setCopied(false), 1800);
 } catch {
 // ignore
 }
 };

 return (
 <div className="space-y-6">
 <section className="rounded-xl bg-surface pebble-card p-6 space-y-5">
 <div className="flex flex-wrap items-center justify-between gap-3">
 <div>
 <h2 className="font-display text-2xl font-bold text-ink">Viewer Queue Control Center</h2>
 <p className="text-xs text-ink-2">
 Anti-snipe encrypted room code reveal (visible only to selected viewers) + fairness cooldown rotation.
 </p>
 </div>
 <div className="flex items-center gap-1 rounded-lg bg-inset p-1">
 {(['open', 'paused', 'closed'] as const).map((st) => (
 <button
 key={st}
 type="button"
 disabled={busy}
 onClick={() => handleStatus(st)}
 className={`rounded-md px-3 py-1 text-xs font-semibold uppercase cursor-pointer ${
 queueState.queue.status === st
 ? st === 'open'
 ? 'bg-emerald-600 text-white'
 : st === 'paused'
 ? 'bg-accent-btn text-accent-btn-fg'
 : 'bg-red-600 text-white'
 : 'text-ink-2 hover:text-ink'
 }`}
 >
 {st}
 </button>
 ))}
 </div>
 </div>

 <form onSubmit={handleSaveSettings} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
 <div>
 <label className="block text-xs text-ink-2 mb-1">Slots per Lobby</label>
 <input
 type="number"
 min={1}
 max={9}
 value={maxSlots}
 onChange={(e) => setMaxSlots(Number(e.target.value) || 4)}
 className="h-10 w-full rounded-md border border-transparent bg-inset px-3 font-mono text-xs text-ink"
 />
 </div>
 <div>
 <label className="block text-xs text-ink-2 mb-1">Cooldown Rounds After Play</label>
 <input
 type="number"
 min={0}
 max={10}
 value={cooldown}
 onChange={(e) => setCooldown(Number(e.target.value) || 0)}
 className="h-10 w-full rounded-md border border-transparent bg-inset px-3 font-mono text-xs text-ink"
 />
 </div>
 <div data-clarity-mask="true">
 <label className="block text-xs text-ink-2 mb-1">
 <span className="inline-flex items-center gap-1">
 <Lock className="h-3 w-3 text-chart-sage" />
 Encrypted Private Room Code {queueState.queue.hasRoomCode ? '(Set)' : ''}
 </span>
 </label>
 <input
 type="text"
 data-clarity-mask="true"
 value={roomCode}
 onChange={(e) => setRoomCode(e.target.value)}
 placeholder="Enter new room code or password..."
 className="h-10 w-full rounded-md border border-transparent bg-inset px-3 font-mono text-xs text-ink"
 />
 </div>
 <div>
 <label className="block text-xs text-ink-2 mb-1">Lobby Notes (server/map)</label>
 <input
 type="text"
 value={roomNotes}
 onChange={(e) => setRoomNotes(e.target.value)}
 placeholder="e.g. IN-1 Defuse · Join CT side"
 className="h-10 w-full rounded-md border border-transparent bg-inset px-3 text-xs text-ink"
 />
 </div>
 <div>
 <label className="block text-xs text-ink-2 mb-1">Ready-Up Timer</label>
 <select
 value={readyTimeoutSeconds}
 onChange={(e) => setReadyTimeoutSeconds(Number(e.target.value) || 120)}
 className="h-10 w-full rounded-md border border-transparent bg-inset px-3 font-mono text-xs text-ink"
 >
 <option value={60}>60s (1:00)</option>
 <option value={90}>90s (1:30)</option>
 <option value={120}>120s (2:00)</option>
 <option value={180}>180s (3:00)</option>
 <option value={300}>300s (5:00)</option>
 </select>
 </div>
 <div className="flex items-center justify-between rounded-md bg-inset px-3 py-2.5 sm:mt-5">
 <div>
 <p className="text-xs font-medium text-ink">Allow Guest &ldquo;!join &lt;IGN&gt;&rdquo;</p>
 <p className="text-[11px] text-ink-2">Let unlinked chat viewers join with their IGN</p>
 </div>
 <button
 type="button"
 role="switch"
 aria-checked={allowGuestChatJoin}
 onClick={() => setAllowGuestChatJoin((v) => !v)}
 className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
 allowGuestChatJoin ? 'bg-emerald-600' : 'bg-surface border border-[var(--border-highlight)]'
 }`}
 >
 <span
 className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
 allowGuestChatJoin ? 'translate-x-4.5' : 'translate-x-0.5'
 }`}
 />
 </button>
 </div>
 <div className="sm:col-span-2 flex justify-end">
 <button
 type="submit"
 disabled={busy}
 className="rounded-md bg-accent-btn text-accent-btn-fg px-4 py-2 text-xs font-semibold hover:opacity-90 disabled:opacity-50 cursor-pointer"
 >
 Save Queue Settings
 </button>
 </div>
 </form>

 {/* OBS Queue Overlay URL */}
 <div
 className="rounded-lg bg-inset p-4 space-y-2"
 data-clarity-mask="true"
 >
 <div className="flex items-center justify-between gap-2">
 <p className="text-xs font-semibold text-ink">OBS Queue Overlay URL (Never Shows Room Code)</p>
 <div className="flex items-center gap-2">
 <button
 type="button"
 onClick={copyOverlayUrl}
 className="inline-flex items-center gap-1 rounded border border-transparent px-2.5 py-1 text-xs text-ink hover:text-accent-text cursor-pointer"
 >
 {copied ? <Check className="h-3.5 w-3.5 text-chart-sage" /> : <Copy className="h-3.5 w-3.5" />}
 Copy
 </button>
 <a
 href={queueOverlayUrl}
 data-clarity-mask="true"
 target="_blank"
 rel="noopener noreferrer"
 className="inline-flex items-center gap-1 text-xs text-accent-text hover:underline"
 >
 Preview <ExternalLink className="h-3 w-3" />
 </a>
 </div>
 </div>
 <p className="truncate font-mono text-[11px] text-ink-2" data-clarity-mask="true">{queueOverlayUrl}</p>
 </div>
 </section>

 {/* Roster Controls */}
 <section className="rounded-xl bg-surface pebble-card p-6 space-y-5">
 <div className="flex flex-wrap items-center justify-between gap-3">
 <div>
 <h3 className="font-display text-xl font-bold text-ink">
 Live Lobby &amp; Waiting Roster (Round #{queueState.queue.roundCounter})
 </h3>
 <p className="text-xs text-ink-2">
 {queueState.nowPlaying.length} in lobby · {queueState.waiting.length} waiting
 </p>
 </div>
 <div className="flex flex-wrap items-center gap-2">
 <button
 type="button"
 disabled={busy}
 onClick={handlePullNext}
 className="rounded-md bg-accent-btn text-accent-btn-fg px-3.5 py-2 text-xs font-semibold hover:opacity-90 disabled:opacity-50 cursor-pointer"
 >
 Pull Next {queueState.queue.maxSlotsPerLobby}
 </button>
 <button
 type="button"
 disabled={busy}
 onClick={() => handleRotateMatch(true)}
 className="inline-flex items-center gap-1.5 rounded-md bg-accent-btn px-3.5 py-2 text-xs font-semibold text-accent-btn-fg hover:opacity-90 disabled:opacity-50 cursor-pointer"
 >
 <CheckCircle2 className="h-3.5 w-3.5" />
 Match Done &amp; Pull Next {queueState.queue.maxSlotsPerLobby}
 </button>
 <button
 type="button"
 disabled={busy}
 onClick={handleMarkDone}
 className="inline-flex items-center gap-1.5 rounded-md border border-transparent bg-inset px-3.5 py-2 text-xs font-semibold text-accent-text hover:opacity-90 disabled:opacity-50 cursor-pointer"
 >
 <CheckCircle2 className="h-3.5 w-3.5" />
 Mark Match Done
 </button>
 </div>
 </div>

 <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
 {/* Now Playing */}
 <div className="space-y-2">
 <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink">
 <span aria-hidden="true" className="size-2 rounded-full bg-chart-sage" />
 Now Playing / Selected ({queueState.nowPlaying.length}/{queueState.queue.maxSlotsPerLobby})
 </p>
 {queueState.nowPlaying.length === 0 ? (
 <p className="rounded-lg bg-inset p-4 text-xs text-ink-2">
 Click &ldquo;Pull Next Players&rdquo; to select viewers for this match.
 </p>
 ) : (
 <div className="divide-y divide-[var(--border-highlight)] rounded-lg bg-inset overflow-hidden">
 {queueState.nowPlaying.map((entry) => {
 const badge = platformBadge(entry.platform);
 const countdown = entry.status === 'selected' ? formatCountdown(entry.readyExpiresAt) : null;
 const isExpired = Boolean(countdown?.expired);
 const isPlaying = entry.status === 'playing';
 return (
 <div
 key={entry.id}
 className={`flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs transition-colors ${
 isExpired ? 'bg-red-500/15 border-l-2 border-red-500' : ''
 }`}
 >
 <div className="min-w-0 flex-1 space-y-1">
 <div className="flex flex-wrap items-center gap-1.5">
 <span className="font-semibold text-ink truncate">{entry.ign}</span>
 <button
 type="button"
 onClick={() => copyIgn(entry.id, entry.ign)}
 className="inline-flex items-center gap-1 rounded bg-surface px-1.5 py-0.5 font-mono text-[10px] text-ink-2 hover:text-ink cursor-pointer"
 title="Copy IGN"
 >
 {copiedIgnId === entry.id ? (
 <>
 <Check className="h-3 w-3 text-emerald-400" />
 <span className="text-emerald-400">Copied!</span>
 </>
 ) : (
 <>
 <Copy className="h-3 w-3" />
 <span>Copy</span>
 </>
 )}
 </button>
 <span className={`rounded border px-1.5 py-0.5 font-mono text-[10px] ${badge.cls}`}>
 {badge.label}
 </span>
 </div>
 <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-ink-2">
 {isPlaying ? (
 <span className="inline-flex items-center gap-1 rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-400">
 IN LOBBY
 </span>
 ) : isExpired ? (
 <span className="inline-flex items-center gap-1 rounded bg-red-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-red-400">
 AFK / Expired
 </span>
 ) : countdown ? (
 <span
 className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold ${
 countdown.urgent
 ? 'bg-amber-500/20 text-amber-300'
 : 'bg-sky-500/15 text-sky-300'
 }`}
 >
 <Clock className="h-3 w-3" />
 {countdown.text}
 </span>
 ) : (
 <span className="uppercase">{entry.status}</span>
 )}
 <span>· {entry.gamesPlayedToday}g today</span>
 </div>
 </div>
 <div className="flex items-center gap-1">
 {!isPlaying && (
 <button
 type="button"
 disabled={busy}
 onClick={() => handleEntry(entry.id, 'playing')}
 className="inline-flex items-center gap-1 rounded bg-emerald-600/20 px-2 py-1 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-600/30 cursor-pointer"
 title="Mark In Lobby"
 >
 <UserCheck className="h-3.5 w-3.5" />
 In Lobby
 </button>
 )}
 {!isPlaying && (
 <button
 type="button"
 disabled={busy}
 onClick={() => handleEntry(entry.id, 'skip_and_replace')}
 className="inline-flex items-center gap-1 rounded bg-amber-500/15 px-2 py-1 text-[11px] font-semibold text-amber-300 hover:bg-amber-500/25 cursor-pointer"
 title="Skip AFK & Pull Next"
 >
 <SkipForward className="h-3.5 w-3.5" />
 Skip &amp; Pull
 </button>
 )}
 <button
 type="button"
 disabled={busy}
 onClick={() => handleEntry(entry.id, 'kick')}
 className="rounded p-1.5 text-ink-2 hover:text-red-400 cursor-pointer"
 title="Remove from lobby"
 >
 <UserMinus className="h-3.5 w-3.5" />
 </button>
 </div>
 </div>
 );
 })}
 </div>
 )}
 </div>

 {/* Waiting Queue */}
 <div className="space-y-2">
 <p className="text-xs font-semibold text-accent-text">
 Waiting Queue ({queueState.waiting.length})
 </p>
 {queueState.waiting.length === 0 ? (
 <p className="rounded-lg bg-inset p-4 text-xs text-ink-2">
 No viewers waiting yet. Viewers join from /live or via chat bot `!join`.
 </p>
 ) : (
 <div className="divide-y divide-[var(--border-highlight)] rounded-lg bg-inset">
 {queueState.waiting.map((entry, idx) => {
 const badge = platformBadge(entry.platform);
 return (
 <div key={entry.id} className="flex items-center justify-between px-3.5 py-2.5 text-xs">
 <div>
 <p className="flex flex-wrap items-center gap-1.5 font-semibold text-ink">
 <span className="font-mono text-ink-2">#{idx + 1}</span>
 <span>{entry.ign}</span>
 <span className={`rounded border px-1.5 py-0.5 font-mono text-[10px] ${badge.cls}`}>
 {badge.label}
 </span>
 </p>
 <p className="font-mono text-[11px] text-ink-2">
 {entry.gamesPlayedToday}g today · Priority {entry.priorityScore}
 </p>
 </div>
 <div className="flex items-center gap-1">
 <button
 type="button"
 disabled={busy}
 onClick={() => handleEntry(entry.id, 'priority')}
 className="rounded p-1.5 text-ink-2 hover:text-accent-text cursor-pointer"
 title="Boost priority"
 >
 <Star className="h-3.5 w-3.5" />
 </button>
 <button
 type="button"
 disabled={busy}
 onClick={() => handleEntry(entry.id, 'skip')}
 className="rounded p-1.5 text-ink-2 hover:text-sky-400 cursor-pointer"
 title="Skip turn"
 >
 <SkipForward className="h-3.5 w-3.5" />
 </button>
 <button
 type="button"
 disabled={busy}
 onClick={() => handleEntry(entry.id, 'kick')}
 className="rounded p-1.5 text-ink-2 hover:text-red-400 cursor-pointer"
 title="Remove"
 >
 <UserMinus className="h-3.5 w-3.5" />
 </button>
 </div>
 </div>
 );
 })}
 </div>
 )}
 </div>
 </div>
 </section>
 </div>
 );
}
