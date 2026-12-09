import { Bot, Film, Lock, Monitor, Sparkles } from 'lucide-react';
import { Link } from 'react-router-dom';
import { PebbleCard } from '@/src/components/ui/PebbleCard';
import { SpecRow } from '@/src/components/ui/SpecRow';
import { StatusPill } from '@/src/components/ui/StatusPill';

export function CreatorsLandingView() {
  return (
    <div className="space-y-4">
      <PebbleCard className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
        <div className="max-w-2xl space-y-2">
          <div className="inline-flex items-center gap-2 rounded-full bg-inset px-3 py-1 text-[12px] font-medium text-ink-2">
            <Sparkles className="size-3.5" strokeWidth={1.75} />
            <span>CopsHub Creator Suite</span>
          </div>
          <h1 className="text-[30px] font-semibold leading-tight tracking-tight text-ink sm:text-[34px]">
            Built for Critical Ops Streamers
          </h1>
          <p className="text-[13px] text-ink-2">
            Encrypted viewer queues, 8 transparent OBS browser overlays, Nightbot &amp; Streamlabs commands, and ClipSync VOD chapters.
          </p>
        </div>

        <Link
          to="/studio/profile"
          className="inline-flex shrink-0 items-center justify-center rounded-full bg-accent-btn px-5 py-2.5 text-[13px] font-medium text-accent-btn-fg transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-accent"
        >
          Launch Streamer Studio
        </Link>
      </PebbleCard>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <PebbleCard className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-2 text-[15px] font-medium text-ink">
              <Lock className="size-4 text-ink-2" />
              Encrypted Viewer Queues
            </span>
            <StatusPill variant="win">AES-256</StatusPill>
          </div>
          <p className="text-[12px] text-ink-2">
            Share party room codes only with verified viewers in your active queue.
          </p>
          <SpecRow
            label="Sample Room Code"
            value={<span data-clarity-mask="true">COPS-••••-94</span>}
          />
          <SpecRow
            label="Discord Webhook"
            value={
              <span data-clarity-mask="true" className="block max-w-[170px] truncate sm:max-w-none">
                https://discord.com/api/webhooks/••••••
              </span>
            }
          />
        </PebbleCard>

        <PebbleCard className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-2 text-[15px] font-medium text-ink">
              <Monitor className="size-4 text-ink-2" />
              8 Transparent OBS Overlays
            </span>
            <StatusPill variant="neutral">60 FPS</StatusPill>
          </div>
          <p className="text-[12px] text-ink-2">
            Drop-in browser sources with zero background bleed: Stats, Queue, Alerts, Duel, Marathon, Roulette, Gauntlet, and Hype Meter.
          </p>
          <SpecRow
            label="OBS Browser Source"
            value={
              <span data-clarity-mask="true" className="block max-w-[170px] truncate sm:max-w-none">
                https://copshub.in/overlay/queue/1?token=••••••
              </span>
            }
          />
        </PebbleCard>

        <PebbleCard className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-2 text-[15px] font-medium text-ink">
              <Bot className="size-4 text-ink-2" />
              Nightbot &amp; Streamlabs Commands
            </span>
            <StatusPill variant="neutral">ReadAPI</StatusPill>
          </div>
          <p className="text-[12px] text-ink-2">
            Let chat check your live MMR, K/D, and queue position in real time.
          </p>
          <SpecRow
            label="!rank command"
            value={
              <span data-clarity-mask="true" className="block max-w-[170px] truncate sm:max-w-none">
                $(urlfetch https://copshub.in/api/bot/rank?token=••••••)
              </span>
            }
          />
        </PebbleCard>

        <PebbleCard className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-2 text-[15px] font-medium text-ink">
              <Film className="size-4 text-ink-2" />
              ClipSync VOD Chapters
            </span>
            <StatusPill variant="neutral">Auto-Timestamp</StatusPill>
          </div>
          <p className="text-[12px] text-ink-2">
            Automatically link Twitch &amp; YouTube VOD timestamps to every ranked match in your history.
          </p>
          <SpecRow label="Match #918240" value="01:14:22 VOD" />
        </PebbleCard>
      </div>
    </div>
  );
}
