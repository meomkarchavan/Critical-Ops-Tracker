import {
  ArrowLeft,
  Bot,
  Film,
  Layers,
  LayoutDashboard,
  MessageSquare,
  Moon,
  Radio,
  Sun,
  User,
  Users,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useState,
  type ReactNode,
} from 'react';
import { Link, NavLink, Navigate, Outlet, useLocation } from 'react-router-dom';
import { ComingSoonView } from '@/src/components/ui/ComingSoonView';
import { useTheme } from '@/src/hooks/useTheme';
import { useAuth } from '@/src/lib/AuthContext';
import { cn } from '@/src/lib/cn';
import {
  fetchMyStreamerProfile,
  fetchPredictionsFeed,
  fetchStreamerQueue,
  fetchStreamOverlay,
  fetchVodSessions,
  type MyStreamerProfileResponse,
  type PredictionsFeedResponse,
  type StreamOverlayPayload,
  type ViewerQueueStateResponse,
  type VodSessionItem,
} from '@/src/lib/hubApi';
import type { UiLang } from '@/src/lib/i18n';
import type { StudioOutletContext } from './studio/StudioLayout';

export type { StudioOutletContext };

export interface StudioShellProps {
  lang: UiLang;
  onNotify: (msg: string) => void;
  banners?: ReactNode;
}

const STUDIO_NAV_ITEMS = [
  { to: '/studio/dashboard', label: 'Overview', icon: LayoutDashboard },
  { to: '/studio/overlays', label: 'Overlays', icon: Layers },
  { to: '/studio/queue', label: 'Queue', icon: Users },
  { to: '/studio/engagement', label: 'Engage', icon: MessageSquare },
  { to: '/studio/bot', label: 'Chat Bot', icon: Bot },
  { to: '/studio/vods', label: 'VODs', icon: Film },
  { to: '/studio/profile', label: 'Profile', icon: Radio },
] as const;

export function StudioShell({ onNotify, banners }: StudioShellProps) {
  if (import.meta.env.VITE_ENABLE_STUDIO !== 'true') {
    return (
      <div className="mx-auto max-w-[1600px] px-4 py-6">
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
      </div>
    );
  }
  const { pathname } = useLocation();
  const { theme, setTheme, lightThemeEnabled } = useTheme();
  const { firebaseUser, authLoading, myPlayers, getIdToken } = useAuth();
  const verifiedPlayers = myPlayers.filter((p) => p.isVerified);

  const [selectedPlayerId, setSelectedPlayerId] = useState<number | ''>('');
  const [streamerProfile, setStreamerProfile] =
    useState<MyStreamerProfileResponse['profile']>(null);
  const [queueState, setQueueState] = useState<ViewerQueueStateResponse | null>(null);
  const [overlayData, setOverlayData] = useState<StreamOverlayPayload | null>(null);
  const [vodSessions, setVodSessions] = useState<VodSessionItem[]>([]);
  const [predsFeed, setPredsFeed] = useState<PredictionsFeedResponse | null>(null);

  useLayoutEffect(() => {
    document.documentElement.dataset.shell = 'studio';
    return () => {
      delete document.documentElement.dataset.shell;
    };
  }, []);

  useEffect(() => {
    if (verifiedPlayers.length > 0 && selectedPlayerId === '') {
      setSelectedPlayerId(verifiedPlayers[0].copsUserId);
    } else if (myPlayers.length > 0 && selectedPlayerId === '') {
      setSelectedPlayerId(myPlayers[0].copsUserId);
    }
  }, [verifiedPlayers, myPlayers, selectedPlayerId]);

  const reloadOverlay = useCallback(async (id: number) => {
    try {
      const res = await fetchStreamOverlay(id);
      setOverlayData(res);
    } catch {
      setOverlayData(null);
    }
  }, []);

  const reloadVods = useCallback(async (id: number) => {
    try {
      const res = await fetchVodSessions(id);
      setVodSessions(res.sessions);
    } catch {
      setVodSessions([]);
    }
  }, []);

  const reloadStreamerQueue = useCallback(async () => {
    const token = await getIdToken();
    if (!token) {
      setStreamerProfile(null);
      setQueueState(null);
      return;
    }
    try {
      const sp = await fetchMyStreamerProfile(token);
      setStreamerProfile(sp.profile);
      if (sp.profile?.id) {
        const qs = await fetchStreamerQueue(sp.profile.id).catch(() => null);
        setQueueState(qs);
      }
    } catch {
      // ignore
    }
  }, [getIdToken]);

  const reloadPredictions = useCallback(async () => {
    try {
      const res = await fetchPredictionsFeed();
      setPredsFeed(res);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    if (!firebaseUser) return;
    void reloadStreamerQueue();
    void reloadPredictions();
  }, [firebaseUser, reloadStreamerQueue, reloadPredictions]);

  useEffect(() => {
    if (typeof selectedPlayerId === 'number') {
      void reloadOverlay(selectedPlayerId);
      void reloadVods(selectedPlayerId);
    }
  }, [selectedPlayerId, reloadOverlay, reloadVods]);

  // Guest Guard: redirect logged-out users to /account with ?next= return path
  if (!authLoading && !firebaseUser) {
    return (
      <Navigate
        to={`/account?next=${encodeURIComponent(pathname)}`}
        replace
      />
    );
  }

  const isApproved = Boolean(streamerProfile?.isApproved);

  const outletContext: StudioOutletContext = {
    selectedPlayerId,
    setSelectedPlayerId,
    streamerProfile,
    setStreamerProfile,
    queueState,
    setQueueState,
    overlayData,
    vodSessions,
    predsFeed,
    reloadStreamerQueue,
    reloadOverlay,
    reloadVods,
    reloadPredictions,
    onNotify,
  };

  return (
    <div className="relative min-h-screen bg-bg text-ink">
      {/* Studio Top Header */}
      <header className="flex flex-wrap items-center justify-between gap-4 px-4 py-3 md:grid md:grid-cols-[1fr_auto_1fr] md:items-center lg:px-6">
        {/* Left: Brand + STUDIO badge */}
        <Link
          to="/studio/dashboard"
          aria-label="CopsHub Studio Overview"
          className="flex shrink-0 items-center gap-2.5 justify-self-start rounded-row px-1 py-0.5 focus-visible:outline-2 focus-visible:outline-accent"
        >
          <span className="pebble-card grid size-9 place-items-center rounded-row bg-surface text-accent">
            <img src="/favicon.svg?v=2" alt="" className="size-7 rounded-lg" />
          </span>
          <span className="text-[15px] font-semibold tracking-tight text-ink">
            CopsHub
          </span>
          <span className="rounded-full bg-inset px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-accent-text">
            STUDIO
          </span>
        </Link>

        {/* Centre: Active IGN selector + Approval status pill */}
        <div className="order-3 flex w-full flex-wrap items-center justify-center gap-2 md:order-2 md:w-auto md:justify-self-center">
          {myPlayers.length > 0 ? (
            <select
              aria-label="Active IGN"
              value={selectedPlayerId}
              onChange={(e) => {
                const val = e.target.value;
                setSelectedPlayerId(val ? Number(val) : '');
              }}
              className="pebble-card rounded-full bg-surface px-3 py-1.5 text-xs font-medium text-ink focus-visible:outline-2 focus-visible:outline-accent"
            >
              {myPlayers.map((p) => (
                <option key={p.copsUserId} value={p.copsUserId}>
                  {`OPS-${p.copsUserId}`}
                  {p.isVerified ? ' ✓' : ''}
                </option>
              ))}
            </select>
          ) : (
            <Link
              to="/account"
              className="pebble-card rounded-full bg-surface px-3 py-1.5 text-xs font-medium text-ink-2 hover:text-ink"
            >
              Claim IGN →
            </Link>
          )}

          <span
            className={cn(
              'rounded-full px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider',
              isApproved
                ? 'bg-inset text-chart-sage'
                : 'bg-inset text-ink-2'
            )}
          >
            {isApproved ? 'APPROVED FOR /LIVE' : 'Pending Review'}
          </span>
        </div>

        {/* Right: Back to Tracker + Theme Toggle + Avatar */}
        <div className="order-2 flex shrink-0 items-center gap-2 md:order-3 md:justify-self-end">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 rounded-full bg-inset px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-surface focus-visible:outline-2 focus-visible:outline-accent"
          >
            <ArrowLeft className="size-3.5" strokeWidth={1.75} />
            <span>Back to Tracker</span>
          </Link>

          {lightThemeEnabled ? (
            <div
              role="group"
              aria-label="Color theme"
              className="pebble-card flex items-center rounded-full bg-surface p-0.5"
            >
              <button
                type="button"
                aria-label="Dark theme"
                aria-pressed={theme === 'dark'}
                onClick={() => setTheme('dark')}
                className={cn(
                  'grid size-7 place-items-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-accent',
                  theme === 'dark'
                    ? 'bg-inset text-ink'
                    : 'text-ink-2 hover:text-ink'
                )}
              >
                <Moon className="size-3.5" strokeWidth={1.75} />
              </button>
              <button
                type="button"
                aria-label="Light theme"
                aria-pressed={theme === 'light'}
                onClick={() => setTheme('light')}
                className={cn(
                  'grid size-7 place-items-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-accent',
                  theme === 'light'
                    ? 'bg-inset text-ink'
                    : 'text-ink-2 hover:text-ink'
                )}
              >
                <Sun className="size-3.5" strokeWidth={1.75} />
              </button>
            </div>
          ) : null}

          <Link
            to="/account"
            aria-label="Account"
            className="pebble-card grid size-9 place-items-center overflow-hidden rounded-full bg-surface text-ink-2 transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
          >
            {firebaseUser?.photoURL ? (
              <img
                src={firebaseUser.photoURL}
                alt=""
                className="size-9 rounded-full object-cover"
              />
            ) : (
              <User className="size-4" strokeWidth={1.75} />
            )}
          </Link>
        </div>
      </header>

      {/* Main Studio Body: Dedicated Left Rail + Workspace */}
      <div className="mx-auto flex w-full max-w-[1440px] gap-5 px-4 pb-24 pt-2 md:pb-10 lg:px-6">
        {/* Desktop 68px Left Rail */}
        <nav
          aria-label="Studio Navigation"
          className="hidden md:flex md:w-[68px] md:shrink-0 md:flex-col md:items-center md:gap-2.5 md:py-1"
        >
          {STUDIO_NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.to || pathname.startsWith(`${item.to}/`);
            return (
              <div
                key={item.to}
                className="group/rail relative flex flex-col items-center gap-1"
              >
                <NavLink
                  to={item.to}
                  aria-label={item.label}
                  className={cn(
                    'relative grid size-10 place-items-center rounded-row transition-colors focus-visible:outline-2 focus-visible:outline-accent',
                    active
                      ? 'bg-accent text-white accent-glow'
                      : 'pebble-card bg-surface text-ink-2 hover:bg-inset hover:text-ink'
                  )}
                >
                  <Icon className="size-[18px]" strokeWidth={1.75} />
                </NavLink>
                <span
                  className={cn(
                    'text-[10px] leading-none',
                    active ? 'font-medium text-ink' : 'text-ink-2'
                  )}
                >
                  {item.label}
                </span>
              </div>
            );
          })}
        </nav>

        {/* Main Studio Workspace */}
        <main className="min-w-0 flex-1 space-y-5">
          {banners}
          <Outlet context={outletContext} />
        </main>
      </div>

      {/* Mobile Bottom Bar (<768px) */}
      <nav
        aria-label="Studio Mobile Navigation"
        className="fixed inset-x-0 bottom-0 z-40 flex items-center justify-around border-t border-inset bg-surface/95 px-2 py-2 backdrop-blur-md md:hidden"
      >
        {STUDIO_NAV_ITEMS.slice(0, 5).map((item) => {
          const Icon = item.icon;
          const active = pathname === item.to || pathname.startsWith(`${item.to}/`);
          return (
            <NavLink
              key={item.to}
              to={item.to}
              className={cn(
                'flex flex-col items-center gap-0.5 rounded-row px-2 py-1 text-[10px]',
                active ? 'font-semibold text-accent-text' : 'text-ink-2'
              )}
            >
              <Icon className="size-4" strokeWidth={1.75} />
              <span>{item.label}</span>
            </NavLink>
          );
        })}
      </nav>
    </div>
  );
}
