import { chromium } from 'playwright';

const BASE_URL = process.env.QA_BASE_URL || 'https://dev.copshub.in';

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
  if (dims.scrollWidth > dims.innerWidth) {
    record(group, `${label} (overflow)`, false, `${dims.scrollWidth} > ${dims.innerWidth}`);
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
  // 1. Global Shell, Theme & Navigation Flows
  // =========================================================================
  try {
    await page.goto(`${BASE_URL}/`, { waitUntil: 'networkidle', timeout: 25000 });

    // Theme toggle
    const themeBtn = page.locator('header button[aria-label*="Switch to" i], header button[aria-label*="theme" i]').first();
    if ((await themeBtn.count()) > 0) {
      const before = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
      await themeBtn.click();
      await page.waitForTimeout(200);
      const after = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
      await page.reload({ waitUntil: 'networkidle' });
      const persisted = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
      record('1. Global Shell', 'Theme toggle & persistence', before !== after && after === persisted, `${before} -> ${after} (persisted: ${persisted})`);
      // Toggle back to dark
      if (persisted !== 'dark') {
        await themeBtn.click();
        await page.waitForTimeout(200);
      }
    } else {
      record('1. Global Shell', 'Theme toggle button found', false, 'No theme toggle button found');
    }

    // Command Search Bar
    const searchTrigger = page.locator('header button:has-text("Search")').first();
    if ((await searchTrigger.count()) > 0) {
      await searchTrigger.click();
      await page.waitForTimeout(200);
    }
    const searchInput = page.locator('input[placeholder*="Search" i]:visible').first();
    if ((await searchInput.count()) > 0) {
      await searchInput.fill('Reels');
      await page.waitForTimeout(800);
      const dropdownVisible = await page.locator('a[href^="/p/"]:visible').first().isVisible().catch(() => false);
      record('1. Global Shell', 'CommandSearchBar live dropdown', dropdownVisible);
      await page.keyboard.press('Escape');
    } else {
      record('1. Global Shell', 'CommandSearchBar present', false, 'Search input not found');
    }

    // LeftRail Navigation (visible desktop nav only)
    const navLabels = ['Home', 'Ranks', 'Meta', 'Compete', 'Live', 'Arena', 'Account'];
    for (const label of navLabels) {
      const link = page.locator(`aside a:has-text("${label}"):visible`).first();
      const exists = (await link.count()) > 0;
      if (exists) {
        await link.click();
        await page.waitForTimeout(400);
      }
      record('1. Global Shell', `LeftRail -> ${label}`, exists, exists ? page.url() : 'Link not found');
    }

    // Legacy Redirects
    const redirects = [
      ['/leaderboards/india', '/leaderboards'],
      ['/leaderboards/clans', '/clans'],
      ['/community/lfg', '/lfg'],
      ['/community/squads', '/squads'],
      ['/rooms', '/'],
    ];
    for (const [from, expectedPrefix] of redirects) {
      await page.goto(`${BASE_URL}${from}`, { waitUntil: 'networkidle', timeout: 15000 });
      const ok = page.url().includes(expectedPrefix);
      record('1. Global Shell', `Redirect ${from} -> ${expectedPrefix}`, ok, `Landed on ${page.url()}`);
    }
  } catch (err) {
    record('1. Global Shell', 'Flow execution', false, err.message);
  }

  // =========================================================================
  // 2. Landing Page (/) User Actions
  // =========================================================================
  try {
    await page.goto(`${BASE_URL}/`, { waitUntil: 'networkidle', timeout: 25000 });
    const bodyText = await page.locator('body').innerText();
    const hasRankedPlayers = bodyText.includes('Ranked Players');
    record('2. Landing Page', 'Ranked Players KPI present', hasRankedPlayers);

    // Toggle Global <-> Verified
    const verifiedBtn = page.locator('button:has-text("Verified")').first();
    if ((await verifiedBtn.count()) > 0) {
      await verifiedBtn.click();
      await page.waitForTimeout(400);
      record('2. Landing Page', 'Top 5 Global/Verified toggle', true);
    } else {
      record('2. Landing Page', 'Top 5 Global/Verified toggle', false, 'Verified button not found');
    }

    // Check Compare CTA
    const compareLink = page.locator('a:has-text("Compare 2 Players")').first();
    record('2. Landing Page', 'Compare 2 Players CTA', (await compareLink.count()) > 0);
  } catch (err) {
    record('2. Landing Page', 'Flow execution', false, err.message);
  }

  // =========================================================================
  // 3. Player Profile (/p/:id)
  // =========================================================================
  try {
    await page.goto(`${BASE_URL}/p/99900001`, { waitUntil: 'networkidle', timeout: 20000 });
    for (const tab of ['Overview', 'Matches', 'Arsenal', 'Goals']) {
      const tabBtn = page.locator(`button:has-text("${tab}"), a:has-text("${tab}")`).first();
      const exists = (await tabBtn.count()) > 0;
      if (exists) {
        await tabBtn.click();
        await page.waitForTimeout(300);
      }
      record('3. Player Profile', `Tab ${tab}`, exists);
    }
    const hasQuests = (await page.locator('button:has-text("Quests"), a:has-text("Quests")').count()) > 0;
    record('3. Player Profile', 'Zero Quests bloat', !hasQuests);
  } catch (err) {
    record('3. Player Profile', 'Flow execution', false, err.message);
  }

  // =========================================================================
  // 5. Head-to-Head Compare (/compare)
  // =========================================================================
  try {
    await page.goto(`${BASE_URL}/compare`, { waitUntil: 'networkidle', timeout: 20000 });
    const inputs = page.locator('input[placeholder*="ID" i], input[placeholder*="IGN" i], input[type="text"]');
    const count = await inputs.count();
    record('5. Compare', 'Player A & B inputs present', count >= 2, `Found ${count} inputs`);
  } catch (err) {
    record('5. Compare', 'Flow execution', false, err.message);
  }

  // =========================================================================
  // 6. Leaderboards (/leaderboards)
  // =========================================================================
  try {
    await page.goto(`${BASE_URL}/leaderboards`, { waitUntil: 'networkidle', timeout: 20000 });
    for (const tab of ['Ranked', 'Hall of Fame', 'Seasons']) {
      const btn = page.locator(`button:has-text("${tab}"), a:has-text("${tab}")`).first();
      const exists = (await btn.count()) > 0;
      if (exists) {
        await btn.click();
        await page.waitForTimeout(300);
      }
      record('6. Leaderboards', `Tab ${tab}`, exists);
    }
    // Switch back to Ranked and test Region pills
    await page.locator('button:has-text("Ranked")').first().click().catch(() => {});
    await page.waitForTimeout(300);
    for (const reg of ['India', 'SEA', 'EU', 'NA']) {
      const rBtn = page.getByRole('button', { name: reg, exact: true }).first();
      const exists = (await rBtn.count()) > 0;
      if (exists) {
        await rBtn.click();
        await page.waitForTimeout(300);
      }
      record('6. Leaderboards', `Region filter ${reg}`, exists);
    }
  } catch (err) {
    record('6. Leaderboards', 'Flow execution', false, err.message);
  }

  // =========================================================================
  // 7. Meta (/meta, /meta/weapons, /meta/maps)
  // =========================================================================
  try {
    await page.goto(`${BASE_URL}/meta`, { waitUntil: 'networkidle', timeout: 20000 });
    const heatmapVisibleOnOverview = await page.locator('text=24-Hour').first().isVisible().catch(() => false);
    record('7. Meta', 'Heatmap visible on /meta', heatmapVisibleOnOverview);

    await page.goto(`${BASE_URL}/meta/weapons`, { waitUntil: 'networkidle', timeout: 20000 });
    const heatmapHiddenOnWeapons = !(await page.locator('text=24-Hour').first().isVisible().catch(() => false));
    record('7. Meta', 'Heatmap hidden on /meta/weapons', heatmapHiddenOnWeapons);

    await page.goto(`${BASE_URL}/meta/maps`, { waitUntil: 'networkidle', timeout: 20000 });
    const heatmapHiddenOnMaps = !(await page.locator('text=24-Hour').first().isVisible().catch(() => false));
    record('7. Meta', 'Heatmap hidden on /meta/maps', heatmapHiddenOnMaps);
  } catch (err) {
    record('7. Meta', 'Flow execution', false, err.message);
  }

  // =========================================================================
  // 8. Compete Flows (/clans, /lfg, /squads, /tournaments)
  // =========================================================================
  try {
    for (const route of ['/clans', '/lfg', '/squads', '/tournaments']) {
      await page.goto(`${BASE_URL}${route}`, { waitUntil: 'networkidle', timeout: 20000 });
      const subNavCount = await page.locator('a[href="/clans"], a[href="/lfg"], a[href="/squads"], a[href="/tournaments"]').count();
      record('8. Compete', `CompeteSubNav on ${route}`, subNavCount >= 4, `Found ${subNavCount} links`);
    }
  } catch (err) {
    record('8. Compete', 'Flow execution', false, err.message);
  }

  // =========================================================================
  // 9. Utilities & Account Flows
  // =========================================================================
  try {
    await page.goto(`${BASE_URL}/servers`, { waitUntil: 'networkidle', timeout: 20000 });
    record('9. Utilities & Account', '/servers loads', true);

    await page.goto(`${BASE_URL}/tools/standing`, { waitUntil: 'networkidle', timeout: 20000 });
    record('9. Utilities & Account', '/tools/standing loads', true);

    await page.goto(`${BASE_URL}/developers`, { waitUntil: 'networkidle', timeout: 20000 });
    const iframeCount = await page.locator('iframe').count();
    record('9. Utilities & Account', '/developers live iframe', iframeCount > 0);

    await page.goto(`${BASE_URL}/account?next=/studio/dashboard`, { waitUntil: 'networkidle', timeout: 20000 });
    const bodyText = await page.locator('body').innerText();
    const noAlertChannels = !bodyText.includes('Alert Delivery Channels');
    record('9. Utilities & Account', 'Alert Delivery Channels removed', noAlertChannels);

    // Coming Soon Gating (/live & /arena)
    for (const csRoute of ['/live', '/arena']) {
      await page.goto(`${BASE_URL}${csRoute}`, { waitUntil: 'networkidle', timeout: 20000 });
      const hasComingSoon = await page.locator('text=Coming Soon · Phase 2').first().isVisible().catch(() => false);
      record('9. Utilities & Account', `Coming Soon on ${csRoute}`, hasComingSoon);
    }
  } catch (err) {
    record('9. Utilities & Account', 'Flow execution', false, err.message);
  }

  await desktopCtx.close();

  // =========================================================================
  // Mobile 375x812 Overflow & BottomNav Check
  // =========================================================================
  const mobileCtx = await browser.newContext({ viewport: { width: 375, height: 812 } });
  const mPage = await mobileCtx.newPage();
  for (const route of ['/', '/leaderboards', '/meta', '/clans', '/lfg', '/account']) {
    await mPage.goto(`${BASE_URL}${route}`, { waitUntil: 'networkidle', timeout: 20000 });
    await checkPageHealth(mPage, 'Mobile 375x812', route);
  }
  await mobileCtx.close();

  await browser.close();

  const failed = results.filter((r) => !r.passed);
  console.log('\n=== SUMMARY ===');
  console.log(
    JSON.stringify(
      {
        totalChecks: results.length,
        passed: results.length - failed.length,
        failed: failed.length,
        consoleErrorsCount: consoleErrors.length,
        pageErrorsCount: pageErrors.length,
        httpErrorsCount: httpErrors.length,
        consoleErrors: consoleErrors.slice(0, 10),
        pageErrors: pageErrors.slice(0, 10),
        httpErrors: httpErrors.slice(0, 10),
      },
      null,
      2
    )
  );

  process.exit(failed.length > 0 || pageErrors.length > 0 ? 1 : 0);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
