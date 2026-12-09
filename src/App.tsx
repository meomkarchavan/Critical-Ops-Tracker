import { ShieldAlert } from 'lucide-react';
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import {
  BrowserRouter,
  Link,
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from 'react-router-dom';
import { AccountProfileView } from './components/AccountProfileView';
import { ApiBanner } from './components/ApiBanner';
import { AppShell as FleetAppShell } from './components/AppShell';
import { ChallengesArenaView } from './components/ChallengesArenaView';
import { ClanDetailView } from './components/ClanDetailView';
import { CommunityHubView } from './components/CommunityHubView';
import { CommunityLayout } from './components/CommunityLayout';
import { CompareView } from './components/CompareView';
import { PrivacyView, TermsView } from './components/LegalViews';
import { LeaderboardsLayout } from './components/LeaderboardsLayout';
import { LeaderboardsView } from './components/LeaderboardsView';
import { LiveShowcaseView } from './components/LiveShowcaseView';
import { MatchDetailView } from './components/MatchDetailView';
import { MetaView } from './components/MetaView';
import { NotFoundView } from './components/NotFoundView';
import { OverviewView } from './components/OverviewView';
import { PWAInstallBanner } from './components/PWAInstallBanner';
import { PredictionsArenaView } from './components/PredictionsArenaView';
import { RegionalLeaderboardView } from './components/RegionalLeaderboardView';
import { RouteErrorBoundary } from './components/RouteErrorBoundary';
import { SeasonRecapView } from './components/SeasonRecapView';
import { ServerStatusView } from './components/ServerStatusView';
import { ShopArenaView } from './components/ShopArenaView';
import { SquadView } from './components/SquadView';
import { StandingCheckerView } from './components/StandingCheckerView';
import { PageSkeleton } from './components/ui/SkeletonBlock';
import { PlayerProfileLayout } from './components/profile/PlayerProfileLayout';
import { ProfileArsenalTab } from './components/profile/ProfileArsenalTab';
import { ProfileGoalsTab } from './components/profile/ProfileGoalsTab';
import { ProfileMatchesTab } from './components/profile/ProfileMatchesTab';
import { ProfileOverviewTab } from './components/profile/ProfileOverviewTab';
import { initAnalytics, trackEvent, trackPageView } from './lib/analytics';
import { AuthProvider, useAuth } from './lib/AuthContext';
import {
  checkApiHealth,
  fetchLeaderboard,
  fetchServerStatus,
  getHumanErrorMessage,
  lookupSinglePlayer,
  subscribeRateLimit,
} from './lib/copsApi';
import { fetchLiveDirectory, type LiveStreamerItem } from './lib/hubApi';
import {
  I18nContext,
  applyDocumentLocale,
  normalizeUiLang,
  t as translateKey,
  type UiLang,
} from './lib/i18n';
import type {
  LeaderboardEntry,
  Profile,
  RateLimitInfo,
  RecentPlayer,
  ServerStatusMap,
} from './lib/types';

// Lazy-loaded heavy routes (Studio, Admin, Tournaments, Developers, Embeds, 8 Overlays)
const AdminOpsView = lazy(() =>
  import('./components/AdminOpsView').then((m) => ({ default: m.AdminOpsView }))
);
const DevelopersView = lazy(() =>
  import('./components/DevelopersView').then((m) => ({ default: m.DevelopersView }))
);
const TournamentsView = lazy(() =>
  import('./components/TournamentsView').then((m) => ({ default: m.TournamentsView }))
);
const TournamentDetailView = lazy(() =>
  import('./components/TournamentDetailView').then((m) => ({
    default: m.TournamentDetailView,
  }))
);
const StudioLayout = lazy(() =>
  import('./components/studio/StudioLayout').then((m) => ({ default: m.StudioLayout }))
);
const StudioProfileTab = lazy(() =>
  import('./components/studio/StudioProfileTab').then((m) => ({
    default: m.StudioProfileTab,
  }))
);
const StudioQueueTab = lazy(() =>
  import('./components/studio/StudioQueueTab').then((m) => ({ default: m.StudioQueueTab }))
);
const StudioOverlaysTab = lazy(() =>
  import('./components/studio/StudioOverlaysTab').then((m) => ({
    default: m.StudioOverlaysTab,
  }))
);
const StudioVodsTab = lazy(() =>
  import('./components/studio/StudioVodsTab').then((m) => ({ default: m.StudioVodsTab }))
);
const StudioEngagementTab = lazy(() =>
  import('./components/studio/StudioEngagementTab').then((m) => ({
    default: m.StudioEngagementTab,
  }))
);

const EmbedPlayerView = lazy(() =>
  import('./components/EmbedViews').then((m) => ({ default: m.EmbedPlayerView }))
);
const EmbedClanView = lazy(() =>
  import('./components/EmbedViews').then((m) => ({ default: m.EmbedClanView }))
);
const EmbedLeaderboardView = lazy(() =>
  import('./components/EmbedViews').then((m) => ({ default: m.EmbedLeaderboardView }))
);

const ObsOverlayView = lazy(() =>
  import('./components/ObsOverlayView').then((m) => ({ default: m.ObsOverlayView }))
);
const QueueOverlayView = lazy(() =>
  import('./components/QueueOverlayView').then((m) => ({ default: m.QueueOverlayView }))
);
const AlertsOverlayView = lazy(() =>
  import('./components/AlertsOverlayView').then((m) => ({ default: m.AlertsOverlayView }))
);
const MarathonOverlayView = lazy(() =>
  import('./components/overlays/MarathonOverlayView').then((m) => ({
    default: m.MarathonOverlayView,
  }))
);
const DuelOverlayView = lazy(() =>
  import('./components/overlays/DuelOverlayView').then((m) => ({
    default: m.DuelOverlayView,
  }))
);
const RouletteOverlayView = lazy(() =>
  import('./components/overlays/RouletteOverlayView').then((m) => ({
    default: m.RouletteOverlayView,
  }))
);
const GauntletOverlayView = lazy(() =>
  import('./components/overlays/GauntletOverlayView').then((m) => ({
    default: m.GauntletOverlayView,
  }))
);
const HypeOverlayView = lazy(() =>
  import('./components/overlays/HypeOverlayView').then((m) => ({
    default: m.HypeOverlayView,
  }))
);

const STORAGE_RECENT_PLAYERS = 'cops_tracker_recent_players_v1';
const STORAGE_UI_LANG = 'cops_tracker_lang_v1';

function loadStoredJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

/** Isolated OBS Player Stats Overlay (zero shell chrome or AuthProvider) */
function ObsOverlayRoute() {
  const { copsUserId } = useParams<{ copsUserId: string }>();
  const [searchParams] = useSearchParams();
  const id = Number(copsUserId);
  if (!Number.isSafeInteger(id) || id <= 0) {
    return <div className="p-4 font-mono text-xs text-red-400">Invalid player overlay ID.</div>;
  }
  return <ObsOverlayView copsUserId={id} transparent={searchParams.get('transparent') === '1'} />;
}

/** Isolated OBS Viewer Queue Overlay (zero shell chrome or AuthProvider) */
function QueueOverlayRoute() {
  const { streamerId } = useParams<{ streamerId: string }>();
  const [searchParams] = useSearchParams();
  const id = Number(streamerId);
  if (!Number.isSafeInteger(id) || id <= 0) {
    return <div className="p-4 font-mono text-xs text-red-400">Invalid queue overlay ID.</div>;
  }
  return <QueueOverlayView streamerId={id} overlayToken={searchParams.get('token') ?? ''} />;
}

/** Isolated OBS Alert Widget Overlay (zero shell chrome or AuthProvider) */
function AlertsOverlayRoute() {
  const { streamerId } = useParams<{ streamerId: string }>();
  const [searchParams] = useSearchParams();
  const id = Number(streamerId);
  if (!Number.isSafeInteger(id) || id <= 0) {
    return <div className="p-4 font-mono text-xs text-red-400">Invalid alert overlay ID.</div>;
  }
  return <AlertsOverlayView streamerId={id} token={searchParams.get('token') ?? ''} />;
}

function MarathonOverlayRoute() {
  const { slug } = useParams<{ slug: string }>();
  if (!slug) {
    return <div className="p-4 font-mono text-xs text-red-400">Invalid marathon slug.</div>;
  }
  return <MarathonOverlayView slug={slug} />;
}

function DuelOverlayRoute() {
  const { slug } = useParams<{ slug: string }>();
  if (!slug) {
    return <div className="p-4 font-mono text-xs text-red-400">Invalid duel slug.</div>;
  }
  return <DuelOverlayView slug={slug} />;
}

function RouletteOverlayRoute() {
  const { streamerId } = useParams<{ streamerId: string }>();
  const [searchParams] = useSearchParams();
  const id = Number(streamerId);
  if (!Number.isSafeInteger(id) || id <= 0) {
    return <div className="p-4 font-mono text-xs text-red-400">Invalid roulette overlay ID.</div>;
  }
  return <RouletteOverlayView streamerId={id} token={searchParams.get('token') ?? ''} />;
}

function GauntletOverlayRoute() {
  const { slug } = useParams<{ slug: string }>();
  if (!slug) {
    return <div className="p-4 font-mono text-xs text-red-400">Invalid gauntlet slug.</div>;
  }
  return <GauntletOverlayView slug={slug} />;
}

function HypeOverlayRoute() {
  const { streamerId } = useParams<{ streamerId: string }>();
  const [searchParams] = useSearchParams();
  const id = Number(streamerId);
  if (!Number.isSafeInteger(id) || id <= 0) {
    return <div className="p-4 font-mono text-xs text-red-400">Invalid hype overlay ID.</div>;
  }
  return <HypeOverlayView streamerId={id} token={searchParams.get('token') ?? ''} />;
}

function AdminGuard({ onNotify }: { onNotify: (msg: string) => void }) {
  const { account, authLoading, firebaseUser, signInWithGoogle } = useAuth();

  if (authLoading) {
    return (
      <div className="h-48 animate-pulse rounded-xl border border-white/[0.08] bg-[#121720]" />
    );
  }

  if (!firebaseUser) {
    return (
      <div className="mx-auto max-w-md rounded-xl border border-white/[0.08] bg-[#121720] p-8 text-center space-y-4">
        <ShieldAlert className="mx-auto h-9 w-9 text-amber-400" />
        <h1 className="font-display text-2xl font-bold text-white">Admin Sign-In Required</h1>
        <p className="text-xs text-slate-400">
          Sign in with an authorized administrator account to access Ops Admin telemetry.
        </p>
        <button
          type="button"
          onClick={signInWithGoogle}
          className="rounded-md bg-amber-500 px-4 py-2 text-xs font-semibold text-[#0A0D12] hover:bg-amber-400 cursor-pointer"
        >
          Sign In with Google
        </button>
      </div>
    );
  }

  if (!account?.isAdmin) {
    return (
      <div className="mx-auto max-w-md rounded-xl border border-red-500/25 bg-[#121720] p-8 text-center space-y-3">
        <ShieldAlert className="mx-auto h-9 w-9 text-red-400" />
        <h1 className="font-display text-2xl font-bold text-white">Restricted Console</h1>
        <p className="text-xs text-slate-400">
          Your account does not have administrator permissions for the Ops Admin console.
        </p>
        <Link
          to="/"
          className="inline-flex rounded-md border border-white/15 bg-[#0A0D12] px-4 py-2 text-xs font-semibold text-white hover:border-amber-500/40"
        >
          Return Home
        </Link>
      </div>
    );
  }

  return <AdminOpsView onNotify={onNotify} />;
}

function AnalyticsTracker() {
  const location = useLocation();

  useEffect(() => {
    initAnalytics();
  }, []);

  useEffect(() => {
    trackPageView(location.pathname, document.title);
  }, [location.pathname]);

  return null;
}

function AppShell() {
  const { account } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [lang, setLang] = useState<UiLang>(() =>
    normalizeUiLang(loadStoredJson<string>(STORAGE_UI_LANG, 'en'))
  );

  // Global API configuration & quota state
  const [apiConfigured, setApiConfigured] = useState<boolean | null>(null);
  const [rateLimit, setRateLimit] = useState<RateLimitInfo | null>(null);

  // Shared Server Directory, Top Players & Live Streamers
  const [servers, setServers] = useState<ServerStatusMap>({});
  const [serversLoading, setServersLoading] = useState<boolean>(false);
  const [serversLastCheckedAt, setServersLastCheckedAt] = useState<number | null>(null);

  const [topPlayers, setTopPlayers] = useState<LeaderboardEntry[]>([]);
  const [topPlayersLoading, setTopPlayersLoading] = useState<boolean>(false);
  const [topPlayersError, setTopPlayersError] = useState<{
    title: string;
    message: string;
    code: string;
  } | null>(null);

  const [liveStreamers, setLiveStreamers] = useState<LiveStreamerItem[]>([]);

  // Quick-search & recent players state
  const [searching, setSearching] = useState<boolean>(false);
  const [searchError, setSearchError] = useState<{
    title: string;
    message: string;
    code: string;
  } | null>(null);
  const [recentPlayers, setRecentPlayers] = useState<RecentPlayer[]>(() =>
    loadStoredJson<RecentPlayer[]>(STORAGE_RECENT_PLAYERS, [])
  );

  // Transient toast message
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const notify = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 3400);
  }, []);

  // Scroll to top on top-level route transitions
  const prevTopSegmentRef = useRef<string>('');
  useEffect(() => {
    const topSeg = location.pathname.split('/')[1] ?? '';
    if (prevTopSegmentRef.current !== topSeg) {
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
      prevTopSegmentRef.current = topSeg;
    }
    setSearchError(null);
  }, [location.pathname]);

  useEffect(() => {
    return subscribeRateLimit((info) => setRateLimit(info));
  }, []);

  useEffect(() => {
    applyDocumentLocale(lang);
    try {
      localStorage.setItem(STORAGE_UI_LANG, JSON.stringify(lang));
    } catch {
      // Ignore
    }
  }, [lang]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_RECENT_PLAYERS, JSON.stringify(recentPlayers.slice(0, 12)));
    } catch {
      // Ignore storage quota errors
    }
  }, [recentPlayers]);

  const loadServers = useCallback(async () => {
    setServersLoading(true);
    try {
      const data = await fetchServerStatus();
      setServers(data ?? {});
      setServersLastCheckedAt(Date.now());
    } catch {
      // Non-fatal
    } finally {
      setServersLoading(false);
    }
  }, []);

  const loadTopPlayers = useCallback(async () => {
    setTopPlayersLoading(true);
    setTopPlayersError(null);
    try {
      const data = await fetchLeaderboard('mmr', 1);
      setTopPlayers(data.entries ?? []);
    } catch (err) {
      setTopPlayersError(getHumanErrorMessage(err));
    } finally {
      setTopPlayersLoading(false);
    }
  }, []);

  const loadLiveStreamers = useCallback(async () => {
    try {
      const data = await fetchLiveDirectory();
      setLiveStreamers(data.live ?? []);
    } catch {
      // Non-fatal
    }
  }, []);

  const refreshOverview = useCallback(async () => {
    try {
      const health = await checkApiHealth();
      setApiConfigured(health.configured);
      if (health.configured) {
        await Promise.all([loadServers(), loadTopPlayers(), loadLiveStreamers()]);
      }
    } catch {
      setApiConfigured(false);
    }
  }, [loadServers, loadTopPlayers, loadLiveStreamers]);

  useEffect(() => {
    refreshOverview();

    let liveTimer: number | null = null;
    const startPolling = () => {
      if (liveTimer !== null || document.hidden) return;
      liveTimer = window.setInterval(() => {
        if (!document.hidden) {
          void loadLiveStreamers();
        }
      }, 90_000);
    };
    const stopPolling = () => {
      if (liveTimer !== null) {
        window.clearInterval(liveTimer);
        liveTimer = null;
      }
    };
    const handleVisibilityChange = () => {
      if (document.hidden) {
        stopPolling();
      } else {
        void loadLiveStreamers();
        startPolling();
      }
    };

    startPolling();
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      stopPolling();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [refreshOverview, loadLiveStreamers]);

  const recordRecentPlayer = useCallback((profile: Profile) => {
    const entry: RecentPlayer = {
      userId: profile.basic_info.user_id,
      name: profile.basic_info.name,
      clanTag: profile.clan?.basic_info?.tag,
      mmr: profile.stats?.ranked?.mmr,
      rank: profile.stats?.ranked?.rank,
      searchedAt: Date.now(),
    };
    setRecentPlayers((prev) =>
      [entry, ...prev.filter((item) => item.userId !== entry.userId)].slice(0, 12)
    );
  }, []);

  const handleQuickSearch = useCallback(
    async (query: string) => {
      const trimmed = query.trim();
      if (!trimmed) return;
      setSearchError(null);
      if (/^\d+$/.test(trimmed)) {
        trackEvent('player_search', { query_type: 'id' });
        navigate(`/p/${trimmed}`);
        return;
      }
      setSearching(true);
      try {
        const prof = await lookupSinglePlayer(trimmed);
        trackEvent('player_search', { query_type: 'ign' });
        recordRecentPlayer(prof);
        navigate(`/p/${prof.basic_info.user_id}`);
      } catch (err) {
        const human = getHumanErrorMessage(err);
        setSearchError(human);
        notify(human.message);
      } finally {
        setSearching(false);
      }
    },
    [navigate, recordRecentPlayer, notify]
  );

  const handleSelectPlayerId = useCallback(
    (userId: number) => {
      navigate(`/p/${userId}`);
    },
    [navigate]
  );

  const handleCompareQuery = useCallback(
    (query: string) => {
      navigate(`/compare?a=${encodeURIComponent(query)}`);
    },
    [navigate]
  );

  const handleOpenSquad = useCallback(
    (slug: string) => {
      navigate(`/squad/${encodeURIComponent(slug)}`);
    },
    [navigate]
  );

  const i18nValue = {
    lang,
    dir: (lang === 'ar' ? 'rtl' : 'ltr') as 'ltr' | 'rtl',
    setLang,
    t: (key: string, vars?: Record<string, string | number>) => translateKey(lang, key, vars),
  };

  const isApiDegraded =
    apiConfigured === false || (rateLimit !== null && rateLimit.remaining === 0);

  const apiBannerNode = isApiDegraded ? (
    <div className="mb-3">
      <ApiBanner
        title={
          apiConfigured === false
            ? 'Critical Ops API unavailable'
            : 'Rate limit reached'
        }
        message={
          apiConfigured === false
            ? 'Live stats lookups are temporarily degraded. Cached data remains accessible.'
            : 'API quota is temporarily exhausted. Requests will resume shortly.'
        }
        code={apiConfigured === false ? 'api_key_not_configured' : 'rate_limited'}
        variant="warning"
        onRetry={refreshOverview}
      />
    </div>
  ) : null;

  return (
    <I18nContext.Provider value={i18nValue}>
      <AnalyticsTracker />
      <FleetAppShell
        lang={lang}
        onChangeLang={setLang}
        liveStreamers={liveStreamers}
        recentPlayers={recentPlayers}
        servers={servers}
        serversLoading={serversLoading}
        onQuickSearch={handleQuickSearch}
        banners={apiBannerNode}
      >
        <RouteErrorBoundary>
          <Suspense fallback={<PageSkeleton />}>
            <Routes>
          <Route
            path="/"
            element={
              <OverviewView
                apiConfigured={apiConfigured}
                servers={servers}
                serversLoading={serversLoading}
                topPlayers={topPlayers}
                topPlayersLoading={topPlayersLoading}
                topPlayersError={topPlayersError}
                liveStreamers={liveStreamers}
                rateLimit={rateLimit}
                recentPlayers={recentPlayers}
                searchError={searchError}
                searching={searching}
                onSearchPlayer={handleQuickSearch}
                onSelectPlayerId={handleSelectPlayerId}
                onRefreshOverview={refreshOverview}
              />
            }
          />

          {/* Modular 4-Tab Player Profile */}
          <Route
            path="/p/:copsUserId"
            element={
              <PlayerProfileLayout onRecordRecent={recordRecentPlayer} onNotify={notify} />
            }
          >
            <Route index element={<ProfileOverviewTab />} />
            <Route path="matches" element={<ProfileMatchesTab />} />
            <Route path="arsenal" element={<ProfileArsenalTab />} />
            <Route path="goals" element={<ProfileGoalsTab />} />
          </Route>

          {/* Dedicated Shareable Match Detail */}
          <Route path="/match/:matchId" element={<MatchDetailView onNotify={notify} />} />

          {/* Leaderboards Hub */}
          <Route path="/leaderboards" element={<LeaderboardsLayout lang={lang} />}>
            <Route index element={<Navigate to="global" replace />} />
            <Route
              path="global"
              element={
                <LeaderboardsView
                  section="global"
                  onSelectPlayerId={handleSelectPlayerId}
                  onComparePlayer={handleCompareQuery}
                />
              }
            />
            <Route
              path="community"
              element={
                <CommunityHubView
                  lang={lang}
                  forcedTab="leaderboard"
                  hideHeader
                  onSelectPlayerId={handleSelectPlayerId}
                  onComparePlayer={handleCompareQuery}
                  onOpenAccount={() => navigate('/account')}
                  onOpenSquad={handleOpenSquad}
                  onNotify={notify}
                />
              }
            />
            <Route
              path="hall-of-fame"
              element={
                <CommunityHubView
                  lang={lang}
                  forcedTab="hall_of_fame"
                  hideHeader
                  onSelectPlayerId={handleSelectPlayerId}
                  onComparePlayer={handleCompareQuery}
                  onOpenAccount={() => navigate('/account')}
                  onOpenSquad={handleOpenSquad}
                  onNotify={notify}
                />
              }
            />
            <Route
              path="clans"
              element={
                <LeaderboardsView
                  section="clans"
                  onSelectPlayerId={handleSelectPlayerId}
                  onComparePlayer={handleCompareQuery}
                />
              }
            />
            <Route path="india" element={<RegionalLeaderboardView regionSlug="india" />} />
            <Route path="sea" element={<RegionalLeaderboardView regionSlug="sea" />} />
            <Route path="eu" element={<RegionalLeaderboardView regionSlug="eu" />} />
            <Route path="na" element={<RegionalLeaderboardView regionSlug="na" />} />
          </Route>

          {/* Live Streamer Showcase */}
          <Route
            path="/live"
            element={
              <LiveShowcaseView
                onSelectPlayerId={handleSelectPlayerId}
                onOpenAccount={() => navigate('/account')}
                onOpenStreamerStudio={() => navigate('/studio/profile')}
                onNotify={notify}
              />
            }
          />

          {/* Community Hub */}
          <Route path="/community" element={<CommunityLayout lang={lang} />}>
            <Route index element={<Navigate to="squads" replace />} />
            <Route
              path="squads"
              element={
                <CommunityHubView
                  lang={lang}
                  forcedTab="squads"
                  hideHeader
                  onSelectPlayerId={handleSelectPlayerId}
                  onComparePlayer={handleCompareQuery}
                  onOpenAccount={() => navigate('/account')}
                  onOpenSquad={handleOpenSquad}
                  onNotify={notify}
                />
              }
            />
            <Route
              path="lfg"
              element={
                <CommunityHubView
                  lang={lang}
                  forcedTab="lfg"
                  hideHeader
                  onSelectPlayerId={handleSelectPlayerId}
                  onComparePlayer={handleCompareQuery}
                  onOpenAccount={() => navigate('/account')}
                  onOpenSquad={handleOpenSquad}
                  onNotify={notify}
                />
              }
            />
            <Route path="predictions" element={<PredictionsArenaView onNotify={notify} />} />
            <Route path="shop" element={<ShopArenaView onNotify={notify} />} />
            <Route path="challenges" element={<ChallengesArenaView onNotify={notify} />} />
            <Route path="vault" element={<Navigate to="/community/squads" replace />} />
          </Route>

          {/* Phase 3A & 3B: Queue Heatmap & Meta, Clan Scouting, Tournaments, Season Recaps, Developers */}
          <Route path="/meta" element={<MetaView />} />
          <Route path="/clan/:clanId" element={<ClanDetailView />} />
          <Route path="/tournaments" element={<TournamentsView />} />
          <Route path="/tournaments/:slug" element={<TournamentDetailView />} />
          <Route path="/seasons/:seasonNumber" element={<SeasonRecapView />} />
          <Route path="/developers" element={<DevelopersView />} />
          <Route path="/terms" element={<TermsView />} />
          <Route path="/privacy" element={<PrivacyView />} />

          {/* Shareable Squad Detail */}
          <Route
            path="/squad/:slug"
            element={
              <SquadView
                onBack={() => navigate('/community/squads')}
                onSelectPlayerId={handleSelectPlayerId}
                onNotify={notify}
              />
            }
          />

          {/* Tools: Compare, Standing Checker, Live Server Status */}
          <Route
            path="/compare"
            element={
              <CompareView
                recentPlayers={recentPlayers}
                onSelectPlayerId={handleSelectPlayerId}
              />
            }
          />
          <Route path="/tools/standing" element={<StandingCheckerView />} />
          <Route
            path="/servers"
            element={
              <ServerStatusView
                servers={servers}
                serversLoading={serversLoading}
                lastCheckedAt={serversLastCheckedAt}
                onRefreshServers={loadServers}
              />
            }
          />
          <Route path="/rooms" element={<Navigate to="/servers" replace />} />

          {/* Modular 5-Tab Streamer Studio */}
          <Route path="/studio" element={<StudioLayout lang={lang} onNotify={notify} />}>
            <Route index element={<Navigate to="profile" replace />} />
            <Route path="dashboard" element={<Navigate to="/studio/profile" replace />} />
            <Route path="profile" element={<StudioProfileTab />} />
            <Route path="queue" element={<StudioQueueTab />} />
            <Route path="overlays" element={<StudioOverlaysTab />} />
            <Route path="vods" element={<StudioVodsTab />} />
            <Route path="engagement" element={<StudioEngagementTab />} />
          </Route>

          {/* Account & IGN Verification */}
          <Route
            path="/account"
            element={
              <AccountProfileView
                onSelectPlayerId={handleSelectPlayerId}
                onOpenAdmin={account?.isAdmin ? () => navigate('/admin') : undefined}
                onNotify={notify}
              />
            }
          />

          {/* Ops Admin Console */}
          <Route path="/admin" element={<AdminGuard onNotify={notify} />} />

          {/* TEMP(phase-2): temporary redirects for new IA routes until Phase 2 pages land */}
          <Route path="/lfg" element={<Navigate to="/community/lfg" replace />} />
          <Route path="/clans" element={<Navigate to="/leaderboards/clans" replace />} />
          <Route path="/squads" element={<Navigate to="/community/squads" replace />} />
          <Route path="/arena" element={<Navigate to="/community/predictions" replace />} />
          <Route path="/creators" element={<Navigate to="/live" replace />} />

          {/* 404 Catch-All */}
          <Route path="*" element={<NotFoundView />} />
        </Routes>
          </Suspense>
        </RouteErrorBoundary>
      </FleetAppShell>

      <PWAInstallBanner />

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="pebble-card fixed bottom-20 right-5 z-50 max-w-sm rounded-row bg-surface px-4 py-3 text-xs font-medium text-ink shadow-[0_12px_32px_rgba(0,0,0,0.28)] md:bottom-5"
        >
          {toast}
        </div>
      )}
    </I18nContext.Provider>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        {/* Standalone OBS Overlays — completely isolated from AuthProvider, AppShell, Footer & Analytics */}
        <Route
          path="/overlay/alerts/:streamerId"
          element={
            <Suspense fallback={null}>
              <AlertsOverlayRoute />
            </Suspense>
          }
        />
        <Route
          path="/overlay/queue/:streamerId"
          element={
            <Suspense fallback={null}>
              <QueueOverlayRoute />
            </Suspense>
          }
        />
        <Route
          path="/overlay/marathon/:slug"
          element={
            <Suspense fallback={null}>
              <MarathonOverlayRoute />
            </Suspense>
          }
        />
        <Route
          path="/overlay/duel/:slug"
          element={
            <Suspense fallback={null}>
              <DuelOverlayRoute />
            </Suspense>
          }
        />
        <Route
          path="/overlay/roulette/:streamerId"
          element={
            <Suspense fallback={null}>
              <RouletteOverlayRoute />
            </Suspense>
          }
        />
        <Route
          path="/overlay/gauntlet/:slug"
          element={
            <Suspense fallback={null}>
              <GauntletOverlayRoute />
            </Suspense>
          }
        />
        <Route
          path="/overlay/hype/:streamerId"
          element={
            <Suspense fallback={null}>
              <HypeOverlayRoute />
            </Suspense>
          }
        />
        <Route
          path="/overlay/:copsUserId"
          element={
            <Suspense fallback={null}>
              <ObsOverlayRoute />
            </Suspense>
          }
        />

        {/* Standalone Embeddable Iframe Widgets — zero AppShell/Footer/AuthProvider */}
        <Route
          path="/embed/player/:copsUserId"
          element={
            <Suspense fallback={null}>
              <EmbedPlayerView />
            </Suspense>
          }
        />
        <Route
          path="/embed/clan/:clanId"
          element={
            <Suspense fallback={null}>
              <EmbedClanView />
            </Suspense>
          }
        />
        <Route
          path="/embed/leaderboard"
          element={
            <Suspense fallback={null}>
              <EmbedLeaderboardView />
            </Suspense>
          }
        />

        {/* Main Application Shell */}
        <Route
          path="*"
          element={
            <AuthProvider>
              <AppShell />
            </AuthProvider>
          }
        />
      </Routes>
    </BrowserRouter>
  );
}
