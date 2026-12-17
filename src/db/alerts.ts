import crypto from 'crypto';
import { and, desc, eq, gt, inArray, or } from 'drizzle-orm';
import { db } from './index.ts';
import {
  alertEvents,
  inAppNotifications,
  playerFollows,
  registeredPlayers,
  streamerProfiles,
  userAlertChannels,
} from './schema.ts';
import {
  isValidDiscordWebhookUrl,
  maskWebhookUrl,
  parseAlertSettings,
  type AlertEventType,
  type StreamerAlertSettings,
} from '../lib/phase2Helpers.ts';
import {
  dispatchWebPushToUsers,
  getVapidConfig,
  listUserPushSubscriptionCount,
} from './webPush.ts';

function safeTokenEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

const EVENT_COLORS: Record<AlertEventType, number> = {
  rank_up: 0xf59e0b, // amber
  new_peak_mmr: 0x10b981, // emerald
  win_streak: 0xef4444, // red/fire
  big_match: 0x38bdf8, // sky
  post_match_recap: 0x10b981, // emerald broadcast card
  marathon_complete: 0x10b981,
  duel_complete: 0xf59e0b,
  roulette_result: 0xa855f7,
  gauntlet_complete: 0xef4444,
  streamer_live: 0xa855f7, // purple
  shop_redemption: 0xfbbf24, // gold
  queue_join: 0x22d3ee, // cyan
  viewer_picked: 0xff5733, // accent
  rank_down: 0xef4444, // red
  new_registration: 0x6366f1, // indigo
};

export interface EmitAlertParams {
  dedupeKey: string;
  eventType: AlertEventType;
  copsUserId?: number | null;
  streamerId?: number | null;
  title: string;
  message: string;
  payload?: Record<string, unknown>;
}

/**
 * Inserts a deduplicated alert_events row and triggers non-blocking outbound dispatch
 * (in-app notifications, Discord webhook, Telegram bot, optional WhatsApp).
 */
export async function emitAlertEvent(params: EmitAlertParams): Promise<typeof alertEvents.$inferSelect | null> {
  try {
    const inserted = await db
      .insert(alertEvents)
      .values({
        dedupeKey: params.dedupeKey.slice(0, 180),
        eventType: params.eventType,
        copsUserId: params.copsUserId ?? null,
        streamerId: params.streamerId ?? null,
        title: params.title.slice(0, 140),
        message: params.message.slice(0, 400),
        payloadJson: JSON.stringify(params.payload ?? {}),
      })
      .onConflictDoNothing({ target: alertEvents.dedupeKey })
      .returning();

    const event = inserted[0];
    if (!event) return null; // Already emitted (deduplicated)

    // Non-blocking outbound dispatch so syncEngine / livePoller never block
    void dispatchAlertEvent(event).catch(() => undefined);
    return event;
  } catch (err) {
    console.warn('emitAlertEvent deferred:', err instanceof Error ? err.message : err);
    return null;
  }
}

async function sendDiscordEmbed(
  webhookUrl: string,
  event: { eventType: string; title: string; message: string; createdAt?: Date | string }
): Promise<boolean> {
  if (!isValidDiscordWebhookUrl(webhookUrl)) return false;
  const color = EVENT_COLORS[event.eventType as AlertEventType] ?? 0xf59e0b;
  try {
    const res = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'C-Ops Tracker Alerts',
        embeds: [
          {
            title: event.title,
            description: event.message,
            color,
            footer: { text: `C-Ops Tracker · ${event.eventType.replace(/_/g, ' ').toUpperCase()}` },
            timestamp: new Date(event.createdAt ?? Date.now()).toISOString(),
          },
        ],
      }),
      signal: AbortSignal.timeout(5000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

async function sendTelegramMessage(
  chatId: string,
  event: { title: string; message: string }
): Promise<boolean> {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!token || !chatId || !/^-?\d{5,20}$/.test(chatId.trim())) return false;
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId.trim(),
        text: `${event.title}\n${event.message}`,
      }),
      signal: AbortSignal.timeout(5000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

async function sendWhatsAppMessage(
  phone: string,
  event: { title: string; message: string }
): Promise<boolean> {
  const token = process.env.WHATSAPP_TOKEN?.trim();
  const phoneId = process.env.WHATSAPP_PHONE_ID?.trim();
  if (!token || !phoneId || !phone || !/^\+?\d{8,16}$/.test(phone.trim())) return false;
  try {
    const res = await fetch(`https://graph.facebook.com/v20.0/${encodeURIComponent(phoneId)}/messages`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to: phone.trim().replace(/^\+/, ''),
        type: 'text',
        text: { body: `${event.title}\n${event.message}` },
      }),
      signal: AbortSignal.timeout(5000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

async function dispatchAlertEvent(event: typeof alertEvents.$inferSelect): Promise<void> {
  const targetUids = new Set<string>();

  // 1. Find followers interested in this player & event type
  if (event.copsUserId) {
    const follows = await db
      .select()
      .from(playerFollows)
      .where(eq(playerFollows.targetCopsUserId, event.copsUserId));

    for (const f of follows) {
      if (event.eventType === 'rank_up' && f.notifyRankUp) targetUids.add(f.followerUid);
      else if (event.eventType === 'new_peak_mmr' && f.notifyPeak) targetUids.add(f.followerUid);
      else if (event.eventType === 'win_streak' && f.notifyStreak) targetUids.add(f.followerUid);
      else if (event.eventType === 'streamer_live' && f.notifyLive) targetUids.add(f.followerUid);
      else if (event.eventType === 'big_match' && (f.notifyPeak || f.notifyStreak)) {
        targetUids.add(f.followerUid);
      }
    }
  }

  // 2. Notify streamer owner for shop redemptions & queue joins
  if (
    event.streamerId &&
    (event.eventType === 'shop_redemption' || event.eventType === 'queue_join')
  ) {
    const sRows = await db
      .select({ userUid: streamerProfiles.userUid })
      .from(streamerProfiles)
      .where(eq(streamerProfiles.id, event.streamerId))
      .limit(1);
    if (sRows[0]?.userUid) {
      targetUids.add(sRows[0].userUid);
    }
  }

  if (targetUids.size === 0) return;

  const uidList = Array.from(targetUids);
  const channelRows = await db
    .select()
    .from(userAlertChannels)
    .where(inArray(userAlertChannels.userUid, uidList));
  const channelByUid = new Map(channelRows.map((c) => [c.userUid, c]));

  // Insert in-app notifications & dispatch external webhooks concurrently
  await Promise.allSettled(
    uidList.map(async (uid) => {
      const ch = channelByUid.get(uid);
      const inAppEnabled = ch ? ch.inAppEnabled : true;
      if (inAppEnabled) {
        await db
          .insert(inAppNotifications)
          .values({
            userUid: uid,
            eventId: event.id,
            isRead: false,
          })
          .onConflictDoNothing();
      }

      if (ch?.discordWebhookUrl && isValidDiscordWebhookUrl(ch.discordWebhookUrl)) {
        await sendDiscordEmbed(ch.discordWebhookUrl, event);
      }
      if (ch?.telegramChatId && process.env.TELEGRAM_BOT_TOKEN?.trim()) {
        await sendTelegramMessage(ch.telegramChatId, event);
      }
      if (ch?.whatsappPhone && process.env.WHATSAPP_TOKEN?.trim() && process.env.WHATSAPP_PHONE_ID?.trim()) {
        await sendWhatsAppMessage(ch.whatsappPhone, event);
      }
    })
  );

  // Dispatch Web Push notifications if VAPID keys are configured (auto-prunes 404/410)
  const targetUrl =
    event.eventType === 'streamer_live'
      ? '/live'
      : event.copsUserId
        ? `/p/${event.copsUserId}`
        : '/';
  await dispatchWebPushToUsers(uidList, {
    title: event.title,
    body: event.message,
    url: targetUrl,
    tag: event.dedupeKey,
  }).catch(() => undefined);
}

// ============================================================================
// Follow Player API Helpers
// ============================================================================
export async function followPlayer(
  followerUid: string,
  targetCopsUserId: number,
  prefs?: {
    notifyRankUp?: boolean;
    notifyPeak?: boolean;
    notifyStreak?: boolean;
    notifyLive?: boolean;
  }
) {
  const existing = await db
    .select()
    .from(playerFollows)
    .where(
      and(
        eq(playerFollows.followerUid, followerUid),
        eq(playerFollows.targetCopsUserId, targetCopsUserId)
      )
    )
    .limit(1);

  if (existing[0]) {
    const updated = await db
      .update(playerFollows)
      .set({
        notifyRankUp: prefs?.notifyRankUp ?? existing[0].notifyRankUp,
        notifyPeak: prefs?.notifyPeak ?? existing[0].notifyPeak,
        notifyStreak: prefs?.notifyStreak ?? existing[0].notifyStreak,
        notifyLive: prefs?.notifyLive ?? existing[0].notifyLive,
      })
      .where(eq(playerFollows.id, existing[0].id))
      .returning();
    return updated[0];
  }

  const inserted = await db
    .insert(playerFollows)
    .values({
      followerUid,
      targetCopsUserId,
      notifyRankUp: prefs?.notifyRankUp ?? true,
      notifyPeak: prefs?.notifyPeak ?? true,
      notifyStreak: prefs?.notifyStreak ?? true,
      notifyLive: prefs?.notifyLive ?? true,
    })
    .returning();
  return inserted[0];
}

export async function unfollowPlayer(followerUid: string, targetCopsUserId: number) {
  await db
    .delete(playerFollows)
    .where(
      and(
        eq(playerFollows.followerUid, followerUid),
        eq(playerFollows.targetCopsUserId, targetCopsUserId)
      )
    );
  return { unfollowed: true, targetCopsUserId };
}

export async function listMyFollows(followerUid: string) {
  const rows = await db
    .select()
    .from(playerFollows)
    .where(eq(playerFollows.followerUid, followerUid))
    .orderBy(desc(playerFollows.createdAt));

  if (rows.length === 0) return [];

  const targetIds = rows.map((r) => r.targetCopsUserId);
  const players = await db
    .select({
      copsUserId: registeredPlayers.copsUserId,
      username: registeredPlayers.username,
      clanTag: registeredPlayers.clanTag,
      currentRank: registeredPlayers.currentRank,
      currentMmr: registeredPlayers.currentMmr,
    })
    .from(registeredPlayers)
    .where(inArray(registeredPlayers.copsUserId, targetIds));
  const playerMap = new Map(players.map((p) => [p.copsUserId, p]));

  return rows.map((r) => {
    const p = playerMap.get(r.targetCopsUserId);
    return {
      id: r.id,
      targetCopsUserId: r.targetCopsUserId,
      username: p?.username ?? `Player #${r.targetCopsUserId}`,
      clanTag: p?.clanTag ?? null,
      currentRank: p?.currentRank ?? 0,
      currentMmr: p?.currentMmr ?? 0,
      notifyRankUp: r.notifyRankUp,
      notifyPeak: r.notifyPeak,
      notifyStreak: r.notifyStreak,
      notifyLive: r.notifyLive,
      createdAt: r.createdAt,
    };
  });
}

// ============================================================================
// Alert Channels API Helpers
// ============================================================================
export async function getUserAlertChannels(userUid: string) {
  const [rows, pushCount] = await Promise.all([
    db.select().from(userAlertChannels).where(eq(userAlertChannels.userUid, userUid)).limit(1),
    listUserPushSubscriptionCount(userUid).catch(() => 0),
  ]);
  const ch = rows[0];
  const vapid = getVapidConfig();
  return {
    inAppEnabled: ch ? ch.inAppEnabled : true,
    hasDiscordWebhook: Boolean(ch?.discordWebhookUrl),
    discordWebhookMasked: maskWebhookUrl(ch?.discordWebhookUrl),
    telegramChatId: ch?.telegramChatId ?? null,
    telegramLinkCode: ch?.telegramLinkCode ?? null,
    whatsappPhone: ch?.whatsappPhone ?? null,
    webPushSubscriptionCount: pushCount,
    serverCapabilities: {
      telegramConfigured: Boolean(process.env.TELEGRAM_BOT_TOKEN?.trim()),
      whatsappConfigured: Boolean(
        process.env.WHATSAPP_TOKEN?.trim() && process.env.WHATSAPP_PHONE_ID?.trim()
      ),
      webPushConfigured: vapid.configured,
    },
  };
}

export async function updateUserAlertChannels(
  userUid: string,
  payload: {
    discordWebhookUrl?: string | null;
    telegramChatId?: string | null;
    generateTelegramCode?: boolean;
    whatsappPhone?: string | null;
    inAppEnabled?: boolean;
  }
) {
  const existingRows = await db
    .select()
    .from(userAlertChannels)
    .where(eq(userAlertChannels.userUid, userUid))
    .limit(1);
  const existing = existingRows[0];

  let nextDiscord = existing?.discordWebhookUrl ?? null;
  if (payload.discordWebhookUrl !== undefined) {
    const raw = (payload.discordWebhookUrl ?? '').trim();
    if (raw === '') {
      nextDiscord = null;
    } else if (!isValidDiscordWebhookUrl(raw)) {
      const err = new Error(
        'Invalid Discord webhook URL. Must match https://discord.com/api/webhooks/<id>/<token>.'
      ) as Error & { statusCode?: number };
      err.statusCode = 400;
      throw err;
    } else {
      nextDiscord = raw;
    }
  }

  let nextTelegramChatId = existing?.telegramChatId ?? null;
  if (payload.telegramChatId !== undefined) {
    const raw = (payload.telegramChatId ?? '').trim();
    if (raw === '') {
      nextTelegramChatId = null;
    } else if (!/^-?\d{5,20}$/.test(raw)) {
      const err = new Error('Telegram Chat ID must be a numeric ID (5-20 digits).') as Error & {
        statusCode?: number;
      };
      err.statusCode = 400;
      throw err;
    } else {
      nextTelegramChatId = raw;
    }
  }

  let nextTelegramCode = existing?.telegramLinkCode ?? null;
  if (payload.generateTelegramCode) {
    nextTelegramCode = `COPS-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  }

  let nextWhatsapp = existing?.whatsappPhone ?? null;
  if (payload.whatsappPhone !== undefined) {
    const raw = (payload.whatsappPhone ?? '').trim();
    if (raw === '') {
      nextWhatsapp = null;
    } else if (!/^\+?\d{8,16}$/.test(raw)) {
      const err = new Error('WhatsApp phone must be E.164 digits (e.g. +919876543210).') as Error & {
        statusCode?: number;
      };
      err.statusCode = 400;
      throw err;
    } else {
      nextWhatsapp = raw;
    }
  }

  const nextInApp = payload.inAppEnabled ?? existing?.inAppEnabled ?? true;

  await db
    .insert(userAlertChannels)
    .values({
      userUid,
      discordWebhookUrl: nextDiscord,
      telegramChatId: nextTelegramChatId,
      telegramLinkCode: nextTelegramCode,
      whatsappPhone: nextWhatsapp,
      inAppEnabled: nextInApp,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: userAlertChannels.userUid,
      set: {
        discordWebhookUrl: nextDiscord,
        telegramChatId: nextTelegramChatId,
        telegramLinkCode: nextTelegramCode,
        whatsappPhone: nextWhatsapp,
        inAppEnabled: nextInApp,
        updatedAt: new Date(),
      },
    });

  return getUserAlertChannels(userUid);
}

export async function sendTestAlertChannelPing(userUid: string) {
  const rows = await db
    .select()
    .from(userAlertChannels)
    .where(eq(userAlertChannels.userUid, userUid))
    .limit(1);
  const ch = rows[0];

  const sampleEvent = {
    eventType: 'rank_up',
    title: 'C-Ops Tracker Test Alert',
    message: 'Your alert channel is connected and ready for real-time Critical Ops updates.',
    createdAt: new Date(),
  };

  const results: Record<string, string> = {};

  if (ch?.discordWebhookUrl && isValidDiscordWebhookUrl(ch.discordWebhookUrl)) {
    const ok = await sendDiscordEmbed(ch.discordWebhookUrl, sampleEvent);
    results.discord = ok ? 'sent' : 'failed';
  }
  if (ch?.telegramChatId && process.env.TELEGRAM_BOT_TOKEN?.trim()) {
    const ok = await sendTelegramMessage(ch.telegramChatId, sampleEvent);
    results.telegram = ok ? 'sent' : 'failed';
  }
  if (ch?.whatsappPhone && process.env.WHATSAPP_TOKEN?.trim() && process.env.WHATSAPP_PHONE_ID?.trim()) {
    const ok = await sendWhatsAppMessage(ch.whatsappPhone, sampleEvent);
    results.whatsapp = ok ? 'sent' : 'failed';
  }
  const pushRes = await dispatchWebPushToUsers([userUid], {
    title: sampleEvent.title,
    body: sampleEvent.message,
    url: '/account',
    tag: 'test-ping',
  }).catch(() => ({ sent: 0, pruned: 0, failed: 0 }));
  if (pushRes.sent > 0) results.webPush = 'sent';
  else if (pushRes.failed > 0) results.webPush = 'failed';

  // Always create a test in-app notification so user can see the Bell light up immediately
  const ev = await db
    .insert(alertEvents)
    .values({
      dedupeKey: `test_ping:${userUid}:${Date.now()}`,
      eventType: 'rank_up',
      title: sampleEvent.title,
      message: sampleEvent.message,
      payloadJson: JSON.stringify({ test: true }),
    })
    .returning();
  if (ev[0]) {
    await db
      .insert(inAppNotifications)
      .values({ userUid, eventId: ev[0].id, isRead: false })
      .onConflictDoNothing();
    results.inApp = 'sent';
  }

  return results;
}

// ============================================================================
// In-App Notifications
// ============================================================================
export async function getUserNotifications(userUid: string, limit = 25) {
  const rows = await db
    .select({
      id: inAppNotifications.id,
      isRead: inAppNotifications.isRead,
      createdAt: inAppNotifications.createdAt,
      eventId: alertEvents.id,
      eventType: alertEvents.eventType,
      copsUserId: alertEvents.copsUserId,
      streamerId: alertEvents.streamerId,
      title: alertEvents.title,
      message: alertEvents.message,
      payloadJson: alertEvents.payloadJson,
    })
    .from(inAppNotifications)
    .innerJoin(alertEvents, eq(inAppNotifications.eventId, alertEvents.id))
    .where(eq(inAppNotifications.userUid, userUid))
    .orderBy(desc(inAppNotifications.createdAt))
    .limit(limit);

  const unreadCount = rows.filter((r) => !r.isRead).length;
  return {
    unreadCount,
    notifications: rows.map((r) => ({
      ...r,
      payload: (() => {
        try {
          return JSON.parse(r.payloadJson);
        } catch {
          return {};
        }
      })(),
    })),
  };
}

export async function markNotificationsRead(userUid: string, notificationIds?: number[]) {
  if (notificationIds && notificationIds.length > 0) {
    await db
      .update(inAppNotifications)
      .set({ isRead: true })
      .where(
        and(
          eq(inAppNotifications.userUid, userUid),
          inArray(inAppNotifications.id, notificationIds)
        )
      );
  } else {
    await db
      .update(inAppNotifications)
      .set({ isRead: true })
      .where(eq(inAppNotifications.userUid, userUid));
  }
  return { updated: true };
}

// ============================================================================
// OBS Alert Widget (Token-Gated)
// ============================================================================
export async function getStreamerOverlayAlerts(
  streamerId: number,
  providedToken: string,
  afterId: number
) {
  const sRows = await db
    .select()
    .from(streamerProfiles)
    .where(eq(streamerProfiles.id, streamerId))
    .limit(1);
  const streamer = sRows[0];
  if (!streamer) {
    const err = new Error('Streamer not found.') as Error & { statusCode?: number };
    err.statusCode = 404;
    throw err;
  }

  if (!providedToken || !safeTokenEqual(providedToken, streamer.overlayToken)) {
    const err = new Error('Invalid or missing overlay token.') as Error & { statusCode?: number };
    err.statusCode = 403;
    throw err;
  }

  const settings = parseAlertSettings(streamer.alertSettingsJson);
  const enabledTypes: string[] = (
    Object.entries(settings) as Array<[keyof StreamerAlertSettings, boolean]>
  )
    .filter(([, enabled]) => enabled)
    .map(([k]) => k);

  let savedAlertsConfig: Record<string, unknown> | null = null;
  if (streamer.alertsOverlayConfig) {
    try {
      const parsed = JSON.parse(streamer.alertsOverlayConfig);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        savedAlertsConfig = parsed as Record<string, unknown>;
      }
    } catch {
      savedAlertsConfig = null;
    }
  }

  // Live event celebrations always flow into the streamer's OBS Alert Widget
  enabledTypes.push(
    'marathon_complete',
    'duel_complete',
    'roulette_result',
    'gauntlet_complete',
    'viewer_picked',
    'rank_down',
    'post_match_recap',
    'new_peak_mmr'
  );

  // On initial connect (afterId === 0), return the latest cursor ID so historical alerts don't flood OBS
  if (afterId <= 0) {
    const latestRows = await db
      .select({ id: alertEvents.id })
      .from(alertEvents)
      .orderBy(desc(alertEvents.id))
      .limit(1);
    return { latestId: latestRows[0]?.id ?? 0, alerts: [], config: savedAlertsConfig };
  }

  const matchScope = settings.new_registration
    ? or(
        eq(alertEvents.streamerId, streamer.id),
        eq(alertEvents.copsUserId, streamer.copsUserId),
        eq(alertEvents.eventType, 'new_registration')
      )
    : or(
        eq(alertEvents.streamerId, streamer.id),
        eq(alertEvents.copsUserId, streamer.copsUserId)
      );

  const rows = await db
    .select()
    .from(alertEvents)
    .where(
      and(
        gt(alertEvents.id, afterId),
        matchScope,
        inArray(alertEvents.eventType, enabledTypes)
      )
    )
    .orderBy(alertEvents.id)
    .limit(20);

  const latestId = rows.length > 0 ? rows[rows.length - 1].id : afterId;
  return {
    latestId,
    config: savedAlertsConfig,
    alerts: rows.map((r) => ({
      id: r.id,
      eventType: r.eventType as AlertEventType,
      title: r.title,
      message: r.message,
      payload: (() => {
        try {
          return JSON.parse(r.payloadJson) as Record<string, unknown>;
        } catch {
          return {};
        }
      })(),
      createdAt: r.createdAt,
    })),
  };
}

export async function updateStreamerAlertSettings(
  ownerUid: string,
  partial: Partial<StreamerAlertSettings>
) {
  const sRows = await db
    .select()
    .from(streamerProfiles)
    .where(eq(streamerProfiles.userUid, ownerUid))
    .limit(1);
  const streamer = sRows[0];
  if (!streamer) {
    const err = new Error('Create a Streamer Profile first.') as Error & { statusCode?: number };
    err.statusCode = 404;
    throw err;
  }

  const merged: StreamerAlertSettings = {
    ...parseAlertSettings(streamer.alertSettingsJson),
    ...partial,
  };

  await db
    .update(streamerProfiles)
    .set({ alertSettingsJson: JSON.stringify(merged) })
    .where(eq(streamerProfiles.id, streamer.id));

  return merged;
}

export async function emitTestStudioAlert(ownerUid: string, eventType: AlertEventType = 'big_match') {
  const sRows = await db
    .select()
    .from(streamerProfiles)
    .where(eq(streamerProfiles.userUid, ownerUid))
    .limit(1);
  const streamer = sRows[0];
  if (!streamer) {
    const err = new Error('Create a Streamer Profile first.') as Error & { statusCode?: number };
    err.statusCode = 404;
    throw err;
  }

  const sampleCopy: Record<
    AlertEventType,
    { title: string; message: string; payload?: Record<string, unknown> }
  > = {
    rank_up: {
      title: `RANK UP · ${streamer.displayName}`,
      message: 'Promoted to Master Tier in Ranked Defuse!',
    },
    new_peak_mmr: {
      title: `NEW PEAK MMR · ${streamer.displayName}`,
      message: 'Reached a new all-time seasonal peak of 2,145 MMR!',
    },
    win_streak: {
      title: `5 WIN STREAK · ${streamer.displayName}`,
      message: 'Unstoppable run — 5 consecutive Ranked victories!',
    },
    big_match: {
      title: `BIG MATCH POP-OFF · ${streamer.displayName}`,
      message: 'Dropped 29 Kills with a 1.72 C-Ops Rating on Plaza!',
    },
    post_match_recap: {
      title: `POST-MATCH RECAP · ${streamer.displayName}`,
      message: 'VICTORY 13–9 on Bureau · 24/14/5 · 1.38 C-Ops Rating',
      payload: {
        mapName: 'Bureau',
        score: '13–9',
        won: true,
        kills: 24,
        deaths: 14,
        assists: 5,
        adr: 104.6,
        copsRating: 1.38,
        lobbyAvgMmr: 2180,
        mmrDelta: 24,
      },
    },
    marathon_complete: {
      title: `WEAPON MARATHON COMPLETE · ${streamer.displayName}`,
      message: 'Cleared all 4 weapons in Pistol to Sniper!',
    },
    duel_complete: {
      title: `LIVE DUEL COMPLETE · ${streamer.displayName}`,
      message: 'Won the 60-minute Kill Race duel (84 vs 71)!',
    },
    roulette_result: {
      title: 'CHAT ROULETTE PASSED',
      message: `${streamer.displayName} completed "Deagle Only · 5+ Kills"!`,
    },
    gauntlet_complete: {
      title: 'GAUNTLET CONQUERED',
      message: `${streamer.displayName} completed 5/5 Ranked Win Streak!`,
    },
    streamer_live: {
      title: `LIVE NOW · ${streamer.displayName}`,
      message: 'Streaming Critical Ops ranked games now.',
    },
    shop_redemption: {
      title: 'POINTS SHOP REDEMPTION',
      message: 'ViewerX redeemed "Next Map Pick" (500 pts) — "Play Bureau next!"',
    },
    queue_join: {
      title: 'VIEWER QUEUE JOIN',
      message: 'ClutchMaster (Diamond) joined the viewer queue!',
    },
    viewer_picked: {
      title: '@ViewerIGN PICKED FOR NEXT MATCH',
      message: 'Check Discord/Queue for lobby invite',
      payload: { viewerIgn: 'ViewerIGN' },
    },
    rank_down: {
      title: 'DEMOTED → MASTER IV',
      message: '1,980 MMR (-18)',
      payload: { newRankLabel: 'MASTER IV', newMmr: 1980, mmrDelta: -18 },
    },
    new_registration: {
      title: 'NEW COMMUNITY PLAYER',
      message: 'SniperPro verified their Critical Ops IGN on C-Ops Tracker!',
    },
  };

  const copy = sampleCopy[eventType] ?? sampleCopy.big_match;
  const inserted = await db
    .insert(alertEvents)
    .values({
      dedupeKey: `studio_test:${streamer.id}:${Date.now()}:${Math.random().toString(36).slice(2, 7)}`,
      eventType,
      copsUserId: streamer.copsUserId,
      streamerId: streamer.id,
      title: copy.title,
      message: copy.message,
      payloadJson: JSON.stringify({ test: true, ...(copy.payload ?? {}) }),
    })
    .returning();

  return inserted[0];
}
