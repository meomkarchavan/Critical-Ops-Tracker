import { Check, Copy, Download, ExternalLink, Film, Youtube } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useOutletContext } from 'react-router-dom';
import { useAuth } from '../../lib/AuthContext';
import { fetchClipSyncExportJson, saveVodSessionApi } from '../../lib/hubApi';
import type { StudioOutletContext } from './StudioLayout';

export function StudioVodsTab() {
 const { selectedPlayerId, overlayData, vodSessions, reloadVods, onNotify } =
 useOutletContext<StudioOutletContext>();
 const { getIdToken } = useAuth();

 const [vodPlatform, setVodPlatform] = useState('youtube');
 const [vodTitle, setVodTitle] = useState('');
 const [vodUrl, setVodUrl] = useState('');
 const [vodStartedAt, setVodStartedAt] = useState('');
 const [vodEndedAt, setVodEndedAt] = useState('');
 const [saving, setSaving] = useState(false);
 const [downloadingId, setDownloadingId] = useState<number | null>(null);
 const [copiedChapters, setCopiedChapters] = useState(false);

 const chaptersText =
 overlayData?.youtubeChapters.map((c) => c.line).join('\n') ||
 '00:00 – Stream Start (Chapters appear automatically as archived matches finish during your session)';

 const handleSaveVod = async (e: FormEvent) => {
 e.preventDefault();
 const token = await getIdToken();
 if (!token) return;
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
 setSaving(true);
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
 if (selectedPlayerId) await reloadVods(Number(selectedPlayerId));
 onNotify('VOD session linked — matching archived games now have timestamp deep links.');
 } catch (err) {
 onNotify(err instanceof Error ? err.message : 'Unable to save VOD session.');
 } finally {
 setSaving(false);
 }
 };

 const handleDownloadClipSync = async (sessionId: number) => {
 setDownloadingId(sessionId);
 try {
 const payload = await fetchClipSyncExportJson(sessionId);
 const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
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
 setDownloadingId(null);
 }
 };

 const copyChapters = async () => {
 try {
 await navigator.clipboard.writeText(chaptersText);
 setCopiedChapters(true);
 onNotify('Copied YouTube chapters.');
 setTimeout(() => setCopiedChapters(false), 1800);
 } catch {
 // ignore
 }
 };

 return (
 <div className="space-y-6">
 {/* Auto YouTube Chapters */}
 <section className="rounded-xl bg-surface pebble-card p-6 space-y-3">
 <div className="flex items-center justify-between gap-2">
 <div className="flex items-center gap-2">
 <Youtube className="h-4 w-4 text-red-400" />
 <h2 className="font-display text-2xl font-bold text-white">
 Auto YouTube VOD Chapters
 </h2>
 </div>
 <button
 type="button"
 onClick={copyChapters}
 className="inline-flex items-center gap-1.5 rounded-md border border-transparent px-3 py-1.5 text-xs font-medium text-ink hover:text-accent-text cursor-pointer"
 >
 {copiedChapters ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
 Copy Chapters
 </button>
 </div>
 <pre className="overflow-x-auto rounded-lg bg-inset p-4 font-mono text-xs leading-relaxed text-ink">
 {chaptersText}
 </pre>
 </section>

 {/* Link Stream VOD Session */}
 <section className="rounded-xl bg-surface pebble-card p-6 space-y-5">
 <div className="flex items-center gap-2">
 <Film className="h-4 w-4 text-accent-text" />
 <h2 className="font-display text-2xl font-bold text-white">
 Match-to-VOD Links &amp; ClipSync Export
 </h2>
 </div>

 <form onSubmit={handleSaveVod} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
 <select
 value={vodPlatform}
 onChange={(e) => setVodPlatform(e.target.value)}
 className="h-10 rounded-md border border-transparent bg-inset px-3 text-xs text-white"
 >
 <option value="youtube">YouTube VOD</option>
 <option value="twitch">Twitch VOD</option>
 <option value="kick">Kick VOD</option>
 </select>
 <input
 type="text"
 value={vodTitle}
 onChange={(e) => setVodTitle(e.target.value)}
 placeholder="Stream title..."
 className="h-10 rounded-md border border-transparent bg-inset px-3 text-xs text-white"
 />
 <input
 type="url"
 required
 value={vodUrl}
 onChange={(e) => setVodUrl(e.target.value)}
 placeholder="https://youtube.com/watch?v=... or Twitch VOD URL"
 className="h-10 sm:col-span-2 rounded-md border border-transparent bg-inset px-3 text-xs text-white"
 />
 <div>
 <label className="block text-[11px] text-ink-2 mb-1">Stream Start Time</label>
 <input
 type="datetime-local"
 required
 value={vodStartedAt}
 onChange={(e) => setVodStartedAt(e.target.value)}
 className="h-10 w-full rounded-md border border-transparent bg-inset px-3 text-xs text-white"
 />
 </div>
 <div>
 <label className="block text-[11px] text-ink-2 mb-1">Stream End Time (optional)</label>
 <input
 type="datetime-local"
 value={vodEndedAt}
 onChange={(e) => setVodEndedAt(e.target.value)}
 className="h-10 w-full rounded-md border border-transparent bg-inset px-3 text-xs text-white"
 />
 </div>
 <div className="sm:col-span-2 flex justify-end">
 <button
 type="submit"
 disabled={saving}
 className="rounded-md bg-accent-btn text-accent-btn-fg px-4 py-2 text-xs font-semibold hover:opacity-90 disabled:opacity-50 cursor-pointer"
 >
 {saving ? 'Linking VOD...' : 'Save VOD & Match Timestamps'}
 </button>
 </div>
 </form>

 {/* Linked Sessions */}
 <div className="divide-y divide-[var(--border-highlight)] border-t border-transparent pt-2">
 {vodSessions.length === 0 ? (
 <p className="py-6 text-center text-xs text-ink-2">
 No VOD sessions linked yet. Add a past VOD URL above to auto-match your archived games.
 </p>
 ) : (
 vodSessions.map((sess) => (
 <div key={sess.id} className="py-4 space-y-2.5">
 <div className="flex flex-wrap items-center justify-between gap-2">
 <div>
 <p className="text-sm font-semibold text-white">{sess.streamTitle}</p>
 <p className="font-mono text-xs text-ink-2 tabular-nums">
 {sess.platform.toUpperCase()} · {sess.matchedMatches.length} matched games
 </p>
 </div>
 <button
 type="button"
 disabled={downloadingId === sess.id}
 onClick={() => handleDownloadClipSync(sess.id)}
 className="inline-flex items-center gap-1.5 rounded-md border border-transparent bg-inset px-3 py-1.5 text-xs font-semibold text-accent-text hover:opacity-90 cursor-pointer"
 >
 <Download className="h-3.5 w-3.5" />
 {downloadingId === sess.id ? 'Exporting...' : 'Download ClipSync JSON'}
 </button>
 </div>

 {sess.matchedMatches.length > 0 && (
 <div className="flex flex-wrap gap-2">
 {sess.matchedMatches.slice(0, 8).map((m) => (
 <a
 key={m.matchId}
 href={m.deepLink ?? '#'}
 target="_blank"
 rel="noopener noreferrer"
 className="inline-flex items-center gap-1.5 rounded border border-transparent bg-inset px-2.5 py-1 font-mono text-[11px] text-ink hover:opacity-90 hover:text-accent-text"
 >
 <span>{m.mapName}</span>
 <span className="text-ink-2">{m.offsetFormatted}</span>
 <ExternalLink className="h-3 w-3" />
 </a>
 ))}
 </div>
 )}
 </div>
 ))
 )}
 </div>
 </section>
 </div>
 );
}
