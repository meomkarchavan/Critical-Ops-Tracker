import {
  Film,
  Layers,
  MessageSquare,
  Radio,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../../lib/AuthContext';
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
} from '../../lib/hubApi';
import { t, type UiLang } from '../../lib/i18n';

export interface StudioOutletContext {
  selectedPlayerId: number | '';
  setSelectedPlayerId: (id: number | '') => void;
  streamerProfile: MyStreamerProfileResponse['profile'];
  setStreamerProfile: (p: MyStreamerProfileResponse['profile']) => void;
  queueState: ViewerQueueStateResponse | null;
  setQueueState: (q: ViewerQueueStateResponse | null) => void;
  overlayData: StreamOverlayPayload | null;
  vodSessions: VodSessionItem[];
  predsFeed: PredictionsFeedResponse | null;
  reloadStreamerQueue: () => Promise<void>;
  reloadOverlay: (id: number) => Promise<void>;
  reloadVods: (id: number) => Promise<void>;
  reloadPredictions: () => Promise<void>;
  onNotify: (msg: string) => void;
}

interface StudioLayoutProps {
  lang: UiLang;
  onNotify: (msg: string) => void;
}

const STUDIO_TABS = [
  { to: '/studio/profile', label: 'Streamer Profile', icon: Radio },
  { to: '/studio/queue', label: 'Viewer Queue', icon: Users },
  { to: '/studio/overlays', label: 'OBS Overlays', icon: Layers },
  { to: '/studio/vods', label: 'VODs & ClipSync', icon: Film },
  { to: '/studio/engagement', label: 'Engagement & Shop', icon: MessageSquare },
];

export function StudioLayout({ lang, onNotify }: StudioLayoutProps) {
  const { firebaseUser, myPlayers, signInWithGoogle, getIdToken } = useAuth();
  const verifiedPlayers = myPlayers.filter((p) => p.isVerified);

  const [selectedPlayerId, setSelectedPlayerId] = useState<number | ''>('');
  const [streamerProfile, setStreamerProfile] =
    useState<MyStreamerProfileResponse['profile']>(null);
  const [queueState, setQueueState] = useState<ViewerQueueStateResponse | null>(null);
  const [overlayData, setOverlayData] = useState<StreamOverlayPayload | null>(null);
  const [vodSessions, setVodSessions] = useState<VodSessionItem[]>([]);
  const [predsFeed, setPredsFeed] = useState<PredictionsFeedResponse | null>(null);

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
      const res = await fetchMyStreamerProfile(token);
      setStreamerProfile(res.profile);
      if (res.profile) {
        const q = await fetchStreamerQueue(res.profile.id, token);
        setQueueState(q);
      } else {
        setQueueState(null);
      }
    } catch {
      // ignore
    }
  }, [getIdToken]);

  const reloadPredictions = useCallback(async () => {
    try {
      const feed = await fetchPredictionsFeed();
      setPredsFeed(feed);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    if (firebaseUser) {
      reloadStreamerQueue();
      reloadPredictions();
    }
  }, [firebaseUser, reloadStreamerQueue, reloadPredictions]);

  useEffect(() => {
    if (selectedPlayerId) {
      reloadOverlay(Number(selectedPlayerId));
      reloadVods(Number(selectedPlayerId));
    }
  }, [selectedPlayerId, reloadOverlay, reloadVods]);

  if (!firebaseUser) {
    return (
      <div className="mx-auto max-w-xl py-16 text-center space-y-4">
        <Radio className="mx-auto h-10 w-10 text-amber-400" />
        <h1 className="font-display text-3xl font-bold text-white">
          Sign In to Access Streamer Studio
        </h1>
        <p className="text-xs text-slate-400">
          Manage your /live Showcase profile, OBS stats &amp; viewer queue overlays, VOD ClipSync
          exports, and stream predictions.
        </p>
        <button
          type="button"
          onClick={signInWithGoogle}
          className="rounded-md bg-amber-500 px-5 py-2.5 text-xs font-semibold text-[#0A0D12] hover:bg-amber-400 cursor-pointer"
        >
          Sign In with Google
        </button>
      </div>
    );
  }

  const contextValue: StudioOutletContext = {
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
    <div className="space-y-6 pb-16">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-4xl font-bold tracking-tight text-white">
            {t(lang, 'streamer_title')}
          </h1>
          <p className="mt-1 text-xs text-slate-400">{t(lang, 'streamer_subtitle')}</p>
        </div>

        {verifiedPlayers.length === 0 ? (
          <Link
            to="/account"
            className="inline-flex items-center gap-1.5 rounded-md bg-amber-500 px-3.5 py-2 text-xs font-semibold text-[#0A0D12] hover:bg-amber-400 self-start whitespace-nowrap"
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            Verify IGN First
          </Link>
        ) : (
          <div className="flex items-center gap-2">
            <label htmlFor="studio-player-select" className="text-xs text-slate-400 whitespace-nowrap">
              Active IGN
            </label>
            <select
              id="studio-player-select"
              value={selectedPlayerId}
              onChange={(e) => setSelectedPlayerId(Number(e.target.value))}
              className="h-9 rounded-md border border-white/10 bg-[#121720] px-3 text-xs text-white focus:border-amber-500 focus:outline-none"
            >
              {myPlayers.map((p) => (
                <option key={p.copsUserId} value={p.copsUserId}>
                  {p.username} {p.isVerified ? '✓' : '(Unverified)'}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Horizontal Scrollable Mobile/Tablet Tabs + Desktop Left Vertical Sidebar */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <aside className="lg:col-span-3">
          <nav
            aria-label="Streamer Studio navigation"
            className="flex gap-1.5 overflow-x-auto rounded-xl border border-white/[0.08] bg-[#121720] p-2 lg:flex-col"
          >
            {STUDIO_TABS.map(({ to, label, icon: Icon }) => (
              <NavLink
                key={to}
                to={to}
                state={{ keepScroll: true }}
                className={({ isActive }) =>
                  `flex items-center gap-2.5 rounded-lg px-3.5 py-2.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'bg-amber-500/15 text-amber-400'
                      : 'text-slate-400 hover:bg-white/[0.04] hover:text-white'
                  }`
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{label}</span>
              </NavLink>
            ))}
          </nav>
        </aside>

        <div className="lg:col-span-9 min-w-0">
          <Outlet context={contextValue} />
        </div>
      </div>
    </div>
  );
}
