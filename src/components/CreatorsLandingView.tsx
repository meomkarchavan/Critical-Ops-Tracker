import {
  Bot,
  Film,
  Flame,
  Lock,
  Monitor,
  RefreshCw,
  ShieldCheck,
  Skull,
  Sparkles,
  Swords,
} from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { RankEmblem } from '@/src/components/RankEmblem';
import { ComingSoonView } from '@/src/components/ui/ComingSoonView';
import { PebbleCard } from '@/src/components/ui/PebbleCard';
import { StatusPill } from '@/src/components/ui/StatusPill';
import { WeaponIcon } from '@/src/components/ui/WeaponIcon';
import { useAuth } from '@/src/lib/AuthContext';

type OverlayStageTab = 'stats' | 'alerts' | 'queue' | 'hype';

type BotDemoCmd = '!rank' | '!kd' | '!join';

const OVERLAY_TABS: Array<{
  id: OverlayStageTab;
  label: string;
  spec: string;
}> = [
  { id: 'stats', label: 'Stats', spec: '480×210 · 60 FPS' },
  { id: 'alerts', label: 'Alerts', spec: '420×140 · 60 FPS' },
  { id: 'queue', label: 'Queue', spec: '380×260 · 60 FPS' },
  { id: 'hype', label: 'Hype Meter', spec: '460×120 · 60 FPS' },
];

const BOT_DEMO_RESPONSES: Record<BotDemoCmd, string> = {
  '!rank': 'Elite Ops · 2,030 MMR (#1 Global) · 64.8% WR · +24 today',
  '!kd': '1.60 K/D (2,840 K / 1,775 D) · 48.2% HS · Best: AK-47',
  '!join': 'Added to Viewer Queue (#4) — Room code unlocks when picked!',
};

export function CreatorsLandingView() {
  if (import.meta.env.VITE_ENABLE_STUDIO !== 'true') {
    return (
      <ComingSoonView
        badge="Coming Soon · Phase 2"
        title="CopsHub Creator Studio"
        description="Live OBS stats & alert overlays, sniper-proof encrypted viewer queues, Nightbot & Streamlabs commands, and ClipSync VOD chapters."
        highlights={[
          '4 Live OBS Overlays',
          'Sniper-Proof Viewer Queues',
          'Nightbot & Streamlabs Commands',
          'ClipSync VOD Chapters',
        ]}
      />
    );
  }
  return <CreatorsLandingViewInner />;
}

function CreatorsLandingViewInner() {
  const { firebaseUser } = useAuth();
  const [overlayTab, setOverlayTab] = useState<OverlayStageTab>('stats');
  const [alertKey, setAlertKey] = useState(0);
  const [hypePct, setHypePct] = useState(75);
  const [viewerPickedView, setViewerPickedView] = useState(true);
  const [botCmd, setBotCmd] = useState<BotDemoCmd>('!rank');

  const studioHref = firebaseUser
    ? '/studio/dashboard'
    : '/account?next=/studio/dashboard';
  const studioLabel = firebaseUser
    ? 'Launch Streamer Studio'
    : 'Sign in to Launch Studio';

  const activeSpec =
    OVERLAY_TABS.find((t) => t.id === overlayTab)?.spec ?? '480×210 · 60 FPS';

  return (
    <div className="space-y-4">
      {/* Hero Banner */}
      <PebbleCard className="relative overflow-hidden">
        <img
          src="/assets/banner-squad.webp"
          alt=""
          aria-hidden="true"
          loading="lazy"
          decoding="async"
          className="pointer-events-none absolute inset-y-0 right-0 h-full w-2/3 select-none object-cover object-right opacity-45"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[var(--bg-surface)] via-[var(--bg-surface)]/90 to-transparent"
        />
        <div className="relative z-10 flex flex-col justify-between gap-4 md:flex-row md:items-center">
          <div className="max-w-2xl space-y-2">
            <div className="inline-flex items-center gap-2 rounded-full bg-inset px-3 py-1 text-[12px] font-medium text-ink-2">
              <Sparkles className="size-3.5" strokeWidth={1.75} />
              <span>CopsHub Creator Suite</span>
            </div>
            <h1 className="text-[30px] font-semibold leading-tight tracking-tight text-ink sm:text-[34px]">
              Built for Critical Ops Streamers
            </h1>
            <p className="text-[13px] text-ink-2">
              Encrypted viewer queues, 4 transparent OBS browser overlays, Nightbot &amp; Streamlabs commands, and ClipSync VOD chapters.
            </p>
          </div>

          <Link
            to={studioHref}
            className="inline-flex shrink-0 items-center justify-center rounded-full bg-accent-btn px-5 py-2.5 text-[13px] font-medium text-accent-btn-fg transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-accent"
          >
            {studioLabel}
          </Link>
        </div>
      </PebbleCard>

      {/* Full-Width Interactive OBS Overlay Stage */}
      <PebbleCard className="space-y-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-2 text-[15px] font-semibold text-ink">
              <Monitor className="size-4 text-accent-text" />
              4 Live OBS Overlays
            </span>
            <span className="rounded-full bg-inset px-2.5 py-0.5 font-mono text-[11px] text-ink-2">
              {activeSpec}
            </span>
          </div>
          <StatusPill variant="win">LIVE PREVIEW</StatusPill>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {OVERLAY_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setOverlayTab(tab.id)}
              className={`rounded-full px-3 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                overlayTab === tab.id
                  ? 'bg-accent-btn text-accent-btn-fg'
                  : 'bg-inset text-ink-2 hover:text-ink'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Simulated Stream Canvas */}
        <div className="relative flex min-h-[260px] items-center justify-center overflow-hidden rounded-[16px] bg-bg p-6">
          <img
            src="/assets/banner-squad.webp"
            alt=""
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-25 blur-[1px]"
          />
          <span className="pointer-events-none absolute left-3 top-3 rounded-full bg-surface/80 px-2.5 py-1 font-mono text-[10px] text-ink-2 backdrop-blur-sm">
            Transparent OBS Source
          </span>

          {/* Active Overlay Widget */}
          <div className="relative z-10 w-full max-w-md">
            {overlayTab === 'stats' && (
              <div className="pebble-card rounded-2xl bg-surface/90 p-4 backdrop-blur-md">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <RankEmblem rank={13} globalPosition={1} size={44} />
                    <div>
                      <p className="text-base font-bold text-ink">
                        kat2uraYtLive · Elite Ops
                      </p>
                      <p className="font-mono text-xs text-accent-text">
                        2,030 MMR · #1 Global
                      </p>
                    </div>
                  </div>
                  <span className="rounded-full bg-inset px-2.5 py-1 text-[10px] font-semibold text-chart-sage">
                    LIVE
                  </span>
                </div>
                <div className="mt-3 grid grid-cols-3 gap-2 border-t border-inset pt-3 text-center">
                  <div>
                    <p className="text-[10px] uppercase text-ink-2">K/D</p>
                    <p className="font-mono text-sm font-semibold text-ink">
                      1.60
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase text-ink-2">Win Rate</p>
                    <p className="font-mono text-sm font-semibold text-ink">
                      64.8%
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase text-ink-2">HS %</p>
                    <p className="font-mono text-sm font-semibold text-ink">
                      45.7%
                    </p>
                  </div>
                </div>
              </div>
            )}

            {overlayTab === 'alerts' && (
              <div className="space-y-3 text-center">
                <div
                  key={alertKey}
                  className="pebble-card rounded-2xl bg-surface/95 p-4 backdrop-blur-md"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <ShieldCheck className="size-5 text-chart-sage" />
                      <div className="text-left">
                        <p className="text-xs font-semibold uppercase tracking-wider text-chart-sage">
                          Rank-Up Alert
                        </p>
                        <p className="text-sm font-bold text-ink">
                          +24 MMR · New Peak · 4-Win Streak
                        </p>
                      </div>
                    </div>
                    <span className="rounded-full bg-accent-btn px-2.5 py-0.5 text-[10px] font-semibold text-accent-btn-fg">
                      ELITE OPS
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setAlertKey((k) => k + 1)}
                  className="inline-flex items-center gap-1.5 rounded-full bg-surface px-3 py-1 text-[11px] font-medium text-ink hover:bg-inset cursor-pointer"
                >
                  <RefreshCw className="size-3" />
                  Replay Alert
                </button>
              </div>
            )}

            {overlayTab === 'queue' && (
              <div className="pebble-card rounded-2xl bg-surface/90 p-4 backdrop-blur-md space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-ink">
                    Viewer Queue · 2/4 Picked
                  </span>
                  <span className="font-mono text-[11px] text-accent-text">
                    !join to enter
                  </span>
                </div>
                <div className="space-y-1.5 text-xs">
                  {[
                    { pos: '#1', name: 'yojo', picked: true },
                    { pos: '#2', name: 'TPP', picked: true },
                    { pos: '#3', name: 'kat2uraYtLive', picked: false },
                  ].map((row) => (
                    <div
                      key={row.pos}
                      className="flex items-center justify-between rounded-row bg-inset/80 px-3 py-1.5"
                    >
                      <span className="font-medium text-ink">
                        {row.pos} {row.name}
                      </span>
                      <span
                        className={`text-[10px] font-semibold ${
                          row.picked ? 'text-chart-sage' : 'text-ink-2'
                        }`}
                      >
                        {row.picked ? 'PICKED' : 'WAITING'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {overlayTab === 'hype' && (
              <div className="space-y-3 text-center">
                <div className="pebble-card rounded-2xl bg-surface/90 p-4 backdrop-blur-md space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-ink">
                      <Flame className="size-4 text-accent-text" />
                      {hypePct}% → Deagle Only Next Round
                    </span>
                    <span className="font-mono font-bold text-accent-text">
                      {hypePct}%
                    </span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-inset">
                    <div
                      className="h-full rounded-full bg-accent transition-all duration-300"
                      style={{ width: `${hypePct}%` }}
                    />
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setHypePct((p) => (p >= 100 ? 45 : Math.min(100, p + 15)))
                  }
                  className="inline-flex items-center gap-1.5 rounded-full bg-surface px-3 py-1 text-[11px] font-medium text-ink hover:bg-inset cursor-pointer"
                >
                  +15% Hype
                </button>
              </div>
            )}

          </div>
        </div>
      </PebbleCard>

      {/* Other 3 Interactive Cards */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* Card 2: Encrypted Viewer Queue Preview */}
        <PebbleCard className="flex flex-col justify-between space-y-3 p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2 text-[15px] font-semibold text-ink">
              <Lock className="size-4 text-accent-text" />
              Sniper-Proof Viewer Queues
            </span>
            <button
              type="button"
              onClick={() => setViewerPickedView((v) => !v)}
              className="rounded-full bg-inset px-3 py-1 text-[11px] font-medium text-ink transition-colors hover:bg-bg cursor-pointer"
            >
              Toggle Viewer View
            </button>
          </div>

          <div className="space-y-1.5 rounded-[14px] bg-bg p-3.5 text-xs">
            {[
              { pos: '#1', name: 'yojo', status: 'Picked', picked: true },
              { pos: '#2', name: 'TPP', status: 'Picked', picked: true },
              { pos: '#3', name: 'kat2uraYtLive', status: 'Waiting', picked: false },
            ].map((row) => (
              <div
                key={row.pos}
                className="flex items-center justify-between rounded-row bg-surface px-3 py-1.5"
              >
                <span className="font-medium text-ink">
                  {row.pos} {row.name} ·{' '}
                  <span className={row.picked ? 'text-chart-sage' : 'text-ink-2'}>
                    {row.status}
                  </span>
                </span>
                <span className="font-mono text-[11px] text-ink-2">
                  {row.picked && viewerPickedView
                    ? 'Room: COPS-7492'
                    : 'Locked until picked'}
                </span>
              </div>
            ))}
          </div>
        </PebbleCard>

        {/* Card 3: Live Chat Bot Simulator */}
        <PebbleCard className="flex flex-col justify-between space-y-3 p-5">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2 text-[15px] font-semibold text-ink">
                <Bot className="size-4 text-accent-text" />
                Nightbot &amp; Streamlabs Commands
              </span>
              <StatusPill variant="win">DEMO</StatusPill>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(['!rank', '!kd', '!join'] as const).map((cmd) => (
                <button
                  key={cmd}
                  type="button"
                  onClick={() => setBotCmd(cmd)}
                  className={`rounded-full px-3 py-1 font-mono text-[11px] font-medium transition-colors cursor-pointer ${
                    botCmd === cmd
                      ? 'bg-accent-btn text-accent-btn-fg'
                      : 'bg-inset text-ink-2 hover:text-ink'
                  }`}
                >
                  {cmd}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5 rounded-[14px] bg-bg p-3.5 font-mono text-xs">
            <p className="text-ink-2">
              <span className="font-semibold text-ink">Viewer:</span> {botCmd}
            </p>
            <p className="text-ink">
              <span className="font-semibold text-accent-text">CopsHub Bot:</span>{' '}
              {BOT_DEMO_RESPONSES[botCmd]}
            </p>
          </div>
        </PebbleCard>

        {/* Card 4: Auto YouTube VOD Chapters */}
        <PebbleCard className="flex flex-col justify-between space-y-3 p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2 text-[15px] font-semibold text-ink">
              <Film className="size-4 text-accent-text" />
              ClipSync &amp; Auto Chapters
            </span>
            <StatusPill variant="win">YOUTUBE</StatusPill>
          </div>

          <div className="space-y-1.5 rounded-[14px] bg-bg p-3.5 font-mono text-xs text-ink">
            <p>
              <span className="text-accent-text">00:12:40</span>{' '}
              <span className="text-ink-2">Legacy — Win 13-9 (24/11 · MVP)</span>
            </p>
            <p>
              <span className="text-accent-text">00:44:15</span>{' '}
              <span className="text-ink-2">Grounded — Win 13-7 (19/12)</span>
            </p>
            <p>
              <span className="text-accent-text">01:14:22</span>{' '}
              <span className="text-ink-2">Raid — Win 13-11 (27/14 · 1v3 Clutch)</span>
            </p>
          </div>
        </PebbleCard>
      </div>

      {/* Bottom 3-Step Setup Strip */}
      <PebbleCard className="flex flex-col justify-between gap-4 p-5 md:flex-row md:items-center">
        <div className="grid flex-1 grid-cols-1 gap-3 sm:grid-cols-3">
          {[
            { step: '01', label: 'Sign in with Google' },
            { step: '02', label: 'Verify IGN in 10s' },
            { step: '03', label: 'Paste OBS URL & Go Live' },
          ].map((item) => (
            <div key={item.step} className="flex items-center gap-2.5">
              <span className="rounded-full bg-inset px-2.5 py-1 font-mono text-[11px] font-semibold text-accent-text">
                {item.step}
              </span>
              <span className="text-xs font-medium text-ink">{item.label}</span>
            </div>
          ))}
        </div>

        <Link
          to={studioHref}
          className="inline-flex shrink-0 items-center justify-center rounded-full bg-accent-btn px-5 py-2.5 text-xs font-semibold text-accent-btn-fg transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-accent"
        >
          {firebaseUser ? 'Launch Streamer Studio →' : 'Sign in to Launch Studio →'}
        </Link>
      </PebbleCard>
    </div>
  );
}
