import { Link } from 'react-router-dom';
import { Coins, Dices, Swords } from 'lucide-react';
import type {
  LiveDuelDto,
  LiveStreamerItem,
  PredictionItem,
  RouletteConfigResponse,
} from '../../lib/hubApi';
import { formatNumber } from '../../lib/constants';

interface LivePlayBetTabProps {
  spotlight: LiveStreamerItem;
  spotlightPredictions: PredictionItem[];
  spotlightDuels: LiveDuelDto[];
  spotlightRoulette: RouletteConfigResponse | null;
  account: { points: number } | null;
  predStake: number;
  onPredStakeChange: (amt: number) => void;
  predBusyId: number | null;
  duelBusyId: number | null;
  rouletteSpinning: boolean;
  isSignedIn: boolean;
  onQuickBet: (predictionId: number, choice: 'win' | 'loss') => void;
  onDuelBet: (duel: LiveDuelDto, side: 'a' | 'b') => void;
  onRouletteSpin: () => void;
}

export function LivePlayBetTab({
  spotlight,
  spotlightPredictions,
  spotlightDuels,
  spotlightRoulette,
  account,
  predStake,
  onPredStakeChange,
  predBusyId,
  duelBusyId,
  rouletteSpinning,
  isSignedIn,
  onQuickBet,
  onDuelBet,
  onRouletteSpin,
}: LivePlayBetTabProps) {
  const hasAny =
    spotlightPredictions.length > 0 ||
    spotlightDuels.length > 0 ||
    Boolean(spotlightRoulette);

  if (!hasAny) {
    return (
      <div className="rounded-xl border border-white/[0.08] bg-[#121720] p-5 text-center text-xs text-slate-400">
        No active predictions, live duels, or chat roulette for {spotlight.displayName} right now.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Active Streamer Predictions Widget */}
      {spotlightPredictions.length > 0 && (
        <div className="rounded-xl border border-amber-500/30 bg-[#121720] p-5 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Coins className="h-4 w-4 text-amber-400" />
              <h3 className="font-display text-lg font-bold text-white">Active Prediction</h3>
            </div>
            <Link
              to="/community/predictions"
              className="text-[11px] font-medium text-amber-400 hover:text-amber-300"
            >
              All Markets →
            </Link>
          </div>

          {account && (
            <div className="flex items-center justify-between rounded-md bg-[#0A0D12] px-3 py-1.5 text-[11px]">
              <span className="text-slate-400">Your balance</span>
              <span className="font-mono font-semibold text-amber-400 tabular-nums">
                {formatNumber(account.points)} pts
              </span>
            </div>
          )}

          <div className="flex items-center gap-1.5">
            {[50, 100, 250, 500].map((amt) => (
              <button
                key={amt}
                type="button"
                onClick={() => onPredStakeChange(amt)}
                className={`flex-1 rounded py-1 font-mono text-[11px] font-semibold transition-colors cursor-pointer ${
                  predStake === amt
                    ? 'bg-amber-500 text-[#0A0D12]'
                    : 'border border-white/10 bg-[#0A0D12] text-slate-300 hover:text-white'
                }`}
              >
                {amt}
              </button>
            ))}
          </div>

          <div className="space-y-3">
            {spotlightPredictions.map((pred) => {
              const total = pred.winPool + pred.lossPool;
              const winPct = total > 0 ? Math.round((pred.winPool / total) * 100) : 50;
              return (
                <div
                  key={pred.id}
                  className="rounded-lg border border-white/[0.07] bg-[#0A0D12] p-3 space-y-2.5"
                >
                  <p className="text-xs font-semibold text-white">{pred.title}</p>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between font-mono text-[10px] tabular-nums">
                      <span className="text-emerald-400">
                        WIN {winPct}% ({formatNumber(pred.winPool)})
                      </span>
                      <span className="text-red-400">
                        LOSS {100 - winPct}% ({formatNumber(pred.lossPool)})
                      </span>
                    </div>
                    <div className="flex h-1.5 overflow-hidden rounded-full bg-red-500/35">
                      <div
                        className="bg-emerald-400 transition-all"
                        style={{ width: `${winPct}%` }}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={predBusyId === pred.id}
                      onClick={() => onQuickBet(pred.id, 'win')}
                      className="rounded-md bg-emerald-500/20 border border-emerald-500/40 py-1.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/30 disabled:opacity-50 cursor-pointer"
                    >
                      Bet WIN ({predStake})
                    </button>
                    <button
                      type="button"
                      disabled={predBusyId === pred.id}
                      onClick={() => onQuickBet(pred.id, 'loss')}
                      className="rounded-md bg-red-500/20 border border-red-500/40 py-1.5 text-xs font-semibold text-red-300 hover:bg-red-500/30 disabled:opacity-50 cursor-pointer"
                    >
                      Bet LOSS ({predStake})
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Live Duel Betting Widget */}
      {spotlightDuels.length > 0 && (
        <div className="rounded-xl border border-amber-500/30 bg-[#121720] p-5 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Swords className="h-4 w-4 text-amber-400" />
              <h3 className="font-display text-lg font-bold text-white">Live Duel</h3>
            </div>
            <Link
              to="/community/predictions"
              className="text-[11px] font-medium text-amber-400 hover:text-amber-300"
            >
              All Duels →
            </Link>
          </div>

          {spotlightDuels.map((duel) => (
            <div
              key={duel.id}
              className="rounded-lg border border-white/[0.07] bg-[#0A0D12] p-3 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-white truncate">{duel.title}</p>
                <span className="font-mono text-[10px] uppercase text-amber-400 shrink-0">
                  {duel.metric.replace(/_/g, ' ')}
                </span>
              </div>

              <div className="flex items-center justify-between font-mono text-xs font-bold tabular-nums">
                <span className="text-amber-300">
                  {duel.playerAIgn}: {duel.scoreA}
                </span>
                <span className="text-sky-300">
                  {duel.playerBIgn}: {duel.scoreB}
                </span>
              </div>

              <div className="space-y-1">
                <div className="flex justify-between font-mono text-[10px] tabular-nums text-slate-400">
                  <span>{duel.pctA}%</span>
                  <span>Pool {formatNumber(duel.totalPool)} pts</span>
                  <span>{duel.pctB}%</span>
                </div>
                <div className="flex h-1.5 overflow-hidden rounded-full bg-sky-500/50">
                  <div className="bg-amber-400" style={{ width: `${duel.pctA}%` }} />
                </div>
              </div>

              {duel.myBet ? (
                <p className="rounded bg-amber-500/15 px-2.5 py-1.5 text-center font-mono text-[11px] font-semibold text-amber-300">
                  Backed {duel.myBet.pickedSide === 'a' ? duel.playerAIgn : duel.playerBIgn} (
                  {formatNumber(duel.myBet.amount)} pts)
                </p>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={duelBusyId === duel.id}
                    onClick={() => onDuelBet(duel, 'a')}
                    className="rounded-md bg-amber-500/20 border border-amber-500/40 py-1.5 text-xs font-semibold text-amber-300 hover:bg-amber-500/30 disabled:opacity-50 cursor-pointer truncate px-1"
                  >
                    Bet {duel.playerAIgn} ({predStake})
                  </button>
                  <button
                    type="button"
                    disabled={duelBusyId === duel.id}
                    onClick={() => onDuelBet(duel, 'b')}
                    className="rounded-md bg-sky-500/20 border border-sky-500/40 py-1.5 text-xs font-semibold text-sky-300 hover:bg-sky-500/30 disabled:opacity-50 cursor-pointer truncate px-1"
                  >
                    Bet {duel.playerBIgn} ({predStake})
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Chat Roulette Spin Wheel Panel */}
      {spotlightRoulette && (
        <div className="rounded-xl border border-amber-500/25 bg-[#121720] p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Dices className="h-4 w-4 text-amber-400" />
              <h3 className="font-display text-lg font-bold text-white">Chat Roulette</h3>
            </div>
            <span className="font-mono text-[11px] font-semibold text-amber-400">
              {formatNumber(spotlightRoulette.spinCostPoints)} pts
            </span>
          </div>
          <p className="text-xs text-slate-400">
            Spin {spotlight.displayName}&apos;s live loadout wheel ({spotlightRoulette.options.length}{' '}
            options).
          </p>
          {spotlightRoulette.recentSpins[0] &&
            spotlightRoulette.recentSpins[0].status === 'active' && (
              <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-2.5 text-xs">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-amber-400">
                  Current Challenge (by {spotlightRoulette.recentSpins[0].triggeredByName})
                </p>
                <p className="mt-0.5 font-semibold text-white">
                  {spotlightRoulette.recentSpins[0].option.label}
                </p>
              </div>
            )}
          <button
            type="button"
            disabled={rouletteSpinning}
            onClick={onRouletteSpin}
            className="w-full rounded-md bg-amber-500 py-2 text-xs font-semibold text-[#0A0D12] hover:bg-amber-400 disabled:opacity-50 cursor-pointer"
          >
            {rouletteSpinning
              ? 'Spinning...'
              : !isSignedIn
                ? 'Sign In to Spin Roulette'
                : `Spin Wheel (${formatNumber(spotlightRoulette.spinCostPoints)} pts)`}
          </button>
        </div>
      )}
    </div>
  );
}
