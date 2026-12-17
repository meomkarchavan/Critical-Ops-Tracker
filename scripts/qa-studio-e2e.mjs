import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const BASE_URL = (process.env.QA_BASE_URL || 'http://127.0.0.1:8080').replace(/\/$/, '');
const PUBLIC_ONLY = process.env.QA_PUBLIC_ONLY === '1' || process.env.QA_PUBLIC_ONLY === 'true' || process.argv.includes('--public-only') || BASE_URL === 'https://copshub.in';
const UNSEEDED = process.env.QA_UNSEEDED === 'true' || process.env.QA_UNSEEDED === '1';
const ARTIFACTS_DIR = path.resolve(process.cwd(), 'qa-artifacts');
fs.mkdirSync(ARTIFACTS_DIR, { recursive: true });

const QA_STREAMER_TOKEN = 'qa-dev-token';
const QA_VIEWER_TOKEN = 'qa-viewer-token';
const QA_ROOM_CODE = 'QA-ROOM-7492';

const results = [];
const consoleErrors = [];
const pageErrors = [];
const httpErrors = [];

function record(group, name, passed, details = '') {
  results.push({ group, name, passed: Boolean(passed), details });
  const icon = passed ? 'PASS' : 'FAIL';
  console.log(`[${icon}] ${group} :: ${name}${details ? ` — ${details}` : ''}`);
}

function attachWatchers(page, labelPrefix = '') {
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(`${labelPrefix}${page.url()} :: ${msg.text()}`);
    }
  });
  page.on('pageerror', (err) => {
    pageErrors.push(`${labelPrefix}${page.url()} :: ${err.message}`);
  });
  page.on('response', (res) => {
    const url = res.url();
    if (res.status() >= 400 && !url.includes('/api/auth/me')) {
      httpErrors.push(`${labelPrefix}${res.status()} ${url}`);
    }
  });
}

async function checkNoOverflow(page, group, label) {
  const dims = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  const ok = dims.scrollWidth <= dims.innerWidth;
  record(group, `${label} (no overflow)`, ok, ok ? '' : `${dims.scrollWidth} > ${dims.innerWidth}`);
  if (!ok) {
    const safeName = label.replace(/[^a-z0-9]+/gi, '_').toLowerCase();
    await page
      .screenshot({ path: path.join(ARTIFACTS_DIR, `studio_overflow_${safeName}.png`) })
      .catch(() => {});
  }
}

async function apiJson(pathname, options = {}) {
  const res = await fetch(`${BASE_URL}${pathname}`, options);
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return { status: res.status, headers: res.headers, text, json };
}

async function assertOverlayTransparentAndIsolated(page, group, label, screenshotName) {
  const audit = await page.evaluate(() => {
    const rootChild = document.querySelector('#root > div');
    const htmlBg = getComputedStyle(document.documentElement).backgroundColor;
    const bodyBg = getComputedStyle(document.body).backgroundColor;
    const rootBg = rootChild ? getComputedStyle(rootChild).backgroundColor : 'missing';
    const hasShellNav = Boolean(
      document.querySelector('nav[aria-label="Primary"], nav[aria-label="Studio Navigation"], header')
    );
    const hasGaOrClarityScript = Array.from(document.scripts).some((s) => {
      const src = s.src || '';
      return src.includes('googletagmanager.com') || src.includes('clarity.ms');
    });
    return {
      htmlBg,
      bodyBg,
      rootBg,
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      scrollHeight: document.documentElement.scrollHeight,
      innerHeight: window.innerHeight,
      hasShellNav,
      hasGaOrClarityScript,
    };
  });

  const bgTransparent =
    audit.htmlBg === 'rgba(0, 0, 0, 0)' &&
    audit.bodyBg === 'rgba(0, 0, 0, 0)' &&
    audit.rootBg === 'rgba(0, 0, 0, 0)';
  record(
    group,
    `${label} transparent background (rgba(0, 0, 0, 0))`,
    bgTransparent,
    `html=${audit.htmlBg} body=${audit.bodyBg} root=${audit.rootBg}`
  );

  const noScrollbars =
    audit.scrollWidth <= audit.innerWidth && audit.scrollHeight <= audit.innerHeight;
  record(
    group,
    `${label} zero scrollbars at 1920x1080`,
    noScrollbars,
    `${audit.scrollWidth}x${audit.scrollHeight} <= ${audit.innerWidth}x${audit.innerHeight}`
  );

  record(group, `${label} zero app chrome & zero analytics scripts`, !audit.hasShellNav && !audit.hasGaOrClarityScript);

  const outPath = path.join(ARTIFACTS_DIR, screenshotName);
  const buf = await page.screenshot({ path: outPath, omitBackground: true });
  record(group, `${label} omitBackground screenshot captured`, buf.length > 0 && fs.existsSync(outPath));
}

async function runPublicOnlyChecks(browser) {
  const desktopCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await desktopCtx.newPage();
  attachWatchers(page, '[public] ');

  const analyticsRequests = [];
  const arenaApiRequests = [];
  page.on('request', (req) => {
    const u = req.url();
    if (u.includes('googletagmanager.com') || u.includes('clarity.ms')) {
      analyticsRequests.push(u);
    }
    if (u.includes('/api/predictions') || u.includes('/api/challenges') || u.includes('/api/shop')) {
      arenaApiRequests.push(u);
    }
  });

  // Gated Phase 2/3 routes in AppShell
  for (const [route, expectedBadge] of [
    ['/creators', 'Coming Soon'],
    ['/studio/dashboard', 'Coming Soon'],
    ['/live', 'Coming Soon'],
    ['/arena', 'Coming Soon · Phase 3'],
    ['/arena/predictions', 'Coming Soon · Phase 3'],
    ['/arena/shop', 'Coming Soon · Phase 3'],
  ]) {
    await page.goto(`${BASE_URL}${route}`, { waitUntil: 'networkidle', timeout: 25000 });
    const hasBadge = await page.locator(`text=${expectedBadge}`).first().isVisible().catch(() => false);
    const hasShell = (await page.locator('header, nav').count()) > 0;
    record('Public Gate', `${route} renders ComingSoon inside AppShell`, hasBadge && hasShell);
  }
  record('S10. Arena Gate', 'Zero Arena API requests on /arena/*', arenaApiRequests.length === 0, arenaApiRequests.join(', '));

  // Public embeds (S6)
  analyticsRequests.length = 0;
  for (const embedRoute of [
    '/embed/player/99900101',
    '/embed/player/189865836',
    '/embed/clan/999999999',
    '/embed/leaderboard',
  ]) {
    const res = await page.goto(`${BASE_URL}${embedRoute}`, { waitUntil: 'networkidle', timeout: 25000 });
    const text = (await page.locator('body').innerText()).trim();
    record('S6. Embeds', `${embedRoute} HTTP 200 & non-empty`, res?.status() === 200 && text.length > 10);
  }
  record('S6. Embeds', 'Zero GA4/Clarity network requests on /embed/*', analyticsRequests.length === 0, analyticsRequests.join(', '));

  await desktopCtx.close();

  // Public Stats Overlay transparency at 1920x1080 (S5 public check)
  const obsCtx = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  const obsPage = await obsCtx.newPage();
  attachWatchers(obsPage, '[public-obs] ');
  const obsAnalytics = [];
  obsPage.on('request', (req) => {
    const u = req.url();
    if (u.includes('googletagmanager.com') || u.includes('clarity.ms')) obsAnalytics.push(u);
  });
  await obsPage.goto(`${BASE_URL}/overlay/189865836`, { waitUntil: 'networkidle', timeout: 25000 });
  await obsPage.waitForSelector('text=Player #189865836', { timeout: 10000 }).catch(() => null);
  await assertOverlayTransparentAndIsolated(obsPage, 'S5. OBS Overlay', '/overlay/189865836', 'overlay_public_stats.png');
  record('S5. OBS Overlay', 'Zero GA4/Clarity requests on /overlay/*', obsAnalytics.length === 0, obsAnalytics.join(', '));
  await obsCtx.close();

  // Mobile overflow check
  const mobileCtx = await browser.newContext({ viewport: { width: 375, height: 812 } });
  const mPage = await mobileCtx.newPage();
  attachWatchers(mPage, '[public-mobile] ');
  for (const route of ['/creators', '/live', '/arena', '/developers']) {
    await mPage.goto(`${BASE_URL}${route}`, { waitUntil: 'networkidle', timeout: 25000 });
    await checkNoOverflow(mPage, 'Mobile 375x812', route);
  }
  await mobileCtx.close();

  // S9 non-destructive auth & robots checks
  for (const [method, endpoint] of [
    ['POST', '/api/streamer/profile'],
    ['POST', '/api/streamer/session'],
    ['PATCH', '/api/queues/1/settings'],
    ['POST', '/api/dev/simulate-overlay-event'],
  ]) {
    const r = await apiJson(endpoint, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    record('S9. Security', `Unauth ${method} ${endpoint} rejected (${r.status})`, [401, 403, 404].includes(r.status));
  }

  const rootRes = await fetch(`${BASE_URL}/`);
  const robotsHdr = rootRes.headers.get('x-robots-tag') ?? '';
  if (BASE_URL === 'https://copshub.in') {
    record('S9. Security', 'Prod host omits X-Robots-Tag noindex', !robotsHdr.toLowerCase().includes('noindex'), robotsHdr);
  } else {
    record('S9. Security', 'Non-prod host sets X-Robots-Tag noindex', robotsHdr.includes('noindex, nofollow, noarchive'), robotsHdr);
  }
}

async function runFullSuite(browser) {
  // Discover seeded streamer & queue dynamically via qa-dev-token
  const meRes = await apiJson('/api/streamer/profile/me', {
    headers: { Authorization: `Bearer ${QA_STREAMER_TOKEN}` },
  });
  const profile = meRes.json?.profile;
  if (meRes.status !== 200 || !profile?.id || !profile?.overlayToken) {
    record(
      'Bootstrap',
      'Seeded QA streamer profile available via qa-dev-token',
      false,
      `status=${meRes.status} — run ALLOW_DEV_SEED=true npx tsx scripts/seed-dev-studio.ts first`
    );
    return;
  }

  const streamerId = profile.id;
  const copsUserId = profile.copsUserId || 99900101;
  const overlayToken = profile.overlayToken;
  const originalDisplayName = profile.displayName || 'QA_Streamer';
  const originalBio = profile.bio || '';
  const originalYtHandle = profile.youtubeHandle || 'QA_Streamer';

  const queueInit = await apiJson(`/api/queues/streamer/${streamerId}`);
  const queueId = queueInit.json?.queue?.id;
  record(
    'Bootstrap',
    'Seeded QA streamer & viewer queue discovered',
    Boolean(streamerId && queueId && overlayToken),
    `streamerId=${streamerId} copsUserId=${copsUserId} queueId=${queueId}`
  );

  // =========================================================================
  // S1: Guest Onboarding & Auth Redirect (/creators -> /account?next=/studio/dashboard)
  // =========================================================================
  {
    const guestCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const gPage = await guestCtx.newPage();
    attachWatchers(gPage, '[S1] ');
    try {
      await gPage.goto(`${BASE_URL}/creators`, { waitUntil: 'networkidle', timeout: 25000 });
      const heroVisible = await gPage.locator('h1:has-text("Built for Critical Ops Streamers")').isVisible();
      record('S1. Guest Onboarding', '/creators renders Creator Suite hero', heroVisible);

      const launchCta = gPage.locator('a:has-text("Sign in to Launch Studio")').first();
      await launchCta.click();
      await gPage.waitForURL((u) => u.pathname === '/account', { timeout: 10000 });
      await gPage.waitForTimeout(800);

      const currentUrl = new URL(gPage.url());
      const staysOnAccount =
        currentUrl.pathname === '/account' &&
        currentUrl.searchParams.get('next') === '/studio/dashboard';
      const accountPrompt = await gPage
        .locator('text=Sign in with Google to open CopsHub Studio.')
        .isVisible()
        .catch(() => false);
      record(
        'S1. Guest Onboarding',
        'Redirects to /account?next=/studio/dashboard without loop',
        staysOnAccount && accountPrompt,
        gPage.url()
      );
    } catch (err) {
      record('S1. Guest Onboarding', 'Flow execution', false, err.message);
    }
    await guestCtx.close();

    // Mobile overflow on /creators
    const mCreatorsCtx = await browser.newContext({ viewport: { width: 375, height: 812 } });
    const mCreatorsPage = await mCreatorsCtx.newPage();
    attachWatchers(mCreatorsPage, '[S1-mobile] ');
    await mCreatorsPage.goto(`${BASE_URL}/creators`, { waitUntil: 'networkidle', timeout: 25000 });
    await checkNoOverflow(mCreatorsPage, 'S1. Guest Onboarding', '/creators mobile 375x812');
    await mCreatorsCtx.close();
  }

  // =========================================================================
  // Context B: Authenticated Studio Streamer (?qa=1)
  // =========================================================================
  const studioCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const sPage = await studioCtx.newPage();
  attachWatchers(sPage, '[Studio] ');

  const studioArenaCalls = [];
  sPage.on('request', (req) => {
    const u = req.url();
    if (u.includes('/api/predictions') || u.includes('/api/challenges') || u.includes('/api/shop')) {
      studioArenaCalls.push(u);
    }
  });

  // =========================================================================
  // S2: Studio Shell & 7-Tab Navigation (?qa=1) across Dark & Light + Mobile
  // =========================================================================
  const studioTabs = [
    ['/studio/dashboard', 'Studio Overview'],
    ['/studio/overlays', 'OBS Overlay Gallery'],
    ['/studio/queue', 'Viewer Queue Control Center'],
    ['/studio/engagement', 'Live Chat Hype Meter'],
    ['/studio/bot', 'Copy Nightbot'],
    ['/studio/vods', 'Auto YouTube VOD Chapters'],
    ['/studio/profile', 'Streamer Profile'],
  ];

  try {
    await sPage.goto(`${BASE_URL}/studio/dashboard?qa=1`, { waitUntil: 'networkidle', timeout: 25000 });
    await sPage.waitForSelector('text=STUDIO', { timeout: 10000 });

    for (const theme of ['dark', 'light']) {
      const themeBtn = sPage
        .locator(theme === 'dark' ? 'button[aria-label="Dark theme"]' : 'button[aria-label="Light theme"]')
        .first();
      if ((await themeBtn.count()) > 0) {
        await themeBtn.click();
        await sPage.waitForTimeout(150);
      }
      const appliedTheme = await sPage.evaluate(() => document.documentElement.dataset.theme || 'dark');
      record('S2. Studio Shell', `Theme switch to ${theme}`, appliedTheme === theme, `data-theme=${appliedTheme}`);

      for (const [tabPath, expectedText] of studioTabs) {
        await sPage.goto(`${BASE_URL}${tabPath}`, { waitUntil: 'networkidle', timeout: 25000 });
        const visible = await sPage.locator(`text=${expectedText}`).first().isVisible().catch(() => false);
        const bodyLen = await sPage.evaluate(() => document.body.innerText.trim().length);
        record(
          'S2. Studio Shell',
          `[${theme}] ${tabPath} renders`,
          visible && bodyLen > 50,
          visible ? '' : `Missing "${expectedText}"`
        );
      }
    }

    // Reset to dark theme
    await sPage.locator('button[aria-label="Dark theme"]').first().click().catch(() => {});

    // Back to Tracker link
    await sPage.goto(`${BASE_URL}/studio/dashboard`, { waitUntil: 'networkidle', timeout: 25000 });
    await sPage.locator('a:has-text("Back to Tracker")').first().click();
    await sPage.waitForURL((u) => u.pathname === '/', { timeout: 10000 });
    record('S2. Studio Shell', '← Back to Tracker navigates to /', new URL(sPage.url()).pathname === '/');
  } catch (err) {
    record('S2. Studio Shell', 'Desktop navigation', false, err.message);
  }

  // Mobile 375x812 Studio 7-tab overflow check
  try {
    const mobileStudioCtx = await browser.newContext({ viewport: { width: 375, height: 812 } });
    const msPage = await mobileStudioCtx.newPage();
    attachWatchers(msPage, '[Studio-Mobile] ');
    await msPage.goto(`${BASE_URL}/studio/dashboard?qa=1`, { waitUntil: 'networkidle', timeout: 25000 });
    await msPage.waitForSelector('nav[aria-label="Studio Mobile Navigation"]', { timeout: 10000 });
    const mobileNavLinks = await msPage.locator('nav[aria-label="Studio Mobile Navigation"] a').count();
    record('S2. Studio Shell', 'Mobile bottom bar exposes all 7 Studio tabs', mobileNavLinks === 7, `count=${mobileNavLinks}`);

    for (const [tabPath] of studioTabs) {
      await msPage.goto(`${BASE_URL}${tabPath}`, { waitUntil: 'networkidle', timeout: 25000 });
      await checkNoOverflow(msPage, 'S2. Studio Mobile 375x812', tabPath);
    }
    await mobileStudioCtx.close();
  } catch (err) {
    record('S2. Studio Mobile 375x812', 'Flow execution', false, err.message);
  }

  // =========================================================================
  // S3: Streamer Profile Persistence & Session Lifecycle
  // =========================================================================
  try {
    await sPage.goto(`${BASE_URL}/studio/profile`, { waitUntil: 'networkidle', timeout: 25000 });
    const bioInput = sPage.locator('input[placeholder*="Ranked grind"]').first();
    const updatedBio = `QA Bio Persistence Check ${Date.now()}`;
    await bioInput.fill(updatedBio);

    const savePromise = sPage.waitForResponse(
      (res) => res.url().includes('/api/streamer/profile') && res.request().method() === 'POST',
      { timeout: 15000 }
    );
    await sPage.locator('button:has-text("Save Streamer Profile")').click();
    const saveRes = await savePromise;
    record('S3. Profile & Session', 'Save Streamer Profile returns 200/201', [200, 201].includes(saveRes.status()), `status=${saveRes.status()}`);

    await sPage.reload({ waitUntil: 'networkidle', timeout: 25000 });
    const persistedBio = await sPage.locator('input[placeholder*="Ranked grind"]').first().inputValue();
    record('S3. Profile & Session', 'Bio persists across reload', persistedBio === updatedBio, persistedBio);

    // Restore original bio
    await sPage.locator('input[placeholder*="Ranked grind"]').first().fill(originalBio);
    const restorePromise = sPage.waitForResponse(
      (res) => res.url().includes('/api/streamer/profile') && res.request().method() === 'POST',
      { timeout: 15000 }
    );
    await sPage.locator('button:has-text("Save Streamer Profile")').click();
    await restorePromise;

    // Stream Session Start / End lifecycle on StudioDashboardTab
    await sPage.goto(`${BASE_URL}/studio/dashboard`, { waitUntil: 'networkidle', timeout: 25000 });
    const endBtn = sPage.locator('button:has-text("End Session")').first();
    if ((await endBtn.count()) > 0 && (await endBtn.isVisible())) {
      const endWait = sPage.waitForResponse(
        (res) => res.url().includes('/api/streamer/session/') && res.url().endsWith('/end'),
        { timeout: 15000 }
      );
      await endBtn.click();
      await endWait;
      await sPage.waitForSelector('text=Idle', { timeout: 10000 });
    }

    const startWait = sPage.waitForResponse(
      (res) => res.url().endsWith('/api/streamer/session') && res.request().method() === 'POST',
      { timeout: 15000 }
    );
    await sPage.locator('button:has-text("Start Session")').click();
    const startRes = await startWait;
    await sPage.waitForSelector('text=LIVE SESSION', { timeout: 10000 }).catch(() => null);
    const liveBadgeVisible = await sPage.locator('text=LIVE SESSION').first().isVisible().catch(() => false);
    record('S3. Profile & Session', 'Start Session activates LIVE SESSION badge', [200, 201].includes(startRes.status()) && liveBadgeVisible, `status=${startRes.status()}`);

    const endWait2 = sPage.waitForResponse(
      (res) => res.url().includes('/api/streamer/session/') && res.url().endsWith('/end'),
      { timeout: 15000 }
    );
    await sPage.locator('button:has-text("End Session")').click();
    const endRes2 = await endWait2;
    await sPage.waitForSelector('text=Idle', { timeout: 10000 }).catch(() => null);
    const idleVisible = await sPage.locator('text=Idle').first().isVisible().catch(() => false);
    record('S3. Profile & Session', 'End Session returns to Idle cleanly', [200, 201].includes(endRes2.status()) && idleVisible, `status=${endRes2.status()}`);

    // Start a fresh session for S5 mmr_delta baseline tracking
    const reStartWait = sPage.waitForResponse(
      (res) => res.url().endsWith('/api/streamer/session') && res.request().method() === 'POST',
      { timeout: 15000 }
    );
    await sPage.locator('button:has-text("Start Session")').click();
    await reStartWait;
  } catch (err) {
    record('S3. Profile & Session', 'Flow execution', false, err.message);
  }

  // =========================================================================
  if (!UNSEEDED) try {
    // Ensure qa-viewer-token is unjoined initially
    await apiJson(`/api/queues/${queueId}/leave`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${QA_VIEWER_TOKEN}` },
    }).catch(() => {});

    await sPage.goto(`${BASE_URL}/studio/queue`, { waitUntil: 'networkidle', timeout: 25000 });
    await sPage.locator('button:has-text("open")').first().click().catch(() => {});
    await sPage.waitForTimeout(300);

    const roomInput = sPage.locator('input[placeholder*="Enter new room code"]').first();
    await roomInput.fill(QA_ROOM_CODE);
    const saveQueueWait = sPage.waitForResponse(
      (res) => res.url().includes(`/api/queues/${queueId}/settings`) && res.request().method() === 'PATCH',
      { timeout: 15000 }
    );
    await sPage.locator('button:has-text("Save Queue Settings")').click();
    const saveQueueRes = await saveQueueWait;
    record('S4. Viewer Queue', 'Open queue & save encrypted room code', saveQueueRes.status() === 200);

    // Anonymous & unpicked viewer API checks (node fetch -> zero browser console noise)
    const anonQueueRes = await apiJson(`/api/queues/streamer/${streamerId}`);
    const unpickedViewerQueueRes = await apiJson(`/api/queues/streamer/${streamerId}`, {
      headers: { Authorization: `Bearer ${QA_VIEWER_TOKEN}` },
    });
    const anonLeak = anonQueueRes.text.includes(QA_ROOM_CODE) || anonQueueRes.text.includes('roomCodeEncrypted');
    const unpickedLeak =
      unpickedViewerQueueRes.text.includes(QA_ROOM_CODE) ||
      unpickedViewerQueueRes.text.includes('roomCodeEncrypted') ||
      unpickedViewerQueueRes.json?.callerAccess?.canViewRoomCode === true;
    record('S4. Viewer Queue', 'Public queue JSON omits room code & ciphertext', !anonLeak && !unpickedLeak);

    const unpickedRevealRes = await apiJson(`/api/queues/${queueId}/room-code`, {
      headers: { Authorization: `Bearer ${QA_VIEWER_TOKEN}` },
    });
    record('S4. Viewer Queue', 'Unpicked viewer GET /room-code returns 403', unpickedRevealRes.status === 403);

    // Join queue as qa-viewer-token
    const joinRes = await apiJson(`/api/queues/${queueId}/join`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${QA_VIEWER_TOKEN}` },
    });
    record('S4. Viewer Queue', 'Viewer joins queue (qa-viewer-token)', joinRes.status === 200);

    // Reload StudioQueueTab and click Pull Next Players
    await sPage.reload({ waitUntil: 'networkidle', timeout: 25000 });
    const pullWait = sPage.waitForResponse(
      (res) => res.url().includes(`/api/queues/${queueId}/pull-next`) && res.request().method() === 'POST',
      { timeout: 15000 }
    );
    await sPage.locator('button:has-text("Pull Next Players")').click();
    const pullRes = await pullWait;
    record('S4. Viewer Queue', 'Studio Pull Next Players succeeds', pullRes.status() === 200);

    // Picked viewer calls /room-code
    const pickedRevealRes = await apiJson(`/api/queues/${queueId}/room-code`, {
      headers: { Authorization: `Bearer ${QA_VIEWER_TOKEN}` },
    });
    record(
      'S4. Viewer Queue',
      'Picked viewer decrypts QA-ROOM-7492',
      pickedRevealRes.status === 200 && pickedRevealRes.json?.roomCode === QA_ROOM_CODE
    );

    // Test closing queue, then re-open & mark done cleanly for S5/S7
    const closeWait = sPage.waitForResponse(
      (res) => res.url().includes(`/api/queues/${queueId}/settings`),
      { timeout: 15000 }
    );
    await sPage.locator('button:has-text("closed")').first().click();
    const closeRes = await closeWait;
    record('S4. Viewer Queue', 'Close queue succeeds', closeRes.status() === 200);

    // Mark match done & re-open queue for S5/S7
    await apiJson(`/api/queues/${queueId}/mark-done`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${QA_STREAMER_TOKEN}` },
    });
    await apiJson(`/api/queues/${queueId}/settings`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${QA_STREAMER_TOKEN}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ status: 'open' }),
    });

    // Test one-click Rotate / Next Match endpoint
    const rotateRes = await apiJson(`/api/queue/${queueId}/rotate`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${QA_STREAMER_TOKEN}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ autoPickCount: 0 }),
    });
    record('S4. Viewer Queue', 'POST /api/queue/:queueId/rotate returns 200', rotateRes.status === 200);
  } catch (err) {
    record('S4. Viewer Queue', 'Flow execution', false, err.message);
  }

  // =========================================================================
  if (!UNSEEDED) try {
    const obsCtx = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
    const oPage = await obsCtx.newPage();
    attachWatchers(oPage, '[S5-OBS] ');
    const obsAnalytics = [];
    oPage.on('request', (req) => {
      const u = req.url();
      if (u.includes('googletagmanager.com') || u.includes('clarity.ms')) {
        obsAnalytics.push(u);
      }
    });

    // 5a. Queue Overlay live update without reload
    await oPage.goto(`${BASE_URL}/overlay/queue/${streamerId}?token=${encodeURIComponent(overlayToken)}`, {
      waitUntil: 'networkidle',
      timeout: 25000,
    });
    await oPage.waitForSelector('text=VIEWER GAMES', { timeout: 10000 });
    await assertOverlayTransparentAndIsolated(oPage, 'S5. OBS Overlays', 'Queue Overlay', 'overlay_queue.png');

    // Leave first if needed, then join via API in Context B and wait for Queue Overlay DOM update without reload
    await apiJson(`/api/queues/${queueId}/leave`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${QA_VIEWER_TOKEN}` },
    }).catch(() => {});
    await apiJson(`/api/queues/${queueId}/join`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${QA_VIEWER_TOKEN}` },
    });
    const queueUpdatedLive = await oPage
      .waitForSelector('text=QA_Viewer', { timeout: 12000 })
      .then(() => true)
      .catch(() => false);
    const queueOverlayText = await oPage.locator('body').innerText();
    record(
      'S5. OBS Overlays',
      'Queue overlay updates live without reload & hides room code',
      queueUpdatedLive && !queueOverlayText.includes(QA_ROOM_CODE)
    );
    await apiJson(`/api/queues/${queueId}/leave`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${QA_VIEWER_TOKEN}` },
    }).catch(() => {});

    // 5b. Hype Overlay live update without reload + 100% Overdrive + !hype bot command
    await oPage.goto(`${BASE_URL}/overlay/hype/${streamerId}?token=${encodeURIComponent(overlayToken)}`, {
      waitUntil: 'networkidle',
      timeout: 25000,
    });
    await oPage.waitForSelector('text=STREAM HYPE', { timeout: 10000 });
    await assertOverlayTransparentAndIsolated(oPage, 'S5. OBS Overlays', 'Hype Overlay', 'overlay_hype.png');

    const hypeAdjust = await apiJson('/api/streamer/hype/adjust', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${QA_STREAMER_TOKEN}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ setPercent: 100 }),
    });
    record('S5. OBS Overlays', 'POST /api/streamer/hype/adjust returns 200', hypeAdjust.status === 200);

    const hypeChangedLive = await oPage
      .waitForSelector('text=GOAL REACHED', { timeout: 10000 })
      .then(() => true)
      .catch(() => false);
    record('S5. OBS Overlays', 'Hype overlay renders 100% Overdrive live without reload', hypeChangedLive);

    const botHypeRes = await fetch(
      `${BASE_URL}/api/bot/text?streamer=${streamerId}&token=${encodeURIComponent(overlayToken)}&cmd=hype`
    );
    const botHypeText = await botHypeRes.text();
    record(
      'S8. Bot Commands',
      '!hype returns Stream Hype readout',
      botHypeRes.status === 200 && botHypeText.includes('Stream Hype:')
    );
    record('S5. OBS Overlays', 'Hype overlay updates live without reload', hypeChangedLive);

    // 5c. Alerts Overlay live animation + auto-dismiss (establish initial afterId=0 cursor FIRST!)
    const initialAlertsPoll = oPage.waitForResponse(
      (res) => res.url().includes(`/api/overlay/alerts/${streamerId}`) && res.status() === 200,
      { timeout: 15000 }
    );
    await oPage.goto(`${BASE_URL}/overlay/alerts/${streamerId}?token=${encodeURIComponent(overlayToken)}`, {
      waitUntil: 'networkidle',
      timeout: 25000,
    });
    await initialAlertsPoll;
    await assertOverlayTransparentAndIsolated(oPage, 'S5. OBS Overlays', 'Alerts Overlay', 'overlay_alerts.png');

    const alertSim = await apiJson('/api/streamer/overlays/test-alert', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${QA_STREAMER_TOKEN}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ type: 'rank_up' }),
    });
    record('S5. OBS Overlays', 'POST /api/streamer/overlays/test-alert returns 200', alertSim.status === 200);

    const alertAppeared = await oPage
      .waitForSelector('text=RANK UP', { timeout: 10000 })
      .then(() => true)
      .catch(() => false);
    record('S5. OBS Overlays', 'Alerts overlay renders test RANK UP broadcast banner live without reload', alertAppeared);

    const alertAutoDismissed = await oPage
      .waitForSelector('text=RANK UP', { state: 'detached', timeout: 10000 })
      .then(() => true)
      .catch(() => false);
    record('S5. OBS Overlays', 'Alerts overlay auto-dismisses after durationSec window', alertAutoDismissed);

    await oPage.reload({ waitUntil: 'networkidle', timeout: 25000 });
    const replayedAfterReload = await oPage
      .waitForSelector('text=RANK UP', { timeout: 5000 })
      .then(() => true)
      .catch(() => false);
    record('S5. OBS Overlays', 'Alerts overlay does not replay stale alert after reload', !replayedAfterReload);

    // 5d. Stats Overlay (/overlay/:copsUserId) scope, form, layouts, and live MMR delta
    for (const layout of ['pill', 'card', 'bar']) {
      await oPage.goto(`${BASE_URL}/overlay/${copsUserId}?layout=${layout}&scope=stream&form=letters`, {
        waitUntil: 'networkidle',
        timeout: 25000,
      });
      await oPage.waitForSelector('text=QA_Streamer', { timeout: 10000 });
      await assertOverlayTransparentAndIsolated(
        oPage,
        'S5. OBS Overlays',
        `Stats Overlay (${layout})`,
        `overlay_stats_${layout}.png`
      );
      const layoutText = await oPage.locator('body').innerText();
      record(
        'S5. OBS Overlays',
        `Stats Overlay (${layout}) shows STREAM tag`,
        layoutText.includes('STREAM')
      );
    }

    await oPage.goto(`${BASE_URL}/overlay/${copsUserId}?layout=card&scope=overall&form=letters`, {
      waitUntil: 'networkidle',
      timeout: 25000,
    });
    await oPage.waitForSelector('text=QA_Streamer', { timeout: 10000 });
    const overallText = await oPage.locator('body').innerText();
    record(
      'S5. OBS Overlays',
      'Stats Overlay scope=overall shows OVERALL tag',
      overallText.includes('OVERALL')
    );

    await oPage.goto(`${BASE_URL}/overlay/${copsUserId}?layout=pill&scope=stream&form=letters`, {
      waitUntil: 'networkidle',
      timeout: 25000,
    });
    await oPage.waitForSelector('text=QA_Streamer', { timeout: 10000 });
    const statsBeforeText = await oPage.locator('body').innerText();

    const mmrSim = await apiJson('/api/dev/simulate-overlay-event', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${QA_STREAMER_TOKEN}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ eventType: 'mmr_delta', streamerId, copsUserId, mmrDelta: 18 }),
    });
    record('S5. OBS Overlays', 'Simulate mmr_delta +18 returns 200', mmrSim.status === 200);

    const statsUpdatedLive = await oPage
      .waitForFunction(
        (before) => {
          const text = document.body.innerText;
          return text !== before && text.includes('+18');
        },
        statsBeforeText,
        { timeout: 22000 }
      )
      .then(() => true)
      .catch(() => false);
    record('S5. OBS Overlays', 'Stats overlay updates MMR delta live within 22s without reload', statsUpdatedLive);

    // Restore MMR delta back -18 so seeded baseline stays clean
    await apiJson('/api/dev/simulate-overlay-event', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${QA_STREAMER_TOKEN}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ eventType: 'mmr_delta', streamerId, copsUserId, mmrDelta: -18 }),
    }).catch(() => {});

    record('S5. OBS Overlays', 'Zero GA4/Clarity requests across all 4 overlays', obsAnalytics.length === 0, obsAnalytics.join(', '));
    await obsCtx.close();
  } catch (err) {
    record('S5. OBS Overlays', 'Flow execution', false, err.message);
  }

  // =========================================================================
  // S6: Public Embeds & /developers
  // =========================================================================
  try {
    const devCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const dPage = await devCtx.newPage();
    attachWatchers(dPage, '[S6] ');
    const embedAnalytics = [];
    dPage.on('request', (req) => {
      const u = req.url();
      if (u.startsWith(`${BASE_URL}/embed`) || dPage.url().includes('/embed')) {
        if (u.includes('googletagmanager.com') || u.includes('clarity.ms')) {
          embedAnalytics.push(u);
        }
      }
    });

    await dPage.goto(`${BASE_URL}/developers`, { waitUntil: 'networkidle', timeout: 25000 });
    const previewIframe = dPage.locator('iframe[title="CopsHub Embed Preview"]');
    record('S6. Embeds', '/developers renders live preview iframe', (await previewIframe.count()) === 1);

    await dPage.locator('button:has-text("player")').first().click();
    await dPage.locator('input[placeholder*="16132944"]').first().fill('189865836');
    await dPage.waitForTimeout(400);
    const playerPreviewSrc = await previewIframe.getAttribute('src');
    record('S6. Embeds', '/developers switches preview to /embed/player/189865836', playerPreviewSrc === '/embed/player/189865836');

    await dPage.locator('button:has-text("clan")').first().click();
    await dPage.waitForTimeout(400);
    const clanPreviewSrc = await previewIframe.getAttribute('src');
    record('S6. Embeds', '/developers switches preview to /embed/clan/*', Boolean(clanPreviewSrc?.startsWith('/embed/clan/')));

    for (const [embedPath, expectedText] of [
      ...(UNSEEDED ? [] : [[`/embed/player/${copsUserId}`, 'QA_Streamer']]),
      ['/embed/player/189865836', 'Not yet archived on CopsHub'],
      ['/embed/clan/999999999', 'Not yet indexed on CopsHub'],
      ['/embed/leaderboard', 'Leaderboard'],
    ]) {
      const res = await dPage.goto(`${BASE_URL}${embedPath}`, { waitUntil: 'networkidle', timeout: 25000 });
      const visible = await dPage.locator(`text=${expectedText}`).first().isVisible().catch(() => false);
      record('S6. Embeds', `Direct ${embedPath} returns 200 & renders "${expectedText}"`, res?.status() === 200 && visible);
    }

    record('S6. Embeds', 'Zero GA4/Clarity requests on /embed/*', embedAnalytics.length === 0, embedAnalytics.join(', '));
    await devCtx.close();
  } catch (err) {
    record('S6. Embeds', 'Flow execution', false, err.message);
  }

  // =========================================================================
  if (!UNSEEDED) try {
    const liveCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const lPage = await liveCtx.newPage();
    attachWatchers(lPage, '[S7] ');

    await lPage.goto(`${BASE_URL}/live`, { waitUntil: 'networkidle', timeout: 25000 });
    const dirVisible = await lPage.locator('h1:has-text("Live Creators")').isVisible();
    const qaCardVisible = await lPage.locator(`text=${originalDisplayName}`).first().isVisible().catch(() => false);
    record('S7. Live Directory', '/live renders Live Creators & QA_Streamer card', dirVisible && qaCardVisible);

    // Check /live/:streamerSlug (also check Twitch parent query when twitchLogin is present using route mock for Twitch CDN)
    await lPage.route('https://player.twitch.tv/**', (route) =>
      route.fulfill({ status: 200, contentType: 'text/html', body: '<html><body>Twitch Player</body></html>' })
    );

    await lPage.goto(`${BASE_URL}/live/${encodeURIComponent(originalDisplayName)}`, {
      waitUntil: 'networkidle',
      timeout: 25000,
    });
    const slugHeading = await lPage.locator(`h1:has-text("${originalDisplayName}")`).isVisible().catch(() => false);
    const queuePanelVisible = await lPage.locator('h2:has-text("Viewer Queue")').isVisible().catch(() => false);
    const roomCodeLocked = await lPage.locator('text=Locked until picked').isVisible().catch(() => false);
    const liveBodyText = await lPage.locator('body').innerText();
    record(
      'S7. Live Directory',
      '/live/:streamerSlug shows synchronized viewer queue without leaking room code',
      slugHeading && queuePanelVisible && roomCodeLocked && !liveBodyText.includes(QA_ROOM_CODE)
    );

    // Briefly verify Twitch parent= contains hostname & copshub.in if twitchLogin is configured
    const restoreTwitch = profile.twitchLogin;
    await apiJson('/api/streamer/profile', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${QA_STREAMER_TOKEN}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        displayName: originalDisplayName,
        bio: originalBio,
        languages: ['EN', 'HI'],
        region: profile.region || 'IN',
        primaryPlatform: 'twitch',
        twitchLogin: 'qa_streamer_test',
        youtubeHandle: originalYtHandle,
      }),
    });
    await lPage.reload({ waitUntil: 'networkidle', timeout: 25000 });
    const twitchSrc = await lPage.locator('iframe[src*="player.twitch.tv"]').getAttribute('src').catch(() => null);
    const expectedHost = new URL(BASE_URL).hostname;
    const hasParentParams = Boolean(
      twitchSrc &&
        twitchSrc.includes(`parent=${encodeURIComponent(expectedHost)}`) &&
        twitchSrc.includes('parent=copshub.in')
    );
    record('S7. Live Directory', 'Twitch iframe parent includes hostname + copshub.in', hasParentParams, twitchSrc || 'no iframe');

    // Restore original streamer profile platform/twitchLogin
    await apiJson('/api/streamer/profile', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${QA_STREAMER_TOKEN}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        displayName: originalDisplayName,
        bio: originalBio,
        languages: ['EN', 'HI'],
        region: profile.region || 'IN',
        primaryPlatform: profile.primaryPlatform || 'youtube',
        twitchLogin: restoreTwitch ?? null,
        youtubeHandle: originalYtHandle,
      }),
    });

    await liveCtx.close();
  } catch (err) {
    record('S7. Live Directory', 'Flow execution', false, err.message);
  }

  // =========================================================================
  // S8: Bot Command Endpoints (GET /api/bot/text)
  // =========================================================================
  try {
    for (const [cmd, extra] of [
      ['rank', ''],
      ['kd', ''],
      ['join', '&user=QA_Viewer'],
    ]) {
      const res = await fetch(
        `${BASE_URL}/api/bot/text?streamer=${streamerId}&token=${encodeURIComponent(overlayToken)}&cmd=${cmd}&platform=youtube${extra}`
      );
      const text = await res.text();
      const ct = res.headers.get('content-type') || '';
      const valid =
        res.status === 200 &&
        ct.includes('text/plain') &&
        text.trim().length > 0 &&
        text.length < 400 &&
        !text.includes('\n');
      record('S8. Bot Endpoints', `GET /api/bot/text cmd=${cmd}`, valid, `${res.status} (${text.length}c): ${text}`);
    }
    // Clean up any queue entry created by !join
    await apiJson(`/api/queues/${queueId}/leave`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${QA_VIEWER_TOKEN}` },
    }).catch(() => {});
  } catch (err) {
    record('S8. Bot Endpoints', 'Flow execution', false, err.message);
  }

  // =========================================================================
  // S9: Security, Clarity Masking & Robots Header Guards
  // =========================================================================
  try {
    for (const [method, endpoint] of [
      ['POST', '/api/streamer/profile'],
      ['POST', '/api/streamer/session'],
      ['PATCH', `/api/queues/${queueId}/settings`],
      ['POST', `/api/queues/${queueId}/join`],
      ['DELETE', `/api/queues/${queueId}`],
      ['POST', '/api/dev/simulate-overlay-event'],
    ]) {
      const r = await apiJson(endpoint, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      record(
        'S9. Security & Privacy',
        `Unauth ${method} ${endpoint} returns 401/403/404`,
        [401, 403, 404].includes(r.status),
        `status=${r.status}`
      );
    }

    for (const maskedTab of ['/studio/dashboard', '/studio/queue', '/studio/overlays', '/studio/bot', '/studio/engagement']) {
      await sPage.goto(`${BASE_URL}${maskedTab}`, { waitUntil: 'networkidle', timeout: 25000 });
      if (maskedTab === '/studio/overlays') {
        await sPage.locator('button:has-text("Configure")').first().click();
        await sPage.waitForSelector('[role="dialog"]', { timeout: 5000 });
      }
      const maskCount = await sPage.locator('[data-clarity-mask="true"]').count();
      record('S9. Security & Privacy', `data-clarity-mask="true" present on ${maskedTab}`, maskCount > 0, `count=${maskCount}`);
      if (maskedTab === '/studio/overlays') {
        await sPage.locator('button[aria-label="Close configuration drawer"]').first().click().catch(() => {});
      }
    }

    const rootRes = await fetch(`${BASE_URL}/`);
    const robotsHdr = rootRes.headers.get('x-robots-tag') ?? '';
    record(
      'S9. Security & Privacy',
      'X-Robots-Tag: noindex, nofollow, noarchive on non-prod host',
      robotsHdr.includes('noindex, nofollow, noarchive'),
      robotsHdr
    );
  } catch (err) {
    record('S9. Security & Privacy', 'Flow execution', false, err.message);
  }

  // =========================================================================
  // S10: Phase 3 Arena Gate Check
  // =========================================================================
  try {
    const arenaCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const aPage = await arenaCtx.newPage();
    attachWatchers(aPage, '[S10] ');
    const arenaApiCalls = [];
    aPage.on('request', (req) => {
      const u = req.url();
      if (u.includes('/api/predictions') || u.includes('/api/challenges') || u.includes('/api/shop')) {
        arenaApiCalls.push(u);
      }
    });

    for (const arenaRoute of ['/arena', '/arena/predictions', '/arena/shop']) {
      await aPage.goto(`${BASE_URL}${arenaRoute}`, { waitUntil: 'networkidle', timeout: 25000 });
      const hasComingSoon = await aPage.locator('text=Coming Soon · Phase 3').first().isVisible().catch(() => false);
      const hasShellNav = (await aPage.locator('header, nav').count()) > 0;
      record('S10. Arena Gate', `${arenaRoute} renders ComingSoon inside AppShell`, hasComingSoon && hasShellNav);
    }

    record(
      'S10. Arena Gate',
      'Zero Arena API calls fired on /arena/* and /studio/*',
      arenaApiCalls.length === 0 && studioArenaCalls.length === 0,
      `arena=${arenaApiCalls.length} studio=${studioArenaCalls.length}`
    );
    await arenaCtx.close();
  } catch (err) {
    record('S10. Arena Gate', 'Flow execution', false, err.message);
  }

  await studioCtx.close();
}

async function run() {
  const browser = await chromium.launch({ headless: true });
  try {
    if (PUBLIC_ONLY) {
      await runPublicOnlyChecks(browser);
    } else {
      await runFullSuite(browser);
    }
  } finally {
    await browser.close();
  }

  const failed = results.filter((r) => !r.passed);
  const summary = {
    baseUrl: BASE_URL,
    publicOnly: PUBLIC_ONLY,
    totalChecks: results.length,
    passed: results.length - failed.length,
    failed: failed.length,
    consoleErrorsCount: consoleErrors.length,
    pageErrorsCount: pageErrors.length,
    httpErrorsCount: httpErrors.length,
    consoleErrors,
    pageErrors,
    httpErrors,
    failures: failed,
  };

  fs.writeFileSync(path.join(ARTIFACTS_DIR, 'qa-studio-summary.json'), JSON.stringify(summary, null, 2));
  console.log('\n=== STUDIO QA SUMMARY ===');
  console.log(JSON.stringify(summary, null, 2));

  process.exit(
    failed.length > 0 || consoleErrors.length > 0 || pageErrors.length > 0 || httpErrors.length > 0 ? 1 : 0
  );
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
