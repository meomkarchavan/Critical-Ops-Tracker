import * as webpushNamespace from 'web-push';
import { and, eq, inArray } from 'drizzle-orm';
import { db } from './index.ts';
import { webPushSubscriptions } from './schema.ts';

const webpush = (
  (webpushNamespace as unknown as { default?: typeof webpushNamespace }).default ?? webpushNamespace
) as typeof webpushNamespace;

let vapidInitialized = false;

export function getVapidConfig(): {
  configured: boolean;
  publicKey: string | null;
  subject: string;
} {
  const publicKey = process.env.VAPID_PUBLIC_KEY?.trim() || '';
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim() || '';
  const subject = process.env.VAPID_SUBJECT?.trim() || 'mailto:admin@copstracker.app';

  if (!publicKey || !privateKey) {
    return { configured: false, publicKey: null, subject };
  }

  if (!vapidInitialized) {
    try {
      webpush.setVapidDetails(subject, publicKey, privateKey);
      vapidInitialized = true;
    } catch (err) {
      console.warn('Invalid VAPID configuration; Web Push disabled:', err instanceof Error ? err.message : err);
      return { configured: false, publicKey: null, subject };
    }
  }

  return { configured: true, publicKey, subject };
}

export function isValidPushEndpoint(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host === '169.254.169.254'
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export async function savePushSubscription(
  userUid: string,
  sub: { endpoint: string; p256dh: string; auth: string; userAgent?: string }
) {
  const endpoint = sub.endpoint.trim();
  const p256dh = sub.p256dh.trim();
  const auth = sub.auth.trim();

  if (!isValidPushEndpoint(endpoint)) {
    const err = new Error('Invalid HTTPS Web Push subscription endpoint.') as Error & { statusCode?: number };
    err.statusCode = 400;
    throw err;
  }
  if (p256dh.length < 16 || auth.length < 8) {
    const err = new Error('Missing Web Push encryption keys (p256dh / auth).') as Error & { statusCode?: number };
    err.statusCode = 400;
    throw err;
  }

  const [saved] = await db
    .insert(webPushSubscriptions)
    .values({
      userUid,
      endpoint,
      p256dh,
      auth,
      userAgent: (sub.userAgent ?? '').slice(0, 240),
    })
    .onConflictDoUpdate({
      target: webPushSubscriptions.endpoint,
      set: {
        userUid,
        p256dh,
        auth,
        userAgent: (sub.userAgent ?? '').slice(0, 240),
      },
    })
    .returning();

  return saved;
}

export async function deletePushSubscription(userUid: string, endpoint?: string) {
  if (endpoint && endpoint.trim()) {
    await db
      .delete(webPushSubscriptions)
      .where(
        and(
          eq(webPushSubscriptions.userUid, userUid),
          eq(webPushSubscriptions.endpoint, endpoint.trim())
        )
      );
  } else {
    await db.delete(webPushSubscriptions).where(eq(webPushSubscriptions.userUid, userUid));
  }
  return { unsubscribed: true };
}

export async function listUserPushSubscriptionCount(userUid: string): Promise<number> {
  const rows = await db
    .select({ id: webPushSubscriptions.id })
    .from(webPushSubscriptions)
    .where(eq(webPushSubscriptions.userUid, userUid));
  return rows.length;
}

export interface WebPushPayload {
  title: string;
  body: string;
  url: string;
  tag?: string;
}

export type PushSenderFn = (
  subscription: { endpoint: string; keys: { p256dh: string; auth: string } },
  payloadJson: string
) => Promise<unknown>;

/**
 * Dispatches Web Push notifications to matching user subscriptions and automatically
 * prunes expired 404 / 410 endpoints from PostgreSQL.
 */
export async function dispatchWebPushToUsers(
  userUids: string[],
  payload: WebPushPayload,
  customSender?: PushSenderFn
): Promise<{ sent: number; pruned: number; failed: number }> {
  if (userUids.length === 0) return { sent: 0, pruned: 0, failed: 0 };

  if (!customSender) {
    const cfg = getVapidConfig();
    if (!cfg.configured) return { sent: 0, pruned: 0, failed: 0 };
  }

  const subs = await db
    .select()
    .from(webPushSubscriptions)
    .where(inArray(webPushSubscriptions.userUid, userUids));

  if (subs.length === 0) return { sent: 0, pruned: 0, failed: 0 };

  const sender: PushSenderFn =
    customSender ?? ((sub, body) => webpush.sendNotification(sub, body, { TTL: 3600 }));
  const payloadJson = JSON.stringify(payload);

  let sent = 0;
  let failed = 0;
  const expiredEndpoints: string[] = [];

  await Promise.allSettled(
    subs.map(async (sub) => {
      try {
        await sender(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth },
          },
          payloadJson
        );
        sent += 1;
      } catch (err) {
        const statusCode = (err as { statusCode?: number })?.statusCode;
        if (statusCode === 404 || statusCode === 410) {
          expiredEndpoints.push(sub.endpoint);
        } else {
          failed += 1;
        }
      }
    })
  );

  if (expiredEndpoints.length > 0) {
    await db
      .delete(webPushSubscriptions)
      .where(inArray(webPushSubscriptions.endpoint, expiredEndpoints));
  }

  return { sent, pruned: expiredEndpoints.length, failed };
}
