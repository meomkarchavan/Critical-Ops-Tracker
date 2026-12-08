import { and, desc, eq, gte, ne, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  registeredPlayers,
  shopItems,
  shopRedemptions,
  streamerProfiles,
  users,
  viewerQueueEntries,
  viewerQueues,
} from './schema.ts';
import { emitAlertEvent } from './alerts.ts';

const ALLOWED_ITEM_TYPES = new Set(['map_pick', 'weapon_challenge', 'priority_queue', 'custom']);

export async function listPublicShopItems(streamerId?: number) {
  const cond = streamerId
    ? and(eq(shopItems.isActive, true), eq(shopItems.streamerId, streamerId))
    : eq(shopItems.isActive, true);

  const rows = await db
    .select({
      id: shopItems.id,
      streamerId: shopItems.streamerId,
      streamerName: streamerProfiles.displayName,
      streamerCopsUserId: streamerProfiles.copsUserId,
      title: shopItems.title,
      description: shopItems.description,
      itemType: shopItems.itemType,
      costPoints: shopItems.costPoints,
      cooldownMinutes: shopItems.cooldownMinutes,
      maxPerStream: shopItems.maxPerStream,
      isActive: shopItems.isActive,
      createdAt: shopItems.createdAt,
    })
    .from(shopItems)
    .innerJoin(streamerProfiles, eq(shopItems.streamerId, streamerProfiles.id))
    .where(cond)
    .orderBy(desc(shopItems.createdAt));

  return rows;
}

export async function listStreamerShopItems(ownerUid: string) {
  const sRows = await db
    .select()
    .from(streamerProfiles)
    .where(eq(streamerProfiles.userUid, ownerUid))
    .limit(1);
  if (!sRows[0]) return { streamerId: null, items: [], redemptions: [] };

  const streamerId = sRows[0].id;
  const items = await db
    .select()
    .from(shopItems)
    .where(eq(shopItems.streamerId, streamerId))
    .orderBy(desc(shopItems.createdAt));

  const redemptions = await db
    .select({
      id: shopRedemptions.id,
      itemId: shopRedemptions.itemId,
      itemTitle: shopItems.title,
      itemType: shopItems.itemType,
      streamerId: shopRedemptions.streamerId,
      buyerUid: shopRedemptions.buyerUid,
      buyerIgn: shopRedemptions.buyerIgn,
      note: shopRedemptions.note,
      costPaid: shopRedemptions.costPaid,
      status: shopRedemptions.status,
      priorityPassUnused: shopRedemptions.priorityPassUnused,
      createdAt: shopRedemptions.createdAt,
      resolvedAt: shopRedemptions.resolvedAt,
    })
    .from(shopRedemptions)
    .innerJoin(shopItems, eq(shopRedemptions.itemId, shopItems.id))
    .where(eq(shopRedemptions.streamerId, streamerId))
    .orderBy(desc(shopRedemptions.createdAt))
    .limit(60);

  return { streamerId, items, redemptions };
}

export async function createShopItem(
  ownerUid: string,
  payload: {
    title: string;
    description?: string;
    itemType: string;
    costPoints: number;
    cooldownMinutes?: number;
    maxPerStream?: number | null;
  }
) {
  const sRows = await db
    .select()
    .from(streamerProfiles)
    .where(eq(streamerProfiles.userUid, ownerUid))
    .limit(1);
  const streamer = sRows[0];
  if (!streamer) {
    const err = new Error('Create a Streamer Profile first.') as Error & { statusCode?: number };
    err.statusCode = 400;
    throw err;
  }

  const title = payload.title.trim().slice(0, 80);
  if (title.length < 2) {
    const err = new Error('Reward title must be at least 2 characters.') as Error & {
      statusCode?: number;
    };
    err.statusCode = 400;
    throw err;
  }
  const itemType = ALLOWED_ITEM_TYPES.has(payload.itemType) ? payload.itemType : 'custom';
  const costPoints = Math.max(10, Math.min(100_000, Math.round(Number(payload.costPoints) || 100)));
  const cooldownMinutes = Math.max(0, Math.min(10_080, Math.round(Number(payload.cooldownMinutes) || 0)));
  const maxPerStream =
    payload.maxPerStream != null && Number(payload.maxPerStream) > 0
      ? Math.min(100, Math.round(Number(payload.maxPerStream)))
      : null;

  const inserted = await db
    .insert(shopItems)
    .values({
      streamerId: streamer.id,
      title,
      description: (payload.description ?? '').trim().slice(0, 240),
      itemType,
      costPoints,
      cooldownMinutes,
      maxPerStream,
      isActive: true,
    })
    .returning();
  return inserted[0];
}

export async function updateShopItem(
  ownerUid: string,
  itemId: number,
  payload: {
    title?: string;
    description?: string;
    costPoints?: number;
    cooldownMinutes?: number;
    maxPerStream?: number | null;
    isActive?: boolean;
  }
) {
  const sRows = await db
    .select()
    .from(streamerProfiles)
    .where(eq(streamerProfiles.userUid, ownerUid))
    .limit(1);
  if (!sRows[0]) {
    const err = new Error('Streamer profile not found.') as Error & { statusCode?: number };
    err.statusCode = 403;
    throw err;
  }

  const existing = await db
    .select()
    .from(shopItems)
    .where(and(eq(shopItems.id, itemId), eq(shopItems.streamerId, sRows[0].id)))
    .limit(1);
  if (!existing[0]) {
    const err = new Error('Shop item not found.') as Error & { statusCode?: number };
    err.statusCode = 404;
    throw err;
  }

  const updated = await db
    .update(shopItems)
    .set({
      title: payload.title !== undefined ? payload.title.trim().slice(0, 80) : existing[0].title,
      description:
        payload.description !== undefined
          ? payload.description.trim().slice(0, 240)
          : existing[0].description,
      costPoints:
        payload.costPoints !== undefined
          ? Math.max(10, Math.min(100_000, Math.round(Number(payload.costPoints))))
          : existing[0].costPoints,
      cooldownMinutes:
        payload.cooldownMinutes !== undefined
          ? Math.max(0, Math.min(10_080, Math.round(Number(payload.cooldownMinutes))))
          : existing[0].cooldownMinutes,
      maxPerStream:
        payload.maxPerStream !== undefined ? payload.maxPerStream : existing[0].maxPerStream,
      isActive: payload.isActive !== undefined ? payload.isActive : existing[0].isActive,
    })
    .where(eq(shopItems.id, itemId))
    .returning();

  return updated[0];
}

export async function deleteShopItem(ownerUid: string, itemId: number) {
  const sRows = await db
    .select()
    .from(streamerProfiles)
    .where(eq(streamerProfiles.userUid, ownerUid))
    .limit(1);
  if (!sRows[0]) {
    const err = new Error('Streamer profile not found.') as Error & { statusCode?: number };
    err.statusCode = 403;
    throw err;
  }

  await db
    .delete(shopItems)
    .where(and(eq(shopItems.id, itemId), eq(shopItems.streamerId, sRows[0].id)));
  return { deleted: true };
}

/**
 * Atomic transactional redemption:
 * 1. Validates item active, user cooldown & per-stream cap.
 * 2. Deducts costPoints atomically with `WHERE points >= costPoints`.
 * 3. For `priority_queue`, boosts buyer's active waiting queue entry by +10 immediately
 *    (or stores a 1-time priority pass if they haven't joined the queue yet) and auto-fulfills.
 * 4. Emits an `alert_events` (`shop_redemption`) row after commit.
 */
export async function redeemShopItem(buyerUid: string, itemId: number, noteRaw = '') {
  const note = noteRaw.trim().slice(0, 180);

  const txResult = await db.transaction(async (tx) => {
    const itemRows = await tx
      .select()
      .from(shopItems)
      .where(eq(shopItems.id, itemId))
      .limit(1);
    const item = itemRows[0];
    if (!item || !item.isActive) {
      const err = new Error('This reward is unavailable or inactive.') as Error & {
        statusCode?: number;
      };
      err.statusCode = 404;
      throw err;
    }

    // Check per-user cooldown
    if (item.cooldownMinutes > 0) {
      const since = new Date(Date.now() - item.cooldownMinutes * 60 * 1000);
      const recent = await tx
        .select({ id: shopRedemptions.id })
        .from(shopRedemptions)
        .where(
          and(
            eq(shopRedemptions.itemId, item.id),
            eq(shopRedemptions.buyerUid, buyerUid),
            ne(shopRedemptions.status, 'refunded'),
            gte(shopRedemptions.createdAt, since)
          )
        )
        .limit(1);
      if (recent[0]) {
        const err = new Error(
          `Cooldown active: you can redeem this again every ${item.cooldownMinutes} minutes.`
        ) as Error & { statusCode?: number };
        err.statusCode = 429;
        throw err;
      }
    }

    // Check max_per_stream (rolling 12-hour stream window)
    if (item.maxPerStream && item.maxPerStream > 0) {
      const windowStart = new Date(Date.now() - 12 * 60 * 60 * 1000);
      const streamCountRows = await tx
        .select({ id: shopRedemptions.id })
        .from(shopRedemptions)
        .where(
          and(
            eq(shopRedemptions.itemId, item.id),
            ne(shopRedemptions.status, 'refunded'),
            gte(shopRedemptions.createdAt, windowStart)
          )
        );
      if (streamCountRows.length >= item.maxPerStream) {
        const err = new Error(
          `This reward has reached its limit (${item.maxPerStream}) for this stream.`
        ) as Error & { statusCode?: number };
        err.statusCode = 400;
        throw err;
      }
    }

    // Resolve buyer IGN (prefer verified Critical Ops IGN, fallback to displayName)
    const userRows = await tx
      .select({ displayName: users.displayName, points: users.points })
      .from(users)
      .where(eq(users.uid, buyerUid))
      .limit(1);
    if (!userRows[0]) {
      const err = new Error('User account not found.') as Error & { statusCode?: number };
      err.statusCode = 404;
      throw err;
    }

    const playerRows = await tx
      .select({ username: registeredPlayers.username, isVerified: registeredPlayers.isVerified })
      .from(registeredPlayers)
      .where(eq(registeredPlayers.ownerUid, buyerUid));
    const verified = playerRows.find((p) => p.isVerified) ?? playerRows[0];
    const buyerIgn = verified?.username ?? userRows[0].displayName;

    // Atomic debit guarded by WHERE points >= costPoints
    const debited = await tx
      .update(users)
      .set({ points: sql`${users.points} - ${item.costPoints}` })
      .where(and(eq(users.uid, buyerUid), gte(users.points, item.costPoints)))
      .returning({ points: users.points });

    if (!debited[0]) {
      const err = new Error(
        `Insufficient points. You need ${item.costPoints} pts (you have ${userRows[0].points} pts).`
      ) as Error & { statusCode?: number };
      err.statusCode = 400;
      throw err;
    }

    let status: 'pending' | 'fulfilled' = 'pending';
    let priorityPassUnused = false;
    let priorityAppliedNow = false;
    let resolvedAt: Date | null = null;

    // Special atomic hook for Priority Queue Pass
    if (item.itemType === 'priority_queue') {
      status = 'fulfilled';
      resolvedAt = new Date();
      const qRows = await tx
        .select({ id: viewerQueues.id })
        .from(viewerQueues)
        .where(eq(viewerQueues.streamerId, item.streamerId))
        .limit(1);

      if (qRows[0]) {
        const boosted = await tx
          .update(viewerQueueEntries)
          .set({ priorityScore: sql`${viewerQueueEntries.priorityScore} + 10` })
          .where(
            and(
              eq(viewerQueueEntries.queueId, qRows[0].id),
              eq(viewerQueueEntries.userUid, buyerUid),
              eq(viewerQueueEntries.status, 'waiting')
            )
          )
          .returning({ id: viewerQueueEntries.id });

        if (boosted[0]) {
          priorityAppliedNow = true;
        } else {
          priorityPassUnused = true;
        }
      } else {
        priorityPassUnused = true;
      }
    }

    const inserted = await tx
      .insert(shopRedemptions)
      .values({
        itemId: item.id,
        streamerId: item.streamerId,
        buyerUid,
        buyerIgn,
        note,
        costPaid: item.costPoints,
        status,
        priorityPassUnused,
        resolvedAt,
      })
      .returning();

    return {
      redemption: inserted[0],
      item,
      remainingPoints: debited[0].points,
      buyerIgn,
      priorityAppliedNow,
      priorityPassUnused,
    };
  });

  // Emit OBS Alert Widget event after transaction commits
  void emitAlertEvent({
    dedupeKey: `shop_redemption:${txResult.redemption.id}`,
    eventType: 'shop_redemption',
    streamerId: txResult.item.streamerId,
    title: `SHOP REDEMPTION · ${txResult.item.title}`,
    message: `${txResult.buyerIgn} spent ${txResult.item.costPoints} pts${
      note ? ` — "${note}"` : ''
    }${txResult.priorityAppliedNow ? ' (+10 Queue Priority applied!)' : ''}`,
    payload: {
      redemptionId: txResult.redemption.id,
      itemType: txResult.item.itemType,
      costPoints: txResult.item.costPoints,
      buyerIgn: txResult.buyerIgn,
    },
  });

  return {
    redemption: txResult.redemption,
    remainingPoints: txResult.remainingPoints,
    priorityAppliedNow: txResult.priorityAppliedNow,
    priorityPassUnused: txResult.priorityPassUnused,
  };
}

/**
 * Atomic creator resolution: fulfill or refund (refund atomically restores costPaid to buyer).
 */
export async function resolveShopRedemption(
  ownerUid: string,
  redemptionId: number,
  action: 'fulfilled' | 'refunded'
) {
  return db.transaction(async (tx) => {
    const sRows = await tx
      .select()
      .from(streamerProfiles)
      .where(eq(streamerProfiles.userUid, ownerUid))
      .limit(1);
    if (!sRows[0]) {
      const err = new Error('Streamer profile not found.') as Error & { statusCode?: number };
      err.statusCode = 403;
      throw err;
    }

    const updated = await tx
      .update(shopRedemptions)
      .set({
        status: action,
        priorityPassUnused: false,
        resolvedAt: new Date(),
      })
      .where(
        and(
          eq(shopRedemptions.id, redemptionId),
          eq(shopRedemptions.streamerId, sRows[0].id),
          eq(shopRedemptions.status, 'pending')
        )
      )
      .returning();

    const row = updated[0];
    if (!row) {
      const err = new Error('Pending redemption not found or already resolved.') as Error & {
        statusCode?: number;
      };
      err.statusCode = 404;
      throw err;
    }

    if (action === 'refunded') {
      await tx
        .update(users)
        .set({ points: sql`${users.points} + ${row.costPaid}` })
        .where(eq(users.uid, row.buyerUid));
    }

    return row;
  });
}

export async function listMyRedemptions(buyerUid: string) {
  return db
    .select({
      id: shopRedemptions.id,
      itemId: shopRedemptions.itemId,
      itemTitle: shopItems.title,
      itemType: shopItems.itemType,
      streamerId: shopRedemptions.streamerId,
      streamerName: streamerProfiles.displayName,
      note: shopRedemptions.note,
      costPaid: shopRedemptions.costPaid,
      status: shopRedemptions.status,
      priorityPassUnused: shopRedemptions.priorityPassUnused,
      createdAt: shopRedemptions.createdAt,
      resolvedAt: shopRedemptions.resolvedAt,
    })
    .from(shopRedemptions)
    .innerJoin(shopItems, eq(shopRedemptions.itemId, shopItems.id))
    .innerJoin(streamerProfiles, eq(shopRedemptions.streamerId, streamerProfiles.id))
    .where(eq(shopRedemptions.buyerUid, buyerUid))
    .orderBy(desc(shopRedemptions.createdAt))
    .limit(40);
}

/**
 * Consumes a 1-time unused Priority Queue Pass when a viewer joins a streamer's queue.
 * Returns +10 bonus priority if consumed, otherwise 0.
 */
export async function consumeUnusedPriorityPass(
  streamerId: number,
  buyerUid: string
): Promise<number> {
  const passRows = await db
    .select({ id: shopRedemptions.id })
    .from(shopRedemptions)
    .where(
      and(
        eq(shopRedemptions.streamerId, streamerId),
        eq(shopRedemptions.buyerUid, buyerUid),
        eq(shopRedemptions.priorityPassUnused, true)
      )
    )
    .limit(1);

  if (!passRows[0]) return 0;

  const consumed = await db
    .update(shopRedemptions)
    .set({ priorityPassUnused: false })
    .where(
      and(eq(shopRedemptions.id, passRows[0].id), eq(shopRedemptions.priorityPassUnused, true))
    )
    .returning({ id: shopRedemptions.id });

  return consumed[0] ? 10 : 0;
}
