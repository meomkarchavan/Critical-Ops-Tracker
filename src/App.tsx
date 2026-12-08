import { useCallback, useEffect, useRef, useState } from 'react';
import { AccountProfileView } from './components/AccountProfileView';
import { AdminOpsView } from './components/AdminOpsView';
import { CommunityHubView } from './components/CommunityHubView';
import { CompareView } from './components/CompareView';
import { CustomRoomsView } from './components/CustomRoomsView';
import { LeaderboardsView } from './components/LeaderboardsView';
import { LiveShowcaseView } from './components/LiveShowcaseView';
import { Navbar } from './components/Navbar';
import { ObsOverlayView } from './components/ObsOverlayView';
import { OverviewView } from './components/OverviewView';
import { PlayerProfileView } from './components/PlayerProfileView';
import { QueueOverlayView } from './components/QueueOverlayView';
import { SquadView } from './components/SquadView';
import { StreamerStudioView } from './components/StreamerStudioView';
import { AuthProvider, useAuth } from './lib/AuthContext';
import {
  CopsApiError,
  checkApiHealth,
  fetchLeaderboard,
  fetchServerStatus,
  getHumanErrorMessage,
  lookupSinglePlayer,
  pollAutohostRooms,
  subscribeRateLimit,
} from './lib/copsApi';
import type { UiLang } from './lib/i18n';
import type {
  AppView,
  AutohostGame,
  LeaderboardEntry,
  Profile,
  RateLimitInfo,
  RecentPlayer,
  ServerStatusMap,
} from './lib/types';

const STORAGE_RECENT_PLAYERS = 'cops_tracker_recent_players_v1';
const STORAGE_TRACKED_ROOMS = 'cops_tracker_rooms_v1';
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

function parseQueueOverlayRoute(): { streamerId: number; token: string } | null {
  const match = window.location.pathname.match(/^\/overlay\/queue\/(\d+)$/);
  if (!match) return null;
  const streamerId = Number(match[1]);
  if (!Number.isSafeInteger(streamerId) || streamerId <= 0) return null;
  const params = new URLSearchParams(window.location.search);
  return { streamerId, token: params.get('token') ?? '' };
}

function parseOverlayRoute(): { copsUserId: number; transparent: boolean } | null {
  const match = window.location.pathname.match(/^\/overlay\/(\d+)$/);
  if (!match) return null;
  const id = Number(match[1]);
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  const params = new URLSearchParams(window.location.search);
  return { copsUserId: id, transparent: params.get('transparent') === '1' };
}

function parseBioRoutePlayerId(): number | null {
  const match = window.location.pathname.match(/^\/p\/(\d+)$/);
  if (!match) return null;
  const id = Number(match[1]);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function parseInitialRoute(): { view: AppView; squadSlug: string | null } {
  const path = window.location.pathname;
  if (path === '/live') return { view: 'live', squadSlug: null };
  if (path === '/account') return { view: 'account', squadSlug: null };
  const squadMatch = path.match(/^\/squad\/([a-zA-Z0-9_-]+)$/);
  if (squadMatch) {
    return { view: 'squad', squadSlug: decodeURIComponent(squadMatch[1]) };
  }
  return { view: 'overview', squadSlug: null };
}

function AppContent() {
  const { account } = useAuth();
  const initialRoute = parseInitialRoute();
  const [activeView, setActiveView] = useState<AppView>(initialRoute.view);
  const [activeSquadSlug, setActiveSquadSlug] = useState<string | null>(initialRoute.squadSlug);
  const [lang, setLang] = useState<UiLang>(() =>
    loadStoredJson<UiLang>(STORAGE_UI_LANG, 'en')
  );

  // Global API configuration & quota state
  const [apiConfigured, setApiConfigured] = useState<boolean | null>(null);
  const [rateLimit, setRateLimit] = useState<RateLimitInfo | null>(null);

  // Overview / Shared Server Directory & Top Players
  const [servers, setServers] = useState<ServerStatusMap>({});
  const [serversLoading, setServersLoading] = useState<boolean>(false);
  const [serversError, setServersError] = useState<{ title: string; message: string; code: string } | null>(null);

  const [topPlayers, setTopPlayers] = useState<LeaderboardEntry[]>([]);
  const [topPlayersLoading, setTopPlayersLoading] = useState<boolean>(false);
  const [topPlayersError, setTopPlayersError] = useState<{ title: string; message: string; code: string } | null>(null);

  // Active Player Profile state
  const [activeProfile, setActiveProfile] = useState<Profile | null>(null);
  const [profileLoading, setProfileLoading] = useState<boolean>(false);
  const [profileError, setProfileError] = useState<{ title: string; message: string; code: string } | null>(null);
  const [recentPlayers, setRecentPlayers] = useState<RecentPlayer[]>(() =>
    loadStoredJson<RecentPlayer[]>(STORAGE_RECENT_PLAYERS, [])
  );

  // Compare prefill
  const [compareLeftQuery, setCompareLeftQuery] = useState<string | null>(null);

  // Custom Rooms & Batched 5s Autohost Polling state
  const [preselectedServerId, setPreselectedServerId] = useState<number | null>(null);
  const [trackedRoomIds, setTrackedRoomIds] = useState<number[]>(() =>
    loadStoredJson<number[]>(STORAGE_TRACKED_ROOMS, [])
  );
  const [hostedGames, setHostedGames] = useState<Record<number, AutohostGame>>({});
  const [expiredRoomIds, setExpiredRoomIds] = useState<number[]>([]);
  const [pollingEnabled, setPollingEnabled] = useState<boolean>(true);
  const [isPollingNow, setIsPollingNow] = useState<boolean>(false);
  const [lastPolledAt, setLastPolledAt] = useState<number | null>(null);
  const [pollError, setPollError] = useState<{ title: string; message: string; code: string } | null>(null);
  const retryAfterUntilRef = useRef<number>(0);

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

  useEffect(() => {
    return subscribeRateLimit((info) => setRateLimit(info));
  }, []);

  useEffect(() => {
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

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_TRACKED_ROOMS, JSON.stringify(trackedRoomIds.slice(0, 50)));
    } catch {
      // Ignore storage quota errors
    }
  }, [trackedRoomIds]);

  const loadServers = useCallback(async () => {
    setServersLoading(true);
    setServersError(null);
    try {
      const data = await fetchServerStatus();
      setServers(data ?? {});
    } catch (err) {
      setServersError(getHumanErrorMessage(err));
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

  const refreshOverview = useCallback(async () => {
    try {
      const health = await checkApiHealth();
      setApiConfigured(health.configured);
      if (health.configured) {
        await Promise.all([loadServers(), loadTopPlayers()]);
      }
    } catch {
      setApiConfigured(false);
    }
  }, [loadServers, loadTopPlayers]);

  useEffect(() => {
    refreshOverview();
  }, [refreshOverview]);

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

  const handleSearchPlayer = useCallback(
    async (query: string) => {
      setProfileLoading(true);
      setProfileError(null);
      try {
        const prof = await lookupSinglePlayer(query);
        setActiveProfile(prof);
        recordRecentPlayer(prof);
        setActiveView('profile');
      } catch (err) {
        setProfileError(getHumanErrorMessage(err));
      } finally {
        setProfileLoading(false);
      }
    },
    [recordRecentPlayer]
  );

  // Support deep-link bio route /p/:copsUserId
  useEffect(() => {
    const bioId = parseBioRoutePlayerId();
    if (bioId) {
      handleSearchPlayer(String(bioId));
    }
  }, [handleSearchPlayer]);

  const navigateTo = useCallback((view: AppView, squadSlug?: string) => {
    setActiveView(view);
    if (view === 'squad' && squadSlug) {
      setActiveSquadSlug(squadSlug);
      window.history.pushState({}, '', `/squad/${encodeURIComponent(squadSlug)}`);
      return;
    }
    if (view === 'live') {
      window.history.pushState({}, '', '/live');
    } else if (view === 'account') {
      window.history.pushState({}, '', '/account');
    } else if (window.location.pathname !== '/') {
      window.history.pushState({}, '', '/');
    }
  }, []);

  useEffect(() => {
    const onPopState = () => {
      const bioId = parseBioRoutePlayerId();
      if (bioId) {
        handleSearchPlayer(String(bioId));
        return;
      }
      const next = parseInitialRoute();
      setActiveView(next.view);
      setActiveSquadSlug(next.squadSlug);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [handleSearchPlayer]);

  const handleOpenSquad = useCallback(
    (slug: string) => {
      navigateTo('squad', slug);
    },
    [navigateTo]
  );

  const handleSelectPlayerId = useCallback(
    (userId: number) => {
      handleSearchPlayer(String(userId));
    },
    [handleSearchPlayer]
  );

  const handleCompareQuery = useCallback(
    (query: string) => {
      setCompareLeftQuery(query);
      navigateTo('compare');
    },
    [navigateTo]
  );

  const handleHostOnServer = useCallback(
    (srvId: number) => {
      setPreselectedServerId(srvId);
      navigateTo('rooms');
    },
    [navigateTo]
  );

  // Batched Autohost room polling
  const runAutohostPoll = useCallback(async () => {
    if (trackedRoomIds.length === 0) return;
    if (Date.now() < retryAfterUntilRef.current) return;

    setIsPollingNow(true);
    try {
      const games = await pollAutohostRooms(trackedRoomIds);
      const returnedIds = new Set(games.map((g) => g.id));
      setHostedGames((prev) => {
        const next = { ...prev };
        for (const g of games) {
          next[g.id] = g;
        }
        return next;
      });
      setExpiredRoomIds(trackedRoomIds.filter((id) => !returnedIds.has(id)));
      setLastPolledAt(Date.now());
      setPollError(null);
    } catch (err) {
      if (err instanceof CopsApiError && err.code === 'rate_limited' && err.retryAfter) {
        retryAfterUntilRef.current = Date.now() + err.retryAfter * 1000;
      }
      setPollError(getHumanErrorMessage(err));
    } finally {
      setIsPollingNow(false);
    }
  }, [trackedRoomIds]);

  useEffect(() => {
    if (!pollingEnabled || trackedRoomIds.length === 0 || apiConfigured === false) {
      return;
    }

    runAutohostPoll();

    const interval = window.setInterval(() => {
      const hasActiveRoom = trackedRoomIds.some((id) => {
        const g = hostedGames[id];
        if (!g) return !expiredRoomIds.includes(id);
        return g.status === 'open' && !expiredRoomIds.includes(id);
      });
      if (hasActiveRoom) {
        runAutohostPoll();
      }
    }, 5000);

    return () => window.clearInterval(interval);
  }, [pollingEnabled, trackedRoomIds, apiConfigured, runAutohostPoll, hostedGames, expiredRoomIds]);

  const handleAddTrackedRoom = useCallback((room: AutohostGame) => {
    setHostedGames((prev) => ({ ...prev, [room.id]: room }));
    setExpiredRoomIds((prev) => prev.filter((id) => id !== room.id));
    setTrackedRoomIds((prev) => [room.id, ...prev.filter((id) => id !== room.id)]);
  }, []);

  const handleTrackRoomById = useCallback((id: number) => {
    setExpiredRoomIds((prev) => prev.filter((x) => x !== id));
    setTrackedRoomIds((prev) => [id, ...prev.filter((x) => x !== id)]);
  }, []);

  const handleRemoveTrackedRoom = useCallback((id: number) => {
    setTrackedRoomIds((prev) => prev.filter((x) => x !== id));
    setExpiredRoomIds((prev) => prev.filter((x) => x !== id));
    setHostedGames((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
  }, []);

  const openRoomsCount = trackedRoomIds.filter((id) => {
    const g = hostedGames[id];
    return g ? g.status === 'open' && !expiredRoomIds.includes(id) : !expiredRoomIds.includes(id);
  }).length;

  return (
    <div className="flex min-h-screen flex-col bg-[#0A0D12] text-[#EDF2F7]">
      <Navbar activeView={activeView} lang={lang} onNavigate={(v) => navigateTo(v)} />

      <main className="mx-auto w-full max-w-[1360px] flex-1 px-4 pt-8 sm:px-6 lg:px-8">
        {activeView === 'overview' && (
          <OverviewView
            apiConfigured={apiConfigured}
            servers={servers}
            serversLoading={serversLoading}
            serversError={serversError}
            topPlayers={topPlayers}
            topPlayersLoading={topPlayersLoading}
            topPlayersError={topPlayersError}
            activeRoomsCount={openRoomsCount}
            rateLimit={rateLimit}
            recentPlayers={recentPlayers}
            searchError={profileError}
            searching={profileLoading}
            onSearchPlayer={handleSearchPlayer}
            onSelectPlayerId={handleSelectPlayerId}
            onComparePlayer={handleCompareQuery}
            onOpenLeaderboards={() => navigateTo('leaderboards')}
            onHostOnServer={handleHostOnServer}
            onRefreshOverview={refreshOverview}
          />
        )}

        {activeView === 'profile' && (
          <PlayerProfileView
            profile={activeProfile}
            loading={profileLoading}
            error={profileError}
            recentPlayers={recentPlayers}
            onSearchPlayer={handleSearchPlayer}
            onSelectPlayerId={handleSelectPlayerId}
            onCompareWith={(prof) => handleCompareQuery(String(prof.basic_info.user_id))}
            onOpenAccount={() => navigateTo('account')}
            onNotify={notify}
          />
        )}

        {activeView === 'community' && (
          <CommunityHubView
            lang={lang}
            onSelectPlayerId={handleSelectPlayerId}
            onComparePlayer={handleCompareQuery}
            onOpenAccount={() => navigateTo('account')}
            onOpenSquad={handleOpenSquad}
            onNotify={notify}
          />
        )}

        {activeView === 'live' && (
          <LiveShowcaseView
            onSelectPlayerId={handleSelectPlayerId}
            onOpenAccount={() => navigateTo('account')}
            onOpenStreamerStudio={() => navigateTo('streamer')}
            onNotify={notify}
          />
        )}

        {activeView === 'squad' && activeSquadSlug && (
          <SquadView
            slug={activeSquadSlug}
            onBack={() => navigateTo('community')}
            onSelectPlayerId={handleSelectPlayerId}
            onNotify={notify}
          />
        )}

        {activeView === 'account' && (
          <AccountProfileView
            onSelectPlayerId={handleSelectPlayerId}
            onOpenAdmin={account?.isAdmin ? () => navigateTo('admin') : undefined}
            onNotify={notify}
          />
        )}

        {activeView === 'leaderboards' && (
          <LeaderboardsView
            onSelectPlayerId={handleSelectPlayerId}
            onComparePlayer={handleCompareQuery}
          />
        )}

        {activeView === 'compare' && (
          <CompareView
            initialLeftQuery={compareLeftQuery}
            recentPlayers={recentPlayers}
            onSelectPlayerId={handleSelectPlayerId}
          />
        )}

        {activeView === 'streamer' && (
          <StreamerStudioView
            lang={lang}
            onNotify={notify}
            onOpenCommunity={() => navigateTo('community')}
            onOpenAccount={() => navigateTo('account')}
          />
        )}

        {activeView === 'rooms' && (
          <CustomRoomsView
            servers={servers}
            serversLoading={serversLoading}
            preselectedServerId={preselectedServerId}
            trackedRoomIds={trackedRoomIds}
            hostedGames={hostedGames}
            expiredRoomIds={expiredRoomIds}
            pollingEnabled={pollingEnabled}
            isPollingNow={isPollingNow}
            lastPolledAt={lastPolledAt}
            pollError={pollError}
            onTogglePolling={() => setPollingEnabled((prev) => !prev)}
            onPollNow={runAutohostPoll}
            onAddTrackedRoom={handleAddTrackedRoom}
            onTrackRoomById={handleTrackRoomById}
            onRemoveTrackedRoom={handleRemoveTrackedRoom}
            onSelectPlayerId={handleSelectPlayerId}
            onNotify={notify}
            onRefreshServers={loadServers}
          />
        )}

        {activeView === 'admin' && <AdminOpsView onNotify={notify} />}
      </main>

      <footer className="border-t border-white/[0.06] bg-[#080A0E] py-6">
        <div className="mx-auto flex max-w-[1360px] flex-col items-center justify-between gap-4 px-4 text-xs text-slate-500 sm:flex-row sm:px-6 lg:px-8">
          <p>
            C-Ops Tracker · Community stats hub & streamer toolkit powered by the Critical Ops Public API v2.
          </p>
          <div className="flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={() => setActiveView('compare')}
              className="text-slate-400 hover:text-amber-400 cursor-pointer"
            >
              Compare Players
            </button>
            <button
              type="button"
              onClick={() => setActiveView('rooms')}
              className="text-slate-400 hover:text-amber-400 cursor-pointer"
            >
              Custom Rooms
            </button>
            {account?.isAdmin && (
              <button
                type="button"
                onClick={() => setActiveView('admin')}
                className={`cursor-pointer ${
                  activeView === 'admin'
                    ? 'font-semibold text-amber-400'
                    : 'text-slate-400 hover:text-amber-400'
                }`}
              >
                Ops Admin
              </button>
            )}
            <span aria-hidden="true" className="text-slate-700">|</span>
            <div className="inline-flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setLang('en')}
                className={`cursor-pointer ${lang === 'en' ? 'font-semibold text-amber-400' : 'text-slate-400 hover:text-white'}`}
              >
                EN
              </button>
              <span className="text-slate-700">/</span>
              <button
                type="button"
                onClick={() => setLang('hi')}
                className={`cursor-pointer ${lang === 'hi' ? 'font-semibold text-amber-400' : 'text-slate-400 hover:text-white'}`}
              >
                हिन्दी
              </button>
            </div>
          </div>
        </div>
      </footer>

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 max-w-sm rounded-lg border border-amber-500/35 bg-[#121720] px-4 py-3 text-xs font-medium text-white shadow-xl"
        >
          {toast}
        </div>
      )}
    </div>
  );
}

export default function App() {
  const queueOverlay = parseQueueOverlayRoute();
  if (queueOverlay) {
    return (
      <QueueOverlayView
        streamerId={queueOverlay.streamerId}
        overlayToken={queueOverlay.token}
      />
    );
  }

  const overlayRoute = parseOverlayRoute();
  if (overlayRoute) {
    return (
      <ObsOverlayView
        copsUserId={overlayRoute.copsUserId}
        transparent={overlayRoute.transparent}
      />
    );
  }

  return (
    <AuthProvider>
      <AppContent />
    </AuthProvider>
  );
}
