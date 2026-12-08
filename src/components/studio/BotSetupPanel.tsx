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
    id: 'raw',
    label: 'Raw URL',
    hint: 'Direct plain-text GET endpoint for custom bots, Streamlabs $readapi(), or webhooks.',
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
    <section className="rounded-xl border border-white/[0.08] bg-[#121720] p-6 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Terminal className="h-4 w-4 text-amber-400" />
            <h2 className="font-display text-2xl font-bold text-white">
              Copy Nightbot / StreamElements / BotRix Setup
            </h2>
          </div>
          <p className="text-xs text-slate-400">
            Zero-bot-server chat commands for YouTube Live, Twitch, and Kick via{' '}
            <code className="font-mono text-slate-300">GET /api/bot/text</code>. Channel-bound to
            your streamer profile with automatic command-injection sanitization.
          </p>
        </div>

        <div className="inline-flex items-center gap-1.5 rounded-md border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-300 whitespace-nowrap shrink-0">
          <ShieldCheck className="h-3.5 w-3.5" />
          Stream-Safe · Token Masked
        </div>
      </div>

      {!streamerProfile ? (
        <div className="rounded-lg border border-amber-500/25 bg-amber-500/5 p-4 text-xs text-amber-200 flex flex-wrap items-center justify-between gap-3">
          <span>
            Create your Streamer Profile first to generate your private channel bot token and
            one-click Nightbot / StreamElements / BotRix commands.
          </span>
          <Link
            to="/studio/profile"
            className="inline-flex items-center rounded-md bg-amber-500 px-3 py-1.5 text-xs font-semibold text-[#0A0D12] hover:bg-amber-400 whitespace-nowrap shrink-0"
          >
            Set Up Streamer Profile
          </Link>
        </div>
      ) : (
        <>
          {/* Platform & Bot Service Controls */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-white/[0.06] bg-[#0A0D12] p-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-500">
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
                        ? 'bg-amber-500 text-[#0A0D12]'
                        : 'border border-white/10 bg-[#121720] text-slate-300 hover:border-amber-500/40 hover:text-white'
                    }`}
                  >
                    {p.label}{' '}
                    <span className="font-mono text-[10px] opacity-80">({p.capLabel})</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-500">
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
                        ? 'bg-sky-500 text-[#0A0D12]'
                        : 'border border-white/10 bg-[#121720] text-slate-300 hover:border-sky-500/40 hover:text-white'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
            <span>{activeService.hint}</span>
            <span className="font-mono text-slate-500 tabular-nums">
              Channel: {streamerProfile.displayName} (#{streamerProfile.id}) · Scope:{' '}
              {botScope === 'ranked' ? 'Ranked Only' : 'Ranked + Casual'}
            </span>
          </div>

          {/* Command Setup Rows */}
          <div className="divide-y divide-white/[0.06] rounded-lg border border-white/[0.06] bg-[#0A0D12]">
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
                        <span className="rounded bg-amber-500/15 px-2 py-0.5 font-mono text-xs font-bold text-amber-300">
                          {spec.cmd}
                        </span>
                        <span className="text-xs text-slate-300">{spec.description}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleTestLiveOutput(spec)}
                        disabled={preview?.loading}
                        className="inline-flex h-8 items-center gap-1.5 rounded-md border border-white/10 bg-[#121720] px-2.5 text-xs font-medium text-slate-200 hover:border-sky-500/40 hover:text-sky-300 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Play className="h-3 w-3" />
                        {preview?.loading ? 'Testing...' : 'Test Live Output'}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleCopyMacro(spec)}
                        className="inline-flex h-8 items-center gap-1.5 rounded-md bg-amber-500 px-3 text-xs font-semibold text-[#0A0D12] hover:bg-amber-400 whitespace-nowrap shrink-0 cursor-pointer"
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
                    className="overflow-x-auto rounded border border-white/[0.06] bg-[#121720]/80 px-3 py-2 font-mono text-[11px] text-slate-400"
                    data-clarity-mask="true"
                  >
                    <code className="whitespace-nowrap">{maskedMacro}</code>
                  </div>

                  {/* Live Output Preview */}
                  {preview && !preview.loading && (
                    <div className="rounded border border-sky-500/25 bg-sky-500/5 px-3 py-2 space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono uppercase tracking-wider">
                        <span className="text-sky-300">
                          Live Output ({platform.toUpperCase()} · HTTP {preview.statusCode ?? 'ERR'})
                        </span>
                        {preview.charCount !== undefined && preview.maxChars !== undefined && (
                          <span
                            className={`tabular-nums font-semibold ${
                              preview.charCount <= preview.maxChars
                                ? 'text-emerald-300'
                                : 'text-red-300'
                            }`}
                          >
                            {preview.charCount} / {preview.maxChars} chars
                          </span>
                        )}
                      </div>
                      <p className="font-mono text-xs text-slate-100 break-words">
                        {preview.error ?? preview.output}
                      </p>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <p className="text-[11px] text-slate-500">
            Security note: Your private bot token is always masked as{' '}
            <code className="font-mono text-slate-400">token=••••••</code> on screen so you can open
            this tab live on stream. Clicking Copy places the full working URL onto your clipboard.
            For <code className="font-mono text-slate-400">!join</code>, only viewers whose chat
            handle matches a verified account can enter the queue; everyone else is guided to{' '}
            <code className="font-mono text-slate-400">/live</code> to verify once.
          </p>
        </>
      )}
    </section>
  );
}
