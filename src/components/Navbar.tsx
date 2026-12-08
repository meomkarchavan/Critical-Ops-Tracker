import {
  Bell,
  CheckCheck,
  ChevronDown,
  Code2,
  Coins,
  Compass,
  Flame,
  GitCompare,
  Globe,
  Home,
  LogOut,
  Menu,
  Radio,
  Search,
  Server,
  Shield,
  ShieldCheck,
  Trophy,
  Tv,
  User,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/AuthContext';
import { formatNumber } from '../lib/constants';
import {
  fetchMyNotifications,
  markNotificationsReadApi,
  type InAppNotificationItem,
} from '../lib/hubApi';
import { SUPPORTED_LOCALES, t, type UiLang } from '../lib/i18n';
import type { RecentPlayer } from '../lib/types';

interface NavbarProps {
  lang: UiLang;
  onChangeLang: (lang: UiLang) => void;
  liveCount: number;
  recentPlayers: RecentPlayer[];
  onQuickSearch: (query: string) => Promise<void>;
  searching: boolean;
}

export function Navbar({
  lang,
  onChangeLang,
  liveCount,
  recentPlayers,
  onQuickSearch,
  searching,
}: NavbarProps) {
  const { firebaseUser, account, myPlayers, signInWithGoogle, signOut, getIdToken } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [toolsOpen, setToolsOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<InAppNotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);

  const [searchText, setSearchText] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const toolsRef = useRef<HTMLDivElement>(null);
  const userMenuRef = useRef<HTMLDivElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);
  const searchBoxRef = useRef<HTMLDivElement>(null);

  const verifiedPlayer = myPlayers.find((p) => p.isVerified) ?? myPlayers[0] ?? null;
  const isStreamer = Boolean(verifiedPlayer?.isStreamer);

  const loadNotifications = useCallback(async () => {
    const token = await getIdToken();
    if (!token) {
      setNotifications([]);
      setUnreadCount(0);
      return;
    }
    try {
      const res = await fetchMyNotifications(token);
      setNotifications(res.notifications);
      setUnreadCount(res.unreadCount);
    } catch {
      // Non-fatal
    }
  }, [getIdToken]);

  useEffect(() => {
    if (!firebaseUser) {
      setNotifications([]);
      setUnreadCount(0);
      return;
    }
    void loadNotifications();
    const timer = window.setInterval(loadNotifications, 45_000);
    return () => window.clearInterval(timer);
  }, [firebaseUser, loadNotifications]);

  const handleMarkAllRead = async () => {
    const token = await getIdToken();
    if (!token) return;
    try {
      await markNotificationsReadApi(token);
      setUnreadCount(0);
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    } catch {
      // ignore
    }
  };

  // Close menus on route change
  useEffect(() => {
    setToolsOpen(false);
    setUserMenuOpen(false);
    setNotifOpen(false);
    setMobileDrawerOpen(false);
    setMobileSearchOpen(false);
    setSearchFocused(false);
  }, [location.pathname, location.search]);

  // Global "/" shortcut to focus search
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === '/' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        const tag = (e.target as HTMLElement | null)?.tagName;
        const isEditable =
          tag === 'INPUT' ||
          tag === 'TEXTAREA' ||
          tag === 'SELECT' ||
          (e.target as HTMLElement | null)?.isContentEditable;
        if (!isEditable) {
          e.preventDefault();
          searchInputRef.current?.focus();
          setSearchFocused(true);
        }
      } else if (e.key === 'Escape') {
        setToolsOpen(false);
        setUserMenuOpen(false);
        setNotifOpen(false);
        setSearchFocused(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Outside click handler for dropdowns
  useEffect(() => {
    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (toolsRef.current && !toolsRef.current.contains(target)) setToolsOpen(false);
      if (userMenuRef.current && !userMenuRef.current.contains(target)) setUserMenuOpen(false);
      if (notifRef.current && !notifRef.current.contains(target)) setNotifOpen(false);
      if (searchBoxRef.current && !searchBoxRef.current.contains(target)) setSearchFocused(false);
    };
    document.addEventListener('mousedown', onMouseDown);
    return () => document.removeEventListener('mousedown', onMouseDown);
  }, []);

  const handleSearchSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = searchText.trim();
    if (!trimmed) return;
    setSearchFocused(false);
    setMobileSearchOpen(false);
    await onQuickSearch(trimmed);
    setSearchText('');
  };

  const isToolsActive =
    location.pathname.startsWith('/compare') ||
    location.pathname.startsWith('/tools') ||
    location.pathname.startsWith('/servers') ||
    location.pathname.startsWith('/meta') ||
    location.pathname.startsWith('/developers');

  const isLeaderboardsActive =
    location.pathname.startsWith('/leaderboards') ||
    location.pathname.startsWith('/clan') ||
    location.pathname.startsWith('/seasons');
  const isCommunityActive =
    location.pathname.startsWith('/community') ||
    location.pathname.startsWith('/squad') ||
    location.pathname.startsWith('/tournaments');

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-white/[0.08] bg-[#0A0D12]/95 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-[1360px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          {/* Zone 1: Brand + Primary Desktop Links */}
          <div className="flex items-center gap-7 min-w-0">
            <Link
              to="/"
              className="font-display text-2xl font-bold tracking-wide text-white transition-colors whitespace-nowrap shrink-0"
            >
              Cops<span className="text-[#F59E0B]">Hub</span>
            </Link>

            <nav className="hidden lg:flex items-center gap-6" aria-label="Primary">
              <NavLink
                to="/"
                end
                className={({ isActive }) =>
                  `relative py-5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                    isActive ? 'text-white' : 'text-slate-400 hover:text-slate-100'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    {t(lang, 'nav_overview')}
                    {isActive && (
                      <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-[2px] bg-amber-500" />
                    )}
                  </>
                )}
              </NavLink>

              <Link
                to="/leaderboards"
                className={`relative py-5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                  isLeaderboardsActive ? 'text-white' : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                {t(lang, 'nav_leaderboards')}
                {isLeaderboardsActive && (
                  <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-[2px] bg-amber-500" />
                )}
              </Link>

              <NavLink
                to="/live"
                className={({ isActive }) =>
                  `relative inline-flex items-center gap-1.5 py-5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                    isActive ? 'text-white' : 'text-slate-400 hover:text-slate-100'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <span>{t(lang, 'nav_live')}</span>
                    {liveCount > 0 && (
                      <span
                        className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-emerald-400 tabular-nums"
                        title={`${liveCount} live now`}
                      >
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                        {liveCount}
                      </span>
                    )}
                    {isActive && (
                      <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-[2px] bg-amber-500" />
                    )}
                  </>
                )}
              </NavLink>

              <Link
                to="/community"
                className={`relative py-5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                  isCommunityActive ? 'text-white' : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                {t(lang, 'nav_community')}
                {isCommunityActive && (
                  <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-[2px] bg-amber-500" />
                )}
              </Link>

              {/* Tools Dropdown */}
              <div className="relative" ref={toolsRef}>
                <button
                  type="button"
                  onClick={() => setToolsOpen((prev) => !prev)}
                  aria-expanded={toolsOpen}
                  className={`relative inline-flex items-center gap-1 py-5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isToolsActive || toolsOpen ? 'text-white' : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  <span>{t(lang, 'nav_tools')}</span>
                  <ChevronDown className={`h-3.5 w-3.5 transition-transform ${toolsOpen ? 'rotate-180' : ''}`} />
                  {isToolsActive && (
                    <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-[2px] bg-amber-500" />
                  )}
                </button>

                {toolsOpen && (
                  <div className="absolute left-0 top-full mt-1 w-64 rounded-lg border border-white/10 bg-[#121720] p-1.5 shadow-2xl">
                    <Link
                      to="/meta"
                      className="flex items-center gap-2.5 rounded-md px-3 py-2 text-xs font-medium text-slate-200 hover:bg-white/[0.06] hover:text-amber-400"
                    >
                      <Flame className="h-4 w-4 text-amber-400" />
                      <div>
                        <p className="font-semibold text-white">{t(lang, 'nav_meta')}</p>
                        <p className="text-[11px] text-slate-400">Peak hours, maps &amp; weapons</p>
                      </div>
                    </Link>
                    <Link
                      to="/compare"
                      className="flex items-center gap-2.5 rounded-md px-3 py-2 text-xs font-medium text-slate-200 hover:bg-white/[0.06] hover:text-amber-400"
                    >
                      <GitCompare className="h-4 w-4 text-slate-400" />
                      <div>
                        <p className="font-semibold text-white">{t(lang, 'nav_compare')}</p>
                        <p className="text-[11px] text-slate-400">Head-to-head stats &amp; weapons</p>
                      </div>
                    </Link>
                    <Link
                      to="/tools/standing"
                      className="flex items-center gap-2.5 rounded-md px-3 py-2 text-xs font-medium text-slate-200 hover:bg-white/[0.06] hover:text-amber-400"
                    >
                      <ShieldCheck className="h-4 w-4 text-slate-400" />
                      <div>
                        <p className="font-semibold text-white">{t(lang, 'nav_standing')}</p>
                        <p className="text-[11px] text-slate-400">Ban status &amp; invite privacy</p>
                      </div>
                    </Link>
                    <Link
                      to="/servers"
                      className="flex items-center gap-2.5 rounded-md px-3 py-2 text-xs font-medium text-slate-200 hover:bg-white/[0.06] hover:text-amber-400"
                    >
                      <Server className="h-4 w-4 text-slate-400" />
                      <div>
                        <p className="font-semibold text-white">{t(lang, 'nav_rooms')}</p>
                        <p className="text-[11px] text-slate-400">Live regional game server health</p>
                      </div>
                    </Link>
                    <Link
                      to="/developers"
                      className="flex items-center gap-2.5 rounded-md px-3 py-2 text-xs font-medium text-slate-200 hover:bg-white/[0.06] hover:text-amber-400"
                    >
                      <Code2 className="h-4 w-4 text-amber-400" />
                      <div>
                        <p className="font-semibold text-white">{t(lang, 'nav_developers')}</p>
                        <p className="text-[11px] text-slate-400">Public JSON API &amp; iframe widgets</p>
                      </div>
                    </Link>
                  </div>
                )}
              </div>
            </nav>
          </div>

          {/* Zone 2 & 3: Global Quick-Search + Auth Profile Dropdown */}
          <div className="flex items-center gap-3 shrink-0">
            {/* Desktop Quick Search */}
            <div className="relative hidden md:block w-56 xl:w-64" ref={searchBoxRef}>
              <form onSubmit={handleSearchSubmit} role="search" aria-label="Global player search">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchText}
                  onFocus={() => setSearchFocused(true)}
                  onChange={(e) => setSearchText(e.target.value)}
                  placeholder={t(lang, 'nav_search_placeholder')}
                  disabled={searching}
                  className="h-9 w-full rounded-md border border-white/10 bg-[#121720] pl-8 pr-8 text-xs text-white placeholder:text-slate-500 transition-colors focus:border-amber-500 focus:outline-none"
                />
                <kbd className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 rounded border border-white/10 bg-white/[0.04] px-1.5 py-0.5 font-mono text-[10px] text-slate-500">
                  /
                </kbd>
              </form>

              {searchFocused && recentPlayers.length > 0 && (
                <div className="absolute right-0 top-full mt-1.5 w-72 rounded-lg border border-white/10 bg-[#121720] p-1.5 shadow-2xl">
                  <p className="px-2.5 py-1 text-[11px] font-medium text-slate-500">
                    {t(lang, 'nav_recent_searches')}
                  </p>
                  <div className="divide-y divide-white/[0.04]">
                    {recentPlayers.slice(0, 6).map((rp) => (
                      <button
                        key={rp.userId}
                        type="button"
                        onClick={() => {
                          setSearchFocused(false);
                          navigate(`/p/${rp.userId}`);
                        }}
                        className="flex w-full items-center justify-between rounded-md px-2.5 py-2 text-left text-xs hover:bg-white/[0.06] cursor-pointer"
                      >
                        <span className="truncate font-medium text-slate-100">
                          {rp.clanTag ? `[${rp.clanTag}] ` : ''}
                          {rp.name}
                        </span>
                        <span className="ml-2 font-mono text-[11px] text-slate-400 tabular-nums shrink-0">
                          {rp.mmr ? `${formatNumber(rp.mmr)} MMR` : `#${rp.userId}`}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Mobile Quick Search Toggle */}
            <button
              type="button"
              onClick={() => setMobileSearchOpen((prev) => !prev)}
              aria-label="Search player"
              className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-white/[0.08] text-slate-300 hover:bg-white/[0.05] hover:text-white md:hidden cursor-pointer"
            >
              <Search className="h-4 w-4" />
            </button>

            {/* Notification Bell Dropdown (Signed-in Users) */}
            {firebaseUser && (
              <div className="relative" ref={notifRef}>
                <button
                  type="button"
                  onClick={() => {
                    const next = !notifOpen;
                    setNotifOpen(next);
                    if (next) void loadNotifications();
                  }}
                  aria-label="Notifications"
                  aria-expanded={notifOpen}
                  className="relative inline-flex h-9 w-9 items-center justify-center rounded-md border border-white/10 bg-white/[0.04] text-slate-300 transition-colors hover:border-amber-500/40 hover:text-white cursor-pointer"
                >
                  <Bell className="h-4 w-4" />
                  {unreadCount > 0 && (
                    <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-amber-500 px-1 font-mono text-[10px] font-bold text-[#0A0D12] tabular-nums">
                      {unreadCount > 9 ? '9+' : unreadCount}
                    </span>
                  )}
                </button>

                {notifOpen && (
                  <div className="absolute right-0 top-full mt-1.5 w-80 sm:w-96 rounded-lg border border-white/10 bg-[#121720] shadow-2xl overflow-hidden">
                    <div className="flex items-center justify-between border-b border-white/[0.06] px-3.5 py-2.5">
                      <span className="text-xs font-semibold text-white">
                        Alerts &amp; Followed Players
                      </span>
                      <div className="flex items-center gap-2">
                        {unreadCount > 0 && (
                          <button
                            type="button"
                            onClick={handleMarkAllRead}
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-400 hover:underline cursor-pointer"
                          >
                            <CheckCheck className="h-3 w-3" />
                            Mark read
                          </button>
                        )}
                        <Link
                          to="/account"
                          className="text-[11px] text-slate-400 hover:text-white"
                        >
                          Settings
                        </Link>
                      </div>
                    </div>

                    <div className="max-h-80 overflow-y-auto divide-y divide-white/[0.05]">
                      {notifications.length === 0 ? (
                        <div className="px-4 py-6 text-center text-xs text-slate-400">
                          No alerts yet. Follow players on their profile or <Link to="/live" className="text-amber-400 hover:underline">/live</Link> to get rank-up, peak MMR, streak, and live alerts.
                        </div>
                      ) : (
                        notifications.map((n) => (
                          <div
                            key={n.id}
                            className={`px-3.5 py-2.5 text-xs transition-colors ${
                              n.isRead ? 'bg-transparent' : 'bg-amber-500/[0.06]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <p className="font-semibold text-white truncate">{n.title}</p>
                              {!n.isRead && (
                                <span className="h-1.5 w-1.5 rounded-full bg-amber-400 shrink-0" />
                              )}
                            </div>
                            <p className="mt-0.5 text-[11px] text-slate-300 leading-snug">{n.message}</p>
                            <div className="mt-1 flex items-center justify-between text-[10px] text-slate-500">
                              <span className="font-mono uppercase">{n.eventType.replace(/_/g, ' ')}</span>
                              {n.copsUserId && (
                                <Link
                                  to={`/p/${n.copsUserId}`}
                                  className="text-amber-400 hover:underline"
                                >
                                  View profile
                                </Link>
                              )}
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Auth Button / User Dropdown */}
            {firebaseUser ? (
              <div className="relative" ref={userMenuRef}>
                <button
                  type="button"
                  onClick={() => setUserMenuOpen((prev) => !prev)}
                  aria-expanded={userMenuOpen}
                  className="inline-flex items-center gap-2 rounded-md border border-white/15 bg-white/[0.04] px-3 py-2 text-xs font-semibold text-white transition-colors hover:border-amber-500/40 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <UserCheck className="h-3.5 w-3.5 text-amber-400" />
                  <span className="hidden sm:inline max-w-[110px] truncate">
                    {account?.displayName ?? firebaseUser.displayName ?? 'Account'}
                  </span>
                  {typeof account?.points === 'number' && (
                    <span className="hidden xl:inline-flex items-center gap-1 font-mono text-[11px] text-amber-400 tabular-nums">
                      <span aria-hidden="true" className="text-slate-600">·</span>
                      {formatNumber(account.points)} pts
                    </span>
                  )}
                  <ChevronDown className={`h-3.5 w-3.5 text-slate-400 transition-transform ${userMenuOpen ? 'rotate-180' : ''}`} />
                </button>

                {userMenuOpen && (
                  <div className="absolute right-0 top-full mt-1.5 w-60 rounded-lg border border-white/10 bg-[#121720] p-1.5 shadow-2xl">
                    <div className="border-b border-white/[0.06] px-3 py-2">
                      <p className="truncate text-xs font-semibold text-white">
                        {account?.displayName ?? firebaseUser.displayName ?? 'Player'}
                      </p>
                      <p className="mt-0.5 flex items-center gap-1.5 font-mono text-[11px] text-amber-400 tabular-nums">
                        <Coins className="h-3 w-3" />
                        {formatNumber(account?.points ?? 1000)} community pts
                      </p>
                    </div>

                    <div className="py-1">
                      {verifiedPlayer && (
                        <Link
                          to={`/p/${verifiedPlayer.copsUserId}`}
                          className="flex items-center gap-2.5 rounded-md px-3 py-2 text-xs font-medium text-slate-200 hover:bg-white/[0.06] hover:text-white"
                        >
                          <User className="h-3.5 w-3.5 text-amber-400" />
                          <span className="truncate">My Player Profile ({verifiedPlayer.username})</span>
                        </Link>
                      )}
                      <Link
                        to="/community/squads"
                        className="flex items-center gap-2.5 rounded-md px-3 py-2 text-xs font-medium text-slate-200 hover:bg-white/[0.06] hover:text-white"
                      >
                        <Users className="h-3.5 w-3.5 text-slate-400" />
                        <span>{t(lang, 'nav_my_squads')}</span>
                      </Link>
                      <Link
                        to="/studio"
                        className="flex items-center gap-2.5 rounded-md px-3 py-2 text-xs font-medium text-slate-200 hover:bg-white/[0.06] hover:text-white"
                      >
                        <Tv className="h-3.5 w-3.5 text-slate-400" />
                        <span>{isStreamer ? t(lang, 'nav_streamer') : t(lang, 'nav_become_streamer')}</span>
                      </Link>
                      <Link
                        to="/account"
                        className="flex items-center gap-2.5 rounded-md px-3 py-2 text-xs font-medium text-slate-200 hover:bg-white/[0.06] hover:text-white"
                      >
                        <ShieldCheck className="h-3.5 w-3.5 text-slate-400" />
                        <span>{t(lang, 'nav_account')}</span>
                      </Link>
                      {account?.isAdmin && (
                        <Link
                          to="/admin"
                          className="flex items-center gap-2.5 rounded-md px-3 py-2 text-xs font-medium text-amber-300 hover:bg-amber-500/10"
                        >
                          <Shield className="h-3.5 w-3.5 text-amber-400" />
                          <span>{t(lang, 'nav_admin')}</span>
                        </Link>
                      )}
                    </div>

                    <div className="border-t border-white/[0.06] px-3 py-2">
                      <p className="mb-1.5 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                        <Globe className="h-3 w-3" />
                        {t(lang, 'nav_language')}
                      </p>
                      <div className="flex flex-wrap gap-1">
                        {SUPPORTED_LOCALES.map((loc) => (
                          <button
                            key={loc.code}
                            type="button"
                            onClick={() => onChangeLang(loc.code)}
                            className={`rounded px-2 py-0.5 text-[11px] font-medium cursor-pointer ${
                              lang === loc.code
                                ? 'bg-amber-500 text-[#0A0D12] font-semibold'
                                : 'border border-white/10 bg-white/[0.03] text-slate-300 hover:text-white'
                            }`}
                          >
                            {loc.shortLabel}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="border-t border-white/[0.06] pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setUserMenuOpen(false);
                          signOut();
                        }}
                        className="flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-left text-xs font-medium text-red-300 hover:bg-red-500/10 cursor-pointer"
                      >
                        <LogOut className="h-3.5 w-3.5" />
                        <span>{t(lang, 'sign_out')}</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <button
                type="button"
                onClick={signInWithGoogle}
                className="inline-flex items-center justify-center rounded-md bg-amber-500 px-4 py-2 text-xs font-semibold text-[#0A0D12] transition-colors hover:bg-amber-400 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {t(lang, 'sign_in')}
              </button>
            )}

            {/* Mobile / Tablet Drawer Toggle */}
            <button
              type="button"
              onClick={() => setMobileDrawerOpen((prev) => !prev)}
              className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-white/[0.08] text-slate-300 hover:bg-white/[0.05] hover:text-white lg:hidden cursor-pointer"
              aria-label={mobileDrawerOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={mobileDrawerOpen}
            >
              {mobileDrawerOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Quick-Search Bar */}
        {mobileSearchOpen && (
          <div className="border-t border-white/[0.08] bg-[#0F141C] px-4 py-3 md:hidden">
            <form onSubmit={handleSearchSubmit} className="flex gap-2">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  autoFocus
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                  placeholder="Enter IGN or numeric User ID..."
                  className="h-10 w-full rounded-md border border-white/10 bg-[#0A0D12] pl-9 pr-3 text-sm text-white placeholder:text-slate-500 focus:border-amber-500 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={searching || !searchText.trim()}
                className="h-10 rounded-md bg-amber-500 px-4 text-xs font-semibold text-[#0A0D12] disabled:opacity-50 cursor-pointer"
              >
                Go
              </button>
            </form>
            {recentPlayers.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-2 text-xs">
                {recentPlayers.slice(0, 4).map((rp) => (
                  <button
                    key={rp.userId}
                    type="button"
                    onClick={() => {
                      setMobileSearchOpen(false);
                      navigate(`/p/${rp.userId}`);
                    }}
                    className="rounded border border-white/10 bg-white/[0.04] px-2 py-1 text-slate-200 hover:text-amber-400 cursor-pointer"
                  >
                    {rp.name}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Mobile / Tablet Drawer */}
        {mobileDrawerOpen && (
          <div className="border-t border-white/[0.08] bg-[#0F141C] px-4 py-3 lg:hidden space-y-3">
            <nav className="grid grid-cols-1 gap-1 sm:grid-cols-2" aria-label="Menu drawer">
              <Link to="/meta" className="flex items-center gap-2.5 rounded-md px-3 py-2.5 text-sm font-medium text-slate-200 hover:bg-white/[0.05]">
                <Flame className="h-4 w-4 text-amber-400" />
                {t(lang, 'nav_meta')}
              </Link>
              <Link to="/tournaments" className="flex items-center gap-2.5 rounded-md px-3 py-2.5 text-sm font-medium text-slate-200 hover:bg-white/[0.05]">
                <Trophy className="h-4 w-4 text-amber-400" />
                {t(lang, 'nav_tournaments')}
              </Link>
              <Link to="/compare" className="flex items-center gap-2.5 rounded-md px-3 py-2.5 text-sm font-medium text-slate-200 hover:bg-white/[0.05]">
                <GitCompare className="h-4 w-4 text-slate-400" />
                {t(lang, 'nav_compare')}
              </Link>
              <Link to="/tools/standing" className="flex items-center gap-2.5 rounded-md px-3 py-2.5 text-sm font-medium text-slate-200 hover:bg-white/[0.05]">
                <ShieldCheck className="h-4 w-4 text-slate-400" />
                {t(lang, 'nav_standing')}
              </Link>
              <Link to="/servers" className="flex items-center gap-2.5 rounded-md px-3 py-2.5 text-sm font-medium text-slate-200 hover:bg-white/[0.05]">
                <Server className="h-4 w-4 text-slate-400" />
                {t(lang, 'nav_rooms')}
              </Link>
              <Link to="/developers" className="flex items-center gap-2.5 rounded-md px-3 py-2.5 text-sm font-medium text-slate-200 hover:bg-white/[0.05]">
                <Code2 className="h-4 w-4 text-amber-400" />
                {t(lang, 'nav_developers')}
              </Link>
              <Link to="/studio" className="flex items-center gap-2.5 rounded-md px-3 py-2.5 text-sm font-medium text-slate-200 hover:bg-white/[0.05]">
                <Tv className="h-4 w-4 text-slate-400" />
                {t(lang, 'nav_streamer')}
              </Link>
              <Link to="/account" className="flex items-center gap-2.5 rounded-md px-3 py-2.5 text-sm font-medium text-slate-200 hover:bg-white/[0.05]">
                <UserCheck className="h-4 w-4 text-slate-400" />
                {t(lang, 'nav_account')}
              </Link>
              {account?.isAdmin && (
                <Link to="/admin" className="flex items-center gap-2.5 rounded-md px-3 py-2.5 text-sm font-medium text-amber-300 hover:bg-amber-500/10">
                  <Shield className="h-4 w-4 text-amber-400" />
                  {t(lang, 'nav_admin')}
                </Link>
              )}
              {firebaseUser && (
                <button
                  type="button"
                  onClick={() => {
                    setMobileDrawerOpen(false);
                    signOut();
                  }}
                  className="flex items-center gap-2.5 rounded-md px-3 py-2.5 text-left text-sm font-medium text-red-300 hover:bg-red-500/10 cursor-pointer"
                >
                  <LogOut className="h-4 w-4" />
                  {t(lang, 'sign_out')}
                </button>
              )}
            </nav>

            <div className="flex flex-wrap items-center gap-1.5 border-t border-white/[0.06] pt-2.5">
              <span className="inline-flex items-center gap-1 text-[11px] text-slate-400 mr-1">
                <Globe className="h-3.5 w-3.5" />
                {t(lang, 'nav_language')}:
              </span>
              {SUPPORTED_LOCALES.map((loc) => (
                <button
                  key={loc.code}
                  type="button"
                  onClick={() => onChangeLang(loc.code)}
                  className={`rounded px-2.5 py-1 text-xs font-medium cursor-pointer ${
                    lang === loc.code
                      ? 'bg-amber-500 text-[#0A0D12] font-semibold'
                      : 'border border-white/10 bg-[#121720] text-slate-300'
                  }`}
                >
                  {loc.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </header>

      {/* Mobile Sticky 4-Tab Bottom Bar */}
      <nav
        aria-label="Mobile bottom navigation"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-white/[0.08] bg-[#0A0D12]/95 backdrop-blur-md pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        <div className="grid h-14 grid-cols-4">
          <NavLink
            to="/"
            end
            className={({ isActive }) =>
              `flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors ${
                isActive ? 'text-amber-400' : 'text-slate-400 hover:text-slate-200'
              }`
            }
          >
            <Home className="h-4 w-4" />
            <span>{t(lang, 'nav_home')}</span>
          </NavLink>

          <Link
            to="/leaderboards"
            className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors ${
              isLeaderboardsActive ? 'text-amber-400' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Trophy className="h-4 w-4" />
            <span>{t(lang, 'nav_rankings')}</span>
          </Link>

          <NavLink
            to="/live"
            className={({ isActive }) =>
              `relative flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors ${
                isActive ? 'text-amber-400' : 'text-slate-400 hover:text-slate-200'
              }`
            }
          >
            <div className="relative">
              <Radio className="h-4 w-4" />
              {liveCount > 0 && (
                <span className="absolute -right-2 -top-1 h-2 w-2 rounded-full bg-emerald-400" />
              )}
            </div>
            <span>
              {t(lang, 'nav_live')}
              {liveCount > 0 ? ` (${liveCount})` : ''}
            </span>
          </NavLink>

          <Link
            to="/community"
            className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors ${
              isCommunityActive ? 'text-amber-400' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Compass className="h-4 w-4" />
            <span>{t(lang, 'nav_community')}</span>
          </Link>
        </div>
      </nav>
    </>
  );
}
