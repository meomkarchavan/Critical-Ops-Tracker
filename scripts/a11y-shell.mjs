import { chromium } from 'playwright';
import AxeBuilder from '@axe-core/playwright';

const IGN = process.env.PLAYER_IGN || 'Rofl';
const routes = ['/', '/leaderboards', `/p/${IGN}`, '/account'];
const themes = ['dark', 'light'];
const sizes = [
  { width: 1280, height: 800 },
  { width: 375, height: 812 },
];

const browser = await chromium.launch();
for (const size of sizes) {
  for (const theme of themes) {
    const ctx = await browser.newContext({ viewport: size });
    await ctx.addInitScript((t) => localStorage.setItem('copshub-theme', t), theme);
    const page = await ctx.newPage();
    for (const route of routes) {
      await page.goto(`http://localhost:3000${route}`, { waitUntil: 'networkidle' });
      const r = await new AxeBuilder({ page })
        .include('header')
        .include('nav')
        .include('footer')
        .analyze();
      console.log(
        size.width,
        theme,
        route,
        JSON.stringify(
          r.violations.map((v) => `${v.id}:${v.impact}:${v.nodes.length}`)
        )
      );
    }
    await ctx.close();
  }
}
await browser.close();
