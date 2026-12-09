import { useCallback, useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useParams } from 'react-router-dom';
import { Swords, ArrowUpRight } from 'lucide-react';
import { useAuth } from '../../lib/AuthContext';
import { useI18n } from '../../lib/i18n';
import { formatRelativeTimestamp, getMapName } from '../../lib/constants';
import {
  getHumanErrorMessage,
  lookupSinglePlayer,
} from '../../lib/copsApi';
import {
  fetchPlayerInsights,
  syncCommunityPlayer,
  type PlayerInsightsResponse,
} from '../../lib/hubApi';
import type { Profile } from '../../lib/types';
import { ApiBanner } from '../ApiBanner';
import { PebbleCard } from '../ui/PebbleCard';
import { SkeletonBlock } from '../ui/SkeletonBlock';
import { StatusPill } from '../ui/StatusPill';
import { ProfileHeader } from './ProfileHeader';

export interface PlayerProfileOutletContext {
  profile: Profile;
  overviewInsights: PlayerInsightsResponse | null;
  overviewLoading: boolean;
  arsenalInsights: PlayerInsightsResponse | null;
  arsenalLoading: boolean;
  goalsInsights: PlayerInsightsResponse | null;
  goalsLoading: boolean;
  ensureArsenalLoaded: () => void;
  ensureGoalsLoaded: () => void;
  reloadGoals: () => Promise<void>;
  onNotify: (msg: string) => void;
}

interface PlayerProfileLayoutProps {
  onRecordRecent: (profile: Profile) => void;
  onNotify: (msg: string) => void;
}

export function PlayerProfileLayout({
  onRecordRecent,
  onNotify,
}: PlayerProfileLayoutProps) {
  const { copsUserId } = useParams<{ copsUserId: string }>();
  const { getIdToken, signInWithGoogle } = useAuth();
  const { t } = useI18n();

  const [profile, setProfile] = useState<Profile | null>(null);
  const [profileLoading, setProfileLoading] = useState(true);
  const [profileError, setProfileError] = useState<{
    title: string;
    message: string;
    code: string;
  } | null>(null);

  const [overviewInsights, setOverviewInsights] =
    useState<PlayerInsightsResponse | null>(null);
  const [overviewLoading, setOverviewLoading] = useState(false);

  const [arsenalInsights, setArsenalInsights] =
    useState<PlayerInsightsResponse | null>(null);
  const [arsenalLoading, setArsenalLoading] = useState(false);

  const [goalsInsights, setGoalsInsights] =
    useState<PlayerInsightsResponse | null>(null);
  const [goalsLoading, setGoalsLoading] = useState(false);

  const [syncing, setSyncing] = useState(false);

  const resolvedUserId = profile?.basic_info.user_id ?? null;

  useEffect(() => {
    if (!copsUserId) return;
    let cancelled = false;
    setProfileLoading(true);
    setProfileError(null);
    setOverviewInsights(null);
    setArsenalInsights(null);
    setGoalsInsights(null);

    lookupSinglePlayer(copsUserId)
      .then((prof) => {
        if (!cancelled) {
          setProfile(prof);
          onRecordRecent(prof);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setProfile(null);
          setProfileError(getHumanErrorMessage(err));
        }
      })
      .finally(() => {
        if (!cancelled) setProfileLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [copsUserId, onRecordRecent]);

  const loadOverviewInsights = useCallback(async (uid: number) => {
    setOverviewLoading(true);
    try {
      const data = await fetchPlayerInsights(uid, 'overview');
      setOverviewInsights(data);
    } catch {
      setOverviewInsights(null);
    } finally {
      setOverviewLoading(false);
    }
  }, []);

  useEffect(() => {
    if (resolvedUserId) {
      loadOverviewInsights(resolvedUserId);
    }
  }, [resolvedUserId, loadOverviewInsights]);

  const ensureArsenalLoaded = useCallback(() => {
    if (!resolvedUserId || arsenalInsights || arsenalLoading) return;
    setArsenalLoading(true);
    fetchPlayerInsights(resolvedUserId, 'arsenal')
      .then((data) => setArsenalInsights(data))
      .catch(() => setArsenalInsights(null))
      .finally(() => setArsenalLoading(false));
  }, [resolvedUserId, arsenalInsights, arsenalLoading]);

  const reloadGoals = useCallback(async () => {
    if (!resolvedUserId) return;
    setGoalsLoading(true);
    try {
      const data = await fetchPlayerInsights(resolvedUserId, 'goals');
      setGoalsInsights(data);
    } catch {
      setGoalsInsights(null);
    } finally {
      setGoalsLoading(false);
    }
  }, [resolvedUserId]);

  const ensureGoalsLoaded = useCallback(() => {
    if (!resolvedUserId || goalsInsights || goalsLoading) return;
    reloadGoals();
  }, [resolvedUserId, goalsInsights, goalsLoading, reloadGoals]);

  const handleManualSync = async () => {
    if (!resolvedUserId) return;
    const token = await getIdToken();
    if (!token) {
      await signInWithGoogle();
      return;
    }
    setSyncing(true);
    try {
      const res = await syncCommunityPlayer(token, resolvedUserId);
      setArsenalInsights(null);
      setGoalsInsights(null);
      await loadOverviewInsights(resolvedUserId);
      onNotify(
        `Synced ${res.sync.username} · ${res.sync.newMatchesSaved} new matches archived.`
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Unable to sync right now.'
      );
    } finally {
      setSyncing(false);
    }
  };

  if (profileLoading) {
    return (
      <div className="grid grid-cols-1 gap-4 pb-16 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-3">
          <SkeletonBlock className="h-64 rounded-card" />
          <div className="grid grid-cols-2 gap-3">
            <SkeletonBlock className="h-28 rounded-card" />
            <SkeletonBlock className="h-28 rounded-card" />
            <SkeletonBlock className="h-28 rounded-card" />
            <SkeletonBlock className="h-28 rounded-card" />
          </div>
        </div>
        <div className="space-y-4 lg:col-span-6">
          <SkeletonBlock className="h-12 rounded-card" />
          <SkeletonBlock className="h-72 rounded-card" />
          <SkeletonBlock className="h-56 rounded-card" />
        </div>
        <div className="space-y-4 lg:col-span-3">
          <SkeletonBlock className="h-80 rounded-card" />
        </div>
      </div>
    );
  }

  if (profileError || !profile) {
    return (
      <div className="pb-16">
        <ApiBanner
          title={profileError?.title ?? 'Player Not Found'}
          message={
            profileError?.message ??
            'Could not find that Critical Ops player. Try searching by exact IGN or User ID in the top search bar.'
          }
          code={profileError?.code}
        />
      </div>
    );
  }

  const userId = profile.basic_info.user_id;
  const recentMatches = overviewInsights?.archivedMatches?.slice(0, 8) ?? [];

  const tabClass = ({ isActive }: { isActive: boolean }) =>
    `rounded-full px-3.5 py-1.5 text-[12px] font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-accent ${
      isActive
        ? 'bg-accent-btn text-accent-ink'
        : 'text-ink-2 hover:bg-inset hover:text-ink'
    }`;

  const contextValue: PlayerProfileOutletContext = {
    profile,
    overviewInsights,
    overviewLoading,
    arsenalInsights,
    arsenalLoading,
    goalsInsights,
    goalsLoading,
    ensureArsenalLoaded,
    ensureGoalsLoaded,
    reloadGoals,
    onNotify,
  };

  return (
    <div className="grid grid-cols-1 gap-4 pb-16 lg:grid-cols-12 lg:items-start">
      {/* Left Column: Identity, Actions, 2x2 KPIs, Division SpecRows */}
      <aside className="space-y-4 lg:col-span-3">
        <ProfileHeader
          profile={profile}
          overviewInsights={overviewInsights}
          syncing={syncing}
          onManualSync={handleManualSync}
        />
      </aside>

      {/* Centre Column: 4-Tab Bar + Active Tab Content */}
      <div className="min-w-0 space-y-4 lg:col-span-6">
        <PebbleCard className="p-2">
          <nav
            aria-label="Player profile sections"
            className="flex items-center gap-1.5 overflow-x-auto"
          >
            <NavLink
              to={`/p/${userId}`}
              end
              state={{ keepScroll: true }}
              className={tabClass}
            >
              {t('profile_tab_overview')}
            </NavLink>
            <NavLink
              to={`/p/${userId}/matches`}
              state={{ keepScroll: true }}
              className={tabClass}
            >
              {t('profile_tab_matches')}
            </NavLink>
            <NavLink
              to={`/p/${userId}/arsenal`}
              state={{ keepScroll: true }}
              className={tabClass}
            >
              {t('profile_tab_arsenal')}
            </NavLink>
            <NavLink
              to={`/p/${userId}/goals`}
              state={{ keepScroll: true }}
              className={tabClass}
            >
              {t('profile_tab_goals')}
            </NavLink>
          </nav>
        </PebbleCard>

        <Outlet context={contextValue} />
      </div>

      {/* Right Column: Scrollable Recent Matches */}
      <aside className="space-y-4 lg:col-span-3">
        <PebbleCard>
          <div className="mb-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="grid size-8 place-items-center rounded-lg bg-inset text-ink">
                <Swords className="size-4" strokeWidth={1.75} />
              </span>
              <h2 className="text-[14px] font-medium text-ink">
                Recent Matches
              </h2>
            </div>
            <Link
              to={`/p/${userId}/matches`}
              state={{ keepScroll: true }}
              className="text-[11px] font-medium text-ink-2 hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
            >
              View all
            </Link>
          </div>

          {overviewLoading ? (
            <div className="space-y-2">
              <SkeletonBlock className="h-14 rounded-row" />
              <SkeletonBlock className="h-14 rounded-row" />
              <SkeletonBlock className="h-14 rounded-row" />
            </div>
          ) : recentMatches.length > 0 ? (
            <div className="max-h-[520px] space-y-2 overflow-y-auto pr-0.5">
              {recentMatches.map((m) => {
                const isWin = m.won === true;
                return (
                  <Link
                    key={m.matchId}
                    to={`/match/${m.matchId}`}
                    className="flex items-center justify-between gap-2 rounded-row bg-inset px-3 py-2.5 transition-colors hover:bg-inset/80 focus-visible:outline-2 focus-visible:outline-accent"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2">
                        <StatusPill variant={isWin ? 'win' : 'loss'}>
                          {isWin ? 'Win' : 'Loss'}
                        </StatusPill>
                        <span className="truncate text-[12px] font-medium text-ink">
                          {getMapName(m.mapId)}
                        </span>
                      </div>
                      <p className="truncate font-mono text-[11px] tabular-nums text-ink-2">
                        {m.kills}/{m.deaths}/{m.assists} ·{' '}
                        {formatRelativeTimestamp(m.endedAt)}
                      </p>
                    </div>
                    <ArrowUpRight
                      className="size-3.5 shrink-0 text-ink-2"
                      strokeWidth={1.75}
                    />
                  </Link>
                );
              })}
            </div>
          ) : (
            <div className="space-y-3 rounded-row bg-inset p-3.5">
              <p className="text-[12px] text-ink-2">
                Claim this IGN in 30s to auto-archive every match &amp; unlock
                MMR graphs.
              </p>
              <Link
                to="/account"
                className="inline-flex items-center gap-1.5 rounded-full bg-accent-btn px-3.5 py-1.5 text-[12px] font-medium text-accent-ink transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-accent"
              >
                Claim IGN
                <ArrowUpRight className="size-3.5" strokeWidth={1.75} />
              </Link>
            </div>
          )}
        </PebbleCard>
      </aside>
    </div>
  );
}
