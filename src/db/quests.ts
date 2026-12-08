import { and, eq, gte, isNull, lt, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  matches,
  matchPlayers,
  playerMatchRatings,
  playerQuestProgress,
  registeredPlayers,
  users,
} from './schema.ts';
import {
  evaluateQuestProgress,
  getIsoWeekWindow,
  getMonthWindow,
  MONTHLY_QUEST_DEFINITIONS,
  WEEKLY_QUEST_DEFINITIONS,
  type QuestMatchMetricRow,
} from '../lib/phase2Helpers.ts';

async function loadMatchMetricsInWindow(
  copsUserId: number,
  startSec: number,
  endSec: number
): Promise<QuestMatchMetricRow[]> {
  const rows = await db
    .select({
      gameType: matches.gameType,
      won: matchPlayers.won,
      kills: matchPlayers.kills,
      damageDealt: matchPlayers.damageDealt,
      finalRating: playerMatchRatings.finalRating,
      isIncomplete: playerMatchRatings.isIncomplete,
    })
    .from(matchPlayers)
    .innerJoin(matches, eq(matchPlayers.matchId, matches.id))
    .leftJoin(
      playerMatchRatings,
      and(
        eq(playerMatchRatings.matchId, matchPlayers.matchId),
        eq(playerMatchRatings.copsUserId, matchPlayers.copsUserId)
      )
    )
    .where(
      and(
        eq(matchPlayers.copsUserId, copsUserId),
        gte(matches.endedAt, startSec),
        lt(matches.endedAt, endSec)
      )
    );

  return rows.map((r) => ({
    gameType: r.gameType,
    won: r.won,
    kills: r.kills,
    damageDealt: r.damageDealt,
    finalRating: r.finalRating ?? null,
    isIncomplete: Boolean(r.isIncomplete),
  }));
}

/**
 * Evaluates and persists Weekly & Monthly quest progress from archived PostgreSQL matches.
 * Zero C-Ops API calls. Safe to call during syncEngine ingestion and lazily on /p/:id/goals.
 */
export async function syncPlayerPeriodicQuests(copsUserId: number): Promise<void> {
  const pRows = await db
    .select({ ownerUid: registeredPlayers.ownerUid, isVerified: registeredPlayers.isVerified })
    .from(registeredPlayers)
    .where(eq(registeredPlayers.copsUserId, copsUserId))
    .limit(1);

  const ownerUid = pRows[0]?.ownerUid;
  if (!ownerUid) return; // Quests require a linked user account to award users.points

  const now = new Date();
  const week = getIsoWeekWindow(now);
  const month = getMonthWindow(now);

  const [weekRows, monthRows] = await Promise.all([
    loadMatchMetricsInWindow(copsUserId, week.startSec, week.endSec),
    loadMatchMetricsInWindow(copsUserId, month.startSec, month.endSec),
  ]);

  const tasks = [
    ...WEEKLY_QUEST_DEFINITIONS.map((def) => ({
      def,
      periodKey: week.periodKey,
      currentValue: evaluateQuestProgress(def.questKey, weekRows),
    })),
    ...MONTHLY_QUEST_DEFINITIONS.map((def) => ({
      def,
      periodKey: month.periodKey,
      currentValue: evaluateQuestProgress(def.questKey, monthRows),
    })),
  ];

  for (const t of tasks) {
    const completedAt = t.currentValue >= t.def.targetValue ? now : null;
    await db
      .insert(playerQuestProgress)
      .values({
        userUid: ownerUid,
        copsUserId,
        periodType: t.def.periodType,
        periodKey: t.periodKey,
        questKey: t.def.questKey,
        title: t.def.title,
        targetValue: t.def.targetValue,
        currentValue: t.currentValue,
        rewardPoints: t.def.rewardPoints,
        completedAt,
      })
      .onConflictDoUpdate({
        target: [
          playerQuestProgress.copsUserId,
          playerQuestProgress.periodKey,
          playerQuestProgress.questKey,
        ],
        set: {
          userUid: ownerUid,
          currentValue: t.currentValue,
          completedAt: sql`COALESCE(${playerQuestProgress.completedAt}, ${completedAt})`,
        },
      });
  }
}

export async function getPlayerPeriodicQuests(copsUserId: number) {
  await syncPlayerPeriodicQuests(copsUserId);

  const now = new Date();
  const week = getIsoWeekWindow(now);
  const month = getMonthWindow(now);

  const rows = await db
    .select()
    .from(playerQuestProgress)
    .where(eq(playerQuestProgress.copsUserId, copsUserId));

  const weekly = rows
    .filter((r) => r.periodType === 'weekly' && r.periodKey === week.periodKey)
    .sort((a, b) => a.id - b.id);

  const monthly = rows
    .filter((r) => r.periodType === 'monthly' && r.periodKey === month.periodKey)
    .sort((a, b) => a.id - b.id);

  return {
    weekKey: week.periodKey,
    weekResetAt: new Date(week.endSec * 1000).toISOString(),
    monthKey: month.periodKey,
    monthResetAt: new Date(month.endSec * 1000).toISOString(),
    weekly,
    monthly,
  };
}

/**
 * Atomically claims a completed periodic quest inside a DB transaction,
 * guaranteeing double-claims are impossible even under concurrent clicks.
 */
export async function claimPeriodicQuest(userUid: string, questProgressId: number) {
  return db.transaction(async (tx) => {
    const claimed = await tx
      .update(playerQuestProgress)
      .set({ claimedAt: new Date() })
      .where(
        and(
          eq(playerQuestProgress.id, questProgressId),
          eq(playerQuestProgress.userUid, userUid),
          isNull(playerQuestProgress.claimedAt),
          sql`${playerQuestProgress.currentValue} >= ${playerQuestProgress.targetValue}`
        )
      )
      .returning();

    const row = claimed[0];
    if (!row) {
      const err = new Error(
        'Quest cannot be claimed (either incomplete, already claimed, or not yours).'
      ) as Error & { statusCode?: number };
      err.statusCode = 400;
      throw err;
    }

    const updatedUser = await tx
      .update(users)
      .set({ points: sql`${users.points} + ${row.rewardPoints}` })
      .where(eq(users.uid, userUid))
      .returning({ points: users.points });

    return {
      quest: row,
      pointsAwarded: row.rewardPoints,
      newBalance: updatedUser[0]?.points ?? 0,
    };
  });
}
