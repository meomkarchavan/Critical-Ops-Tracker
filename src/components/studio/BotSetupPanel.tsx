import { Check, Copy, Play, ShieldCheck, Terminal } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
 BOT_SETUP_COMMANDS,
 buildBotEndpointUrl,
 buildBotMacro,
 getBotMaxChars,
 maskBotTokenInText,
 type BotChatPlatform,
 type BotServiceType,
 type BotSetupCommandSpec,
} from '../../lib/botTextHelpers';
import type { MyStreamerProfileResponse } from '../../lib/hubApi';

interface BotSetupPanelProps {
 streamerProfile: MyStreamerProfileResponse['profile'];
 botScope: 'ranked' | 'all';
 onNotify: (type: 'success' | 'error', text: string) => void;
}

const PLATFORM_OPTIONS: Array<{ id: BotChatPlatform; label: string; capLabel: string }> = [
 { id: 'youtube', label: 'YouTube Live', capLabel: '≤195 chars' },
 { id: 'twitch', label: 'Twitch', capLabel: '≤350 chars' },
 { id: 'kick', label: 'Kick', capLabel: '≤350 chars' },
];

const SERVICE_OPTIONS: Array<{ id: BotServiceType; label: string; hint: string }> = [
 {
 id: 'nightbot',
 label: 'Nightbot',
 hint: 'Paste in Nightbot → Commands → Custom → Add Command (works on YouTube & Twitch).',
 },
 {
 id: 'streamelements',
 label: 'StreamElements',
 hint: 'Paste in StreamElements → Chatbot → Chat Commands → Custom Commands (YouTube & Twitch).',
 },
 {
 id: 'botrix',
 label: 'BotRix',
 hint: 'Paste in BotRix → Chatbot → Commands (works on Kick, YouTube & Twitch).',
 },
 {
 id: 'streamlabs',
 label: 'Streamlabs',
 hint: 'Paste in Streamlabs Cloudbot → Commands using $readapi(...) (YouTube & Twitch).',
 },
 {
 id: 'raw',
 label: 'Raw URL',
 hint: 'Direct plain-text GET endpoint for custom bots or webhooks.',
 },
];

interface LivePreviewState {
 loading: boolean;
 output?: string;
 charCount?: number;
 maxChars?: number;
 statusCode?: number;
 error?: string;
}

export function BotSetupPanel({ streamerProfile, botScope, onNotify }: BotSetupPanelProps) {
 const [platform, setPlatform] = useState<BotChatPlatform>('youtube');
 const [service, setService] = useState<BotServiceType>('nightbot');
 const [copiedCmd, setCopiedCmd] = useState<string | null>(null);
 const [previews, setPreviews] = useState<Record<string, LivePreviewState>>({});

 const origin = useMemo(
 () => (typeof window !== 'undefined' ? window.location.origin : ''),
 []
 );

 const maxChars = getBotMaxChars(platform);
 const activeService = SERVICE_OPTIONS.find((s) => s.id === service) ?? SERVICE_OPTIONS[0];

 const handleCopyMacro = async (spec: BotSetupCommandSpec) => {
 if (!streamerProfile) return;
 const fullMacro = buildBotMacro({
 service,
 origin,
 streamerId: streamerProfile.id,
 token: streamerProfile.overlayToken,
 spec,
 platform,
 scope: botScope,
 });
 try {
 await navigator.clipboard.writeText(fullMacro);
 setCopiedCmd(spec.cmd);
 onNotify(
 'success',
 `Copied ${spec.cmd} ${activeService.label} macro (${platform.toUpperCase()}) with your live token.`
 );
 window.setTimeout(() => {
 setCopiedCmd((prev) => (prev === spec.cmd ? null : prev));
 }, 2200);
 } catch {
 onNotify('error', 'Clipboard access was blocked by your browser.');
 }
 };

 const handleTestLiveOutput = async (spec: BotSetupCommandSpec) => {
 if (!streamerProfile) return;
 setPreviews((prev) => ({
 ...prev,
 [spec.cmd]: { loading: true },
 }));

 try {
 const testUrl = buildBotEndpointUrl({
 origin,
 streamerId: streamerProfile.id,
 token: streamerProfile.overlayToken,
 apiCmd: spec.apiCmd,
 platform,
 scope: botScope,
 userPlaceholder: spec.acceptsUser
 ? encodeURIComponent(streamerProfile.displayName || 'ViewerTest')
 : undefined,
 });

 const res = await fetch(testUrl, { cache: 'no-store' });
 const text = await res.text();
 setPreviews((prev) => ({
 ...prev,
 [spec.cmd]: {
 loading: false,
 output: text,
 charCount: text.length,
 maxChars,
 statusCode: res.status,
 },
 }));
 } catch {
 setPreviews((prev) => ({
 ...prev,
 [spec.cmd]: {
 loading: false,
 error: 'Could not reach /api/bot/text. Try again.',
 },
 }));
 }
 };

 return (
 <section className="rounded-xl bg-surface pebble-card p-6 space-y-5">
 <div className="flex flex-wrap items-start justify-between gap-3">
 <div className="space-y-1">
 <div className="flex items-center gap-2">
 <Terminal className="h-4 w-4 text-accent-text" />
 <h2 className="font-display text-2xl font-bold text-ink">
 Copy Nightbot / StreamElements / BotRix / Streamlabs Setup
 </h2>
 </div>
 <p className="text-xs text-ink-2">
 Zero-bot-server chat commands for YouTube Live, Twitch, and Kick via{' '}
 <code className="font-mono text-ink">GET /api/bot/text</code>. Channel-bound to
 your streamer profile with automatic command-injection sanitization.
 </p>
 </div>

 <div className="inline-flex items-center gap-1.5 rounded-md border border-transparent bg-inset px-2.5 py-1 text-[11px] font-medium text-ink whitespace-nowrap shrink-0">
 <ShieldCheck className="h-3.5 w-3.5 text-chart-sage" />
 Stream-Safe · Token Masked
 </div>
 </div>

 {!streamerProfile ? (
 <div className="rounded-lg bg-inset p-4 text-xs text-ink-2 flex flex-wrap items-center justify-between gap-3">
 <span>
 Create your Streamer Profile first to generate your private channel bot token and
 one-click Nightbot / StreamElements / BotRix commands.
 </span>
 <Link
 to="/studio/profile"
 className="inline-flex items-center rounded-md bg-accent-btn text-accent-btn-fg px-3 py-1.5 text-xs font-semibold hover:opacity-90 whitespace-nowrap shrink-0"
 >
 Set Up Streamer Profile
 </Link>
 </div>
 ) : (
 <>
 {/* Platform & Bot Service Controls */}
 <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-inset p-3">
 <div className="flex flex-wrap items-center gap-2">
 <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-ink-2">
 Platform
 </span>
 <div className="flex flex-wrap items-center gap-1">
 {PLATFORM_OPTIONS.map((p) => (
 <button
 key={p.id}
 type="button"
 onClick={() => {
 setPlatform(p.id);
 setPreviews({});
 }}
 className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
 platform === p.id
 ? 'bg-accent-btn text-accent-btn-fg'
 : 'border border-transparent bg-surface pebble-card text-ink hover:opacity-90'
 }`}
 >
 {p.label}{' '}
 <span className="font-mono text-[10px] opacity-80">({p.capLabel})</span>
 </button>
 ))}
 </div>
 </div>

 <div className="flex flex-wrap items-center gap-2">
 <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-ink-2">
 Bot
 </span>
 <div className="flex flex-wrap items-center gap-1">
 {SERVICE_OPTIONS.map((s) => (
 <button
 key={s.id}
 type="button"
 onClick={() => setService(s.id)}
 className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
 service === s.id
 ? 'bg-accent-btn text-accent-btn-fg'
 : 'border border-transparent bg-surface pebble-card text-ink hover:opacity-90'
 }`}
 >
 {s.label}
 </button>
 ))}
 </div>
 </div>
 </div>

 <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-2">
 <span>{activeService.hint}</span>
 <span className="font-mono text-ink-2 tabular-nums">
 Channel: {streamerProfile.displayName} (#{streamerProfile.id}) · Scope:{' '}
 {botScope === 'ranked' ? 'Ranked Only' : 'Ranked + Casual'}
 </span>
 </div>

 {/* Command Setup Rows */}
 <div className="divide-y divide-[var(--border-highlight)] rounded-lg bg-inset">
 {BOT_SETUP_COMMANDS.map((spec) => {
 const rawMacro = buildBotMacro({
 service,
 origin,
 streamerId: streamerProfile.id,
 token: streamerProfile.overlayToken,
 spec,
 platform,
 scope: botScope,
 });
 const maskedMacro = maskBotTokenInText(rawMacro);
 const preview = previews[spec.cmd];
 const isCopied = copiedCmd === spec.cmd;

 return (
 <div key={spec.cmd} className="p-3.5 space-y-2.5">
 <div className="flex flex-wrap items-center justify-between gap-3">
 <div className="min-w-0 flex-1 space-y-0.5">
 <div className="flex flex-wrap items-center gap-2">
 <span className="rounded bg-inset px-2 py-0.5 font-mono text-xs font-bold text-accent-text">
 {spec.cmd}
 </span>
 <span className="text-xs text-ink">{spec.description}</span>
 </div>
 </div>

 <div className="flex items-center gap-2 shrink-0">
 <button
 type="button"
 onClick={() => handleTestLiveOutput(spec)}
 disabled={preview?.loading}
 className="inline-flex h-8 items-center gap-1.5 rounded-md border border-transparent bg-surface pebble-card px-2.5 text-xs font-medium text-ink hover:text-accent-text disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
 >
 <Play className="h-3 w-3" />
 {preview?.loading ? 'Testing...' : 'Test Live Output'}
 </button>

 <button
 type="button"
 onClick={() => handleCopyMacro(spec)}
 className="inline-flex h-8 items-center gap-1.5 rounded-md bg-accent-btn text-accent-btn-fg px-3 text-xs font-semibold hover:opacity-90 whitespace-nowrap shrink-0 cursor-pointer"
 >
 {isCopied ? (
 <>
 <Check className="h-3.5 w-3.5" />
 Copied
 </>
 ) : (
 <>
 <Copy className="h-3.5 w-3.5" />
 Copy
 </>
 )}
 </button>
 </div>
 </div>

 {/* Stream-safe masked preview (never displays real overlay token on screen) */}
 <div
 className="overflow-x-auto rounded bg-surface pebble-card px-3 py-2 font-mono text-[11px] text-ink-2"
 data-clarity-mask="true"
 >
 <code className="whitespace-nowrap">{maskedMacro}</code>
 </div>

 {/* Live Output Preview */}
 {preview && !preview.loading && (
 <div className="rounded border border-transparent bg-surface px-3 py-2 space-y-1">
 <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono uppercase tracking-wider">
 <span className="text-ink-2">
 Live Output ({platform.toUpperCase()} · HTTP {preview.statusCode ?? 'ERR'})
 </span>
 {preview.charCount !== undefined && preview.maxChars !== undefined && (
 <span
 className={`tabular-nums font-semibold ${
 preview.charCount <= preview.maxChars
 ? 'text-ink'
 : 'text-accent-text'
 }`}
 >
 {preview.charCount} / {preview.maxChars} chars
 </span>
 )}
 </div>
 <p className="font-mono text-xs text-ink break-words">
 {preview.error ?? preview.output}
 </p>
 </div>
 )}
 </div>
 );
 })}
 </div>

 <p className="text-[11px] text-ink-2">
 Security note: Your private bot token is always masked as{' '}
 <code className="font-mono text-ink-2">token=••••••</code> on screen so you can open
 this tab live on stream. Clicking Copy places the full working URL onto your clipboard.
 For <code className="font-mono text-ink-2">!join</code>, only viewers whose chat
 handle matches a verified account can enter the queue; everyone else is guided to{' '}
 <code className="font-mono text-ink-2">/live</code> to verify once.
 </p>
 </>
 )}
 </section>
 );
}
