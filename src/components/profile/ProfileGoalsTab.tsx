import { CheckCircle2, Clock, Coins, Flame, Plus, ShieldCheck, Target, Trash2, Trophy } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { useAuth } from '../../lib/AuthContext';
import { formatNumber } from '../../lib/constants';
import {
  archivePlayerGoalApi,
  claimPeriodicQuestApi,
  createPlayerGoalApi,
  fetchPlayerPeriodicQuests,
  type PeriodicQuestItem,
  type PlayerPeriodicQuestsResponse,
} from '../../lib/hubApi';
import type { PlayerProfileOutletContext } from './PlayerProfileLayout';

function formatResetCountdown(isoDate: string): string {
  const ms = new Date(isoDate).getTime() - Date.now();
  if (ms <= 0) return 'Resetting soon';
  const totalHours = Math.floor(ms / 3_600_000);
  const days = Math.floor(totalHours / 24);
  const hours = totalHours % 24;
  return days > 0 ? `Resets in ${days}d ${hours}h` : `Resets in ${hours}h`;
}

export function ProfileGoalsTab() {
  const { profile, goalsInsights, goalsLoading, ensureGoalsLoaded, reloadGoals, onNotify } =
    useOutletContext<PlayerProfileOutletContext>();
  const { firebaseUser, myPlayers, getIdToken, signInWithGoogle, refreshAccount } = useAuth();
  const userId = profile.basic_info.user_id;
  const isVerifiedOwner = myPlayers.some((p) => p.copsUserId === userId && p.isVerified);

  const [goalMetric, setGoalMetric] = useState<'mmr' | 'kd' | 'cops_rating' | 'kills'>('mmr');
  const [goalTarget, setGoalTarget] = useState('');
  const [goalBusy, setGoalBusy] = useState(false);

  const [periodicQuests, setPeriodicQuests] = useState<PlayerPeriodicQuestsResponse | null>(null);
  const [claimingQuestId, setClaimingQuestId] = useState<number | null>(null);

  const loadPeriodicQuests = useCallback(async () => {
    try {
      const res = await fetchPlayerPeriodicQuests(userId);
      setPeriodicQuests(res);
    } catch {
      // Non-fatal
    }
  }, [userId]);

  useEffect(() => {
    ensureGoalsLoaded();
    void loadPeriodicQuests();
  }, [ensureGoalsLoaded, loadPeriodicQuests]);

  const handleClaimQuest = async (quest: PeriodicQuestItem) => {
    const token = await getIdToken();
    if (!token) return;
    setClaimingQuestId(quest.id);
    try {
      const res = await claimPeriodicQuestApi(token, quest.id);
      await Promise.all([loadPeriodicQuests(), refreshAccount()]);
      onNotify(
        `Claimed +${formatNumber(res.pointsAwarded)} pts for "${quest.title}"! New balance: ${formatNumber(res.newBalance)} pts.`
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to claim quest reward.');
    } finally {
      setClaimingQuestId(null);
    }
  };

  const handleCreateGoal = async (e: FormEvent) => {
    e.preventDefault();
    const token = await getIdToken();
    const numTarget = Number(goalTarget);
    if (!token || !Number.isFinite(numTarget) || numTarget <= 0) return;
    setGoalBusy(true);
    try {
      await createPlayerGoalApi(token, {
        copsUserId: userId,
        metric: goalMetric,
        targetValue: numTarget,
      });
      setGoalTarget('');
      await reloadGoals();
      onNotify('Personal goal saved with ETA tracking.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to create goal.');
    } finally {
      setGoalBusy(false);
    }
  };

  const handleArchiveGoal = async (goalId: number) => {
    const token = await getIdToken();
    if (!token) return;
    setGoalBusy(true);
    try {
      await archivePlayerGoalApi(token, goalId);
      await reloadGoals();
      onNotify('Goal archived.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to archive goal.');
    } finally {
      setGoalBusy(false);
    }
  };

  if (goalsLoading && !goalsInsights) {
    return <div className="h-52 animate-pulse rounded-xl border border-white/[0.08] bg-[#121720]" />;
  }

  if (!goalsInsights || !goalsInsights.isRegistered) {
    return (
      <section className="rounded-xl border border-white/[0.08] bg-[#121720] p-6 text-center space-y-3">
        <Target className="mx-auto h-8 w-8 text-amber-400" />
        <h2 className="font-display text-2xl font-bold text-white">
          Goals, Milestones &amp; Daily Quests Require Verified Tracking
        </h2>
        <p className="mx-auto max-w-lg text-xs text-slate-400">
          Verify IGN ownership for {profile.basic_info.name} to track daily streaks, milestones,
          and personal MMR/K/D/Rating goals with automatic ETA projections.
        </p>
        {firebaseUser ? (
          <Link
            to="/account"
            className="inline-flex items-center gap-2 rounded-md bg-amber-500 px-4 py-2 text-xs font-semibold text-[#0A0D12] hover:bg-amber-400"
          >
            <ShieldCheck className="h-4 w-4" />
            Verify IGN in Account
          </Link>
        ) : (
          <button
            type="button"
            onClick={signInWithGoogle}
            className="inline-flex items-center gap-2 rounded-md bg-amber-500 px-4 py-2 text-xs font-semibold text-[#0A0D12] hover:bg-amber-400 cursor-pointer"
          >
            Sign In &amp; Verify IGN
          </button>
        )}
      </section>
    );
  }

  const goalsProgress = goalsInsights.goalsProgress;
  const streaks = goalsProgress?.streaks;

  return (
    <div className="space-y-6">
      {/* Streaks Summary */}
      <section className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div className="rounded-xl border border-white/[0.08] bg-[#121720] p-4">
          <p className="text-xs text-slate-400">Current Win Streak</p>
          <p className="mt-1 flex items-center gap-1.5 font-mono text-2xl font-bold text-emerald-400 tabular-nums">
            <Flame className="h-5 w-5" />
            {streaks?.winStreak ?? 0}
          </p>
        </div>
        <div className="rounded-xl border border-white/[0.08] bg-[#121720] p-4">
          <p className="text-xs text-slate-400">Best Win Streak</p>
          <p className="mt-1 font-mono text-2xl font-bold text-white tabular-nums">
            {streaks?.bestWinStreak ?? 0}
          </p>
        </div>
        <div className="rounded-xl border border-white/[0.08] bg-[#121720] p-4">
          <p className="text-xs text-slate-400">Daily Play Streak</p>
          <p className="mt-1 font-mono text-2xl font-bold text-amber-400 tabular-nums">
            {streaks?.dailyPlayStreak ?? 0}d
          </p>
        </div>
        <div className="rounded-xl border border-white/[0.08] bg-[#121720] p-4">
          <p className="text-xs text-slate-400">Best Daily Streak</p>
          <p className="mt-1 font-mono text-2xl font-bold text-white tabular-nums">
            {streaks?.bestDailyPlayStreak ?? 0}d
          </p>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Personal Goals with ETA */}
        <section className="rounded-xl border border-white/[0.08] bg-[#121720] p-6 lg:col-span-7 space-y-4">
          <div className="flex items-center gap-2">
            <Target className="h-4 w-4 text-amber-400" />
            <h2 className="font-display text-2xl font-bold text-white">Personal Goals with ETA</h2>
          </div>

          {isVerifiedOwner && (
            <form onSubmit={handleCreateGoal} className="flex flex-wrap items-center gap-2">
              <select
                value={goalMetric}
                onChange={(e) => setGoalMetric(e.target.value as typeof goalMetric)}
                className="h-9 rounded-md border border-white/10 bg-[#0A0D12] px-3 text-xs text-white focus:border-amber-500 focus:outline-none"
              >
                <option value="mmr">Target MMR</option>
                <option value="kd">Target K/D</option>
                <option value="cops_rating">Target C-Ops Rating</option>
                <option value="kills">Target Ranked Kills</option>
              </select>
              <input
                type="number"
                step="any"
                value={goalTarget}
                onChange={(e) => setGoalTarget(e.target.value)}
                placeholder={goalMetric === 'mmr' ? 'e.g. 1800' : goalMetric === 'kd' ? 'e.g. 1.5' : 'Target'}
                className="h-9 w-36 rounded-md border border-white/10 bg-[#0A0D12] px-3 font-mono text-xs text-white placeholder:text-slate-500 focus:border-amber-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={goalBusy || !goalTarget}
                className="inline-flex h-9 items-center gap-1.5 rounded-md bg-amber-500 px-3.5 text-xs font-semibold text-[#0A0D12] hover:bg-amber-400 disabled:opacity-50 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Goal
              </button>
            </form>
          )}

          {(goalsProgress?.goals ?? []).length === 0 ? (
            <p className="py-6 text-xs text-slate-500">
              No active personal goals set yet.
              {isVerifiedOwner ? ' Add a target above to compute ETA projections.' : ''}
            </p>
          ) : (
            <div className="divide-y divide-white/[0.06]">
              {goalsProgress!.goals.map((g) => (
                <div key={g.id} className="py-3.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-white">
                        {g.metric.toUpperCase()} → {g.targetValue}
                      </p>
                      <p className="font-mono text-xs text-slate-400 tabular-nums">
                        Current {g.currentValue} · {g.progressPct}% · {g.eta.message}
                      </p>
                    </div>
                    {isVerifiedOwner && (
                      <button
                        type="button"
                        disabled={goalBusy}
                        onClick={() => handleArchiveGoal(g.id)}
                        className="rounded p-1.5 text-slate-500 hover:bg-white/[0.05] hover:text-red-400 cursor-pointer"
                        title="Archive goal"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                    <div
                      className="h-full bg-amber-500"
                      style={{ width: `${Math.min(100, Math.max(0, g.progressPct))}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Daily Quests + Next Milestones */}
        <div className="space-y-6 lg:col-span-5">
          <section className="rounded-xl border border-white/[0.08] bg-[#121720] p-6 space-y-4">
            <h3 className="font-display text-xl font-bold text-white">Today&apos;s Daily Quests</h3>
            <div className="space-y-3">
              {goalsInsights.dailyQuests.map((q) => {
                const pct = Math.min(100, Math.round((q.current / q.target) * 100));
                return (
                  <div key={q.id} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-200">{q.title}</span>
                      <span className="font-mono text-amber-400 tabular-nums">
                        {formatNumber(q.current)} / {formatNumber(q.target)}
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                      <div
                        className={`h-full ${pct >= 100 ? 'bg-emerald-400' : 'bg-amber-500'}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Phase 2: Weekly & Monthly Quests (Point Economy Loop) */}
          {periodicQuests && (periodicQuests.weekly.length > 0 || periodicQuests.monthly.length > 0) && (
            <section className="rounded-xl border border-white/[0.08] bg-[#121720] p-6 space-y-5">
              {/* Weekly Quests */}
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Coins className="h-4 w-4 text-amber-400" />
                    <h3 className="font-display text-xl font-bold text-white">Weekly Quests</h3>
                  </div>
                  <span className="inline-flex items-center gap-1 font-mono text-[10px] text-slate-400">
                    <Clock className="h-3 w-3" />
                    {formatResetCountdown(periodicQuests.weekResetAt)}
                  </span>
                </div>
                <div className="space-y-3">
                  {periodicQuests.weekly.map((q) => {
                    const pct = Math.min(100, Math.round((q.currentValue / Math.max(1, q.targetValue)) * 100));
                    const canClaim = isVerifiedOwner && q.currentValue >= q.targetValue && !q.claimedAt;
                    return (
                      <div key={q.id} className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-medium text-slate-200">{q.title}</span>
                          <span className="font-mono text-[11px] text-amber-400 tabular-nums shrink-0">
                            {formatNumber(q.currentValue)} / {formatNumber(q.targetValue)}
                          </span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                          <div
                            className={`h-full ${pct >= 100 ? 'bg-emerald-400' : 'bg-amber-500'}`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-mono text-slate-500">+{q.rewardPoints} pts</span>
                          {q.claimedAt ? (
                            <span className="inline-flex items-center gap-1 font-mono text-emerald-400">
                              <CheckCircle2 className="h-3 w-3" /> Claimed
                            </span>
                          ) : canClaim ? (
                            <button
                              type="button"
                              disabled={claimingQuestId === q.id}
                              onClick={() => handleClaimQuest(q)}
                              className="rounded bg-emerald-500 px-2.5 py-0.5 font-mono text-[11px] font-bold text-[#0A0D12] hover:bg-emerald-400 disabled:opacity-50 cursor-pointer"
                            >
                              {claimingQuestId === q.id ? 'Claiming...' : `Claim +${q.rewardPoints} pts`}
                            </button>
                          ) : (
                            <span className="font-mono text-slate-500">{pct}%</span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Monthly Quests */}
              <div className="border-t border-white/[0.06] pt-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Trophy className="h-4 w-4 text-sky-400" />
                    <h3 className="font-display text-xl font-bold text-white">Monthly Quests</h3>
                  </div>
                  <span className="inline-flex items-center gap-1 font-mono text-[10px] text-slate-400">
                    <Clock className="h-3 w-3" />
                    {formatResetCountdown(periodicQuests.monthResetAt)}
                  </span>
                </div>
                <div className="space-y-3">
                  {periodicQuests.monthly.map((q) => {
                    const pct = Math.min(100, Math.round((q.currentValue / Math.max(1, q.targetValue)) * 100));
                    const canClaim = isVerifiedOwner && q.currentValue >= q.targetValue && !q.claimedAt;
                    return (
                      <div key={q.id} className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-medium text-slate-200">{q.title}</span>
                          <span className="font-mono text-[11px] text-sky-400 tabular-nums shrink-0">
                            {formatNumber(q.currentValue)} / {formatNumber(q.targetValue)}
                          </span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                          <div
                            className={`h-full ${pct >= 100 ? 'bg-emerald-400' : 'bg-sky-400'}`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-mono text-slate-500">+{q.rewardPoints} pts</span>
                          {q.claimedAt ? (
                            <span className="inline-flex items-center gap-1 font-mono text-emerald-400">
                              <CheckCircle2 className="h-3 w-3" /> Claimed
                            </span>
                          ) : canClaim ? (
                            <button
                              type="button"
                              disabled={claimingQuestId === q.id}
                              onClick={() => handleClaimQuest(q)}
                              className="rounded bg-emerald-500 px-2.5 py-0.5 font-mono text-[11px] font-bold text-[#0A0D12] hover:bg-emerald-400 disabled:opacity-50 cursor-pointer"
                            >
                              {claimingQuestId === q.id ? 'Claiming...' : `Claim +${q.rewardPoints} pts`}
                            </button>
                          ) : (
                            <span className="font-mono text-slate-500">{pct}%</span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </section>
          )}

          <section className="rounded-xl border border-white/[0.08] bg-[#121720] p-6 space-y-4">
            <div className="flex items-center gap-2">
              <Trophy className="h-4 w-4 text-amber-400" />
              <h3 className="font-display text-xl font-bold text-white">Career Milestones</h3>
            </div>
            {(goalsProgress?.milestones ?? []).length === 0 ? (
              <p className="text-xs text-slate-500">Sync matches to compute career milestones.</p>
            ) : (
              <div className="space-y-3">
                {goalsProgress!.milestones.slice(0, 6).map((m) => {
                  const pct = Math.min(100, Math.round((m.currentValue / Math.max(1, m.targetValue)) * 100));
                  return (
                    <div key={m.key} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className={m.reachedAt ? 'font-semibold text-emerald-400' : 'text-slate-200'}>
                          {m.label}
                        </span>
                        <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                          {formatNumber(m.currentValue)} / {formatNumber(m.targetValue)}
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                        <div
                          className={`h-full ${m.reachedAt ? 'bg-emerald-400' : 'bg-sky-400'}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
