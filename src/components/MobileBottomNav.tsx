import { Award, Home, Radio, Search, User, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { CommandSearchBar } from '@/src/components/ui/CommandSearchBar';
import { useOmniSearch } from '@/src/hooks/useOmniSearch';
import { cn } from '@/src/lib/cn';
import type { LiveStreamerItem } from '@/src/lib/hubApi';
import type { RecentPlayer } from '@/src/lib/types';

export interface MobileBottomNavProps {
  liveCount: number;
  recentPlayers: RecentPlayer[];
  liveStreamers: LiveStreamerItem[];
  onQuickSearch: (query: string) => void;
}

export function MobileBottomNav({
  liveCount,
  recentPlayers,
  liveStreamers,
  onQuickSearch,
}: MobileBottomNavProps) {
  const location = useLocation();
  const [searchSheetOpen, setSearchSheetOpen] = useState(false);
  const [query, setQuery] = useState('');
  const { items } = useOmniSearch({ query, recentPlayers, liveStreamers });

  useEffect(() => {
    setSearchSheetOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!searchSheetOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setSearchSheetOpen(false);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [searchSheetOpen]);

  const pathname = location.pathname;

  const itemClass = (active: boolean) =>
    cn(
      'relative flex flex-col items-center justify-center gap-0.5 rounded-[12px] px-3 py-1.5 text-[10px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-accent',
      active ? 'text-accent-text' : 'text-ink-2 hover:text-ink'
    );

  return (
    <>
      <div className="pebble-card fixed inset-x-0 bottom-0 z-40 bg-surface/95 px-2 pt-1.5 pb-[calc(0.375rem+env(safe-area-inset-bottom))] backdrop-blur-md md:hidden">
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
            type="button"
            aria-label="Search"
            aria-expanded={searchSheetOpen}
            onClick={() => setSearchSheetOpen(true)}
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
                className="absolute right-4 top-1 size-1.5 rounded-full bg-accent"
              />
            ) : null}
            <span>Live</span>
          </Link>

          <Link
            to="/account"
            aria-label="Profile"
            aria-current={pathname.startsWith('/account') ? 'page' : undefined}
            className={itemClass(pathname.startsWith('/account'))}
          >
            <User className="size-5" strokeWidth={1.75} />
            <span>Profile</span>
          </Link>
        </div>
      </div>

      {searchSheetOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Quick search"
          className="fixed inset-0 z-50 flex flex-col bg-app/95 p-4 backdrop-blur-md md:hidden"
        >
          <div className="flex items-center justify-between pb-3">
            <span className="text-[14px] font-semibold text-ink">
              Search CopsHub
            </span>
            <button
              type="button"
              aria-label="Close search"
              onClick={() => setSearchSheetOpen(false)}
              className="grid size-9 place-items-center rounded-full bg-surface text-ink-2 hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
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
    </>
  );
}
