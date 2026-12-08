import { useCallback, useEffect, useState } from 'react';
import { Outlet, useParams } from 'react-router-dom';
import { useAuth } from '../../lib/AuthContext';
import { getHumanErrorMessage, lookupSinglePlayer } from '../../lib/copsApi';
import {
  fetchPlayerInsights,
  syncCommunityPlayer,
  type PlayerInsightsResponse,
} from '../../lib/hubApi';
import type { Profile } from '../../lib/types';
import { ApiBanner } from '../ApiBanner';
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

export function PlayerProfileLayout({ onRecordRecent, onNotify }: PlayerProfileLayoutProps) {
  const { copsUserId } = useParams<{ copsUserId: string }>();
  const { getIdToken, signInWithGoogle } = useAuth();

  const [profile, setProfile] = useState<Profile | null>(null);
  const [profileLoading, setProfileLoading] = useState(true);
  const [profileError, setProfileError] = useState<{
    title: string;
    message: string;
    code: string;
  } | null>(null);

  const [overviewInsights, setOverviewInsights] = useState<PlayerInsightsResponse | null>(null);
  const [overviewLoading, setOverviewLoading] = useState(false);

  const [arsenalInsights, setArsenalInsights] = useState<PlayerInsightsResponse | null>(null);
  const [arsenalLoading, setArsenalLoading] = useState(false);

  const [goalsInsights, setGoalsInsights] = useState<PlayerInsightsResponse | null>(null);
  const [goalsLoading, setGoalsLoading] = useState(false);

  const [syncing, setSyncing] = useState(false);

  const resolvedUserId = profile?.basic_info.user_id ?? null;

  // Load C-Ops profile whenever route param changes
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

  // Load lightweight overview insights once profile resolves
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
      onNotify(`Synced ${res.sync.username} · ${res.sync.newMatchesSaved} new matches archived.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to sync right now.');
    } finally {
      setSyncing(false);
    }
  };

  if (profileLoading) {
    return (
      <div className="space-y-6 pb-16">
        <div className="h-52 animate-pulse rounded-xl border border-white/[0.08] bg-[#121720]" />
        <div className="h-64 animate-pulse rounded-xl border border-white/[0.08] bg-[#121720]" />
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
    <div className="space-y-6 pb-16">
      <ProfileHeader
        profile={profile}
        overviewInsights={overviewInsights}
        syncing={syncing}
        onManualSync={handleManualSync}
        onNotify={onNotify}
      />
      <Outlet context={contextValue} />
    </div>
  );
}
