import {
  Activity,
  Award,
  Flame,
  GitCompare,
  Home,
  Menu,
  Radio,
  Search,
  Server,
  ShieldCheck,
  Sparkles,
  Swords,
  Trophy,
  User,
  Users,
  Video,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { CommandSearchBar } from '@/src/components/ui/CommandSearchBar';
import { useOmniSearch } from '@/src/hooks/useOmniSearch';
import { cn } from '@/src/lib/cn';
import type { LiveStreamerItem } from '@/src/lib/hubApi';
import type { RecentPlayer } from '@/src/lib/types';

export interface MobileBottomNavProps {
  liveCount: number;
  isStreamer: boolean;
  isAdmin: boolean;
  recentPlayers: RecentPlayer[];
  liveStreamers: LiveStreamerItem[];
  onQuickSearch: (query: string) => void;
}

export function MobileBottomNav({
  liveCount,
  isStreamer,
  isAdmin,
  recentPlayers,
  liveStreamers,
  onQuickSearch,
}: MobileBottomNavProps) {
  const location = useLocation();
  const [searchSheetOpen, setSearchSheetOpen] = useState(false);
  const [moreSheetOpen, setMoreSheetOpen] = useState(false);
  const [query, setQuery] = useState('');
  const { items } = useOmniSearch({ query, recentPlayers, liveStreamers });

  const searchTriggerRef = useRef<HTMLButtonElement>(null);
  const moreTriggerRef = useRef<HTMLButtonElement>(null);
  const moreDialogRef = useRef<HTMLDivElement>(null);
  const moreCloseRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setSearchSheetOpen(false);
    setMoreSheetOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!searchSheetOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setSearchSheetOpen(false);
        searchTriggerRef.current?.focus();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [searchSheetOpen]);

  useEffect(() => {
    if (!moreSheetOpen) return;
    moreCloseRef.current?.focus();

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault();
        setMoreSheetOpen(false);
        moreTriggerRef.current?.focus();
        return;
      }

      if (e.key === 'Tab' && moreDialogRef.current) {
        const focusable = Array.from(
          moreDialogRef.current.querySelectorAll<HTMLElement>(
            'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])'
          )
        );
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    }

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [moreSheetOpen]);

  const pathname = location.pathname;

  const itemClass = (active: boolean) =>
    cn(
      'relative flex min-h-[44px] min-w-[44px] flex-col items-center justify-center gap-0.5 rounded-row px-2 py-1.5 text-[10px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-accent',
      active ? 'text-accent-text' : 'text-ink-2 hover:text-ink'
    );

  const moreLinks = [
    { label: 'Meta', href: '/meta', icon: Activity },
    { label: 'LFG & Scrims', href: '/lfg', icon: Swords },
    { label: 'Clans', href: '/clans', icon: ShieldCheck },
    { label: 'Squads', href: '/squads', icon: Users },
    { label: 'Tournaments', href: '/tournaments', icon: Trophy },
    { label: 'Arena', href: '/arena', icon: Flame },
      {
        label: isStreamer ? 'Streamer Studio' : 'Creators',
        href: isStreamer ? '/studio/profile' : '/creators',
        icon: isStreamer ? Video : Sparkles,
      },
    { label: 'Compare', href: '/compare', icon: GitCompare },
    { label: 'Account', href: '/account', icon: User },
    { label: 'Server Status', href: '/servers', icon: Server },
    ...(isAdmin ? [{ label: 'Ops Admin', href: '/admin', icon: ShieldCheck }] : []),
  ];

  return (
    <nav aria-label="Primary mobile" className="lg:hidden">
      <div className="pebble-card fixed inset-x-0 bottom-0 z-40 bg-surface/95 px-2 pt-1 pb-[calc(0.25rem+env(safe-area-inset-bottom))] backdrop-blur-md">
        <div className="mx-auto grid max-w-md grid-cols-5 items-center">
          <Link
            to="/"
            aria-label="Home"
            aria-current={pathname === '/' ? 'page' : undefined}
            className={itemClass(pathname === '/')}
          >
            <Home className="size-5" strokeWidth={1.75} />
            <span>Home</span>
          </Link>

          <Link
            to="/leaderboards"
            aria-label="Ranks"
            aria-current={pathname.startsWith('/leaderboards') ? 'page' : undefined}
            className={itemClass(pathname.startsWith('/leaderboards'))}
          >
            <Award className="size-5" strokeWidth={1.75} />
            <span>Ranks</span>
          </Link>

          <button
            ref={searchTriggerRef}
            type="button"
            aria-label="Search"
            aria-expanded={searchSheetOpen}
            onClick={() => {
              setMoreSheetOpen(false);
              setSearchSheetOpen(true);
            }}
            className={itemClass(searchSheetOpen)}
          >
            <Search className="size-5" strokeWidth={1.75} />
            <span>Search</span>
          </button>

          <Link
            to="/live"
            aria-label={liveCount > 0 ? `Live (${liveCount} streaming)` : 'Live'}
            aria-current={pathname.startsWith('/live') ? 'page' : undefined}
            className={itemClass(pathname.startsWith('/live'))}
          >
            <Radio className="size-5" strokeWidth={1.75} />
            {liveCount > 0 ? (
              <span
                aria-hidden="true"
                className="absolute right-4 top-1.5 size-1.5 rounded-full bg-accent"
              />
            ) : null}
            <span>Live</span>
          </Link>

          <button
            ref={moreTriggerRef}
            type="button"
            aria-label="More navigation"
            aria-expanded={moreSheetOpen}
            aria-haspopup="dialog"
            onClick={() => {
              setSearchSheetOpen(false);
              setMoreSheetOpen((prev) => !prev);
            }}
            className={itemClass(moreSheetOpen)}
          >
            <Menu className="size-5" strokeWidth={1.75} />
            <span>More</span>
          </button>
        </div>
      </div>

      {searchSheetOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Quick search"
          className="fixed inset-0 z-50 flex flex-col bg-app/95 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] backdrop-blur-md lg:hidden"
        >
          <div className="flex items-center justify-between pb-3">
            <span className="text-[14px] font-semibold text-ink">
              Search CopsHub
            </span>
            <button
              type="button"
              aria-label="Close search"
              onClick={() => {
                setSearchSheetOpen(false);
                searchTriggerRef.current?.focus();
              }}
              className="grid size-11 place-items-center rounded-full bg-surface text-ink-2 hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
            >
              <X className="size-4" strokeWidth={1.75} />
            </button>
          </div>
          <CommandSearchBar
            items={items}
            onQueryChange={setQuery}
            onSearch={(q) => {
              setSearchSheetOpen(false);
              onQuickSearch(q);
            }}
            className="max-w-none"
          />
        </div>
      ) : null}

      {moreSheetOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-end bg-black/50 backdrop-blur-xs lg:hidden"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) {
              setMoreSheetOpen(false);
              moreTriggerRef.current?.focus();
            }
          }}
        >
          <div
            ref={moreDialogRef}
            role="dialog"
            aria-modal="true"
            aria-label="More navigation"
            className="pebble-card w-full rounded-t-card bg-surface p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] shadow-pop"
          >
            <div className="flex items-center justify-between pb-3">
              <span className="text-[14px] font-semibold text-ink">
                Explore CopsHub
              </span>
              <button
                ref={moreCloseRef}
                type="button"
                aria-label="Close menu"
                onClick={() => {
                  setMoreSheetOpen(false);
                  moreTriggerRef.current?.focus();
                }}
                className="grid size-11 place-items-center rounded-full bg-inset text-ink-2 hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
              >
                <X className="size-4" strokeWidth={1.75} />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {moreLinks.map((item) => {
                const Icon = item.icon;
                const active = pathname.startsWith(item.href);
                return (
                  <Link
                    key={item.href}
                    to={item.href}
                    onClick={() => setMoreSheetOpen(false)}
                    className={cn(
                      'flex min-h-[44px] items-center gap-2.5 rounded-row px-3 py-2.5 text-[13px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-accent',
                      active
                        ? 'bg-inset text-ink'
                        : 'bg-inset/70 text-ink-2 hover:bg-inset hover:text-ink'
                    )}
                  >
                    <Icon className="size-4 shrink-0" strokeWidth={1.75} />
                    <span className="truncate">{item.label}</span>
                  </Link>
                );
              })}
            </div>
          </div>
        </div>
      ) : null}
    </nav>
  );
}
