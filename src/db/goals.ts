import { and, desc, eq, gte } from 'drizzle-orm';
import { db } from './index.ts';
import {
  matchPlayers,
  matches,
  playerGoals,
  playerMatchRatings,
  playerMilestones,
  playerStreaks,
  profileSnapshots,
  registeredPlayers,
  weaponSnapshots,
} from './schema.ts';
import { projectGoalEta, type DailyMetricPoint } from '../lib/etaMath.ts';

export type GoalMetric = 'mmr' | 'kd' | 'cops_rating' | 'kills';
const VALID_METRICS = new Set<GoalMetric>(['mmr', 'kd', 'cops_rating', 'kills']);

function nextMilestoneTarget(current: number, steps: number[]): number {
  for (const step of steps) {
    if (current < step) return step;
  }
  const last = steps[steps.length - 1] ?? 10_000;
  return Math.ceil((current + 1) / last) * last;
}

/**
 * Compute daily play streak, win streak, next milestones, and auto-complete reached goals.
 * Zero Critical Ops API calls — 100% PostgreSQL.
 */
export async function refreshPlayerStreaksAndMilestones(copsUserId: number): Promise<void> {
  const matchRows = await db
    .select({
      endedAt: matches.endedAt,
      won: matchPlayers.won,
    })
    .from(matchPlayers)
    .innerJoin(matches, eq(matchPlayers.matchId, matches.id))
    .where(eq(matchPlayers.copsUserId, copsUserId))
    .orderBy(desc(matches.endedAt))
    .limit(200);

  // 1. Win streak (current & best across archived matches)
  let currentWinStreak = 0;
  let countingCurrentWin = true;
  let bestWinStreak = 0;
  let runningWins = 0;
  const distinctDaysSet = new Set<string>();

  for (const m of matchRows) {
    const dayStr = new Date(m.endedAt * 1000).toISOString().slice(0, 10);
    distinctDaysSet.add(dayStr);

    if (countingCurrentWin) {
      if (m.won) currentWinStreak += 1;
      else countingCurrentWin = false;
    }
    if (m.won) {
      runningWins += 1;
      if (runningWins > bestWinStreak) bestWinStreak = runningWins;
    } else {
      runningWins = 0;
    }
  }

  // 2. Daily play streak (consecutive UTC calendar days with >= 1 match)
  const orderedDays = Array.from(distinctDaysSet).sort().reverse(); // newest first
  const lastMatchDate = orderedDays[0] ?? null;

  let dailyPlayStreak = 0;
  let bestDailyPlayStreak = 0;

  if (orderedDays.length > 0) {
    const todayStr = new Date().toISOString().slice(0, 10);
    const yesterdayStr = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);

    // Current daily streak is active if last match was today or yesterday
    if (orderedDays[0] === todayStr || orderedDays[0] === yesterdayStr) {
      dailyPlayStreak = 1;
      for (let i = 1; i < orderedDays.length; i++) {
        const prevMs = Date.parse(`${orderedDays[i - 1]}T00:00:00Z`);
        const curMs = Date.parse(`${orderedDays[i]}T00:00:00Z`);
        if (Math.round((prevMs - curMs) / 86_400_000) === 1) {
          dailyPlayStreak += 1;
        } else {
          break;
        }
      }
    }

    // Best daily streak across archived history
    let run = 1;
    bestDailyPlayStreak = 1;
    for (let i = 1; i < orderedDays.length; i++) {
      const prevMs = Date.parse(`${orderedDays[i - 1]}T00:00:00Z`);
      const curMs = Date.parse(`${orderedDays[i]}T00:00:00Z`);
      if (Math.round((prevMs - curMs) / 86_400_000) === 1) {
        run += 1;
        if (run > bestDailyPlayStreak) bestDailyPlayStreak = run;
      } else {
        run = 1;
      }
    }
  }

  const existingStreak = (
    await db
      .select()
      .from(playerStreaks)
      .where(eq(playerStreaks.copsUserId, copsUserId))
      .limit(1)
  )[0];

  await db
    .insert(playerStreaks)
    .values({
      copsUserId,
      dailyPlayStreak,
      bestDailyPlayStreak: Math.max(bestDailyPlayStreak, existingStreak?.bestDailyPlayStreak ?? 0),
      winStreak: currentWinStreak,
      bestWinStreak: Math.max(bestWinStreak, existingStreak?.bestWinStreak ?? 0),
      lastMatchDate,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: playerStreaks.copsUserId,
      set: {
        dailyPlayStreak,
        bestDailyPlayStreak: Math.max(
          bestDailyPlayStreak,
          existingStreak?.bestDailyPlayStreak ?? 0
        ),
        winStreak: currentWinStreak,
        bestWinStreak: Math.max(bestWinStreak, existingStreak?.bestWinStreak ?? 0),
        lastMatchDate,
        updatedAt: new Date(),
      },
    });

  // 3. Auto-track next-nearest milestones from registered_players + daily weapon_snapshots
  const player = (
    await db
      .select()
      .from(registeredPlayers)
      .where(eq(registeredPlayers.copsUserId, copsUserId))
      .limit(1)
  )[0];
  if (!player) return;

  const milestonesToUpsert: Array<{
    key: string;
    label: string;
    current: number;
    target: number;
  }> = [];

  const totalKillsTarget = nextMilestoneTarget(player.rankedKills, [
    500, 1000, 2500, 5000, 10000, 25000, 50000, 100000,
  ]);
  milestonesToUpsert.push({
    key: 'ranked_kills',
    label: `Ranked Kills to ${totalKillsTarget.toLocaleString('en-US')}`,
    current: player.rankedKills,
    target: totalKillsTarget,
  });

  const winsTarget = nextMilestoneTarget(player.rankedWins, [
    25, 50, 100, 250, 500, 1000, 2500,
  ]);
  milestonesToUpsert.push({
    key: 'ranked_wins',
    label: `Ranked Wins to ${winsTarget.toLocaleString('en-US')}`,
    current: player.rankedWins,
    target: winsTarget,
  });

  if (player.totalHeadshots > 0) {
    const hsTarget = nextMilestoneTarget(player.totalHeadshots, [
      250, 500, 1000, 2500, 5000, 10000, 25000,
    ]);
    milestonesToUpsert.push({
      key: 'weapon_headshots',
      label: `Weapon Headshots to ${hsTarget.toLocaleString('en-US')}`,
      current: player.totalHeadshots,
      target: hsTarget,
    });
  }

  // Top weapon milestone from latest ranked weapon_snapshot
  const latestWeaponSnap = (
    await db
      .select()
      .from(weaponSnapshots)
      .where(and(eq(weaponSnapshots.copsUserId, copsUserId), eq(weaponSnapshots.gameType, 1)))
      .orderBy(desc(weaponSnapshots.id))
      .limit(1)
  )[0];

  if (latestWeaponSnap) {
    try {
      const list = JSON.parse(latestWeaponSnap.weaponsJson) as Array<{
        name: string;
        k: number;
        h: number;
      }>;
      const top = [...list].sort((a, b) => (b.k ?? 0) - (a.k ?? 0))[0];
      if (top && top.k > 0) {
        const wTarget = nextMilestoneTarget(top.k, [100, 250, 500, 1000, 2500, 5000, 10000]);
        milestonesToUpsert.push({
          key: 'top_weapon_kills',
          label: `${top.name} Kills to ${wTarget.toLocaleString('en-US')}`,
          current: top.k,
          target: wTarget,
        });
      }
    } catch {
      // Ignore malformed JSON
    }
  }

  for (const ms of milestonesToUpsert) {
    await db
      .insert(playerMilestones)
      .values({
        copsUserId,
        milestoneKey: ms.key,
        label: ms.label,
        currentValue: ms.current,
        targetValue: ms.target,
        reachedAt: ms.current >= ms.target ? new Date() : null,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [playerMilestones.copsUserId, playerMilestones.milestoneKey],
        set: {
          label: ms.label,
          currentValue: ms.current,
          targetValue: ms.target,
          reachedAt: ms.current >= ms.target ? new Date() : null,
          updatedAt: new Date(),
        },
      });
  }

  // 4. Auto-complete any active goals that reached their target
  const activeGoals = await db
    .select()
    .from(playerGoals)
    .where(and(eq(playerGoals.copsUserId, copsUserId), eq(playerGoals.status, 'active')));

  const currentMetricValues = getCurrentMetricValues(player);
  for (const g of activeGoals) {
    const curVal = currentMetricValues[g.metric as GoalMetric];
    if (typeof curVal === 'number' && curVal >= g.targetValue) {
      await db
        .update(playerGoals)
        .set({ status: 'completed', completedAt: new Date() })
        .where(eq(playerGoals.id, g.id));
    }
  }
}

function getCurrentMetricValues(player: typeof registeredPlayers.$inferSelect): Record<GoalMetric, number> {
  const kd =
    player.rankedDeaths > 0
      ? Math.round((player.rankedKills / player.rankedDeaths) * 100) / 100
      : player.rankedKills;
  return {
    mmr: player.currentMmr,
    kd,
    cops_rating: player.avgCopsRating ?? 1.0,
    kills: player.rankedKills,
  };
}

export async function getPlayerGoalsAndProgress(copsUserId: number) {
  const [playerRows, goals, milestones, streakRows] = await Promise.all([
    db
      .select()
      .from(registeredPlayers)
      .where(eq(registeredPlayers.copsUserId, copsUserId))
      .limit(1),
    db
      .select()
      .from(playerGoals)
      .where(eq(playerGoals.copsUserId, copsUserId))
      .orderBy(desc(playerGoals.id))
      .limit(20),
    db
      .select()
      .from(playerMilestones)
      .where(eq(playerMilestones.copsUserId, copsUserId))
      .orderBy(playerMilestones.id),
    db
      .select()
      .from(playerStreaks)
      .where(eq(playerStreaks.copsUserId, copsUserId))
      .limit(1),
  ]);

  const player = playerRows[0] ?? null;
  const cutoff30d = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10);

  const [snaps30d, recentRatings] = await Promise.all([
    db
      .select()
      .from(profileSnapshots)
      .where(
        and(
          eq(profileSnapshots.copsUserId, copsUserId),
          gte(profileSnapshots.snapshotDate, cutoff30d)
        )
      )
      .orderBy(profileSnapshots.id),
    db
      .select({
        finalRating: playerMatchRatings.finalRating,
        endedAt: matches.endedAt,
      })
      .from(playerMatchRatings)
      .innerJoin(matches, eq(playerMatchRatings.matchId, matches.id))
      .where(
        and(
          eq(playerMatchRatings.copsUserId, copsUserId),
          eq(playerMatchRatings.isIncomplete, false)
        )
      )
      .orderBy(desc(matches.endedAt))
      .limit(40),
  ]);

  const mmrPoints: DailyMetricPoint[] = snaps30d.map((s) => ({
    date: s.snapshotDate,
    value: s.mmr,
  }));
  const killsPoints: DailyMetricPoint[] = snaps30d.map((s) => ({
    date: s.snapshotDate,
    value: s.kills,
  }));
  const kdPoints: DailyMetricPoint[] = snaps30d.map((s) => ({
    date: s.snapshotDate,
    value: s.deaths > 0 ? s.kills / s.deaths : s.kills,
  }));

  // Group daily average C-Ops Rating
  const ratingDayAgg = new Map<string, { sum: number; count: number }>();
  for (const r of recentRatings) {
    const d = new Date(r.endedAt * 1000).toISOString().slice(0, 10);
    const cur = ratingDayAgg.get(d) ?? { sum: 0, count: 0 };
    cur.sum += r.finalRating;
    cur.count += 1;
    ratingDayAgg.set(d, cur);
  }
  const ratingPoints: DailyMetricPoint[] = Array.from(ratingDayAgg.entries()).map(
    ([date, agg]) => ({ date, value: agg.sum / agg.count })
  );

  const metricSeries: Record<GoalMetric, DailyMetricPoint[]> = {
    mmr: mmrPoints,
    kills: killsPoints,
    kd: kdPoints,
    cops_rating: ratingPoints,
  };

  const currentValues = player
    ? getCurrentMetricValues(player)
    : { mmr: 0, kd: 0, cops_rating: 1.0, kills: 0 };

  const enrichedGoals = goals
    .filter((g) => g.status !== 'archived')
    .map((g) => {
      const m = g.metric as GoalMetric;
      const currentValue = currentValues[m] ?? g.startValue;
      const eta = projectGoalEta({
        startValue: g.startValue,
        currentValue,
        targetValue: g.targetValue,
        points: metricSeries[m] ?? [],
      });
      return {
        ...g,
        currentValue,
        eta,
      };
    });

  return {
    goals: enrichedGoals,
    milestones: milestones.map((ms) => ({
      ...ms,
      remaining: Math.max(0, ms.targetValue - ms.currentValue),
      progressPct:
        ms.targetValue > 0
          ? Math.min(100, Math.round((ms.currentValue / ms.targetValue) * 100))
          : 100,
    })),
    streaks: streakRows[0] ?? {
      copsUserId,
      dailyPlayStreak: 0,
      bestDailyPlayStreak: 0,
      winStreak: 0,
      bestWinStreak: 0,
      lastMatchDate: null,
    },
  };
}

export async function createPlayerGoal(options: {
  userUid: string;
  copsUserId: number;
  metric: string;
  targetValue: number;
}) {
  if (!VALID_METRICS.has(options.metric as GoalMetric)) {
    throw new Error('Metric must be one of: mmr, kd, cops_rating, kills.');
  }
  if (!Number.isFinite(options.targetValue) || options.targetValue <= 0) {
    throw new Error('Target value must be a positive number.');
  }

  const player = (
    await db
      .select()
      .from(registeredPlayers)
      .where(
        and(
          eq(registeredPlayers.copsUserId, options.copsUserId),
          eq(registeredPlayers.ownerUid, options.userUid)
        )
      )
      .limit(1)
  )[0];

  if (!player || !player.isVerified) {
    throw new Error('Verify ownership of this Critical Ops IGN on your Account page before creating personal goals.');
  }

  const currentValues = getCurrentMetricValues(player);
  const startValue = currentValues[options.metric as GoalMetric];
  if (options.targetValue <= startValue) {
    throw new Error(`Target must be greater than your current value (${startValue}).`);
  }

  const inserted = await db
    .insert(playerGoals)
    .values({
      userUid: options.userUid,
      copsUserId: options.copsUserId,
      metric: options.metric,
      targetValue: options.targetValue,
      startValue,
      status: 'active',
    })
    .returning();

  return inserted[0];
}

export async function archivePlayerGoal(userUid: string, goalId: number) {
  const rows = await db.select().from(playerGoals).where(eq(playerGoals.id, goalId)).limit(1);
  if (!rows[0] || rows[0].userUid !== userUid) {
    throw new Error('You can only archive your own goals.');
  }
  await db
    .update(playerGoals)
    .set({ status: 'archived' })
    .where(eq(playerGoals.id, goalId));
  return { archived: true, goalId };
}
