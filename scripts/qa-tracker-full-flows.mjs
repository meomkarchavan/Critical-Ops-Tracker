import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const BASE_URL = (process.env.QA_BASE_URL || 'https://dev.copshub.in').replace(/\/$/, '');
const ARTIFACTS_DIR = path.resolve(process.cwd(), 'qa-artifacts');
fs.mkdirSync(ARTIFACTS_DIR, { recursive: true });

const results = [];

function record(group, name, passed, details = '') {
  results.push({ group, name, passed, details });
  const icon = passed ? 'PASS' : 'FAIL';
  console.log(`[${icon}] ${group} :: ${name}${details ? ` — ${details}` : ''}`);
}

async function checkPageHealth(page, group, label) {
  const dims = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  const ok = dims.scrollWidth <= dims.innerWidth;
  record(group, `${label} (no overflow)`, ok, ok ? '' : `${dims.scrollWidth} > ${dims.innerWidth}`);
  if (!ok) {
    const safeName = label.replace(/[^a-z0-9]+/gi, '_').toLowerCase();
    await page.screenshot({ path: path.join(ARTIFACTS_DIR, `overflow_${safeName}.png`) }).catch(() => {});
  }
}

async function run() {
  const browser = await chromium.launch({ headless: true });

  // Desktop 1920x1080 Guest Context
  const desktopCtx = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  const page = await desktopCtx.newPage();

  const consoleErrors = [];
  const pageErrors = [];
  const httpErrors = [];

  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(`${page.url()} :: ${msg.text()}`);
  });
  page.on('pageerror', (err) => pageErrors.push(`${page.url()} :: ${err.message}`));
  page.on('response', (res) => {
    if (res.status() >= 400 && !res.url().includes('/api/auth/me')) {
      httpErrors.push(`${res.status()} ${res.url()}`);
    }
  });

  // =========================================================================
  // 1. Legacy Redirects
  // =========================================================================
  try {
    const redirects = [
      ['/leaderboards/india', '/leaderboards'],
      ['/leaderboards/clans', '/clans'],
      ['/community/lfg', '/lfg'],
      ['/community/squads', '/squads'],
      ['/rooms', '/servers'],
    ];
    for (const [from, expectedPrefix] of redirects) {
      await page.goto(`${BASE_URL}${from}`, { waitUntil: 'networkidle', timeout: 20000 });
      const ok = page.url().includes(expectedPrefix);
      record('1. Redirects', `${from} -> ${expectedPrefix}`, ok, `Landed on ${page.url()}`);
    }
  } catch (err) {
    record('1. Redirects', 'Flow execution', false, err.message);
  }

  // =========================================================================
  // 2. Landing Page (/)
  // =========================================================================
  try {
    await page.goto(`${BASE_URL}/`, { waitUntil: 'networkidle', timeout: 25000 });
    const bodyText = await page.locator('body').innerText();
    record('2. Landing Page', 'Ranked Players KPI present', bodyText.includes('Ranked Players'));

    const verifiedBtn = page.locator('button:has-text("Verified")').first();
    if ((await verifiedBtn.count()) > 0) {
      await verifiedBtn.click();
      await page.waitForTimeout(300);
      record('2. Landing Page', 'Top 5 Global/Verified toggle', true);
    } else {
      record('2. Landing Page', 'Top 5 Global/Verified toggle', false, 'Verified button not found');
    }

    const compareLink = page.locator('a:has-text("Compare 2 Players")').first();
    record('2. Landing Page', 'Compare 2 Players CTA', (await compareLink.count()) > 0);
  } catch (err) {
    record('2. Landing Page', 'Flow execution', false, err.message);
  }

  // =========================================================================
  // 3. Leaderboards (/leaderboards) + Dynamic Player Discovery
  // =========================================================================
  let dynamicPlayerHref = process.env.QA_TEST_PLAYER_ID ? `/p/${process.env.QA_TEST_PLAYER_ID}` : null;
  try {
    // Check Home first if not already found, then /leaderboards
    const homePlayerLink = page.locator('a[href^="/p/"]').first();
    if ((await homePlayerLink.count()) > 0) {
      dynamicPlayerHref = await homePlayerLink.getAttribute('href');
    }
    await page.goto(`${BASE_URL}/leaderboards`, { waitUntil: 'networkidle', timeout: 25000 });
    const firstPlayerLink = page.locator('a[href^="/p/"]').first();
    if (!dynamicPlayerHref && (await firstPlayerLink.count()) > 0) {
      dynamicPlayerHref = await firstPlayerLink.getAttribute('href');
    }
    record('3. Leaderboards', 'Dynamic player link found', Boolean(dynamicPlayerHref), dynamicPlayerHref || 'None');

    for (const tab of ['Standings', 'Hall of Fame', 'Seasons']) {
      const btn = page.locator(`button:has-text("${tab}"), a:has-text("${tab}")`).first();
      const exists = (await btn.count()) > 0;
      if (exists) {
        await btn.click();
        await page.waitForTimeout(300);
      }
      record('3. Leaderboards', `Tab ${tab}`, exists);
    }
  } catch (err) {
    record('3. Leaderboards', 'Flow execution', false, err.message);
  }

  // =========================================================================
  // 4. Player Profile (/p/:id)
  // =========================================================================
  try {
    const targetHref = dynamicPlayerHref || '/p/99900001';
    await page.goto(`${BASE_URL}${targetHref}`, { waitUntil: 'networkidle', timeout: 25000 });
    for (const tab of ['Overview', 'Matches', 'Arsenal', 'Goals']) {
      const tabBtn = page.locator(`button:has-text("${tab}"), a:has-text("${tab}")`).first();
      const exists = (await tabBtn.count()) > 0;
      if (exists) {
        await tabBtn.click();
        await page.waitForTimeout(300);
      }
      record('4. Player Profile', `Tab ${tab}`, exists);
    }
  } catch (err) {
    record('4. Player Profile', 'Flow execution', false, err.message);
  }

  // =========================================================================
  // 5. Head-to-Head Compare (/compare)
  // =========================================================================
  try {
    await page.goto(`${BASE_URL}/compare`, { waitUntil: 'networkidle', timeout: 20000 });
    const inputs = page.locator('input[type="text"]');
    const count = await inputs.count();
    record('5. Compare', 'Player A & B inputs present', count >= 2, `Found ${count} inputs`);
  } catch (err) {
    record('5. Compare', 'Flow execution', false, err.message);
  }

  // =========================================================================
  // 6. Meta (/meta, /meta/weapons, /meta/maps)
  // =========================================================================
  try {
    await page.goto(`${BASE_URL}/meta`, { waitUntil: 'networkidle', timeout: 20000 });
    const heatmapVisibleOnOverview = await page.locator('text=24-Hour').first().isVisible().catch(() => false);
    record('6. Meta', 'Heatmap visible on /meta', heatmapVisibleOnOverview);

    await page.goto(`${BASE_URL}/meta/weapons`, { waitUntil: 'networkidle', timeout: 20000 });
    const heatmapHiddenOnWeapons = !(await page.locator('text=24-Hour').first().isVisible().catch(() => false));
    record('6. Meta', 'Heatmap hidden on /meta/weapons', heatmapHiddenOnWeapons);

    await page.goto(`${BASE_URL}/meta/maps`, { waitUntil: 'networkidle', timeout: 20000 });
    const heatmapHiddenOnMaps = !(await page.locator('text=24-Hour').first().isVisible().catch(() => false));
    record('6. Meta', 'Heatmap hidden on /meta/maps', heatmapHiddenOnMaps);
  } catch (err) {
    record('6. Meta', 'Flow execution', false, err.message);
  }

  // =========================================================================
  // 7. Compete Flows (/clans, /lfg, /squads, /tournaments)
  // =========================================================================
  try {
    for (const route of ['/clans', '/lfg', '/squads', '/tournaments']) {
      await page.goto(`${BASE_URL}${route}`, { waitUntil: 'networkidle', timeout: 20000 });
      const subNavCount = await page.locator('a[href="/clans"], a[href="/lfg"], a[href="/squads"], a[href="/tournaments"]').count();
      record('7. Compete', `CompeteSubNav on ${route}`, subNavCount >= 4, `Found ${subNavCount} links`);
    }
  } catch (err) {
    record('7. Compete', 'Flow execution', false, err.message);
  }

  // =========================================================================
  // 8. Utilities, Account & Phase 2 Coming Soon Gating
  // =========================================================================
  try {
    await page.goto(`${BASE_URL}/servers`, { waitUntil: 'networkidle', timeout: 20000 });
    record('8. Utilities & Coming Soon', '/servers loads', true);

    await page.goto(`${BASE_URL}/tools/standing`, { waitUntil: 'networkidle', timeout: 20000 });
    record('8. Utilities & Coming Soon', '/tools/standing loads', true);

    await page.goto(`${BASE_URL}/developers`, { waitUntil: 'networkidle', timeout: 20000 });
    const iframeCount = await page.locator('iframe').count();
    record('8. Utilities & Coming Soon', '/developers live iframe', iframeCount > 0);

    await page.goto(`${BASE_URL}/account?next=/studio/dashboard`, { waitUntil: 'networkidle', timeout: 20000 });
    const bodyText = await page.locator('body').innerText();
    record('8. Utilities & Coming Soon', 'Alert Delivery Channels removed', !bodyText.includes('Alert Delivery Channels'));

    const flagsDisabled = BASE_URL === 'https://copshub.in' || process.env.QA_EXPECT_FLAGS_DISABLED === '1';

    await page.goto(`${BASE_URL}/live`, { waitUntil: 'networkidle', timeout: 20000 });
    const liveHasComingSoon = await page.locator('text=Coming Soon').first().isVisible().catch(() => false);
    const liveHasDirectory = await page.locator('h1:has-text("Live Creators")').first().isVisible().catch(() => false);
    record(
      '8. Utilities & Coming Soon',
      flagsDisabled ? 'Coming Soon on /live (flags disabled)' : 'Live Creators directory active on /live',
      flagsDisabled ? liveHasComingSoon : (!liveHasComingSoon && liveHasDirectory)
    );

    await page.goto(`${BASE_URL}/arena`, { waitUntil: 'networkidle', timeout: 20000 });
    const arenaComingSoon = await page.locator('text=Coming Soon · Phase 3').first().isVisible().catch(() => false);
    record('8. Utilities & Coming Soon', 'Coming Soon · Phase 3 on /arena', arenaComingSoon);

    // Studio Gating (enabled on dev/local, Coming Soon on main/prod or QA_EXPECT_FLAGS_DISABLED=1)
    await page.goto(`${BASE_URL}/creators`, { waitUntil: 'networkidle', timeout: 20000 });
    const creatorsComingSoon = await page.locator('text=Coming Soon · Phase 2').first().isVisible().catch(() => false);
    const creatorsLandingVisible = await page.locator('h1:has-text("Built for Critical Ops Streamers")').first().isVisible().catch(() => false);
    record(
      '8. Utilities & Coming Soon',
      flagsDisabled ? 'Studio Coming Soon on /creators (flags disabled)' : 'Creator Suite active on /creators',
      flagsDisabled ? creatorsComingSoon : (!creatorsComingSoon && creatorsLandingVisible)
    );
  } catch (err) {
    record('8. Utilities & Coming Soon', 'Flow execution', false, err.message);
  }

  await desktopCtx.close();

  // =========================================================================
  // 9. Mobile 375x812 Overflow Check
  // =========================================================================
  const mobileCtx = await browser.newContext({ viewport: { width: 375, height: 812 } });
  const mPage = await mobileCtx.newPage();
  for (const route of ['/', '/leaderboards', '/meta', '/clans', '/lfg', '/account', '/live', '/arena', '/creators']) {
    await mPage.goto(`${BASE_URL}${route}`, { waitUntil: 'networkidle', timeout: 20000 });
    await checkPageHealth(mPage, '9. Mobile 375x812', route);
  }
  await mobileCtx.close();

  await browser.close();

  const failed = results.filter((r) => !r.passed);
  const summary = {
    baseUrl: BASE_URL,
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

  fs.writeFileSync(path.join(ARTIFACTS_DIR, 'qa-summary.json'), JSON.stringify(summary, null, 2));
  console.log('\n=== SUMMARY ===');
  console.log(JSON.stringify(summary, null, 2));

  process.exit(failed.length > 0 || consoleErrors.length > 0 || pageErrors.length > 0 || httpErrors.length > 0 ? 1 : 0);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
