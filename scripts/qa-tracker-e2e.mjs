import { chromium } from 'playwright';

const BASE_URL = process.env.QA_BASE_URL || 'https://dev.copshub.in';

const VIEWPORTS = [
  { name: 'desktop-1920', width: 1920, height: 1080 },
  { name: 'laptop-1280', width: 1280, height: 800 },
  { name: 'mobile-375', width: 375, height: 812 },
];

const THEMES = ['dark', 'light'];

const ROUTES = [
  '/',
  '/p/99900001',
  '/p/99900008',
  '/match/deadbeef-0000-4000-8000-000000000001',
  '/match/deadbeef-0000-4000-8000-000000000003',
  '/compare?a=99900001&b=99900002',
  '/leaderboards',
  '/meta',
  '/meta/weapons',
  '/meta/maps',
  '/clans',
  '/clan/dev-qa-clan-1',
  '/lfg',
  '/squads',
  '/squad/dev-qa-alpha',
  '/tournaments',
  '/tournaments/dev-qa-live-cup',
  '/servers',
  '/tools/standing',
  '/account',
  '/leaderboards/india',
  '/leaderboards/clans',
  '/community/lfg',
  '/community/squads',
  '/rooms',
];

async function run() {
  const browser = await chromium.launch({ headless: true });
  const results = [];

  for (const theme of THEMES) {
    for (const vp of VIEWPORTS) {
      const context = await browser.newContext({
        viewport: { width: vp.width, height: vp.height },
      });
      await context.addInitScript((t) => {
        try {
          localStorage.setItem('theme', t);
          document.documentElement.setAttribute('data-theme', t);
        } catch {}
      }, theme);

      const page = await context.newPage();

      for (const route of ROUTES) {
        const consoleErrors = [];
        const pageErrors = [];
        const httpErrors = [];

        const onConsole = (msg) => {
          if (msg.type() === 'error') consoleErrors.push(msg.text());
        };
        const onPageError = (err) => pageErrors.push(err.message);
        const onResponse = (res) => {
          const status = res.status();
          if (status >= 400) {
            httpErrors.push(`${status} ${res.url()}`);
          }
        };

        page.on('console', onConsole);
        page.on('pageerror', onPageError);
        page.on('response', onResponse);

        let overflow = false;
        let scrollWidth = 0;
        let innerWidth = vp.width;
        let finalUrl = '';

        try {
          await page.goto(`${BASE_URL}${route}`, { waitUntil: 'networkidle', timeout: 20000 });
          await page.evaluate((t) => {
            document.documentElement.setAttribute('data-theme', t);
          }, theme);
          await page.waitForTimeout(300);

          finalUrl = page.url();
          const dims = await page.evaluate(() => ({
            scrollWidth: document.documentElement.scrollWidth,
            innerWidth: window.innerWidth,
          }));
          scrollWidth = dims.scrollWidth;
          innerWidth = dims.innerWidth;
          overflow = scrollWidth > innerWidth;
        } catch (err) {
          pageErrors.push(`Navigation error: ${err.message}`);
        }

        page.off('console', onConsole);
        page.off('pageerror', onPageError);
        page.off('response', onResponse);

        const passed =
          consoleErrors.length === 0 &&
          pageErrors.length === 0 &&
          httpErrors.length === 0 &&
          !overflow;

        results.push({
          theme,
          viewport: vp.name,
          route,
          finalUrl,
          passed,
          overflow: overflow ? `${scrollWidth} > ${innerWidth}` : null,
          consoleErrors,
          pageErrors,
          httpErrors,
        });
      }

      await context.close();
    }
  }

  await browser.close();

  const failures = results.filter((r) => !r.passed);
  console.log(
    JSON.stringify(
      {
        baseUrl: BASE_URL,
        totalChecks: results.length,
        passed: results.length - failures.length,
        failed: failures.length,
        failures,
      },
      null,
      2
    )
  );

  process.exit(failures.length > 0 ? 1 : 0);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
