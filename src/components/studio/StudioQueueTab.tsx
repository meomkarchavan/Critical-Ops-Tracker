import {
 Check,
 CheckCircle2,
 Copy,
 ExternalLink,
 Lock,
 SkipForward,
 Star,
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
 updateQueueSettingsApi,
} from '../../lib/hubApi';
import type { StudioOutletContext } from './StudioLayout';

export function StudioQueueTab() {
 const { streamerProfile, queueState, setQueueState, onNotify } =
 useOutletContext<StudioOutletContext>();
 const { getIdToken } = useAuth();

 const [maxSlots, setMaxSlots] = useState(4);
 const [cooldown, setCooldown] = useState(1);
 const [roomCode, setRoomCode] = useState('');
 const [roomNotes, setRoomNotes] = useState('');
 const [busy, setBusy] = useState(false);
 const [copied, setCopied] = useState(false);

 useEffect(() => {
 if (!queueState) return;
 setMaxSlots(queueState.queue.maxSlotsPerLobby);
 setCooldown(queueState.queue.cooldownGames);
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
 roomNotes: string;
 roomCode?: string;
 } = {
 maxSlotsPerLobby: maxSlots,
 cooldownGames: cooldown,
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

 const handleEntry = async (entryId: number, action: 'playing' | 'kick' | 'skip' | 'priority') => {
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
 Pull Next Players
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
 <div className="divide-y divide-[var(--border-highlight)] rounded-lg bg-inset">
 {queueState.nowPlaying.map((entry) => (
 <div key={entry.id} className="flex items-center justify-between px-3.5 py-2.5 text-xs">
 <div>
 <p className="font-semibold text-ink">{entry.ign}</p>
 <p className="font-mono text-[11px] text-ink-2">
 {entry.status.toUpperCase()} · {entry.gamesPlayedToday}g today
 </p>
 </div>
 <button
 type="button"
 disabled={busy}
 onClick={() => handleEntry(entry.id, 'kick')}
 className="rounded p-1.5 text-ink-2 hover:text-accent-text cursor-pointer"
 title="Remove from lobby"
 >
 <UserMinus className="h-3.5 w-3.5" />
 </button>
 </div>
 ))}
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
 {queueState.waiting.map((entry, idx) => (
 <div key={entry.id} className="flex items-center justify-between px-3.5 py-2.5 text-xs">
 <div>
 <p className="font-semibold text-ink">
 <span className="mr-1.5 font-mono text-ink-2">#{idx + 1}</span>
 {entry.ign}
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
 ))}
 </div>
 )}
 </div>
 </div>
 </section>
 </div>
 );
}
