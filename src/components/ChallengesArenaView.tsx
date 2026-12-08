import { CheckCircle2, Flame, RefreshCw, ShieldCheck, Swords, Trophy } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../lib/AuthContext';
import { formatNumber, getRankLabel } from '../lib/constants';
import {
  fetchChallenges,
  joinChallengeApi,
  type StreamerChallengeDetail,
} from '../lib/hubApi';

interface ChallengesArenaViewProps {
  onNotify: (msg: string) => void;
}

const METRIC_LABELS: Record<string, string> = {
  avg_rating: 'Avg C-Ops Rating',
  max_kills: 'Highest Kills in 1 Match',
  avg_adr: 'Average ADR',
  mmr_gained: 'Net MMR Gained',
};

export function ChallengesArenaView({ onNotify }: ChallengesArenaViewProps) {
  const { firebaseUser, myPlayers, getIdToken, signInWithGoogle } = useAuth();
  const hasVerifiedIgn = myPlayers.some((p) => p.isVerified);

  const [challenges, setChallenges] = useState<StreamerChallengeDetail[]>([]);
  const [loading, setLoading] = useState(true);
  const [joiningId, setJoiningId] = useState<number | null>(null);

  const loadChallenges = useCallback(async () => {
    setLoading(true);
    try {
      const token = firebaseUser ? await getIdToken() : null;
      const res = await fetchChallenges(token);
      setChallenges(res.challenges);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to load challenges.');
    } finally {
      setLoading(false);
    }
  }, [firebaseUser, getIdToken, onNotify]);

  useEffect(() => {
    void loadChallenges();
  }, [loadChallenges]);

  const handleJoin = async (challengeId: number) => {
    if (!firebaseUser) {
      await signInWithGoogle();
      return;
    }
    const token = await getIdToken();
    if (!token) return;
    setJoiningId(challengeId);
    try {
      const res = await joinChallengeApi(token, challengeId);
      setChallenges((prev) => prev.map((c) => (c.id === challengeId ? res.challenge : c)));
      onNotify('Joined Beat the Streamer challenge! Your archived matches now count automatically.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to join challenge.');
    } finally {
      setJoiningId(null);
    }
  };

  return (
    <div className="space-y-6">
      <section className="flex flex-col justify-between gap-4 rounded-xl border border-white/[0.08] bg-[#121720] p-5 sm:flex-row sm:items-center">
        <div>
          <div className="flex items-center gap-2">
            <Swords className="h-4 w-4 text-amber-400" />
            <h2 className="font-display text-2xl font-bold text-white">
              Beat the Streamer — Weekly Challenges
            </h2>
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Compete against verified Critical Ops streamers using your archived match stats. Qualify with the minimum match count and beat the streamer&apos;s benchmark to earn bonus Points Shop points.
          </p>
        </div>

        <button
          type="button"
          onClick={loadChallenges}
          disabled={loading}
          className="inline-flex h-9 items-center gap-1.5 rounded-md border border-white/10 bg-[#0A0D12] px-3 text-xs text-slate-200 hover:border-amber-500/40 self-start sm:self-auto whitespace-nowrap cursor-pointer"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh Standings
        </button>
      </section>

      {loading && challenges.length === 0 ? (
        <div className="space-y-4">
          {[1, 2].map((k) => (
            <div key={k} className="h-56 animate-pulse rounded-xl border border-white/[0.08] bg-[#121720]" />
          ))}
        </div>
      ) : challenges.length === 0 ? (
        <section className="rounded-xl border border-white/[0.08] bg-[#121720] p-10 text-center space-y-3">
          <Trophy className="mx-auto h-9 w-9 text-slate-500" />
          <h3 className="font-display text-2xl font-bold text-white">No Challenges Active Yet</h3>
          <p className="mx-auto max-w-md text-xs text-slate-400">
            Streamers can launch weekly Beat the Streamer challenges from{' '}
            <Link to="/studio/engagement" className="text-amber-400 hover:underline">
              Streamer Studio → Engagement
            </Link>.
          </p>
        </section>
      ) : (
        <div className="space-y-5">
          {challenges.map((ch) => {
            const metricLabel = METRIC_LABELS[ch.metric] ?? ch.metric;
            const endsDate = new Date(ch.endsAt);
            const isEnded = Date.now() >= endsDate.getTime();
            return (
              <article
                key={ch.id}
                className="rounded-xl border border-white/[0.08] bg-[#121720] p-6 space-y-5"
              >
                <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-start">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
                      <span
                        className={`rounded px-2 py-0.5 font-bold uppercase ${
                          ch.status === 'active'
                            ? 'bg-emerald-500/15 text-emerald-300'
                            : 'bg-white/[0.06] text-slate-300'
                        }`}
                      >
                        {ch.status}
                      </span>
                      <span className="text-amber-400 font-semibold">
                        +{formatNumber(ch.rewardPoints)} pts reward
                      </span>
                      <span className="text-slate-500">·</span>
                      <span className="text-slate-400">
                        {metricLabel} · Min {ch.minMatches} matches
                      </span>
                      <span className="text-slate-500">·</span>
                      <span className="text-slate-400">
                        {isEnded ? 'Ended' : 'Ends'} {endsDate.toLocaleDateString()}
                      </span>
                    </div>

                    <h3 className="font-display text-2xl font-bold text-white">{ch.title}</h3>
                    {ch.description && <p className="text-xs text-slate-300">{ch.description}</p>}
                  </div>

                  {/* Streamer Benchmark Box + Join CTA */}
                  <div className="flex flex-wrap items-center gap-3 shrink-0">
                    <div className="rounded-lg border border-amber-500/30 bg-[#0A0D12] px-4 py-2.5 text-right">
                      <p className="text-[10px] uppercase tracking-wider text-slate-400">
                        Beat {ch.streamerName}
                      </p>
                      <p className="font-mono text-xl font-bold text-amber-400 tabular-nums">
                        {ch.streamerBenchmark != null ? ch.streamerBenchmark : 'TBD'}
                      </p>
                      <p className="font-mono text-[10px] text-slate-500 tabular-nums">
                        {ch.streamerMatchesCount} matches played
                      </p>
                    </div>

                    {ch.status === 'active' && !isEnded && !ch.isOwner && (
                      ch.isJoined ? (
                        <span className="inline-flex items-center gap-1.5 rounded-md border border-emerald-500/40 bg-emerald-500/15 px-3.5 py-2 text-xs font-semibold text-emerald-300">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Joined
                        </span>
                      ) : firebaseUser && !hasVerifiedIgn ? (
                        <Link
                          to="/account"
                          className="inline-flex items-center gap-1.5 rounded-md border border-amber-500/40 bg-amber-500/15 px-3.5 py-2 text-xs font-semibold text-amber-300 hover:bg-amber-500/25"
                        >
                          <ShieldCheck className="h-3.5 w-3.5" />
                          Verify IGN to Join
                        </Link>
                      ) : (
                        <button
                          type="button"
                          disabled={joiningId === ch.id}
                          onClick={() => handleJoin(ch.id)}
                          className="inline-flex items-center gap-1.5 rounded-md bg-amber-500 px-4 py-2 text-xs font-semibold text-[#0A0D12] hover:bg-amber-400 disabled:opacity-50 cursor-pointer"
                        >
                          <Flame className="h-3.5 w-3.5" />
                          {joiningId === ch.id ? 'Joining...' : 'Join Challenge'}
                        </button>
                      )
                    )}
                  </div>
                </div>

                {/* Standings Table */}
                <div className="overflow-x-auto rounded-lg border border-white/[0.06] bg-[#0A0D12]">
                  {ch.leaderboard.length === 0 ? (
                    <p className="p-4 text-xs text-slate-500">
                      No challengers joined yet. Be the first to step up!
                    </p>
                  ) : (
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-white/[0.06] text-[11px] uppercase tracking-wider text-slate-500">
                          <th className="px-3.5 py-2.5">#</th>
                          <th className="px-3.5 py-2.5">Challenger</th>
                          <th className="px-3.5 py-2.5 text-right">Matches</th>
                          <th className="px-3.5 py-2.5 text-right">{metricLabel}</th>
                          <th className="px-3.5 py-2.5 text-right">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/[0.05]">
                        {ch.leaderboard.map((row, idx) => (
                          <tr key={row.participantId} className="hover:bg-white/[0.02]">
                            <td className="px-3.5 py-2.5 font-mono text-slate-400 tabular-nums">
                              {idx + 1}
                            </td>
                            <td className="px-3.5 py-2.5">
                              <Link
                                to={`/p/${row.copsUserId}`}
                                className="font-semibold text-white hover:text-amber-400"
                              >
                                {row.clanTag ? `[${row.clanTag}] ` : ''}
                                {row.username}
                              </Link>
                              <span className="ml-2 font-mono text-[10px] text-slate-500">
                                {getRankLabel(row.currentRank)}
                              </span>
                            </td>
                            <td className="px-3.5 py-2.5 text-right font-mono text-slate-300 tabular-nums">
                              {row.matchesCount} / {ch.minMatches}
                            </td>
                            <td className="px-3.5 py-2.5 text-right font-mono font-bold text-white tabular-nums">
                              {row.score != null ? row.score : '—'}
                            </td>
                            <td className="px-3.5 py-2.5 text-right font-mono text-[11px]">
                              {row.pointsAwarded > 0 ? (
                                <span className="text-emerald-400 font-semibold">
                                  Won +{formatNumber(row.pointsAwarded)} pts
                                </span>
                              ) : row.beatingStreamer ? (
                                <span className="text-emerald-400 font-semibold">Beating Target</span>
                              ) : row.qualified ? (
                                <span className="text-slate-400">Qualified</span>
                              ) : (
                                <span className="text-slate-500">Needs {ch.minMatches - row.matchesCount} more</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
