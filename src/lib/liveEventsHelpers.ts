// Pure, deterministic helpers for Streamer Live Events & OBS Overlay Suite (6 Formats)
// Shared across backend evaluators, frontend overlays/controls, and unit tests.

export interface RawWeaponStat {
  weapon_id?: number;
  name: string;
  k: number;
  a?: number;
  h: number;
}

export interface WeaponMarathonTarget {
  weapon: string;
  metric: 'kills' | 'headshots';
  target: number;
}

export interface WeaponMarathonProgressItem {
  weapon: string;
  metric: 'kills' | 'headshots';
  target: number;
  current: number;
  baseline: number;
  pct: number;
  completed: boolean;
}

export interface WeaponMarathonPreset {
  id: string;
  name: string;
  description: string;
  targets: WeaponMarathonTarget[];
}

export const MARATHON_PRESETS: WeaponMarathonPreset[] = [
  {
    id: 'pistol_to_sniper',
    name: 'Pistol to Sniper',
    description: 'Climb from Deagle through MP5 and AK-47 to URatio.',
    targets: [
      { weapon: 'Deagle', metric: 'kills', target: 10 },
      { weapon: 'MP5', metric: 'kills', target: 15 },
      { weapon: 'AK-47', metric: 'kills', target: 20 },
      { weapon: 'URatio', metric: 'kills', target: 10 },
    ],
  },
  {
    id: 'all_rifles_15k',
    name: 'All Rifles 15K',
    description: '15 kills each across the core competitive rifle meta.',
    targets: [
      { weapon: 'AK-47', metric: 'kills', target: 15 },
      { weapon: 'M4', metric: 'kills', target: 15 },
      { weapon: 'SA58', metric: 'kills', target: 15 },
      { weapon: 'HK417', metric: 'kills', target: 15 },
      { weapon: 'AUG', metric: 'kills', target: 15 },
    ],
  },
  {
    id: 'headshot_marathon',
    name: 'Headshot Marathon',
    description: 'Precision-only headshot race across iconic weapons.',
    targets: [
      { weapon: 'Deagle', metric: 'headshots', target: 8 },
      { weapon: 'AK-47', metric: 'headshots', target: 15 },
      { weapon: 'M4', metric: 'headshots', target: 15 },
      { weapon: 'SG 551', metric: 'headshots', target: 12 },
    ],
  },
];

export function normalizeWeaponKey(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/** Find matching weapon stat row with exact-normalized match first, then substring fallback. */
export function findWeaponMetricValue(
  weapons: RawWeaponStat[],
  weaponName: string,
  metric: 'kills' | 'headshots'
): number {
  const targetKey = normalizeWeaponKey(weaponName);
  if (!targetKey || !Array.isArray(weapons) || weapons.length === 0) return 0;

  let matched = weapons.find((w) => normalizeWeaponKey(w.name) === targetKey);
  if (!matched) {
    matched = weapons.find((w) => {
      const k = normalizeWeaponKey(w.name);
      return k.includes(targetKey) || targetKey.includes(k);
    });
  }
  if (!matched) return 0;
  const val = metric === 'headshots' ? matched.h : matched.k;
  return Number.isFinite(val) ? Math.max(0, Math.floor(val)) : 0;
}

export function computeWeaponMarathonProgress(
  targets: WeaponMarathonTarget[],
  baselineWeapons: RawWeaponStat[],
  currentWeapons: RawWeaponStat[]
): {
  items: WeaponMarathonProgressItem[];
  completedCount: number;
  totalTargets: number;
  allCompleted: boolean;
  overallPct: number;
} {
  const items: WeaponMarathonProgressItem[] = targets.map((t) => {
    const safeTarget = Math.max(1, Math.floor(t.target));
    const baseline = findWeaponMetricValue(baselineWeapons, t.weapon, t.metric);
    const currentTotal = findWeaponMetricValue(currentWeapons, t.weapon, t.metric);
    const delta = Math.max(0, currentTotal - baseline);
    const pct = Math.min(100, Math.round((delta / safeTarget) * 100));
    return {
      weapon: t.weapon,
      metric: t.metric,
      target: safeTarget,
      current: delta,
      baseline,
      pct,
      completed: delta >= safeTarget,
    };
  });

  const completedCount = items.filter((i) => i.completed).length;
  const totalTargets = items.length;
  const overallPct =
    totalTargets > 0
      ? Math.round(items.reduce((sum, i) => sum + i.pct, 0) / totalTargets)
      : 0;

  return {
    items,
    completedCount,
    totalTargets,
    allCompleted: totalTargets > 0 && completedCount === totalTargets,
    overallPct,
  };
}

// ============================================================================
// Deliverable 2: Live Duel Betting Payout Calculator (Pure)
// ============================================================================
export interface DuelBetInput {
  id: number;
  userUid: string;
  pickedSide: 'a' | 'b';
  amount: number;
}

export interface DuelBetPayout {
  betId: number;
  userUid: string;
  payout: number;
}

export function computeDuelBetPayouts(
  bets: DuelBetInput[],
  winnerSide: 'a' | 'b' | 'draw'
): DuelBetPayout[] {
  if (bets.length === 0) return [];
  if (winnerSide === 'draw') {
    return bets.map((b) => ({ betId: b.id, userUid: b.userUid, payout: b.amount }));
  }

  const totalPool = bets.reduce((s, b) => s + Math.max(0, b.amount), 0);
  const winners = bets.filter((b) => b.pickedSide === winnerSide);
  const winningPool = winners.reduce((s, b) => s + Math.max(0, b.amount), 0);

  return winners.map((b) => {
    const share =
      winningPool > 0
        ? Math.max(b.amount * 2, Math.round((b.amount / winningPool) * totalPool))
        : b.amount * 2;
    return { betId: b.id, userUid: b.userUid, payout: share };
  });
}

// ============================================================================
// Deliverable 3: Chat Roulette Loadout Wheel + Auto-Proof
// ============================================================================
export type RouletteVerifyType = 'weapon_kills' | 'min_rating' | 'win_match' | 'manual';

export interface RouletteOption {
  id: string;
  label: string;
  verify_type: RouletteVerifyType;
  weapon?: string;
  target?: number;
}

export const DEFAULT_ROULETTE_OPTIONS: RouletteOption[] = [
  { id: 'deagle_5k', label: 'Deagle Only · 5+ Kills', verify_type: 'weapon_kills', weapon: 'Deagle', target: 5 },
  { id: 'mp5_8k', label: 'MP5 Rush · 8+ Kills', verify_type: 'weapon_kills', weapon: 'MP5', target: 8 },
  { id: 'uratio_6k', label: 'URatio Scope · 6+ Kills', verify_type: 'weapon_kills', weapon: 'URatio', target: 6 },
  { id: 'carry_130', label: 'Drop 1.30+ C-Ops Rating', verify_type: 'min_rating', target: 1.3 },
  { id: 'must_win', label: 'Must Win Next Match', verify_type: 'win_match', target: 1 },
  { id: 'no_armor_manual', label: 'No Kevlar First 3 Rounds', verify_type: 'manual' },
];

export interface RouletteMatchEvalContext {
  won: boolean;
  finalRating: number | null;
  baselineWeapons: RawWeaponStat[];
  currentWeapons: RawWeaponStat[];
}

export function evaluateRouletteOutcome(
  option: RouletteOption,
  ctx: RouletteMatchEvalContext
): 'passed' | 'failed' | 'manual_pending' {
  switch (option.verify_type) {
    case 'weapon_kills': {
      const target = Math.max(1, Math.floor(option.target ?? 5));
      const base = findWeaponMetricValue(ctx.baselineWeapons, option.weapon ?? '', 'kills');
      const cur = findWeaponMetricValue(ctx.currentWeapons, option.weapon ?? '', 'kills');
      return cur - base >= target ? 'passed' : 'failed';
    }
    case 'min_rating': {
      const minRating = Number(option.target ?? 1.25);
      return (ctx.finalRating ?? 0) >= minRating ? 'passed' : 'failed';
    }
    case 'win_match':
      return ctx.won ? 'passed' : 'failed';
    case 'manual':
    default:
      return 'manual_pending';
  }
}

// ============================================================================
// Deliverable 4: High-Stakes Gauntlet & Session Death-Tax Counter
// ============================================================================
export type GauntletType = 'win_streak' | 'rating_streak' | 'death_tax';

export interface GauntletMatchSample {
  won: boolean;
  deaths: number;
  finalRating: number | null;
}

export interface GauntletEvalResult {
  currentProgress: number;
  sessionDeaths: number;
  resetCount: number;
  completed: boolean;
  debtTotal: number;
}

export function evaluateGauntletMatches(
  gauntletType: GauntletType,
  targetCount: number,
  minRating: number,
  taxPerDeath: number,
  chronologicalMatches: GauntletMatchSample[]
): GauntletEvalResult {
  const safeTarget = Math.max(1, Math.floor(targetCount));
  const safeTax = Math.max(1, Math.floor(taxPerDeath));

  if (gauntletType === 'death_tax') {
    const sessionDeaths = chronologicalMatches.reduce((s, m) => s + Math.max(0, m.deaths), 0);
    return {
      currentProgress: sessionDeaths,
      sessionDeaths,
      resetCount: 0,
      completed: false,
      debtTotal: sessionDeaths * safeTax,
    };
  }

  let streak = 0;
  let resets = 0;
  let completed = false;
  let sessionDeaths = 0;

  for (const m of chronologicalMatches) {
    sessionDeaths += Math.max(0, m.deaths);
    const passed =
      gauntletType === 'win_streak'
        ? Boolean(m.won)
        : (m.finalRating ?? 0) >= minRating;

    if (passed) {
      streak += 1;
      if (streak >= safeTarget) {
        completed = true;
        break;
      }
    } else {
      if (streak > 0) {
        resets += 1;
      }
      streak = 0;
    }
  }

  return {
    currentProgress: streak,
    sessionDeaths,
    resetCount: resets,
    completed,
    debtTotal: 0,
  };
}

// ============================================================================
// Deliverable 6: Live Chat Hype Meter (Rolling 60s Window + 15s User Cooldown)
// ============================================================================
export interface HypeEventEntry {
  timestamp: number;
  points: number;
  userKey: string;
  displayName: string;
  source: string;
}

export interface HypeMeterSnapshot {
  streamerId: number;
  currentScore: number;
  threshold: number;
  percent: number;
  triggered: boolean;
  triggeredRecently: boolean;
  unlockChallengeText: string;
  topChatter: { name: string; count: number } | null;
  recentBurstCount: number;
  cooldownRemainingSec: number;
}

export class RollingHypeTracker {
  private eventsByStreamer = new Map<number, HypeEventEntry[]>();
  private sessionCountsByStreamer = new Map<number, Map<string, { name: string; count: number }>>();
  private userLastHypeAt = new Map<string, number>();
  private lastBurstAtByStreamer = new Map<number, number>();

  private readonly windowMs: number;
  private readonly userCooldownMs: number;
  private readonly burstDisplayMs: number;

  constructor(options?: { windowMs?: number; userCooldownMs?: number; burstDisplayMs?: number }) {
    this.windowMs = options?.windowMs ?? 60_000;
    this.userCooldownMs = options?.userCooldownMs ?? 15_000;
    this.burstDisplayMs = options?.burstDisplayMs ?? 15_000;
  }

  private prune(streamerId: number, now: number): HypeEventEntry[] {
    const list = this.eventsByStreamer.get(streamerId) ?? [];
    const cutoff = now - this.windowMs;
    const active = list.filter((e) => e.timestamp >= cutoff);
    if (active.length === 0) {
      this.eventsByStreamer.delete(streamerId);
    } else {
      this.eventsByStreamer.set(streamerId, active);
    }
    return active;
  }

  public recordHype(params: {
    streamerId: number;
    userKey: string;
    displayName: string;
    points: number;
    source: string;
    threshold?: number;
    enforceUserCooldown?: boolean;
    now?: number;
  }): {
    accepted: boolean;
    cooldownRemainingSec: number;
    currentScore: number;
    justTriggered: boolean;
  } {
    const now = params.now ?? Date.now();
    const cooldownKey = `${params.streamerId}:${params.userKey.toLowerCase()}`;

    if (params.enforceUserCooldown) {
      const last = this.userLastHypeAt.get(cooldownKey) ?? 0;
      const elapsed = now - last;
      if (elapsed < this.userCooldownMs) {
        const active = this.prune(params.streamerId, now);
        const currentScore = active.reduce((s, e) => s + e.points, 0);
        return {
          accepted: false,
          cooldownRemainingSec: Math.ceil((this.userCooldownMs - elapsed) / 1000),
          currentScore,
          justTriggered: false,
        };
      }
      this.userLastHypeAt.set(cooldownKey, now);
    }

    const active = this.prune(params.streamerId, now);
    const prevScore = active.reduce((s, e) => s + e.points, 0);

    const entry: HypeEventEntry = {
      timestamp: now,
      points: Math.max(1, Math.round(params.points)),
      userKey: params.userKey,
      displayName: params.displayName.slice(0, 32) || 'Viewer',
      source: params.source,
    };
    active.push(entry);
    this.eventsByStreamer.set(params.streamerId, active);

    // Track session top chatter
    let sessionMap = this.sessionCountsByStreamer.get(params.streamerId);
    if (!sessionMap) {
      sessionMap = new Map();
      this.sessionCountsByStreamer.set(params.streamerId, sessionMap);
    }
    const keyLower = params.userKey.toLowerCase();
    const cur = sessionMap.get(keyLower) ?? { name: entry.displayName, count: 0 };
    cur.count += 1;
    cur.name = entry.displayName;
    sessionMap.set(keyLower, cur);

    const nextScore = prevScore + entry.points;
    const threshold = Math.max(10, params.threshold ?? 100);
    const lastBurst = this.lastBurstAtByStreamer.get(params.streamerId) ?? 0;
    let justTriggered = false;
    if (nextScore >= threshold && now - lastBurst >= this.burstDisplayMs) {
      this.lastBurstAtByStreamer.set(params.streamerId, now);
      justTriggered = true;
    }

    return {
      accepted: true,
      cooldownRemainingSec: 0,
      currentScore: nextScore,
      justTriggered,
    };
  }

  public getSnapshot(
    streamerId: number,
    threshold = 100,
    unlockChallengeText = 'Chat Unlocked: Deagle Only Next Round!',
    now = Date.now()
  ): HypeMeterSnapshot {
    const safeThreshold = Math.max(10, threshold);
    const active = this.prune(streamerId, now);
    const currentScore = active.reduce((s, e) => s + e.points, 0);
    const percent = Math.min(100, Math.round((currentScore / safeThreshold) * 100));
    const lastBurst = this.lastBurstAtByStreamer.get(streamerId) ?? 0;
    const triggeredRecently = lastBurst > 0 && now - lastBurst < this.burstDisplayMs;
    const triggered = percent >= 100 || triggeredRecently;

    const sessionMap = this.sessionCountsByStreamer.get(streamerId);
    let topChatter: { name: string; count: number } | null = null;
    if (sessionMap) {
      for (const item of sessionMap.values()) {
        if (!topChatter || item.count > topChatter.count) {
          topChatter = { ...item };
        }
      }
    }

    return {
      streamerId,
      currentScore,
      threshold: safeThreshold,
      percent,
      triggered,
      triggeredRecently,
      unlockChallengeText,
      topChatter,
      recentBurstCount: active.length,
      cooldownRemainingSec: triggeredRecently
        ? Math.ceil((this.burstDisplayMs - (now - lastBurst)) / 1000)
        : 0,
    };
  }

  public resetStreamer(streamerId: number): void {
    this.eventsByStreamer.delete(streamerId);
    this.sessionCountsByStreamer.delete(streamerId);
    this.lastBurstAtByStreamer.delete(streamerId);
  }
}
