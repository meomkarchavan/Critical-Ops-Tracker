import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  classifyWeaponCategory,
  computeChallengeScore,
  computeWeaponMasteryTier,
  evaluateQuestProgress,
  getIsoWeekWindow,
  getMonthWindow,
  isValidDiscordWebhookUrl,
  maskWebhookUrl,
  parseAlertSettings,
} from '../lib/phase2Helpers.ts';
import { computePollerBackoffMs } from '../worker/livePoller.ts';
import {
  BOT_SETUP_COMMANDS,
  buildBotMacro,
  maskBotTokenInText,
} from '../lib/botTextHelpers.ts';
import { slugifyStreamerName } from '../db/streamers.ts';

test('phase2Helpers: Discord webhook validator accepts valid URLs and rejects SSRF/unsafe URLs', () => {
  const valid1 =
    'https://discord.com/api/webhooks/123456789012345678/AbCdEfGhIjKlMnOpQrStUvWxYz_0123456789-abc';
  const valid2 = 'https://discordapp.com/api/webhooks/9876543210/token-value_12345';

  assert.equal(isValidDiscordWebhookUrl(valid1), true);
  assert.equal(isValidDiscordWebhookUrl(valid2), true);

  const masked = maskWebhookUrl(valid1);
  assert.ok(masked);
  assert.ok(masked.startsWith('https://discord.com/api/webhooks/123456789012345678/AbCdEf'));
  assert.ok(!masked.includes('GhIjKlMnOpQr'));

  const invalidUrls = [
    '',
    'http://discord.com/api/webhooks/12345/abcdef',
    'https://evil.com/api/webhooks/12345/abcdef',
    'https://discord.com.evil.com/api/webhooks/12345/abcdef',
    'https://127.0.0.1/api/webhooks/12345/abcdef',
    'https://169.254.169.254/latest/meta-data/',
    'https://localhost:3000/api/webhooks/12345/abcdef',
    'https://discord.com:444/api/webhooks/12345/abcdef',
    'https://discord.com/api/webhooks/12345/abcdef?wait=true',
    'https://discord.com/api/webhooks/12345/abcdef#frag',
    'https://discord.com/api/webhooks/notanumber/abcdef',
  ];

  for (const url of invalidUrls) {
    assert.equal(isValidDiscordWebhookUrl(url), false, `Expected invalid: ${url}`);
  }
});

test('phase2Helpers: parseAlertSettings falls back safely on malformed JSON', () => {
  const fallback = parseAlertSettings('{invalid json');
  assert.equal(fallback.rank_up, true);
  assert.equal(parseAlertSettings(null).new_registration, false);
});

test('phase2Helpers: computeChallengeScore ignores incomplete matches and respects minMatches', () => {
  const samples = [
    { finalRating: 1.2, kills: 20, adr: 95, isIncomplete: false },
    { finalRating: 1.4, kills: 24, adr: 105, isIncomplete: false },
    { finalRating: 0.2, kills: 2, adr: 10, isIncomplete: true },
  ];

  const avgRes = computeChallengeScore('avg_rating', samples, 30, 2);
  assert.equal(avgRes.matchesCount, 2);
  assert.equal(avgRes.qualified, true);
  assert.equal(avgRes.score, 1.3);

  const maxKillsRes = computeChallengeScore('max_kills', samples, 30, 3);
  assert.equal(maxKillsRes.matchesCount, 2);
  assert.equal(maxKillsRes.qualified, false);
  assert.equal(maxKillsRes.score, 24);
});

test('phase2Helpers: evaluateQuestProgress computes weekly and monthly quest metrics', () => {
  const rows = [
    { gameType: 1, won: true, kills: 18, damageDealt: 1800, finalRating: 1.22, isIncomplete: false },
    { gameType: 1, won: false, kills: 12, damageDealt: 1300, finalRating: 1.06, isIncomplete: false },
    { gameType: 2, won: true, kills: 25, damageDealt: 2000, finalRating: 1.5, isIncomplete: true },
  ];

  assert.equal(evaluateQuestProgress('weekly_ranked_wins', rows), 1);
  assert.equal(evaluateQuestProgress('weekly_high_rating_matches', rows), 1);
  assert.equal(evaluateQuestProgress('weekly_total_damage', rows), 5100);
  assert.equal(evaluateQuestProgress('monthly_ranked_kills', rows), 30);
  assert.equal(evaluateQuestProgress('monthly_consistent_matches', rows), 2);
});

test('phase2Helpers: weapon classification, mastery tiers, and period windows', () => {
  assert.equal(classifyWeaponCategory('AK-47'), 'rifle_smg');
  assert.equal(classifyWeaponCategory('Deagle'), 'pistol');
  assert.equal(classifyWeaponCategory('URatio'), 'sniper');
  assert.equal(classifyWeaponCategory('Super90'), 'shotgun');

  const unranked = computeWeaponMasteryTier('AK-47', 5, 1);
  assert.equal(unranked.tier, 'Unranked');

  const highTier = computeWeaponMasteryTier('AK-47', 5000, 2500);
  assert.notEqual(highTier.tier, 'Unranked');
  assert.ok(highTier.progressPct >= 0 && highTier.progressPct <= 100);

  const week = getIsoWeekWindow(new Date('2026-04-08T12:00:00Z'));
  assert.match(week.periodKey, /^\d{4}-W\d{2}$/);
  assert.ok(week.endSec > week.startSec);

  const month = getMonthWindow(new Date('2026-04-08T12:00:00Z'));
  assert.equal(month.periodKey, '2026-04');
  assert.ok(month.endSec > month.startSec);
});

test('livePoller: computePollerBackoffMs handles exponential curve, 30m cap, and Retry-After headers', () => {
  const MAX_CAP_MS = 30 * 60_000;

  // Exponential backoff curve (1m, 2m, 4m, 8m, ... capped at 30m)
  assert.equal(computePollerBackoffMs(0), 60_000);
  assert.equal(computePollerBackoffMs(1), 60_000);
  assert.equal(computePollerBackoffMs(2), 120_000);
  assert.equal(computePollerBackoffMs(3), 240_000);
  assert.equal(computePollerBackoffMs(10), MAX_CAP_MS);

  // Numeric Retry-After seconds
  assert.equal(computePollerBackoffMs(1, '90'), 90_000);
  assert.equal(computePollerBackoffMs(1, ' 15 '), 15_000);
  assert.equal(computePollerBackoffMs(1, '99999'), MAX_CAP_MS);
  assert.equal(computePollerBackoffMs(2, '0'), 120_000);

  // HTTP-date Retry-After parsing
  const futureDate = new Date(Date.now() + 45_000).toUTCString();
  const dateBackoff = computePollerBackoffMs(1, futureDate);
  assert.ok(dateBackoff >= 40_000 && dateBackoff <= 46_000, `Unexpected HTTP-date backoff: ${dateBackoff}`);

  const farFutureDate = new Date(Date.now() + 3_600_000).toUTCString();
  assert.equal(computePollerBackoffMs(1, farFutureDate), MAX_CAP_MS);

  const pastDate = new Date(Date.now() - 10_000).toUTCString();
  assert.equal(computePollerBackoffMs(2, pastDate), 120_000);
});

test('botTextHelpers: BOT_SETUP_COMMANDS includes !kd and buildBotMacro supports streamlabs + masking', () => {
  const kdSpec = BOT_SETUP_COMMANDS.find((c) => c.cmd === '!kd');
  assert.ok(kdSpec, 'Expected !kd in BOT_SETUP_COMMANDS');
  assert.equal(kdSpec.apiCmd, 'kd');
  assert.equal(kdSpec.acceptsQuery, true);

  const joinSpec = BOT_SETUP_COMMANDS.find((c) => c.cmd === '!join');
  assert.ok(joinSpec, 'Expected !join in BOT_SETUP_COMMANDS');

  const secretToken = 'qa_streamlabs_tok_secret_123';
  const slKd = buildBotMacro({
    service: 'streamlabs',
    origin: 'https://copshub.in',
    streamerId: 12,
    token: secretToken,
    spec: kdSpec,
    platform: 'youtube',
  });
  assert.equal(
    slKd,
    `$readapi(https://copshub.in/api/bot/text?streamer=12&token=${secretToken}&cmd=kd&platform=youtube&q=$msg)`
  );

  const slJoin = buildBotMacro({
    service: 'streamlabs',
    origin: 'https://copshub.in',
    streamerId: 12,
    token: secretToken,
    spec: joinSpec,
    platform: 'twitch',
  });
  assert.equal(
    slJoin,
    `$readapi(https://copshub.in/api/bot/text?streamer=12&token=${secretToken}&cmd=join&platform=twitch&user=$username)`
  );

  const masked = maskBotTokenInText(slKd);
  assert.ok(!masked.includes(secretToken), 'Streamlabs macro must mask token');
  assert.ok(masked.includes('token=••••••'));
  assert.ok(masked.startsWith('$readapi(') && masked.endsWith(')'));
});

test('streamers: slugifyStreamerName normalizes display names cleanly', () => {
  assert.equal(slugifyStreamerName('QA_Streamer'), 'qa-streamer');
  assert.equal(slugifyStreamerName('  Kat2ura YT!  '), 'kat2ura-yt');
  assert.equal(slugifyStreamerName('---Pro--Player---'), 'pro-player');
  assert.equal(slugifyStreamerName('   '), '');
});

test('livePoller: computePollerBackoffMs never returns NaN for non-finite failure counts', () => {
  const MAX_CAP_MS = 30 * 60_000;
  const nanResult = computePollerBackoffMs(Number.NaN);
  assert.ok(
    Number.isFinite(nanResult) && nanResult >= 60_000 && nanResult <= MAX_CAP_MS,
    `Expected finite bounded backoff for NaN failures, got ${nanResult}`
  );
  assert.equal(computePollerBackoffMs(-5), 60_000);
  assert.equal(computePollerBackoffMs(Number.POSITIVE_INFINITY), MAX_CAP_MS);
});

test('FleetX CSS tokens: src/components/ uses defined text-accent-btn-fg instead of undefined text-accent-ink', () => {
  const indexCss = fs.readFileSync(path.resolve(process.cwd(), 'src', 'index.css'), 'utf8');
  assert.ok(indexCss.includes('--color-accent-btn-fg'), 'Expected --color-accent-btn-fg in src/index.css');
  assert.ok(!indexCss.includes('--color-accent-ink'), 'Did not expect --color-accent-ink in src/index.css');

  const walk = (dir: string): string[] =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const full = path.join(dir, entry.name);
      return entry.isDirectory() ? walk(full) : [full];
    });

  const hits: string[] = [];
  for (const file of walk(path.resolve(process.cwd(), 'src', 'components'))) {
    if (!/\.(tsx?|jsx?)$/.test(file)) continue;
    const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
    lines.forEach((line, idx) => {
      if (line.includes('text-accent-ink')) {
        hits.push(`${path.relative(process.cwd(), file)}:${idx + 1}`);
      }
    });
  }

  assert.deepEqual(
    hits,
    [],
    `Found undefined Tailwind class "text-accent-ink" (fails WCAG contrast on bg-accent-btn; use text-accent-btn-fg):\n${hits.join('\n')}`
  );
});
