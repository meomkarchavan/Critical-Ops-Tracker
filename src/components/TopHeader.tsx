import { Bell, Crosshair, Moon, Sun, User } from 'lucide-react';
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
  const { theme, setTheme } = useTheme();
  const { firebaseUser, account, signInWithGoogle, getIdToken } = useAuth();
  const [searchQuery, setSearchQuery] = useState('');
  const { items } = useOmniSearch({
    query: searchQuery,
    recentPlayers,
    liveStreamers,
  });

  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<InAppNotificationItem[]>([]);
  const notifRef = useRef<HTMLDivElement>(null);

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
      if (notifRef.current && !notifRef.current.contains(event.target as Node)) {
        setNotifOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const unreadCount = notifications.filter((n) => !n.isRead).length;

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
        className="flex shrink-0 items-center gap-2.5 rounded-[14px] px-1 py-0.5 focus-visible:outline-2 focus-visible:outline-accent"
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
        {/* Theme toggle joined pill */}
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

        {/* Notifications */}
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

        {/* User Avatar / Sign In */}
        {firebaseUser ? (
          <Link
            to="/account"
            aria-label={account?.displayName ? `Account: ${account.displayName}` : 'Account'}
            className="pebble-card grid size-9 place-items-center overflow-hidden rounded-full bg-surface text-ink focus-visible:outline-2 focus-visible:outline-accent"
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
          </Link>
        ) : (
          <button
            type="button"
            onClick={signInWithGoogle}
            className="rounded-full bg-accent-btn px-3.5 py-1.5 text-[12px] font-medium text-accent-btn-fg transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-accent"
          >
            Sign in
          </button>
        )}
      </div>
    </header>
  );
}
