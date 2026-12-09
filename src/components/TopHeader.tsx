import {
  Bell,
  Crosshair,
  LogOut,
  Moon,
  ShieldCheck,
  Sun,
  User,
  UserCheck,
  Video,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { CommandSearchBar } from '@/src/components/ui/CommandSearchBar';
import { useOmniSearch } from '@/src/hooks/useOmniSearch';
import { useTheme } from '@/src/hooks/useTheme';
import { useAuth } from '@/src/lib/AuthContext';
import { cn } from '@/src/lib/cn';
import {
  fetchMyNotifications,
  markNotificationsReadApi,
  type InAppNotificationItem,
  type LiveStreamerItem,
} from '@/src/lib/hubApi';
import type { RecentPlayer, ServerStatusMap } from '@/src/lib/types';

export interface TopHeaderProps {
  recentPlayers: RecentPlayer[];
  liveStreamers: LiveStreamerItem[];
  servers: ServerStatusMap;
  serversLoading: boolean;
  onQuickSearch: (query: string) => void;
}

export function TopHeader({
  recentPlayers,
  liveStreamers,
  servers,
  serversLoading,
  onQuickSearch,
}: TopHeaderProps) {
  const { theme, setTheme, lightThemeEnabled } = useTheme();
  const {
    firebaseUser,
    account,
    myPlayers,
    signInWithGoogle,
    signOut,
    getIdToken,
  } = useAuth();
  const [searchQuery, setSearchQuery] = useState('');
  const { items } = useOmniSearch({
    query: searchQuery,
    recentPlayers,
    liveStreamers,
  });

  const [notifOpen, setNotifOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [notifications, setNotifications] = useState<InAppNotificationItem[]>([]);
  const notifRef = useRef<HTMLDivElement>(null);
  const userMenuRef = useRef<HTMLDivElement>(null);

  const loadNotifications = useCallback(async () => {
    if (!firebaseUser) {
      setNotifications([]);
      return;
    }
    try {
      const token = await getIdToken();
      if (!token) return;
      const res = await fetchMyNotifications(token);
      setNotifications(res.notifications);
    } catch {
      // Non-fatal
    }
  }, [firebaseUser, getIdToken]);

  useEffect(() => {
    void loadNotifications();
    if (!firebaseUser) return;
    const timer = window.setInterval(loadNotifications, 45_000);
    return () => window.clearInterval(timer);
  }, [firebaseUser, loadNotifications]);

  useEffect(() => {
    function handleOutsideClick(event: MouseEvent) {
      const target = event.target as Node;
      if (notifRef.current && !notifRef.current.contains(target)) {
        setNotifOpen(false);
      }
      if (userMenuRef.current && !userMenuRef.current.contains(target)) {
        setUserMenuOpen(false);
      }
    }
    function handleEsc(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setNotifOpen(false);
        setUserMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleEsc);
    };
  }, []);

  const unreadCount = notifications.filter((n) => !n.isRead).length;
  const isStreamer = myPlayers.some((p) => p.isStreamer);
  const isAdmin = Boolean(account?.isAdmin);
  const needsClaimIgn = Boolean(firebaseUser) && myPlayers.length === 0;

  const handleMarkAllRead = async () => {
    try {
      const token = await getIdToken();
      if (!token) return;
      await markNotificationsReadApi(token);
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    } catch {
      // Non-fatal
    }
  };

  const serverValues = Object.values(servers);
  const totalNodes = serverValues.length;
  const onlineNodes = serverValues.filter((s) => s.status === 'online').length;
  const allOnline = totalNodes > 0 && onlineNodes === totalNodes;
  const statusText = serversLoading
    ? 'Checking'
    : totalNodes === 0
      ? 'Nodes'
      : allOnline
        ? 'Online'
        : `${onlineNodes}/${totalNodes}`;

  return (
    <header className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 lg:px-6">
      {/* Left: Brand */}
      <Link
        to="/"
        aria-label="CopsHub Home"
        className="flex shrink-0 items-center gap-2.5 rounded-row px-1 py-0.5 focus-visible:outline-2 focus-visible:outline-accent"
      >
        <span className="pebble-card grid size-9 place-items-center rounded-[12px] bg-surface text-accent">
          <Crosshair className="size-[18px]" strokeWidth={2} />
        </span>
        <span className="text-[15px] font-semibold tracking-tight text-ink">
          CopsHub
        </span>
      </Link>

      {/* Centre: Omni-search */}
      <div className="order-3 w-full md:order-2 md:flex md:max-w-[380px] md:flex-1 md:justify-center">
        <CommandSearchBar
          items={items}
          onQueryChange={setSearchQuery}
          onSearch={onQuickSearch}
        />
      </div>

      {/* Right: Utilities */}
      <div className="order-2 flex shrink-0 items-center gap-2 md:order-3">
        {/* Theme toggle joined pill (hidden when VITE_ENABLE_LIGHT_THEME is off) */}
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

        {/* Server Status pill */}
        <Link
          to="/servers"
          aria-label={`Server status: ${statusText}`}
          className="pebble-card hidden items-center gap-1.5 rounded-full bg-surface px-2.5 py-1.5 text-[11px] font-medium text-ink-2 transition-colors hover:text-ink sm:inline-flex focus-visible:outline-2 focus-visible:outline-accent"
        >
          <span
            aria-hidden="true"
            className={cn(
              'size-2 rounded-full',
              allOnline ? 'bg-chart-sage' : 'bg-accent'
            )}
          />
          <span>{statusText}</span>
        </Link>

        {/* Notifications (backed by GET /api/hub/notifications) */}
        <div ref={notifRef} className="relative">
          <button
            type="button"
            aria-label={
              unreadCount > 0
                ? `Notifications (${unreadCount} unread)`
                : 'Notifications'
            }
            aria-expanded={notifOpen}
            onClick={() => {
              const next = !notifOpen;
              setNotifOpen(next);
              setUserMenuOpen(false);
              if (next) void loadNotifications();
            }}
            className="pebble-card relative grid size-9 place-items-center rounded-full bg-surface text-ink-2 transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
          >
            <Bell className="size-4" strokeWidth={1.75} />
            {unreadCount > 0 ? (
              <span
                aria-hidden="true"
                className="absolute right-2 top-2 size-1.5 rounded-full bg-accent"
              />
            ) : null}
          </button>

          {notifOpen ? (
            <div className="pebble-card absolute right-0 top-11 z-50 w-72 rounded-[18px] bg-surface p-3 shadow-[0_12px_32px_rgba(0,0,0,0.26)]">
              <div className="flex items-center justify-between pb-2">
                <span className="text-[12px] font-semibold text-ink">
                  Notifications
                </span>
                {unreadCount > 0 ? (
                  <button
                    type="button"
                    onClick={handleMarkAllRead}
                    className="text-[11px] font-medium text-accent-text hover:underline focus-visible:outline-2 focus-visible:outline-accent"
                  >
                    Mark all read
                  </button>
                ) : null}
              </div>
              {!firebaseUser ? (
                <p className="py-3 text-[12px] text-ink-2">
                  Sign in to receive squad, duel, and queue alerts.
                </p>
              ) : notifications.length === 0 ? (
                <p className="py-3 text-[12px] text-ink-2">
                  No notifications yet.
                </p>
              ) : (
                <ul className="max-h-60 space-y-1.5 overflow-y-auto">
                  {notifications.slice(0, 8).map((n) => (
                    <li
                      key={n.id}
                      className="rounded-row bg-inset px-2.5 py-2 text-[12px]"
                    >
                      <p className="font-medium text-ink">{n.title}</p>
                      <p className="mt-0.5 text-[11px] text-ink-2">{n.message}</p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ) : null}
        </div>

        {/* User Menu / Sign In */}
        {firebaseUser ? (
          <div ref={userMenuRef} className="relative">
            <button
              type="button"
              aria-label={
                account?.displayName
                  ? `User menu: ${account.displayName}`
                  : 'User menu'
              }
              aria-haspopup="menu"
              aria-expanded={userMenuOpen}
              onClick={() => {
                setUserMenuOpen((prev) => !prev);
                setNotifOpen(false);
              }}
              className="pebble-card relative grid size-9 cursor-pointer place-items-center overflow-hidden rounded-full bg-surface text-ink focus-visible:outline-2 focus-visible:outline-accent"
            >
              {firebaseUser.photoURL ? (
                <img
                  src={firebaseUser.photoURL}
                  alt={account?.displayName ?? 'User avatar'}
                  className="size-full object-cover"
                />
              ) : (
                <User className="size-4 text-ink-2" strokeWidth={1.75} />
              )}
            </button>

            {userMenuOpen ? (
              <div
                role="menu"
                aria-label="User menu"
                className="pebble-card absolute right-0 top-11 z-50 w-56 space-y-1 rounded-[18px] bg-surface p-2 shadow-[0_12px_32px_rgba(0,0,0,0.28)]"
              >
                <div className="px-2.5 py-1.5">
                  <p className="truncate text-[13px] font-semibold text-ink">
                    {account?.displayName ?? firebaseUser.displayName ?? 'Player'}
                  </p>
                  <p className="truncate text-[11px] text-ink-2">
                    {account?.email ?? firebaseUser.email}
                  </p>
                </div>

                {needsClaimIgn ? (
                  <Link
                    role="menuitem"
                    to="/account"
                    onClick={() => setUserMenuOpen(false)}
                    className="flex items-center gap-2 rounded-row bg-inset px-2.5 py-2 text-[12px] font-medium text-accent-text hover:bg-skeleton/70 focus-visible:outline-2 focus-visible:outline-accent"
                  >
                    <UserCheck className="size-3.5 shrink-0" />
                    <span>Claim your IGN</span>
                  </Link>
                ) : null}

                <Link
                  role="menuitem"
                  to="/account"
                  onClick={() => setUserMenuOpen(false)}
                  className="flex items-center gap-2 rounded-row px-2.5 py-2 text-[12px] font-medium text-ink-2 hover:bg-inset hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
                >
                  <User className="size-3.5 shrink-0" />
                  <span>Account</span>
                </Link>

                {isStreamer ? (
                  <Link
                    role="menuitem"
                    to="/studio/dashboard"
                    onClick={() => setUserMenuOpen(false)}
                    className="flex items-center gap-2 rounded-row px-2.5 py-2 text-[12px] font-medium text-ink-2 hover:bg-inset hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
                  >
                    <Video className="size-3.5 shrink-0" />
                    <span>Streamer Studio</span>
                  </Link>
                ) : null}

                {isAdmin ? (
                  <Link
                    role="menuitem"
                    to="/admin"
                    onClick={() => setUserMenuOpen(false)}
                    className="flex items-center gap-2 rounded-row px-2.5 py-2 text-[12px] font-medium text-ink-2 hover:bg-inset hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
                  >
                    <ShieldCheck className="size-3.5 shrink-0" />
                    <span>Ops Admin</span>
                  </Link>
                ) : null}

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setUserMenuOpen(false);
                    void signOut();
                  }}
                  className="flex w-full cursor-pointer items-center gap-2 rounded-row px-2.5 py-2 text-left text-[12px] font-medium text-ink-2 hover:bg-inset hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
                >
                  <LogOut className="size-3.5 shrink-0" />
                  <span>Sign out</span>
                </button>
              </div>
            ) : null}
          </div>
        ) : (
          <button
            type="button"
            onClick={signInWithGoogle}
            className="cursor-pointer rounded-full bg-accent-btn px-3.5 py-1.5 text-[12px] font-medium text-accent-btn-fg transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-accent"
          >
            Sign in
          </button>
        )}
      </div>
    </header>
  );
}
