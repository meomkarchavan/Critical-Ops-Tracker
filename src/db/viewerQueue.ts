import crypto from 'crypto';
import { and, asc, desc, eq, ilike, inArray, or } from 'drizzle-orm';
import { db } from './index.ts';
import {
  registeredPlayers,
  streamerProfiles,
  users,
  viewerQueueEntries,
  viewerQueues,
} from './schema.ts';
import { getVerifiedPlayerForUid } from './squads.ts';
import { getRankLabel } from '../lib/constants.ts';
import { canAccessRoomCode, selectNextQueuePlayers } from '../lib/queueFairness.ts';
import { decryptRoomCode, encryptRoomCode } from '../lib/roomCrypto.ts';
import { invalidateCachePrefix } from '../worker/syncEngine.ts';
import { emitAlertEvent } from './alerts.ts';
import { bumpHypeAutoMomentum } from './liveEvents.ts';
import { consumeUnusedPriorityPass } from './shop.ts';

const ALLOWED_QUEUE_STATUSES = new Set(['open', 'paused', 'closed']);

export async function ensureQueueForStreamer(streamerId: number) {
  const rows = await db
    .select()
    .from(viewerQueues)
    .where(eq(viewerQueues.streamerId, streamerId))
    .limit(1);
  if (rows[0]) return rows[0];

  const inserted = await db
    .insert(viewerQueues)
    .values({
      streamerId,
      status: 'closed',
      maxSlotsPerLobby: 4,
      cooldownGames: 1,
    })
    .returning();
  return inserted[0];
}

export async function getPublicQueueState(streamerId: number, callerUid?: string | null) {
  const streamerRows = await db
    .select()
    .from(streamerProfiles)
    .where(eq(streamerProfiles.id, streamerId))
    .limit(1);
  const streamer = streamerRows[0];
  if (!streamer) throw new Error('Streamer not found.');

  const queue = await ensureQueueForStreamer(streamer.id);
  const entries = await db
    .select()
    .from(viewerQueueEntries)
    .where(eq(viewerQueueEntries.queueId, queue.id))
    .orderBy(asc(viewerQueueEntries.joinedAt));

  const activeEntries = entries.filter((e) =>
    e.status === 'waiting' || e.status === 'selected' || e.status === 'playing'
  );
  const copsIds = Array.from(
    new Set(activeEntries.map((e) => e.copsUserId).filter((id): id is number => id !== null))
  );
  const playerRows =
    copsIds.length > 0
      ? await db
          .select({
            copsUserId: registeredPlayers.copsUserId,
            currentRank: registeredPlayers.currentRank,
            currentMmr: registeredPlayers.currentMmr,
            avgCopsRating: registeredPlayers.avgCopsRating,
            clanTag: registeredPlayers.clanTag,
          })
          .from(registeredPlayers)
          .where(inArray(registeredPlayers.copsUserId, copsIds))
      : [];
  const playerById = new Map(playerRows.map((p) => [p.copsUserId, p]));

  const enrichEntry = (e: typeof entries[number]) => {
    const p = e.copsUserId !== null ? playerById.get(e.copsUserId) : undefined;
    return {
      id: e.id,
      userUid: e.userUid,
      copsUserId: e.copsUserId,
      ign: e.ign,
      platform: e.platform,
      chatUsername: e.chatUsername,
      clanTag: p?.clanTag ?? null,
      rankLabel: p ? getRankLabel(p.currentRank) : 'Unranked',
      mmr: p?.currentMmr ?? 0,
      avgCopsRating: p?.avgCopsRating ?? null,
      status: e.status,
      priorityScore: e.priorityScore,
      gamesPlayedToday: e.gamesPlayedToday,
      cooldownUntilRound: e.cooldownUntilRound,
      onCooldown: e.cooldownUntilRound > queue.roundCounter,
      joinedAt: e.joinedAt,
      selectedAt: e.selectedAt,
      readyExpiresAt: e.readyExpiresAt,
    };
  };

  const nowPlaying = activeEntries
    .filter((e) => e.status === 'selected' || e.status === 'playing')
    .map(enrichEntry);

  const waiting = activeEntries
    .filter((e) => e.status === 'waiting')
    .sort((a, b) => {
      if (a.gamesPlayedToday !== b.gamesPlayedToday) return a.gamesPlayedToday - b.gamesPlayedToday;
      if (b.priorityScore !== a.priorityScore) return b.priorityScore - a.priorityScore;
      return new Date(a.joinedAt).getTime() - new Date(b.joinedAt).getTime();
    })
    .map((e, idx) => ({ ...enrichEntry(e), position: idx + 1 }));

  const callerEntry = callerUid
    ? activeEntries.find((e) => e.userUid === callerUid) ?? null
    : null;
  const isOwner = Boolean(callerUid && callerUid === streamer.userUid);
  const canViewRoom = canAccessRoomCode({
    requesterUid: callerUid,
    streamerOwnerUid: streamer.userUid,
    entryStatus: callerEntry?.status as
      | 'waiting'
      | 'selected'
      | 'playing'
      | 'played'
      | 'skipped'
      | 'left'
      | null,
  });

  // SECURITY: Never include roomCodeEncrypted or plaintext room code in public queue payload!
  return {
    queue: {
      id: queue.id,
      streamerId: streamer.id,
      streamerDisplayName: streamer.displayName,
      status: queue.status,
      maxSlotsPerLobby: queue.maxSlotsPerLobby,
      cooldownGames: queue.cooldownGames,
      readyTimeoutSeconds: queue.readyTimeoutSeconds,
      allowGuestChatJoin: queue.allowGuestChatJoin,
      roundCounter: queue.roundCounter,
      hasRoomCode: Boolean(queue.roomCodeEncrypted),
      roomNotes: queue.roomNotes,
    },
    nowPlaying,
    waiting,
    totalWaiting: waiting.length,
    callerAccess: {
      isOwner,
      canViewRoomCode: canViewRoom,
      myEntry: callerEntry ? enrichEntry(callerEntry) : null,
      myPosition: callerEntry
        ? waiting.find((w) => w.id === callerEntry.id)?.position ?? null
        : null,
    },
  };
}

function safeTokenEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export async function getQueueOverlayState(streamerId: number, providedToken: string) {
  const streamerRows = await db
    .select()
    .from(streamerProfiles)
    .where(eq(streamerProfiles.id, streamerId))
    .limit(1);
  const streamer = streamerRows[0];
  if (!streamer) throw new Error('Streamer not found.');

  if (!providedToken || !safeTokenEqual(providedToken, streamer.overlayToken)) {
    const err = new Error('Invalid or missing overlay token.') as Error & { statusCode?: number };
    err.statusCode = 403;
    throw err;
  }

  const state = await getPublicQueueState(streamer.id, null);

  let savedQueueConfig: Record<string, unknown> | null = null;
  if (streamer.queueOverlayConfig) {
    try {
      const parsed = JSON.parse(streamer.queueOverlayConfig);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        savedQueueConfig = parsed as Record<string, unknown>;
      }
    } catch {
      savedQueueConfig = null;
    }
  }

  const slug = streamer.displayName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

  // SECURITY: OBS Overlay MUST NEVER expose room code or room notes
  return {
    streamerDisplayName: streamer.displayName,
    slug,
    status: state.queue.status,
    maxSlotsPerLobby: state.queue.maxSlotsPerLobby,
    totalWaiting: state.totalWaiting,
    config: savedQueueConfig,
    nowPlaying: state.nowPlaying.map((p) => ({
      ign: p.ign,
      platform: p.platform,
      chatUsername: p.chatUsername,
      clanTag: p.clanTag,
      rankLabel: p.rankLabel,
      status: p.status,
      readyExpiresAt: p.readyExpiresAt,
    })),
    upNext: state.waiting.slice(0, 8).map((p) => ({
      position: p.position,
      ign: p.ign,
      platform: p.platform,
      chatUsername: p.chatUsername,
      clanTag: p.clanTag,
      rankLabel: p.rankLabel,
      gamesPlayedToday: p.gamesPlayedToday,
    })),
  };
}

export async function getQueueRoomCodeAuthorized(queueId: number, callerUid: string) {
  const qRows = await db
    .select()
    .from(viewerQueues)
    .where(eq(viewerQueues.id, queueId))
    .limit(1);
  const queue = qRows[0];
  if (!queue) {
    const err = new Error('Queue not found.') as Error & { statusCode?: number };
    err.statusCode = 404;
    throw err;
  }

  const sRows = await db
    .select()
    .from(streamerProfiles)
    .where(eq(streamerProfiles.id, queue.streamerId))
    .limit(1);
  const streamer = sRows[0];
  if (!streamer) {
    const err = new Error('Streamer not found.') as Error & { statusCode?: number };
    err.statusCode = 404;
    throw err;
  }

  const entryRows = await db
    .select()
    .from(viewerQueueEntries)
    .where(
      and(
        eq(viewerQueueEntries.queueId, queue.id),
        eq(viewerQueueEntries.userUid, callerUid),
        inArray(viewerQueueEntries.status, ['selected', 'playing'])
      )
    )
    .limit(1);

  const authorized = canAccessRoomCode({
    requesterUid: callerUid,
    streamerOwnerUid: streamer.userUid,
    entryStatus: (entryRows[0]?.status as 'selected' | 'playing' | undefined) ?? null,
  });

  if (!authorized) {
    const err = new Error(
      'Room code is strictly private to the streamer and currently selected players.'
    ) as Error & { statusCode?: number };
    err.statusCode = 403;
    throw err;
  }

  const roomCode = queue.roomCodeEncrypted ? decryptRoomCode(queue.roomCodeEncrypted) : null;
  return {
    queueId: queue.id,
    roomCode,
    roomNotes: queue.roomNotes,
    status: queue.status,
  };
}

async function assertQueueOwner(queueId: number, ownerUid: string) {
  const qRows = await db
    .select()
    .from(viewerQueues)
    .where(eq(viewerQueues.id, queueId))
    .limit(1);
  const queue = qRows[0];
  if (!queue) throw new Error('Viewer queue not found.');

  const sRows = await db
    .select()
    .from(streamerProfiles)
    .where(eq(streamerProfiles.id, queue.streamerId))
    .limit(1);
  const streamer = sRows[0];
  if (!streamer || streamer.userUid !== ownerUid) {
    const err = new Error('Only the streamer who owns this queue can manage it.') as Error & {
      statusCode?: number;
    };
    err.statusCode = 403;
    throw err;
  }
  return { queue, streamer };
}

export async function updateQueueSettings(
  queueId: number,
  ownerUid: string,
  input: {
    status?: string;
    maxSlotsPerLobby?: number;
    cooldownGames?: number;
    readyTimeoutSeconds?: number;
    allowGuestChatJoin?: boolean;
    roomCode?: string | null;
    roomNotes?: string | null;
  }
) {
  const { queue, streamer } = await assertQueueOwner(queueId, ownerUid);

  const status =
    input.status && ALLOWED_QUEUE_STATUSES.has(input.status) ? input.status : queue.status;
  const maxSlotsPerLobby =
    input.maxSlotsPerLobby !== undefined
      ? Math.max(1, Math.min(9, Math.floor(Number(input.maxSlotsPerLobby) || 4)))
      : queue.maxSlotsPerLobby;
  const cooldownGames =
    input.cooldownGames !== undefined
      ? Math.max(0, Math.min(5, Math.floor(Number(input.cooldownGames) || 1)))
      : queue.cooldownGames;
  const readyTimeoutSeconds =
    input.readyTimeoutSeconds !== undefined
      ? Math.max(30, Math.min(600, Math.floor(Number(input.readyTimeoutSeconds) || 120)))
      : queue.readyTimeoutSeconds;
  const allowGuestChatJoin =
    input.allowGuestChatJoin !== undefined
      ? Boolean(input.allowGuestChatJoin)
      : queue.allowGuestChatJoin;

  let roomCodeEncrypted = queue.roomCodeEncrypted;
  if (input.roomCode !== undefined) {
    const cleaned = (input.roomCode ?? '').trim().slice(0, 64);
    roomCodeEncrypted = cleaned ? encryptRoomCode(cleaned) : null;
  }

  const roomNotes =
    input.roomNotes !== undefined
      ? (input.roomNotes ?? '').trim().slice(0, 200) || null
      : queue.roomNotes;

  await db
    .update(viewerQueues)
    .set({
      status,
      maxSlotsPerLobby,
      cooldownGames,
      readyTimeoutSeconds,
      allowGuestChatJoin,
      roomCodeEncrypted,
      roomNotes,
      updatedAt: new Date(),
    })
    .where(eq(viewerQueues.id, queue.id));

  await db
    .update(streamerProfiles)
    .set({ queueOpen: status === 'open' })
    .where(eq(streamerProfiles.id, streamer.id));

  invalidateCachePrefix('live:');
  return getPublicQueueState(streamer.id, ownerUid);
}

export async function joinViewerQueue(queueId: number, userUid: string) {
  const verified = await getVerifiedPlayerForUid(userUid);
  if (!verified) {
    throw new Error(
      'You must claim & verify your Critical Ops IGN in your Account page before joining a Viewer Queue.'
    );
  }

  const qRows = await db
    .select()
    .from(viewerQueues)
    .where(eq(viewerQueues.id, queueId))
    .limit(1);
  const queue = qRows[0];
  if (!queue) throw new Error('Viewer queue not found.');
  if (queue.status !== 'open') {
    throw new Error('This Viewer Queue is currently paused or closed.');
  }

  const existing = await db
    .select()
    .from(viewerQueueEntries)
    .where(
      and(
        eq(viewerQueueEntries.queueId, queue.id),
        eq(viewerQueueEntries.userUid, userUid)
      )
    )
    .orderBy(desc(viewerQueueEntries.id));

  const alreadyActive = existing.find((e) =>
    e.status === 'waiting' || e.status === 'selected' || e.status === 'playing'
  );
  if (alreadyActive) {
    return getPublicQueueState(queue.streamerId, userUid);
  }

  // Carry over gamesPlayedToday & cooldownUntilRound from earlier today
  const startOfToday = new Date();
  startOfToday.setUTCHours(0, 0, 0, 0);
  const todaysEntries = existing.filter((e) => new Date(e.joinedAt) >= startOfToday);
  const gamesPlayedToday = todaysEntries.reduce((max, e) => Math.max(max, e.gamesPlayedToday), 0);
  const cooldownUntilRound = todaysEntries.reduce(
    (max, e) => Math.max(max, e.cooldownUntilRound),
    0
  );

  const priorityBonus = await consumeUnusedPriorityPass(queue.streamerId, userUid);

  await db.insert(viewerQueueEntries).values({
    queueId: queue.id,
    userUid,
    copsUserId: verified.copsUserId,
    ign: verified.username,
    status: 'waiting',
    priorityScore: priorityBonus,
    gamesPlayedToday,
    cooldownUntilRound,
  });

  void bumpHypeAutoMomentum(queue.streamerId, 10);

  await emitAlertEvent({
    dedupeKey: `queue_join:${queue.id}:${userUid}:${Math.floor(Date.now() / 15000)}`,
    eventType: 'queue_join',
    copsUserId: verified.copsUserId,
    streamerId: queue.streamerId,
    title: priorityBonus > 0 ? `PRIORITY QUEUE JOIN · ${verified.username}` : `VIEWER QUEUE JOIN · ${verified.username}`,
    message:
      priorityBonus > 0
        ? `${verified.username} (${getRankLabel(verified.currentRank)}) joined the viewer queue with a Priority Pass!`
        : `${verified.username} (${getRankLabel(verified.currentRank)}) joined the viewer queue!`,
    payload: {
      queueId: queue.id,
      copsUserId: verified.copsUserId,
      priorityBonus,
    },
  });

  invalidateCachePrefix('live:');
  return getPublicQueueState(queue.streamerId, userUid);
}

export type ChatPlatform = 'youtube' | 'twitch' | 'kick' | 'web';

export function normalizeChatUserKey(platform: string, chatUser: string): string {
  const cleanUser = chatUser.trim().replace(/^@/, '').toLowerCase();
  const cleanPlatform = (platform || 'web').trim().toLowerCase() || 'web';
  return `${cleanPlatform}:${cleanUser}`;
}

export async function joinViewerQueueFromChat(input: {
  queueId: number;
  platform: ChatPlatform;
  chatUser: string;
  ign: string;
}): Promise<{
  ok: boolean;
  status: 'joined' | 'updated_ign' | 'already_selected' | 'invalid_ign' | 'queue_closed' | 'guest_disabled';
  ign?: string;
  position?: number | null;
  message: string;
}> {
  const trimmedIgn = input.ign.trim();
  if (trimmedIgn.length < 2 || trimmedIgn.length > 32) {
    return {
      ok: false,
      status: 'invalid_ign',
      message: 'Please provide your Critical Ops IGN: !join <YourIGN> (2–32 characters).',
    };
  }

  const qRows = await db
    .select()
    .from(viewerQueues)
    .where(eq(viewerQueues.id, input.queueId))
    .limit(1);
  const queue = qRows[0];
  if (!queue) {
    return { ok: false, status: 'queue_closed', message: 'Viewer queue not found.' };
  }

  const cleanChatUser = input.chatUser.trim().replace(/^@/, '');
  const chatUserKey = normalizeChatUserKey(input.platform, cleanChatUser);

  // Check for existing active entry by chatUserKey
  const existingRows = await db
    .select()
    .from(viewerQueueEntries)
    .where(
      and(
        eq(viewerQueueEntries.queueId, queue.id),
        eq(viewerQueueEntries.chatUserKey, chatUserKey),
        inArray(viewerQueueEntries.status, ['waiting', 'selected', 'playing'])
      )
    )
    .limit(1);
  const existing = existingRows[0];

  if (existing) {
    if (existing.status === 'selected' || existing.status === 'playing') {
      return {
        ok: true,
        status: 'already_selected',
        ign: existing.ign,
        position: null,
        message: `@${cleanChatUser} (${existing.ign}) is already up for the lobby! Watch for the in-game Critical Ops invite.`,
      };
    }

    // Waiting: update IGN in place without changing joinedAt or losing queue position
    await db
      .update(viewerQueueEntries)
      .set({ ign: trimmedIgn, chatUsername: cleanChatUser })
      .where(eq(viewerQueueEntries.id, existing.id));

    invalidateCachePrefix('live:');
    const state = await getPublicQueueState(queue.streamerId, existing.userUid);
    const pos = state.waiting.find((w) => w.id === existing.id)?.position ?? null;
    return {
      ok: true,
      status: 'updated_ign',
      ign: trimmedIgn,
      position: pos,
      message: `@${cleanChatUser} updated IGN to ${trimmedIgn} (kept position #${pos ?? '?'}).`,
    };
  }

  if (queue.status !== 'open') {
    return {
      ok: false,
      status: 'queue_closed',
      message: `Viewer queue is currently ${queue.status.toUpperCase()}.`,
    };
  }

  // Check if chat user has a linked verified CopsHub account
  const verifiedUid = cleanChatUser ? await resolveVerifiedUidByChatUser(cleanChatUser) : null;
  let copsUserId: number | null = null;
  let priorityScore = 0;

  if (verifiedUid) {
    const verified = await getVerifiedPlayerForUid(verifiedUid);
    copsUserId = verified?.copsUserId ?? null;
    const priorityBonus = await consumeUnusedPriorityPass(queue.streamerId, verifiedUid).catch(() => 0);
    if (priorityBonus > 0) priorityScore = priorityBonus;
  } else if (!queue.allowGuestChatJoin) {
    return {
      ok: false,
      status: 'guest_disabled',
      message: `@${cleanChatUser}: Guest chat joins are disabled. Link & verify your C-Ops IGN at /live to join.`,
    };
  }

  const inserted = await db
    .insert(viewerQueueEntries)
    .values({
      queueId: queue.id,
      userUid: verifiedUid,
      copsUserId,
      ign: trimmedIgn,
      platform: input.platform,
      chatUserKey,
      chatUsername: cleanChatUser,
      status: 'waiting',
      priorityScore,
    })
    .returning();

  invalidateCachePrefix('live:');
  const state = await getPublicQueueState(queue.streamerId, verifiedUid);
  const pos = state.waiting.find((w) => w.id === inserted[0].id)?.position ?? state.totalWaiting;

  return {
    ok: true,
    status: 'joined',
    ign: trimmedIgn,
    position: pos,
    message: `@${cleanChatUser} (${trimmedIgn}) joined the queue at #${pos}! Watch for the in-game Critical Ops invite when picked.`,
  };
}

export async function leaveViewerQueue(queueId: number, userUid: string) {
  const qRows = await db
    .select()
    .from(viewerQueues)
    .where(eq(viewerQueues.id, queueId))
    .limit(1);
  const queue = qRows[0];
  if (!queue) throw new Error('Viewer queue not found.');

  await db
    .update(viewerQueueEntries)
    .set({ status: 'left' })
    .where(
      and(
        eq(viewerQueueEntries.queueId, queue.id),
        eq(viewerQueueEntries.userUid, userUid),
        inArray(viewerQueueEntries.status, ['waiting', 'selected', 'playing'])
      )
    );

  invalidateCachePrefix('live:');
  return getPublicQueueState(queue.streamerId, userUid);
}

export async function pullNextQueuePlayers(queueId: number, ownerUid: string, requestedCount?: number) {
  const { queue, streamer } = await assertQueueOwner(queueId, ownerUid);

  const entries = await db
    .select()
    .from(viewerQueueEntries)
    .where(eq(viewerQueueEntries.queueId, queue.id));

  const currentlySelectedCount = entries.filter(
    (e) => e.status === 'selected' || e.status === 'playing'
  ).length;
  const openSlots = Math.max(0, queue.maxSlotsPerLobby - currentlySelectedCount);
  const count =
    requestedCount !== undefined
      ? Math.max(1, Math.min(queue.maxSlotsPerLobby, Math.floor(requestedCount)))
      : Math.max(1, openSlots || queue.maxSlotsPerLobby);

  const chosen = selectNextQueuePlayers(
    entries.map((e) => ({
      id: e.id,
      userUid: e.userUid,
      copsUserId: e.copsUserId,
      ign: e.ign,
      status: e.status as 'waiting' | 'selected' | 'playing' | 'played' | 'skipped' | 'left',
      priorityScore: e.priorityScore,
      gamesPlayedToday: e.gamesPlayedToday,
      cooldownUntilRound: e.cooldownUntilRound,
      joinedAt: new Date(e.joinedAt).getTime(),
    })),
    { slots: count, currentRound: queue.roundCounter }
  );

  if (chosen.length > 0) {
    const now = new Date();
    const readyExpiresAt = new Date(now.getTime() + queue.readyTimeoutSeconds * 1000);
    await db
      .update(viewerQueueEntries)
      .set({ status: 'selected', selectedAt: now, readyExpiresAt })
      .where(inArray(viewerQueueEntries.id, chosen.map((c) => c.id)));

    for (const c of chosen) {
      void bumpHypeAutoMomentum(queue.streamerId, 10);

      await emitAlertEvent({
        eventType: 'viewer_picked',
        copsUserId: streamer.copsUserId,
        streamerId: streamer.id,
        title: `@${c.ign} PICKED FOR NEXT MATCH`,
        message: `Accept Critical Ops invite within ${queue.readyTimeoutSeconds}s!`,
        payload: { viewerIgn: c.ign, queueId, readyTimeoutSeconds: queue.readyTimeoutSeconds },
        dedupeKey: `viewer_picked_${queueId}_${c.id}_${now.getTime()}`,
      }).catch(() => {});
    }
  }

  invalidateCachePrefix('live:');
  return {
    selectedCount: chosen.length,
    state: await getPublicQueueState(streamer.id, ownerUid),
  };
}

export async function rotateQueueMatch(
  queueId: number,
  ownerUid: string,
  autoPickCount?: number
) {
  let state = await markQueueMatchDone(queueId, ownerUid);
  let selectedCount = 0;
  if (autoPickCount && Number.isFinite(autoPickCount) && autoPickCount > 0) {
    const picked = await pullNextQueuePlayers(queueId, ownerUid, Math.min(8, Math.floor(autoPickCount)));
    selectedCount = picked.selectedCount;
    state = picked.state;
  }
  return { selectedCount, state };
}

export async function markQueueMatchDone(queueId: number, ownerUid: string) {
  const { queue, streamer } = await assertQueueOwner(queueId, ownerUid);
  const nextRound = queue.roundCounter + 1;

  const activeLobby = await db
    .select()
    .from(viewerQueueEntries)
    .where(
      and(
        eq(viewerQueueEntries.queueId, queue.id),
        inArray(viewerQueueEntries.status, ['selected', 'playing'])
      )
    );

  for (const entry of activeLobby) {
    await db
      .update(viewerQueueEntries)
      .set({
        status: 'played',
        gamesPlayedToday: entry.gamesPlayedToday + 1,
        cooldownUntilRound: nextRound + queue.cooldownGames,
      })
      .where(eq(viewerQueueEntries.id, entry.id));
  }

  await db
    .update(viewerQueues)
    .set({ roundCounter: nextRound, updatedAt: new Date() })
    .where(eq(viewerQueues.id, queue.id));

  invalidateCachePrefix('live:');
  return getPublicQueueState(streamer.id, ownerUid);
}

export async function updateQueueEntryByOwner(
  queueId: number,
  ownerUid: string,
  entryId: number,
  action: 'playing' | 'kick' | 'skip' | 'skip_and_replace' | 'priority'
) {
  const { queue, streamer } = await assertQueueOwner(queueId, ownerUid);

  const rows = await db
    .select()
    .from(viewerQueueEntries)
    .where(and(eq(viewerQueueEntries.id, entryId), eq(viewerQueueEntries.queueId, queue.id)))
    .limit(1);
  const entry = rows[0];
  if (!entry) throw new Error('Queue entry not found.');

  if (action === 'playing') {
    await db
      .update(viewerQueueEntries)
      .set({ status: 'playing', readyExpiresAt: null })
      .where(eq(viewerQueueEntries.id, entry.id));
  } else if (action === 'skip' || action === 'kick') {
    await db
      .update(viewerQueueEntries)
      .set({ status: action === 'skip' ? 'skipped' : 'left', readyExpiresAt: null })
      .where(eq(viewerQueueEntries.id, entry.id));
  } else if (action === 'skip_and_replace') {
    await db
      .update(viewerQueueEntries)
      .set({ status: 'skipped', readyExpiresAt: null })
      .where(eq(viewerQueueEntries.id, entry.id));
    const pulled = await pullNextQueuePlayers(queueId, ownerUid, 1);
    return pulled.state;
  } else if (action === 'priority') {
    await db
      .update(viewerQueueEntries)
      .set({ priorityScore: entry.priorityScore + 1 })
      .where(eq(viewerQueueEntries.id, entry.id));
  }

  invalidateCachePrefix('live:');
  return getPublicQueueState(streamer.id, ownerUid);
}

// ============================================================================
// Chat Bot Viewer Queue Commands (!join, !leave, !queue) — 100% PostgreSQL
// ============================================================================
export interface BotChannelContext {
  streamerId: number;
  copsUserId: number;
  streamerName: string;
  streamerOwnerUid: string;
  platform?: string;
  chatUser?: string | null;
  /** When true (GET /api/bot/text), !join/!leave only trust chatUser matched to a verified account */
  strictChatUserAuth?: boolean;
}

export async function handleBotQueueCommand(
  cmd: '!join' | '!leave' | '!queue' | '!pos',
  arg: string,
  callerUid?: string | null,
  channelContext?: BotChannelContext | null
): Promise<string> {
  const tokens = arg.trim().split(/\s+/).filter(Boolean);

  // Locate target streamer (channel-bound first when channelContext is present)
  const findTargetStreamer = async (hint?: string) => {
    if (channelContext && (!hint || channelContext.strictChatUserAuth)) {
      const bound = await db
        .select()
        .from(streamerProfiles)
        .where(eq(streamerProfiles.id, channelContext.streamerId))
        .limit(1);
      if (bound[0]) return bound[0];
    }
    if (hint) {
      const clean = hint.replace(/^@/, '');
      const matched = await db
        .select()
        .from(streamerProfiles)
        .where(
          or(
            ilike(streamerProfiles.displayName, clean),
            ilike(streamerProfiles.twitchLogin, clean),
            ilike(streamerProfiles.youtubeHandle, clean),
            ilike(streamerProfiles.kickSlug, clean)
          )
        )
        .limit(1);
      if (matched[0]) return matched[0];
    }
    const open = await db
      .select()
      .from(streamerProfiles)
      .where(eq(streamerProfiles.queueOpen, true))
      .orderBy(desc(streamerProfiles.isFeatured), desc(streamerProfiles.id))
      .limit(1);
    if (open[0]) return open[0];
    const anyApproved = await db
      .select()
      .from(streamerProfiles)
      .where(eq(streamerProfiles.isApproved, true))
      .orderBy(desc(streamerProfiles.id))
      .limit(1);
    return anyApproved[0] ?? null;
  };

  if (cmd === '!queue') {
    const streamer = await findTargetStreamer(channelContext ? undefined : tokens[0]);
    if (!streamer) {
      return 'No active streamer viewer queues found right now. Visit /live to browse streamers.';
    }
    const state = await getPublicQueueState(streamer.id, null);
    const statusLabel = state.queue.status.toUpperCase();
    const playingList = state.nowPlaying.map((p) => p.ign).join(', ') || 'None';
    const nextList =
      state.waiting
        .slice(0, 5)
        .map((p) => `#${p.position} ${p.ign}`)
        .join(' · ') || 'Queue is empty';
    return `${streamer.displayName} Queue [${statusLabel}] · Playing: ${playingList} · Up Next (${state.totalWaiting}): ${nextList}`;
  }

  // Strict chat-bot mode (GET /api/bot/text): bind to authenticated streamerId
  if (channelContext?.strictChatUserAuth && !callerUid) {
    const streamer = await findTargetStreamer();
    if (!streamer) {
      return 'Viewer queue unavailable right now. Visit /live to join.';
    }

    const rawChatUser = (channelContext.chatUser ?? '').trim();
    const cleanChatUser = rawChatUser.replace(/^@/, '');
    const platform = ((channelContext.platform ?? 'youtube').toLowerCase() as ChatPlatform) || 'youtube';
    const chatUserKey = cleanChatUser ? normalizeChatUserKey(platform, cleanChatUser) : null;
    const queue = await ensureQueueForStreamer(streamer.id);

    if (cmd === '!join') {
      if (!cleanChatUser) {
        return 'Unable to identify chat user. Please join via /live.';
      }
      const res = await joinViewerQueueFromChat({
        queueId: queue.id,
        platform,
        chatUser: cleanChatUser,
        ign: arg,
      });
      return res.message;
    }

    const targetUid = cleanChatUser ? await resolveVerifiedUidByChatUser(cleanChatUser) : null;

    if (cmd === '!pos') {
      const state = await getPublicQueueState(streamer.id, targetUid);
      const inLobby = state.nowPlaying.find(
        (p) =>
          (targetUid && p.userUid === targetUid) ||
          (cleanChatUser && p.chatUsername?.toLowerCase() === cleanChatUser.toLowerCase())
      );
      if (inLobby) {
        return `@${cleanChatUser || inLobby.ign} (${inLobby.ign}) is currently ${inLobby.status.toUpperCase()} in ${streamer.displayName}'s lobby!`;
      }
      const waitingEntry = state.waiting.find(
        (p) =>
          (targetUid && p.userUid === targetUid) ||
          (cleanChatUser && p.chatUsername?.toLowerCase() === cleanChatUser.toLowerCase())
      );
      if (waitingEntry) {
        return `@${cleanChatUser || waitingEntry.ign} (${waitingEntry.ign}) is #${waitingEntry.position} of ${state.totalWaiting} in ${streamer.displayName}'s queue.`;
      }
      return `@${cleanChatUser || 'Viewer'} is not currently in ${streamer.displayName}'s queue. Use !join <YourIGN> to join.`;
    }

    // !leave: remove by chatUserKey or userUid
    if (chatUserKey) {
      await db
        .update(viewerQueueEntries)
        .set({ status: 'left', readyExpiresAt: null })
        .where(
          and(
            eq(viewerQueueEntries.queueId, queue.id),
            eq(viewerQueueEntries.chatUserKey, chatUserKey),
            inArray(viewerQueueEntries.status, ['waiting', 'selected'])
          )
        );
    }
    if (targetUid) {
      await leaveViewerQueue(queue.id, targetUid);
    }
    invalidateCachePrefix('live:');
    return `@${cleanChatUser || 'Viewer'} removed from ${streamer.displayName}'s Viewer Queue.`;
  }

  // Standard / authenticated Studio Tester mode (POST /api/bot/command)
  let targetUid = callerUid ?? null;
  let streamerHint: string | undefined;

  if (tokens.length >= 2) {
    streamerHint = tokens[0];
    if (!targetUid) {
      targetUid = await resolveVerifiedUidByHandleOrIgn(tokens.slice(1).join(' '));
    }
  } else if (tokens.length === 1) {
    const maybeUid = !targetUid ? await resolveVerifiedUidByHandleOrIgn(tokens[0]) : null;
    if (maybeUid) {
      targetUid = maybeUid;
    } else {
      streamerHint = tokens[0];
    }
  }

  const streamer = await findTargetStreamer(streamerHint);
  if (!streamer) {
    return 'No active streamer queue found. Check /live for open Viewer Queues.';
  }

  if (!targetUid) {
    return `To use ${cmd}, verify your Critical Ops IGN in your C-Ops Tracker Account page first, then pass your verified IGN (e.g. "${cmd} ${streamer.displayName} YourIGN") or click Join on /live.`;
  }

  const queue = await ensureQueueForStreamer(streamer.id);

  if (cmd === '!pos') {
    const state = await getPublicQueueState(streamer.id, targetUid);
    const myEntry = state.callerAccess.myEntry;
    if (!myEntry) {
      return `You are not currently in ${streamer.displayName}'s Viewer Queue.`;
    }
    if (myEntry.status === 'selected' || myEntry.status === 'playing') {
      return `${myEntry.ign} is currently ${myEntry.status.toUpperCase()} in ${streamer.displayName}'s lobby!`;
    }
    return `${myEntry.ign} is #${state.callerAccess.myPosition ?? '?'} of ${state.totalWaiting} in ${streamer.displayName}'s queue.`;
  }

  if (cmd === '!join') {
    try {
      const state = await joinViewerQueue(queue.id, targetUid);
      const pos = state.callerAccess.myPosition;
      const myEntry = state.callerAccess.myEntry;
      if (myEntry && (myEntry.status === 'selected' || myEntry.status === 'playing')) {
        return `${myEntry.ign} is already SELECTED for ${streamer.displayName}'s lobby! Watch for the in-game Critical Ops invite.`;
      }
      return `${myEntry?.ign ?? 'Player'} joined ${streamer.displayName}'s Viewer Queue at position #${pos ?? state.totalWaiting}! Watch for the in-game Critical Ops invite when picked.`;
    } catch (err) {
      return err instanceof Error ? err.message : 'Unable to join Viewer Queue.';
    }
  }

  // !leave
  await leaveViewerQueue(queue.id, targetUid);
  return `Removed from ${streamer.displayName}'s Viewer Queue.`;
}

async function resolveVerifiedUidByChatUser(chatUser: string): Promise<string | null> {
  const clean = chatUser.trim().replace(/^@/, '');
  if (!clean) return null;

  // 1. Exact match on linked YouTube or Discord handle (preferred & safest)
  const handleUsers = await db
    .select({ uid: users.uid })
    .from(users)
    .where(
      or(
        ilike(users.youtubeHandle, clean),
        ilike(users.youtubeHandle, `@${clean}`),
        ilike(users.discordHandle, clean)
      )
    )
    .limit(2);
  if (handleUsers.length === 1) {
    const verified = await getVerifiedPlayerForUid(handleUsers[0].uid);
    if (verified) return handleUsers[0].uid;
  }

  // 2. Exact match on verified registered IGN
  const regRows = await db
    .select({ ownerUid: registeredPlayers.ownerUid })
    .from(registeredPlayers)
    .where(and(ilike(registeredPlayers.username, clean), eq(registeredPlayers.isVerified, true)))
    .limit(2);
  if (regRows.length === 1 && regRows[0]?.ownerUid) {
    return regRows[0].ownerUid;
  }

  // 3. Unique exact match on account displayName (skip generic default 'Player')
  if (clean.toLowerCase() !== 'player') {
    const displayUsers = await db
      .select({ uid: users.uid })
      .from(users)
      .where(ilike(users.displayName, clean))
      .limit(2);
    if (displayUsers.length === 1) {
      const verified = await getVerifiedPlayerForUid(displayUsers[0].uid);
      if (verified) return displayUsers[0].uid;
    }
  }

  return null;
}

async function resolveVerifiedUidByHandleOrIgn(identifier: string): Promise<string | null> {
  const clean = identifier.trim().replace(/^@/, '');
  if (!clean) return null;

  const regRows = await db
    .select({ ownerUid: registeredPlayers.ownerUid })
    .from(registeredPlayers)
    .where(and(ilike(registeredPlayers.username, clean), eq(registeredPlayers.isVerified, true)))
    .limit(1);
  if (regRows[0]?.ownerUid) return regRows[0].ownerUid;

  const userRows = await db
    .select({ uid: users.uid })
    .from(users)
    .where(
      or(
        ilike(users.youtubeHandle, clean),
        ilike(users.youtubeHandle, `@${clean}`),
        ilike(users.discordHandle, clean)
      )
    )
    .limit(1);
  if (!userRows[0]) return null;

  const verified = await getVerifiedPlayerForUid(userRows[0].uid);
  return verified ? userRows[0].uid : null;
}
