// Pure, deterministic Phase 2 helpers (shared across backend, frontend & unit tests)

// ============================================================================
// 1. Discord Webhook Validation (SSRF Protection)
// ============================================================================
const DISCORD_WEBHOOK_REGEX = /^https:\/\/(discord|discordapp)\.com\/api\/webhooks\/\d+\/[\w-]+$/;

export function isValidDiscordWebhookUrl(rawUrl: string | null | undefined): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!DISCORD_WEBHOOK_REGEX.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.hostname !== 'discord.com' && parsed.hostname !== 'discordapp.com') return false;
    if (parsed.username || parsed.password || parsed.port || parsed.search || parsed.hash) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function maskWebhookUrl(rawUrl: string | null | undefined): string | null {
  if (!rawUrl) return null;
  const match = rawUrl.match(/^(https:\/\/(?:discord|discordapp)\.com\/api\/webhooks\/\d+\/)([\w-]+)$/);
  if (!match) return null;
  const token = match[2];
  return `${match[1]}${token.slice(0, 6)}••••••`;
}

// ============================================================================
// 2. OBS Alert Settings Schema
// ============================================================================
export type AlertEventType =
  | 'rank_up'
  | 'new_peak_mmr'
  | 'win_streak'
  | 'big_match'
  | 'post_match_recap'
  | 'marathon_complete'
  | 'duel_complete'
  | 'roulette_result'
  | 'gauntlet_complete'
  | 'streamer_live'
  | 'shop_redemption'
  | 'queue_join'
  | 'viewer_picked'
  | 'rank_down'
  | 'new_registration';

export interface StreamerAlertSettings {
  rank_up: boolean;
  new_peak_mmr: boolean;
  win_streak: boolean;
  big_match: boolean;
  post_match_recap: boolean;
  shop_redemption: boolean;
  queue_join: boolean;
  new_registration: boolean;
}

export const DEFAULT_STREAMER_ALERT_SETTINGS: StreamerAlertSettings = {
  rank_up: true,
  new_peak_mmr: true,
  win_streak: true,
  big_match: true,
  post_match_recap: true,
  shop_redemption: true,
  queue_join: true,
  new_registration: false,
};

export function parseAlertSettings(json: string | null | undefined): StreamerAlertSettings {
  if (!json) return { ...DEFAULT_STREAMER_ALERT_SETTINGS };
  try {
    const parsed = JSON.parse(json) as Partial<StreamerAlertSettings>;
    return {
      rank_up: parsed.rank_up ?? DEFAULT_STREAMER_ALERT_SETTINGS.rank_up,
      new_peak_mmr: parsed.new_peak_mmr ?? DEFAULT_STREAMER_ALERT_SETTINGS.new_peak_mmr,
      win_streak: parsed.win_streak ?? DEFAULT_STREAMER_ALERT_SETTINGS.win_streak,
      big_match: parsed.big_match ?? DEFAULT_STREAMER_ALERT_SETTINGS.big_match,
      post_match_recap:
        parsed.post_match_recap ?? DEFAULT_STREAMER_ALERT_SETTINGS.post_match_recap,
      shop_redemption: parsed.shop_redemption ?? DEFAULT_STREAMER_ALERT_SETTINGS.shop_redemption,
      queue_join: parsed.queue_join ?? DEFAULT_STREAMER_ALERT_SETTINGS.queue_join,
      new_registration: parsed.new_registration ?? DEFAULT_STREAMER_ALERT_SETTINGS.new_registration,
    };
  } catch {
    return { ...DEFAULT_STREAMER_ALERT_SETTINGS };
  }
}

// ============================================================================
// 3. Beat the Streamer Scoring Engine (Pure)
// ============================================================================
export type ChallengeMetric = 'avg_rating' | 'max_kills' | 'avg_adr' | 'mmr_gained';

export interface ChallengeMatchSample {
  kills: number;
  adr: number;
  finalRating: number;
  isIncomplete: boolean;
}

export interface ChallengeScoreResult {
  matchesCount: number;
  qualified: boolean;
  score: number | null;
}

export function computeChallengeScore(
  metric: ChallengeMetric,
  samples: ChallengeMatchSample[],
  mmrGained: number,
  minMatches: number
): ChallengeScoreResult {
  const valid = samples.filter((s) => !s.isIncomplete);
  const matchesCount = valid.length;
  const qualified = matchesCount >= Math.max(1, minMatches);

  if (matchesCount === 0) {
    return {
      matchesCount: 0,
      qualified: false,
      score: metric === 'mmr_gained' ? mmrGained : null,
    };
  }

  let rawScore = 0;
  switch (metric) {
    case 'avg_rating': {
      const sum = valid.reduce((acc, s) => acc + s.finalRating, 0);
      rawScore = Number((sum / valid.length).toFixed(2));
      break;
    }
    case 'max_kills': {
      rawScore = Math.max(...valid.map((s) => s.kills));
      break;
    }
    case 'avg_adr': {
      const sum = valid.reduce((acc, s) => acc + s.adr, 0);
      rawScore = Number((sum / valid.length).toFixed(1));
      break;
    }
    case 'mmr_gained': {
      rawScore = Math.round(mmrGained);
      break;
    }
  }

  return {
    matchesCount,
    qualified,
    score: rawScore,
  };
}

// ============================================================================
// 4. Weekly & Monthly Quest Definitions + Period Keys
// ============================================================================
export interface QuestDefinition {
  questKey: string;
  periodType: 'weekly' | 'monthly';
  title: string;
  targetValue: number;
  rewardPoints: number;
}

export const WEEKLY_QUEST_DEFINITIONS: QuestDefinition[] = [
  {
    questKey: 'weekly_ranked_wins',
    periodType: 'weekly',
    title: 'Win 8 Ranked Matches',
    targetValue: 8,
    rewardPoints: 200,
  },
  {
    questKey: 'weekly_high_rating_matches',
    periodType: 'weekly',
    title: 'Post 1.15+ C-Ops Rating in 5 Matches',
    targetValue: 5,
    rewardPoints: 250,
  },
  {
    questKey: 'weekly_total_damage',
    periodType: 'weekly',
    title: 'Deal 12,000 Total Damage',
    targetValue: 12000,
    rewardPoints: 150,
  },
];

export const MONTHLY_QUEST_DEFINITIONS: QuestDefinition[] = [
  {
    questKey: 'monthly_ranked_wins',
    periodType: 'monthly',
    title: 'Win 30 Ranked Matches',
    targetValue: 30,
    rewardPoints: 600,
  },
  {
    questKey: 'monthly_ranked_kills',
    periodType: 'monthly',
    title: 'Reach 400 Ranked Kills',
    targetValue: 400,
    rewardPoints: 500,
  },
  {
    questKey: 'monthly_consistent_matches',
    periodType: 'monthly',
    title: 'Play 25 Completed Matches with 1.05+ Rating',
    targetValue: 25,
    rewardPoints: 800,
  },
];

/** Returns UTC ISO week string YYYY-Www and its [startSec, endSec) bounds. */
export function getIsoWeekWindow(now = new Date()): {
  periodKey: string;
  startSec: number;
  endSec: number;
} {
  const utc = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const dayNum = utc.getUTCDay() || 7; // Mon=1 .. Sun=7
  // Start of current ISO week (Monday 00:00:00 UTC)
  const monday = new Date(utc);
  monday.setUTCDate(utc.getUTCDate() - (dayNum - 1));
  const nextMonday = new Date(monday);
  nextMonday.setUTCDate(monday.getUTCDate() + 7);

  // Thursday in current week determines ISO week year
  const thursday = new Date(monday);
  thursday.setUTCDate(monday.getUTCDate() + 3);
  const yearStart = new Date(Date.UTC(thursday.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((thursday.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);

  return {
    periodKey: `${thursday.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`,
    startSec: Math.floor(monday.getTime() / 1000),
    endSec: Math.floor(nextMonday.getTime() / 1000),
  };
}

/** Returns UTC month string YYYY-MM and its [startSec, endSec) bounds. */
export function getMonthWindow(now = new Date()): {
  periodKey: string;
  startSec: number;
  endSec: number;
} {
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth();
  const start = new Date(Date.UTC(year, month, 1));
  const end = new Date(Date.UTC(year, month + 1, 1));
  return {
    periodKey: `${year}-${String(month + 1).padStart(2, '0')}`,
    startSec: Math.floor(start.getTime() / 1000),
    endSec: Math.floor(end.getTime() / 1000),
  };
}

export interface QuestMatchMetricRow {
  gameType: number;
  won: boolean;
  kills: number;
  damageDealt: number;
  finalRating: number | null;
  isIncomplete: boolean;
}

export function evaluateQuestProgress(
  questKey: string,
  rows: QuestMatchMetricRow[]
): number {
  switch (questKey) {
    case 'weekly_ranked_wins':
    case 'monthly_ranked_wins':
      return rows.filter((r) => r.gameType === 1 && r.won).length;
    case 'weekly_high_rating_matches':
      return rows.filter((r) => !r.isIncomplete && (r.finalRating ?? 0) >= 1.15).length;
    case 'weekly_total_damage':
      return rows.reduce((acc, r) => acc + Math.max(0, r.damageDealt), 0);
    case 'monthly_ranked_kills':
      return rows
        .filter((r) => r.gameType === 1)
        .reduce((acc, r) => acc + Math.max(0, r.kills), 0);
    case 'monthly_consistent_matches':
      return rows.filter((r) => !r.isIncomplete && (r.finalRating ?? 0) >= 1.05).length;
    default:
      return 0;
  }
}

// ============================================================================
// 5. Weapon Mastery Tiers (Bronze -> Platinum, scaled by weapon category)
// ============================================================================
export type WeaponMasteryTier = 'Unranked' | 'Bronze' | 'Silver' | 'Gold' | 'Platinum';

export type WeaponCategory = 'rifle_smg' | 'pistol' | 'sniper' | 'shotgun' | 'melee';

export interface WeaponTierRequirement {
  tier: WeaponMasteryTier;
  kills: number;
  minHsPct: number;
}

export interface WeaponMasteryResult {
  tier: WeaponMasteryTier;
  category: WeaponCategory;
  kills: number;
  hsPct: number;
  nextTier: WeaponMasteryTier | null;
  nextKillsTarget: number | null;
  nextHsTarget: number | null;
  progressPct: number;
  nextRequirementText: string;
}

const PISTOL_KEYWORDS = ['p250', 'gsr', 'xd', 'dual', 'deagle', 'mr 96', 'mr96', 'revolver'];
const SNIPER_KEYWORDS = ['uratio', 'trg', 'm14', 'svd', 'mk20', 'sniper'];
const SHOTGUN_KEYWORDS = ['fp6', 'super90', 'super 90', 'm1887', 'ksg', 'shotgun'];
const MELEE_KEYWORDS = ['knife', 'karambit', 'balisong', 'kukri', 'tactical axe', 'remix', 'tac-tool', 'katana'];

export function classifyWeaponCategory(weaponName: string): WeaponCategory {
  const lower = weaponName.toLowerCase();
  if (MELEE_KEYWORDS.some((k) => lower.includes(k))) return 'melee';
  if (SHOTGUN_KEYWORDS.some((k) => lower.includes(k))) return 'shotgun';
  if (SNIPER_KEYWORDS.some((k) => lower.includes(k))) return 'sniper';
  if (PISTOL_KEYWORDS.some((k) => lower.includes(k))) return 'pistol';
  return 'rifle_smg';
}

const TIER_THRESHOLDS: Record<WeaponCategory, WeaponTierRequirement[]> = {
  rifle_smg: [
    { tier: 'Bronze', kills: 100, minHsPct: 0 },
    { tier: 'Silver', kills: 500, minHsPct: 25 },
    { tier: 'Gold', kills: 1500, minHsPct: 35 },
    { tier: 'Platinum', kills: 5000, minHsPct: 45 },
  ],
  pistol: [
    { tier: 'Bronze', kills: 50, minHsPct: 0 },
    { tier: 'Silver', kills: 250, minHsPct: 30 },
    { tier: 'Gold', kills: 750, minHsPct: 40 },
    { tier: 'Platinum', kills: 2000, minHsPct: 50 },
  ],
  sniper: [
    { tier: 'Bronze', kills: 60, minHsPct: 0 },
    { tier: 'Silver', kills: 300, minHsPct: 20 },
    { tier: 'Gold', kills: 900, minHsPct: 28 },
    { tier: 'Platinum', kills: 2500, minHsPct: 35 },
  ],
  shotgun: [
    { tier: 'Bronze', kills: 50, minHsPct: 0 },
    { tier: 'Silver', kills: 200, minHsPct: 12 },
    { tier: 'Gold', kills: 600, minHsPct: 18 },
    { tier: 'Platinum', kills: 1500, minHsPct: 24 },
  ],
  melee: [
    { tier: 'Bronze', kills: 25, minHsPct: 0 },
    { tier: 'Silver', kills: 100, minHsPct: 0 },
    { tier: 'Gold', kills: 300, minHsPct: 0 },
    { tier: 'Platinum', kills: 750, minHsPct: 0 },
  ],
};

export function computeWeaponMasteryTier(
  weaponName: string,
  kills: number,
  headshots: number
): WeaponMasteryResult {
  const safeKills = Math.max(0, kills);
  const safeHs = Math.max(0, headshots);
  const hsPct = safeKills > 0 ? Math.min(100, (safeHs / safeKills) * 100) : 0;
  const category = classifyWeaponCategory(weaponName);
  const ladder = TIER_THRESHOLDS[category];

  let achievedIdx = -1;
  for (let i = 0; i < ladder.length; i++) {
    const req = ladder[i];
    if (safeKills >= req.kills && hsPct >= req.minHsPct) {
      achievedIdx = i;
    } else {
      break;
    }
  }

  const tier: WeaponMasteryTier = achievedIdx >= 0 ? ladder[achievedIdx].tier : 'Unranked';
  const nextReq = achievedIdx + 1 < ladder.length ? ladder[achievedIdx + 1] : null;

  if (!nextReq) {
    return {
      tier,
      category,
      kills: safeKills,
      hsPct,
      nextTier: null,
      nextKillsTarget: null,
      nextHsTarget: null,
      progressPct: 100,
      nextRequirementText: 'Max Mastery Reached',
    };
  }

  const killsRatio = Math.min(1, safeKills / Math.max(1, nextReq.kills));
  const hsRatio =
    nextReq.minHsPct > 0 ? Math.min(1, hsPct / nextReq.minHsPct) : 1;
  const progressPct = Math.round(
    (nextReq.minHsPct > 0 ? killsRatio * 0.7 + hsRatio * 0.3 : killsRatio) * 100
  );

  const reqParts: string[] = [];
  if (safeKills < nextReq.kills) {
    reqParts.push(`${(nextReq.kills - safeKills).toLocaleString()} kills`);
  }
  if (nextReq.minHsPct > 0 && hsPct < nextReq.minHsPct) {
    reqParts.push(`${nextReq.minHsPct}% HS`);
  }

  return {
    tier,
    category,
    kills: safeKills,
    hsPct,
    nextTier: nextReq.tier,
    nextKillsTarget: nextReq.kills,
    nextHsTarget: nextReq.minHsPct > 0 ? nextReq.minHsPct : null,
    progressPct: Math.max(0, Math.min(99, progressPct)),
    nextRequirementText:
      reqParts.length > 0 ? `Need ${reqParts.join(' + ')} for ${nextReq.tier}` : `Ready for ${nextReq.tier}`,
  };
}
