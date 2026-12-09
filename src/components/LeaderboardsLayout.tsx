import { Award, Calendar, Search, Trophy } from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { CommunityHubView } from '@/src/components/CommunityHubView';
import { LeaderboardsView } from '@/src/components/LeaderboardsView';
import { RegionalLeaderboardView } from '@/src/components/RegionalLeaderboardView';
import { PebbleCard } from '@/src/components/ui/PebbleCard';
import { cn } from '@/src/lib/cn';
import type { UiLang } from '@/src/lib/i18n';

export interface LeaderboardsLayoutProps {
  lang: UiLang;
  onNotify?: (msg: string) => void;
}

type LeaderboardTab = 'ranked' | 'hall-of-fame' | 'seasons';
type LeaderboardScope = 'official' | 'community';
type LeaderboardRegion = 'all' | 'india' | 'sea' | 'eu' | 'na';

const SEASONS = [15, 14, 13, 12, 11];

export function LeaderboardsLayout({ lang, onNotify }: LeaderboardsLayoutProps) {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const rawTab = searchParams.get('tab');
  const activeTab: LeaderboardTab =
    rawTab === 'hall-of-fame' || rawTab === 'seasons' ? rawTab : 'ranked';

  const rawScope = searchParams.get('scope');
  const scope: LeaderboardScope =
    rawScope === 'community' ? 'community' : 'official';

  const rawRegion = searchParams.get('region');
  const region: LeaderboardRegion =
    rawRegion === 'india' ||
    rawRegion === 'sea' ||
    rawRegion === 'eu' ||
    rawRegion === 'na'
      ? rawRegion
      : 'all';

  const season = searchParams.get('season') ?? '15';
  const query = searchParams.get('q') ?? '';

  const updateParam = (key: string, value: string | null) => {
    const next = new URLSearchParams(searchParams);
    if (!value || value === 'all') {
      next.delete(key);
    } else {
      next.set(key, value);
    }
    setSearchParams(next, { replace: true, state: { keepScroll: true } });
  };

  const handleSelectPlayerId = (userId: number) => navigate(`/p/${userId}`);
  const handleComparePlayer = (q: string) =>
    navigate(`/compare?a=${encodeURIComponent(q)}`);

  const tabs: Array<{ id: LeaderboardTab; label: string; icon: typeof Trophy }> = [
    { id: 'ranked', label: 'Ranked', icon: Trophy },
    { id: 'hall-of-fame', label: 'Hall of Fame', icon: Award },
    { id: 'seasons', label: 'Seasons', icon: Calendar },
  ];

  return (
    <div className="space-y-3">
      <PebbleCard className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-[22px] font-semibold tracking-tight text-ink">
              Leaderboards
            </h1>
            <p className="text-[12px] text-ink-2">
              Official global ladder, verified regional ranks, Hall of Fame &amp; seasonal recaps.
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Leaderboard sections"
            className="flex flex-wrap items-center gap-1.5 rounded-full bg-inset p-1"
          >
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() =>
                    updateParam('tab', tab.id === 'ranked' ? null : tab.id)
                  }
                  className={cn(
                    'inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-accent',
                    isActive
                      ? 'bg-surface text-ink'
                      : 'text-ink-2 hover:text-ink'
                  )}
                >
                  <Icon className="size-3.5" strokeWidth={1.75} />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {activeTab === 'ranked' ? (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            {/* Scope */}
            <div
              role="group"
              aria-label="Leaderboard scope"
              className="flex items-center rounded-full bg-inset p-0.5"
            >
              <button
                type="button"
                aria-pressed={scope === 'official'}
                onClick={() => updateParam('scope', null)}
                className={cn(
                  'cursor-pointer rounded-full px-3 py-1 text-[12px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-accent',
                  scope === 'official'
                    ? 'bg-surface text-ink'
                    : 'text-ink-2 hover:text-ink'
                )}
              >
                Official Global
              </button>
              <button
                type="button"
                aria-pressed={scope === 'community'}
                onClick={() => updateParam('scope', 'community')}
                className={cn(
                  'cursor-pointer rounded-full px-3 py-1 text-[12px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-accent',
                  scope === 'community'
                    ? 'bg-surface text-ink'
                    : 'text-ink-2 hover:text-ink'
                )}
              >
                CopsHub Verified
              </button>
            </div>

            {/* Region */}
            <select
              aria-label="Filter by region"
              value={region}
              onChange={(e) => {
                const val = e.target.value;
                const next = new URLSearchParams(searchParams);
                if (val === 'all') {
                  next.delete('region');
                } else {
                  next.set('region', val);
                  next.set('scope', 'community');
                }
                setSearchParams(next, {
                  replace: true,
                  state: { keepScroll: true },
                });
              }}
              className="cursor-pointer rounded-full bg-inset px-3 py-1.5 text-[12px] font-medium text-ink focus-visible:outline-2 focus-visible:outline-accent"
            >
              <option value="all">All Regions</option>
              <option value="india">India</option>
              <option value="sea">SEA</option>
              <option value="eu">EU</option>
              <option value="na">NA</option>
            </select>

            {/* Season */}
            <select
              aria-label="Filter by season"
              value={season}
              onChange={(e) => updateParam('season', e.target.value)}
              className="cursor-pointer rounded-full bg-inset px-3 py-1.5 text-[12px] font-medium text-ink focus-visible:outline-2 focus-visible:outline-accent"
            >
              {SEASONS.map((s) => (
                <option key={s} value={String(s)}>
                  Season {s}
                </option>
              ))}
            </select>

            {/* IGN Search */}
            <div className="relative flex min-w-[180px] flex-1 items-center rounded-full bg-inset px-3 py-1.5 sm:max-w-xs">
              <Search className="mr-2 size-3.5 shrink-0 text-ink-2" />
              <input
                type="search"
                value={query}
                onChange={(e) =>
                  updateParam('q', e.target.value.trim() || null)
                }
                placeholder="Filter IGN..."
                aria-label="Filter leaderboard by IGN"
                className="w-full bg-transparent text-[12px] text-ink placeholder:text-ink-2 focus:outline-none"
              />
            </div>
          </div>
        ) : null}
      </PebbleCard>

      {activeTab === 'ranked' ? (
        region !== 'all' ? (
          <RegionalLeaderboardView regionSlug={region} />
        ) : scope === 'community' ? (
          <CommunityHubView
            lang={lang}
            forcedTab="leaderboard"
            hideHeader
            onSelectPlayerId={handleSelectPlayerId}
            onComparePlayer={handleComparePlayer}
            onOpenAccount={() => navigate('/account')}
            onOpenSquad={(slug) =>
              navigate(`/squad/${encodeURIComponent(slug)}`)
            }
            onNotify={onNotify ?? (() => {})}
          />
        ) : (
          <LeaderboardsView
            section="global"
            onSelectPlayerId={handleSelectPlayerId}
            onComparePlayer={handleComparePlayer}
          />
        )
      ) : null}

      {activeTab === 'hall-of-fame' ? (
        <CommunityHubView
          lang={lang}
          forcedTab="hall_of_fame"
          hideHeader
          onSelectPlayerId={handleSelectPlayerId}
          onComparePlayer={handleComparePlayer}
          onOpenAccount={() => navigate('/account')}
          onOpenSquad={(slug) =>
            navigate(`/squad/${encodeURIComponent(slug)}`)
          }
          onNotify={onNotify ?? (() => {})}
        />
      ) : null}

      {activeTab === 'seasons' ? (
        <PebbleCard className="space-y-3">
          <h2 className="text-[16px] font-medium text-ink">
            Seasonal Recaps &amp; Archives
          </h2>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {SEASONS.map((s) => (
              <Link
                key={s}
                to={`/seasons/${s}`}
                className="flex items-center justify-between rounded-row bg-inset px-4 py-3 text-[13px] font-medium text-ink transition-colors hover:bg-skeleton/70 focus-visible:outline-2 focus-visible:outline-accent"
              >
                <span>Season {s}</span>
                <span className="text-[12px] text-ink-2">View Recap →</span>
              </Link>
            ))}
          </div>
        </PebbleCard>
      ) : null}
    </div>
  );
}
