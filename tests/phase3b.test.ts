import 'dotenv/config';
import assert from 'node:assert/strict';
import { after, describe, it } from 'node:test';
import { eq } from 'drizzle-orm';
import { createPool, db } from '../src/db/index.ts';
import { users, webPushSubscriptions } from '../src/db/schema.ts';
import {
  dispatchWebPushToUsers,
  isValidPushEndpoint,
  savePushSubscription,
} from '../src/db/webPush.ts';
import {
  applyDocumentLocale,
  normalizeUiLang,
  SUPPORTED_LOCALES,
  translate,
} from '../src/lib/i18n.ts';
import {
  buildCsvDocument,
  escapeHtml,
  injectSeoMetaIntoHtml,
  IpRateLimiter,
  sanitizeCsvCell,
} from '../src/lib/phase3bHelpers.ts';

after(async () => {
  await createPool().end();
});

describe('Phase 3B: Dynamic SEO HTML Escaping & Injection', () => {
  it('escapes HTML and blocks XSS payloads in injected meta tags', () => {
    const rawHtml = `<!doctype html><html><head><title>Default</title><meta name="description" content="Old" /><meta property="og:title" content="Old" /></head><body></body></html>`;
    const maliciousName = `"><script>alert('xss')</script>&<img src=x>`;
    const rendered = injectSeoMetaIntoHtml(rawHtml, {
      title: `${maliciousName} — C-Ops Tracker`,
      description: `Stats for ${maliciousName}`,
      canonicalUrl: 'https://copstracker.app/p/123',
      ogType: 'profile',
    });

    assert.equal(rendered.includes('<script>alert'), false);
    assert.equal(rendered.includes('&quot;&gt;&lt;script&gt;'), true);
    assert.equal(rendered.includes('<link rel="canonical" href="https://copstracker.app/p/123" />'), true);
    assert.equal(rendered.includes('property="og:type" content="profile"'), true);
    assert.equal(escapeHtml(`a&b<c>d"e'f`), 'a&amp;b&lt;c&gt;d&quot;e&#39;f');
  });
});

describe('Phase 3B: CSV Formula-Injection Sanitizer', () => {
  it('prefixes dangerous spreadsheet formula cells with a single quote while preserving safe values', () => {
    assert.equal(sanitizeCsvCell('=SUM(A1:A5)'), "'=SUM(A1:A5)");
    assert.equal(sanitizeCsvCell('+cmd|calc'), "'+cmd|calc");
    assert.equal(sanitizeCsvCell('-1+1'), "'-1+1");
    assert.equal(
      sanitizeCsvCell('@HYPERLINK("http://evil")'),
      `"'@HYPERLINK(""http://evil"")"`
    );
    assert.equal(sanitizeCsvCell('\t=2+2'), "'\t=2+2");
    assert.equal(sanitizeCsvCell('Plaza'), 'Plaza');
    assert.equal(sanitizeCsvCell(1850), '1850');

    const csv = buildCsvDocument(
      ['player', 'map', 'kills'],
      [
        ['=EvilPlayer', 'Canals, West', 24],
        ['NormalIGN', 'Bureau', 18],
      ]
    );
    const lines = csv.trim().split(/\r?\n/);
    assert.equal(lines.length, 3);
    assert.equal(lines[1], "'=EvilPlayer,\"Canals, West\",24");
    assert.equal(lines[2], 'NormalIGN,Bureau,18');
  });
});

describe('Phase 3B: Public API Per-IP Rate Limiter', () => {
  it('enforces 60 requests/min per IP independently and resets after the window', () => {
    let now = 1_000_000;
    const limiter = new IpRateLimiter(60, 60_000);

    for (let i = 1; i <= 60; i += 1) {
      const res = limiter.check('203.0.113.10', now);
      assert.equal(res.allowed, true);
      assert.equal(res.remaining, 60 - i);
    }

    const blocked = limiter.check('203.0.113.10', now);
    assert.equal(blocked.allowed, false);
    assert.equal(blocked.remaining, 0);
    assert.ok(blocked.retryAfterSec >= 1);

    // Different IP is unaffected
    const otherIp = limiter.check('198.51.100.42', now);
    assert.equal(otherIp.allowed, true);
    assert.equal(otherIp.remaining, 59);

    // After window advances, original IP is allowed again
    now += 61_000;
    const reset = limiter.check('203.0.113.10', now);
    assert.equal(reset.allowed, true);
    assert.equal(reset.remaining, 59);
  });
});

describe('Phase 3B: 5-Locale i18n & Arabic RTL Document Direction', () => {
  it('supports en, hinglish, id, ar, es with fallback and RTL switching', () => {
    assert.equal(SUPPORTED_LOCALES.length, 5);
    assert.equal(normalizeUiLang('hi'), 'hinglish');
    assert.equal(normalizeUiLang('unknown-code'), 'en');

    assert.equal(translate('en', 'nav_leaderboards'), 'Leaderboards');
    assert.notEqual(translate('hinglish', 'nav_leaderboards'), '');
    assert.notEqual(translate('id', 'nav_leaderboards'), '');
    assert.notEqual(translate('ar', 'nav_leaderboards'), '');
    assert.notEqual(translate('es', 'nav_leaderboards'), '');
    // Fallback to key when unknown
    assert.equal(translate('ar', 'nonexistent_key_xyz'), 'nonexistent_key_xyz');

    const mockDoc = { documentElement: { dir: 'ltr', lang: 'en' } } as unknown as Document;
    applyDocumentLocale('ar', mockDoc);
    assert.equal(mockDoc.documentElement.dir, 'rtl');
    assert.equal(mockDoc.documentElement.lang, 'ar');

    applyDocumentLocale('en', mockDoc);
    assert.equal(mockDoc.documentElement.dir, 'ltr');
    assert.equal(mockDoc.documentElement.lang, 'en');
  });
});

describe('Phase 3B: Web Push Validation & Expired 410 Subscription Pruning (PostgreSQL)', () => {
  it('validates HTTPS push endpoints and prunes 410 Gone endpoints from PostgreSQL', async () => {
    assert.equal(isValidPushEndpoint('https://fcm.googleapis.com/fcm/send/abc'), true);
    assert.equal(isValidPushEndpoint('http://fcm.googleapis.com/fcm/send/abc'), false);
    assert.equal(isValidPushEndpoint('https://127.0.0.1/push'), false);
    assert.equal(isValidPushEndpoint('https://169.254.169.254/latest'), false);

    const testUid = `test_push_uid_${Date.now()}`;
    const validEndpoint = `https://updates.push.services.mozilla.com/wpush/v2/ok_${Date.now()}`;
    const expiredEndpoint = `https://updates.push.services.mozilla.com/wpush/v2/gone_${Date.now()}`;

    await db.insert(users).values({
      uid: testUid,
      email: `${testUid}@example.com`,
      displayName: 'Push Test User',
    });

    try {
      await savePushSubscription(testUid, {
        endpoint: validEndpoint,
        p256dh: 'BOr7_mock_p256dh_key_value_1234567890',
        auth: 'mock_auth_1234',
        userAgent: 'node-test',
      });
      await savePushSubscription(testUid, {
        endpoint: expiredEndpoint,
        p256dh: 'BOr7_mock_p256dh_key_value_0987654321',
        auth: 'mock_auth_5678',
        userAgent: 'node-test',
      });

      const result = await dispatchWebPushToUsers(
        [testUid],
        {
          title: 'Rank Up!',
          body: 'TestPlayer reached Spec Ops',
          url: '/p/123',
        },
        async (sub) => {
          if (sub.endpoint === expiredEndpoint) {
            const err = new Error('Gone') as Error & { statusCode?: number };
            err.statusCode = 410;
            throw err;
          }
          return { statusCode: 201 };
        }
      );

      assert.equal(result.sent, 1);
      assert.equal(result.pruned, 1);
      assert.equal(result.failed, 0);

      const remaining = await db
        .select()
        .from(webPushSubscriptions)
        .where(eq(webPushSubscriptions.userUid, testUid));

      assert.equal(remaining.length, 1);
      assert.equal(remaining[0].endpoint, validEndpoint);
    } finally {
      await db.delete(webPushSubscriptions).where(eq(webPushSubscriptions.userUid, testUid));
      await db.delete(users).where(eq(users.uid, testUid));
    }
  });
});
