import { ExternalLink, RefreshCw, Swords, Trophy } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../lib/AuthContext';
import { formatNumber } from '../lib/constants';
import {
  fetchLiveDuels,
  fetchPredictionsFeed,
  placeDuelBetApi,
  placePredictionBet,
  type LiveDuelDto,
  type PredictionsFeedResponse,
} from '../lib/hubApi';

interface PredictionsArenaViewProps {
  onNotify: (msg: string) => void;
}

export function PredictionsArenaView({ onNotify }: PredictionsArenaViewProps) {
  const { firebaseUser, account, signInWithGoogle, getIdToken, refreshAccount } = useAuth();
  const [feed, setFeed] = useState<PredictionsFeedResponse | null>(null);
  const [duels, setDuels] = useState<LiveDuelDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [betAmounts, setBetAmounts] = useState<Record<number, number>>({});
  const [duelBetAmounts, setDuelBetAmounts] = useState<Record<number, number>>({});
  const [busyId, setBusyId] = useState<number | null>(null);
  const [duelBusyId, setDuelBusyId] = useState<number | null>(null);

  const loadFeed = useCallback(async () => {
    setLoading(true);
    try {
      const token = firebaseUser ? await getIdToken() : null;
      const [data, duelsRes] = await Promise.all([
        fetchPredictionsFeed(),
        fetchLiveDuels(token).catch(() => ({ duels: [] })),
      ]);
      setFeed(data);
      setDuels(duelsRes.duels);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, [firebaseUser, getIdToken]);

  useEffect(() => {
    loadFeed();
  }, [loadFeed]);

  const handleBet = async (predictionId: number, choice: 'win' | 'loss') => {
    if (!firebaseUser) {
      await signInWithGoogle();
      return;
    }
    const token = await getIdToken();
    if (!token) return;
    const amount = Math.max(10, Number(betAmounts[predictionId] ?? 100));
    setBusyId(predictionId);
    try {
      await placePredictionBet(token, predictionId, { choice, amount });
      onNotify(`Wagered ${formatNumber(amount)} pts on ${choice.toUpperCase()}.`);
      await Promise.all([loadFeed(), refreshAccount()]);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to place wager.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDuelBet = async (duel: LiveDuelDto, side: 'a' | 'b') => {
    if (!firebaseUser) {
      await signInWithGoogle();
      return;
    }
    const token = await getIdToken();
    if (!token) return;
    const amount = Math.max(10, Number(duelBetAmounts[duel.id] ?? 100));
    setDuelBusyId(duel.id);
    try {
      await placeDuelBetApi(token, duel.id, side, amount);
      const pickedName = side === 'a' ? duel.playerAIgn : duel.playerBIgn;
      onNotify(`Backed ${pickedName} with ${formatNumber(amount)} pts!`);
      await Promise.all([loadFeed(), refreshAccount()]);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to place duel bet.');
    } finally {
      setDuelBusyId(null);
    }
  };

  const openDuels = duels.filter((d) => d.status === 'active' || d.status === 'pending');
  const openPreds = (feed?.predictions ?? []).filter((p) => p.status === 'open');
  const resolvedPreds = (feed?.predictions ?? []).filter((p) => p.status !== 'open');

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Predictions Feed */}
      <div className="space-y-6 lg:col-span-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-2xl font-bold text-white">
              Viewer Predictions Arena
            </h2>
            <p className="text-xs text-slate-400">
              Wager virtual community points on live streamer matches. Markets resolve automatically
              when the next archived match completes.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {firebaseUser && (
              <span className="font-mono text-xs font-semibold text-amber-400 tabular-nums">
                Balance: {formatNumber(account?.points ?? 1000)} pts
              </span>
            )}
            <button
              type="button"
              onClick={loadFeed}
              className="inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-[#121720] px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        </div>

        {/* Live Duels Betting */}
        {openDuels.length > 0 && (
          <section className="rounded-xl border border-amber-500/25 bg-[#121720] p-6 space-y-4">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/[0.06]">
              <div className="flex items-center gap-2">
                <Swords className="h-4 w-4 text-amber-400" />
                <h3 className="font-display text-xl font-bold text-white">
                  Live Streamer Duels ({openDuels.length})
                </h3>
              </div>
              <Link
                to="/studio/overlays"
                className="text-xs font-semibold text-amber-400 hover:text-amber-300"
              >
                Create a duel →
              </Link>
            </div>

            <div className="divide-y divide-white/[0.06]">
              {openDuels.map((duel) => {
                const wager = duelBetAmounts[duel.id] ?? 100;
                return (
                  <div key={duel.id} className="py-4 first:pt-0 last:pb-0 space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-semibold text-white">
                          {duel.title}{' '}
                          <span className="font-mono text-[11px] uppercase text-amber-400">
                            · {duel.metric.replace(/_/g, ' ')}
                          </span>
                        </p>
                        <p className="mt-0.5 font-mono text-xs text-slate-300 tabular-nums">
                          <span className="text-amber-300 font-semibold">{duel.playerAIgn}</span> (
                          {duel.scoreA}) vs{' '}
                          <span className="text-sky-300 font-semibold">{duel.playerBIgn}</span> (
                          {duel.scoreB}) · Pool {formatNumber(duel.totalPool)} pts
                        </p>
                      </div>
                      <a
                        href={`/overlay/duel/${duel.slug}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-mono text-[11px] text-slate-400 hover:text-amber-400"
                      >
                        OBS View <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>

                    <div className="space-y-1">
                      <div className="flex justify-between font-mono text-[11px] tabular-nums">
                        <span className="text-amber-300">
                          {duel.playerAIgn} · {duel.pctA}% ({formatNumber(duel.poolA)} pts)
                        </span>
                        <span className="text-sky-300">
                          {duel.playerBIgn} · {duel.pctB}% ({formatNumber(duel.poolB)} pts)
                        </span>
                      </div>
                      <div className="flex h-2 w-full overflow-hidden rounded-full bg-sky-500/50">
                        <div className="h-full bg-amber-400" style={{ width: `${duel.pctA}%` }} />
                      </div>
                    </div>

                    {duel.myBet ? (
                      <p className="font-mono text-xs text-emerald-400">
                        Wager locked: {formatNumber(duel.myBet.amount)} pts on{' '}
                        {duel.myBet.pickedSide === 'a' ? duel.playerAIgn : duel.playerBIgn}.
                      </p>
                    ) : (
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="number"
                          min={10}
                          max={50000}
                          step={50}
                          value={wager}
                          onChange={(e) =>
                            setDuelBetAmounts((prev) => ({
                              ...prev,
                              [duel.id]: Number(e.target.value) || 100,
                            }))
                          }
                          className="h-8 w-24 rounded-md border border-white/10 bg-[#0A0D12] px-2.5 font-mono text-xs text-white tabular-nums"
                        />
                        <button
                          type="button"
                          disabled={duelBusyId === duel.id}
                          onClick={() => handleDuelBet(duel, 'a')}
                          className="h-8 rounded-md border border-amber-500/40 bg-amber-500/15 px-3 text-xs font-semibold text-amber-300 hover:bg-amber-500/25 whitespace-nowrap cursor-pointer"
                        >
                          Back {duel.playerAIgn}
                        </button>
                        <button
                          type="button"
                          disabled={duelBusyId === duel.id}
                          onClick={() => handleDuelBet(duel, 'b')}
                          className="h-8 rounded-md border border-sky-500/40 bg-sky-500/15 px-3 text-xs font-semibold text-sky-300 hover:bg-sky-500/25 whitespace-nowrap cursor-pointer"
                        >
                          Back {duel.playerBIgn}
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Open Markets */}
        <section className="rounded-xl border border-white/[0.08] bg-[#121720] p-6">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/[0.06]">
            <h3 className="font-display text-xl font-bold text-white">
              Open Markets ({openPreds.length})
            </h3>
            <Link
              to="/studio/engagement"
              className="text-xs font-semibold text-amber-400 hover:text-amber-300"
            >
              Host a prediction →
            </Link>
          </div>

          {loading && !feed ? (
            <div className="py-8 text-center text-xs text-slate-400">Loading predictions...</div>
          ) : openPreds.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400">
              No open prediction markets right now. Check back when streamers go live on{' '}
              <Link to="/live" className="text-amber-400 hover:underline">
                /live
              </Link>
              .
            </div>
          ) : (
            <div className="divide-y divide-white/[0.06]">
              {openPreds.map((pred) => {
                const totalPool = pred.winPool + pred.lossPool;
                const winPct = totalPool > 0 ? Math.round((pred.winPool / totalPool) * 100) : 50;
                const wager = betAmounts[pred.id] ?? 100;

                return (
                  <div key={pred.id} className="py-4 space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-semibold text-white">{pred.title}</p>
                        <p className="mt-0.5 font-mono text-xs text-slate-400 tabular-nums">
                          {pred.totalBettors} bets · Pool {formatNumber(totalPool)} pts ·{' '}
                          <Link
                            to={`/p/${pred.copsUserId}`}
                            className="text-amber-400 hover:underline"
                          >
                            Player #{pred.copsUserId}
                          </Link>
                        </p>
                      </div>
                      <span className="font-mono text-xs font-semibold text-amber-400">OPEN</span>
                    </div>

                    <div className="space-y-1">
                      <div className="flex justify-between font-mono text-[11px] tabular-nums">
                        <span className="text-emerald-400">
                          WIN · {formatNumber(pred.winPool)} pts ({winPct}%)
                        </span>
                        <span className="text-red-400">
                          LOSS · {formatNumber(pred.lossPool)} pts ({100 - winPct}%)
                        </span>
                      </div>
                      <div className="flex h-2 w-full overflow-hidden rounded-full bg-red-500/40">
                        <div className="h-full bg-emerald-500" style={{ width: `${winPct}%` }} />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="number"
                        min={10}
                        max={50000}
                        step={50}
                        value={wager}
                        onChange={(e) =>
                          setBetAmounts((prev) => ({
                            ...prev,
                            [pred.id]: Number(e.target.value) || 100,
                          }))
                        }
                        className="h-8 w-24 rounded-md border border-white/10 bg-[#0A0D12] px-2.5 font-mono text-xs text-white"
                      />
                      <button
                        type="button"
                        disabled={busyId === pred.id}
                        onClick={() => handleBet(pred.id, 'win')}
                        className="h-8 rounded-md border border-emerald-500/40 bg-emerald-500/20 px-3 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/30 cursor-pointer"
                      >
                        Bet WIN
                      </button>
                      <button
                        type="button"
                        disabled={busyId === pred.id}
                        onClick={() => handleBet(pred.id, 'loss')}
                        className="h-8 rounded-md border border-red-500/40 bg-red-500/20 px-3 text-xs font-semibold text-red-300 hover:bg-red-500/30 cursor-pointer"
                      >
                        Bet LOSS
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Resolved History */}
        {resolvedPreds.length > 0 && (
          <section className="rounded-xl border border-white/[0.08] bg-[#121720] p-6">
            <h3 className="font-display text-xl font-bold text-white pb-3 border-b border-white/[0.06]">
              Recent Resolved Markets
            </h3>
            <div className="divide-y divide-white/[0.06]">
              {resolvedPreds.slice(0, 10).map((pred) => {
                const totalPool = pred.winPool + pred.lossPool;
                return (
                  <div key={pred.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-xs">
                    <div className="min-w-0">
                      <p className="font-medium text-slate-200">{pred.title}</p>
                      <p className="font-mono text-[11px] text-slate-500 tabular-nums">
                        {pred.totalBettors} bets · {formatNumber(totalPool)} pts pool
                      </p>
                    </div>
                    <span
                      className={`font-mono font-semibold ${
                        pred.outcome === 'win' ? 'text-emerald-400' : 'text-red-400'
                      }`}
                    >
                      RESOLVED {pred.outcome?.toUpperCase()}
                    </span>
                  </div>
                );
              })}
            </div>
          </section>
        )}
      </div>

      {/* Global Points Leaderboard */}
      <aside className="lg:col-span-4">
        <div className="rounded-xl border border-white/[0.08] bg-[#121720] p-5">
          <div className="flex items-center gap-2">
            <Trophy className="h-4 w-4 text-amber-400" />
            <h3 className="font-display text-xl font-bold text-white">Global Points Leaderboard</h3>
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Top community predictors by virtual points balance.
          </p>
          <div className="mt-4 divide-y divide-white/[0.06]">
            {(feed?.pointsLeaderboard ?? []).length === 0 ? (
              <p className="py-4 text-xs text-slate-500">
                Sign in to claim your starting 1,000 community points.
              </p>
            ) : (
              feed!.pointsLeaderboard.map((u, idx) => (
                <div key={u.uid} className="flex items-center justify-between py-2.5 text-xs">
                  <span className="truncate text-slate-200">
                    <span className="mr-2 font-mono text-slate-500 tabular-nums">#{idx + 1}</span>
                    {u.displayName}
                  </span>
                  <span className="ml-2 font-mono font-semibold text-amber-400 tabular-nums shrink-0">
                    {formatNumber(u.points)} pts
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </aside>
    </div>
  );
}
