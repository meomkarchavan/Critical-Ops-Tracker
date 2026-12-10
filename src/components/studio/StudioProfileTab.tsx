import { ExternalLink, Radio, ShieldCheck } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { useAuth } from '../../lib/AuthContext';
import { saveStreamerProfileApi, toggleManualLiveApi } from '../../lib/hubApi';
import type { StudioOutletContext } from './StudioLayout';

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

export function StudioProfileTab() {
 const { streamerProfile, setStreamerProfile, reloadStreamerQueue, onNotify } =
 useOutletContext<StudioOutletContext>();
 const { myPlayers, getIdToken } = useAuth();
 const hasVerified = myPlayers.some((p) => p.isVerified);

 const [displayName, setDisplayName] = useState('');
 const [bio, setBio] = useState('');
 const [languages, setLanguages] = useState('EN, HI');
 const [region, setRegion] = useState('IN');
 const [primaryPlatform, setPrimaryPlatform] = useState<'youtube' | 'twitch' | 'kick' | 'custom'>('youtube');
 const [twitch, setTwitch] = useState('');
 const [ytHandle, setYtHandle] = useState('');
 const [ytChannelId, setYtChannelId] = useState('');
 const [kick, setKick] = useState('');
 const [customUrl, setCustomUrl] = useState('');
 const [nextStream, setNextStream] = useState('');
 const [saving, setSaving] = useState(false);

 const [manualPlatform, setManualPlatform] = useState<'youtube' | 'twitch' | 'kick' | 'custom'>('youtube');
 const [manualTitle, setManualTitle] = useState('');
 const [manualUrl, setManualUrl] = useState('');
 const [liveToggling, setLiveToggling] = useState(false);

 useEffect(() => {
 if (!streamerProfile) return;
 setDisplayName(streamerProfile.displayName);
 setBio(streamerProfile.bio);
 setLanguages(streamerProfile.languages.join(', '));
 setRegion(streamerProfile.region);
 const p = (streamerProfile as { primaryPlatform?: string }).primaryPlatform;
 setPrimaryPlatform(
 p === 'twitch' || p === 'kick' || p === 'custom' ? p : 'youtube'
 );
 setTwitch(streamerProfile.twitchLogin ?? '');
 setYtHandle(streamerProfile.youtubeHandle ?? '');
 setYtChannelId(streamerProfile.youtubeChannelId ?? '');
 setKick(streamerProfile.kickSlug ?? '');
 setCustomUrl(streamerProfile.customStreamUrl ?? '');
 setNextStream(
 streamerProfile.nextStreamAt
 ? new Date(streamerProfile.nextStreamAt).toISOString().slice(0, 16)
 : ''
 );
 setManualTitle(streamerProfile.liveState?.streamTitle ?? '');
 setManualUrl(streamerProfile.liveState?.streamUrl ?? '');
 }, [streamerProfile]);

 const handleSave = async (e: FormEvent) => {
 e.preventDefault();
 const token = await getIdToken();
 if (!token) return;
 setSaving(true);
 try {
 const langs = languages
 .split(',')
 .map((s) => s.trim().toUpperCase())
 .filter(Boolean);
 const res = await saveStreamerProfileApi(token, {
 displayName,
 bio,
 languages: langs.length > 0 ? langs : ['EN'],
 region,
 primaryPlatform,
 twitchLogin: twitch || null,
 youtubeHandle: ytHandle || null,
 youtubeChannelId: ytChannelId || null,
 kickSlug: kick || null,
 customStreamUrl: customUrl || null,
 nextStreamAt: nextStream ? new Date(nextStream).toISOString() : null,
 });
 setStreamerProfile(res.profile);
 await reloadStreamerQueue();
 onNotify(
 res.profile?.isApproved
 ? 'Streamer profile saved & active on /live!'
 : 'Streamer profile submitted! Pending admin approval for the public /live showcase.'
 );
 } catch (err) {
 onNotify(err instanceof Error ? err.message : 'Unable to save streamer profile.');
 } finally {
 setSaving(false);
 }
 };

 const handleToggleLive = async (nextLive: boolean) => {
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

 if (!hasVerified) {
 return (
 <section className="rounded-xl bg-surface pebble-card p-6 text-center space-y-3">
 <ShieldCheck className="mx-auto h-8 w-8 text-accent-text" />
 <h2 className="font-display text-2xl font-bold text-ink">
 Verified Critical Ops IGN Required
 </h2>
 <p className="mx-auto max-w-md text-xs text-ink-2">
 Complete IGN ownership verification in Account &amp; IGN before activating Streamer Mode
 on the public /live Showcase.
 </p>
 <Link
 to="/account"
 className="inline-flex items-center gap-1.5 rounded-md bg-accent-btn text-accent-btn-fg px-4 py-2 text-xs font-semibold hover:opacity-90"
 >
 Go to Account &amp; IGN
 </Link>
 </section>
 );
 }

 return (
 <div className="space-y-6">
 <section className="rounded-xl bg-surface pebble-card p-6 space-y-5">
 <div className="flex flex-wrap items-center justify-between gap-3">
 <div>
 <h2 className="font-display text-2xl font-bold text-ink">
 Streamer Profile &amp; /live Showcase
 </h2>
 <p className="text-xs text-ink-2">
 Link Twitch, YouTube, Kick, or custom URLs for automatic live detection and showcase discovery.
 </p>
 </div>
 {streamerProfile && (
 <div className="flex flex-wrap items-center gap-3">
 <span
 className={`font-mono text-xs font-semibold ${
 streamerProfile.isApproved ? 'text-ink' : 'text-accent-text'
 }`}
 >
 {streamerProfile.isApproved ? 'APPROVED FOR /LIVE' : 'PENDING ADMIN APPROVAL'}
 </span>
 {streamerProfile.displayName && (
 <Link
 to={`/live/${encodeURIComponent(streamerProfile.displayName)}`}
 className="inline-flex items-center gap-1 rounded-full bg-inset px-3 py-1 text-xs font-medium text-accent-text hover:underline"
 >
 <span>/live/{streamerProfile.displayName}</span>
 <ExternalLink className="h-3 w-3" />
 </Link>
 )}
 </div>
 )}
 </div>

 <form onSubmit={handleSave} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
 <div>
 <label className="block text-xs text-ink-2 mb-1">Display Name</label>
 <input
 type="text"
 required
 value={displayName}
 onChange={(e) => setDisplayName(e.target.value)}
 placeholder="e.g. Kat2uraYT"
 className="h-10 w-full rounded-md border border-transparent bg-inset px-3 text-xs text-ink focus:ring-1 focus:ring-inset focus:ring-accent/40 focus:outline-none"
 />
 </div>

 <div>
 <label className="block text-xs text-ink-2 mb-1">Region</label>
 <select
 value={region}
 onChange={(e) => setRegion(e.target.value)}
 className="h-10 w-full rounded-md border border-transparent bg-inset px-3 text-xs text-ink focus:ring-1 focus:ring-inset focus:ring-accent/40 focus:outline-none"
 >
 {STREAMER_REGIONS.map((r) => (
 <option key={r.code} value={r.code}>
 {r.label}
 </option>
 ))}
 </select>
 </div>

 <div className="sm:col-span-2">
 <label className="block text-xs text-ink-2 mb-1">Short Bio</label>
 <input
 type="text"
 maxLength={200}
 value={bio}
 onChange={(e) => setBio(e.target.value)}
 placeholder="Ranked grind, viewer custom lobbies, and scrims..."
 className="h-10 w-full rounded-md border border-transparent bg-inset px-3 text-xs text-ink focus:ring-1 focus:ring-inset focus:ring-accent/40 focus:outline-none"
 />
 </div>

 <div>
 <label className="block text-xs text-ink-2 mb-1">Languages (comma-separated)</label>
 <input
 type="text"
 value={languages}
 onChange={(e) => setLanguages(e.target.value)}
 placeholder="EN, HI"
 className="h-10 w-full rounded-md border border-transparent bg-inset px-3 text-xs text-ink focus:ring-1 focus:ring-inset focus:ring-accent/40 focus:outline-none"
 />
 </div>

 <div>
 <label className="block text-xs text-ink-2 mb-1">Next Scheduled Stream (optional)</label>
 <input
 type="datetime-local"
 value={nextStream}
 onChange={(e) => setNextStream(e.target.value)}
 className="h-10 w-full rounded-md border border-transparent bg-inset px-3 text-xs text-ink focus:ring-1 focus:ring-inset focus:ring-accent/40 focus:outline-none"
 />
 </div>

 <div className="sm:col-span-2">
 <label className="block text-xs text-ink-2 mb-1.5">
 Main / Primary Platform
 </label>
 <div className="inline-flex flex-wrap rounded-lg bg-inset p-1 gap-1">
 {(
 [
 { id: 'youtube', label: 'YouTube' },
 { id: 'twitch', label: 'Twitch' },
 { id: 'kick', label: 'Kick' },
 { id: 'custom', label: 'Custom' },
 ] as const
 ).map((opt) => (
 <button
 key={opt.id}
 type="button"
 onClick={() => setPrimaryPlatform(opt.id)}
 className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
 primaryPlatform === opt.id
 ? 'bg-accent-btn text-accent-btn-fg'
 : 'text-ink-2 hover:text-ink'
 }`}
 >
 {opt.label}
 </button>
 ))}
 </div>
 </div>

 <div>
 <label className="block text-xs text-ink-2 mb-1">YouTube Handle</label>
 <input
 type="text"
 value={ytHandle}
 onChange={(e) => setYtHandle(e.target.value)}
 placeholder="@YourChannel"
 className="h-10 w-full rounded-md border border-transparent bg-inset px-3 text-xs text-ink focus:ring-1 focus:ring-inset focus:ring-accent/40 focus:outline-none"
 />
 </div>

 <div>
 <label className="block text-xs text-ink-2 mb-1">YouTube Channel ID (optional)</label>
 <input
 type="text"
 value={ytChannelId}
 onChange={(e) => setYtChannelId(e.target.value)}
 placeholder="UC..."
 className="h-10 w-full rounded-md border border-transparent bg-inset px-3 text-xs text-ink focus:ring-1 focus:ring-inset focus:ring-accent/40 focus:outline-none"
 />
 </div>

 <div>
 <label className="block text-xs text-ink-2 mb-1">Twitch Login</label>
 <input
 type="text"
 value={twitch}
 onChange={(e) => setTwitch(e.target.value)}
 placeholder="twitch_username"
 className="h-10 w-full rounded-md border border-transparent bg-inset px-3 text-xs text-ink focus:ring-1 focus:ring-inset focus:ring-accent/40 focus:outline-none"
 />
 </div>

 <div>
 <label className="block text-xs text-ink-2 mb-1">Kick Channel Slug</label>
 <input
 type="text"
 value={kick}
 onChange={(e) => setKick(e.target.value)}
 placeholder="kick_slug"
 className="h-10 w-full rounded-md border border-transparent bg-inset px-3 text-xs text-ink focus:ring-1 focus:ring-inset focus:ring-accent/40 focus:outline-none"
 />
 </div>

 <div className="sm:col-span-2">
 <label className="block text-xs text-ink-2 mb-1">Custom Stream URL (optional)</label>
 <input
 type="url"
 value={customUrl}
 onChange={(e) => setCustomUrl(e.target.value)}
 placeholder="https://..."
 className="h-10 w-full rounded-md border border-transparent bg-inset px-3 text-xs text-ink focus:ring-1 focus:ring-inset focus:ring-accent/40 focus:outline-none"
 />
 </div>

 <div className="sm:col-span-2 flex justify-end">
 <button
 type="submit"
 disabled={saving || !displayName.trim()}
 className="rounded-md bg-accent-btn text-accent-btn-fg px-5 py-2.5 text-xs font-semibold hover:opacity-90 disabled:opacity-50 cursor-pointer"
 >
 {saving ? 'Saving...' : 'Save Streamer Profile'}
 </button>
 </div>
 </form>
 </section>

 {/* Manual Go Live Toggle */}
 {streamerProfile && (
 <section className="rounded-xl bg-surface pebble-card p-6 space-y-4">
 <div className="flex flex-wrap items-center justify-between gap-3">
 <div className="flex items-center gap-2">
 <Radio className="h-4 w-4 text-chart-sage" />
 <h3 className="font-display text-xl font-bold text-ink">
 Manual Go Live Toggle (4-Hour Auto-Expiry)
 </h3>
 </div>
 <span className="font-mono text-xs text-ink-2">
 Current: {streamerProfile.liveState?.isLive ? 'LIVE' : 'OFFLINE'}
 </span>
 </div>

 <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
 <select
 value={manualPlatform}
 onChange={(e) => setManualPlatform(e.target.value as typeof manualPlatform)}
 className="h-10 rounded-md border border-transparent bg-inset px-3 text-xs text-ink"
 >
 <option value="youtube">YouTube</option>
 <option value="twitch">Twitch</option>
 <option value="kick">Kick</option>
 <option value="custom">Custom URL</option>
 </select>
 <input
 type="text"
 value={manualTitle}
 onChange={(e) => setManualTitle(e.target.value)}
 placeholder="Stream title..."
 className="h-10 rounded-md border border-transparent bg-inset px-3 text-xs text-ink"
 />
 <input
 type="url"
 value={manualUrl}
 onChange={(e) => setManualUrl(e.target.value)}
 placeholder="Watch URL (optional)"
 className="h-10 rounded-md border border-transparent bg-inset px-3 text-xs text-ink"
 />
 </div>

 <div className="flex flex-wrap items-center gap-2">
 <button
 type="button"
 disabled={liveToggling}
 onClick={() => handleToggleLive(true)}
 className="rounded-md bg-accent-btn px-4 py-2 text-xs font-semibold text-accent-btn-fg hover:opacity-90 disabled:opacity-50 cursor-pointer"
 >
 Go Live Now
 </button>
 <button
 type="button"
 disabled={liveToggling || !streamerProfile.liveState?.isLive}
 onClick={() => handleToggleLive(false)}
 className="rounded-md border border-red-500/40 bg-red-500/10 px-4 py-2 text-xs font-semibold text-accent-text hover:bg-red-500/20 disabled:opacity-40 cursor-pointer"
 >
 End Live Status
 </button>
 </div>
 </section>
 )}
 </div>
 );
}
