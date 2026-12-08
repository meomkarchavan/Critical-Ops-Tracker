/**
 * Critical Ops Rating, Lobby Difficulty & Consistency Score Formula.
 *
 * Calibrated around 1.00 for an average game:
 *   0.70 KPR, 0.70 DPR, 0.20 APR, 75 ADR at 50% win rate -> 1.00
 *
 * Bounded strictly to [0.10, 2.50].
 */

export const RATING_CONSTANTS = {
  ADR_WEIGHT: 0.0073,
  KPR_WEIGHT: 0.3591,
  DPR_WEIGHT: -0.5329,
  APR_WEIGHT: 0.2372,
  // Calibrated intercept so (0.70 KPR, 0.70 DPR, 0.20 APR, 75 ADR) at 50% win rate = 1.00
  INTERCEPT: 0.5167,
  WIN_BONUS: 0.06,
  LOSS_PENALTY: -0.04,
  MIN_RATING: 0.1,
  MAX_RATING: 2.5,
  MIN_LOBBY_MULTIPLIER: 0.9,
  MAX_LOBBY_MULTIPLIER: 1.12,
  LOBBY_MMR_DIVISOR: 2500,
  MIN_LOBBY_SAMPLES: 6,
  MIN_COMPLETE_ROUNDS: 5,
} as const;

export interface MatchRatingInput {
  kills: number;
  deaths: number;
  assists: number;
  damageDealt: number;
  scoreTeam0: number;
  scoreTeam1: number;
  won: boolean;
  leftMatch: boolean;
  lobbyAvgMmr?: number | null;
  playerMmr?: number | null;
}

export interface ComputedMatchRating {
  rounds: number;
  kpr: number;
  dpr: number;
  apr: number;
  adr: number;
  rawRating: number;
  lobbyAvgMmr: number | null;
  lobbyMultiplier: number;
  finalRating: number;
  isIncomplete: boolean;
}

export type ConsistencyTier = 'Rock Solid' | 'Steady' | 'Streaky' | 'Volatile';

export interface ConsistencyResult {
  score: number;
  stdDev: number;
  tier: ConsistencyTier;
  sampleSize: number;
}

export type LobbyAdvantage = 'Underdog' | 'Even' | 'Favored';

export function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export function roundTo(value: number, decimals = 2): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

/**
 * Derive mean cached MMR of players in a match.
 * Gracefully degrades to null (neutral 1.00 multiplier) when fewer than 6 players have cached MMR.
 */
export function computeLobbyAvgMmr(mmrValues: Array<number | null | undefined>): number | null {
  const valid = mmrValues.filter(
    (v): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0
  );
  if (valid.length < RATING_CONSTANTS.MIN_LOBBY_SAMPLES) {
    return null;
  }
  const sum = valid.reduce((acc, v) => acc + v, 0);
  return Math.round(sum / valid.length);
}

/**
 * Bounded lobby strength adjustment:
 *   clamp(1 + (lobbyAvgMmr - playerMmr) / 2500, 0.90, 1.12)
 */
export function computeLobbyMultiplier(
  lobbyAvgMmr: number | null | undefined,
  playerMmr: number | null | undefined
): number {
  if (
    typeof lobbyAvgMmr !== 'number' ||
    !Number.isFinite(lobbyAvgMmr) ||
    lobbyAvgMmr <= 0 ||
    typeof playerMmr !== 'number' ||
    !Number.isFinite(playerMmr) ||
    playerMmr <= 0
  ) {
    return 1.0;
  }
  const raw = 1 + (lobbyAvgMmr - playerMmr) / RATING_CONSTANTS.LOBBY_MMR_DIVISOR;
  return roundTo(
    clamp(raw, RATING_CONSTANTS.MIN_LOBBY_MULTIPLIER, RATING_CONSTANTS.MAX_LOBBY_MULTIPLIER),
    4
  );
}

export function getLobbyAdvantageLabel(
  lobbyAvgMmr: number | null | undefined,
  playerMmr: number | null | undefined
): LobbyAdvantage {
  if (
    typeof lobbyAvgMmr !== 'number' ||
    typeof playerMmr !== 'number' ||
    lobbyAvgMmr <= 0 ||
    playerMmr <= 0
  ) {
    return 'Even';
  }
  const diff = lobbyAvgMmr - playerMmr;
  if (diff >= 75) return 'Underdog';
  if (diff <= -75) return 'Favored';
  return 'Even';
}

export function computePlayerMatchRating(input: MatchRatingInput): ComputedMatchRating {
  const rawRounds = Math.max(0, Math.floor(input.scoreTeam0 || 0) + Math.floor(input.scoreTeam1 || 0));
  const rounds = Math.max(1, rawRounds);
  const isIncomplete =
    Boolean(input.leftMatch) || rawRounds < RATING_CONSTANTS.MIN_COMPLETE_ROUNDS;

  const kills = Math.max(0, input.kills || 0);
  const deaths = Math.max(0, input.deaths || 0);
  const assists = Math.max(0, input.assists || 0);
  const damage = Math.max(0, input.damageDealt || 0);

  const kpr = kills / rounds;
  const dpr = deaths / rounds;
  const apr = assists / rounds;
  const adr = damage / rounds;

  const winBonus = input.won ? RATING_CONSTANTS.WIN_BONUS : RATING_CONSTANTS.LOSS_PENALTY;
  const unclampedBase =
    RATING_CONSTANTS.ADR_WEIGHT * adr +
    RATING_CONSTANTS.KPR_WEIGHT * kpr +
    RATING_CONSTANTS.DPR_WEIGHT * dpr +
    RATING_CONSTANTS.APR_WEIGHT * apr +
    RATING_CONSTANTS.INTERCEPT +
    winBonus;

  const rawRating = clamp(
    unclampedBase,
    RATING_CONSTANTS.MIN_RATING,
    RATING_CONSTANTS.MAX_RATING
  );

  const lobbyAvgMmr =
    typeof input.lobbyAvgMmr === 'number' && input.lobbyAvgMmr > 0
      ? Math.round(input.lobbyAvgMmr)
      : null;
  const lobbyMultiplier = computeLobbyMultiplier(lobbyAvgMmr, input.playerMmr);
  const finalRating = roundTo(
    clamp(
      rawRating * lobbyMultiplier,
      RATING_CONSTANTS.MIN_RATING,
      RATING_CONSTANTS.MAX_RATING
    ),
    2
  );

  return {
    rounds,
    kpr: roundTo(kpr, 3),
    dpr: roundTo(dpr, 3),
    apr: roundTo(apr, 3),
    adr: roundTo(adr, 1),
    rawRating: roundTo(rawRating, 3),
    lobbyAvgMmr,
    lobbyMultiplier,
    finalRating,
    isIncomplete,
  };
}

export function getConsistencyTier(score: number): ConsistencyTier {
  if (score >= 80) return 'Rock Solid';
  if (score >= 60) return 'Steady';
  if (score >= 40) return 'Streaky';
  return 'Volatile';
}

/**
 * Rolling standard deviation sigma across up to last 20 completed ranked match ratings,
 * mapped to 0..100: clamp(round(100 - sigma * 160), 0, 100)
 */
export function computeConsistencyScore(
  completedRatings: number[]
): ConsistencyResult | null {
  const valid = completedRatings
    .filter((n) => typeof n === 'number' && Number.isFinite(n))
    .slice(0, 20);
  if (valid.length === 0) return null;

  const mean = valid.reduce((s, n) => s + n, 0) / valid.length;
  const variance = valid.reduce((s, n) => s + (n - mean) ** 2, 0) / valid.length;
  const stdDev = Math.sqrt(variance);
  const score = clamp(Math.round(100 - stdDev * 160), 0, 100);

  return {
    score,
    stdDev: roundTo(stdDev, 3),
    tier: getConsistencyTier(score),
    sampleSize: valid.length,
  };
}
