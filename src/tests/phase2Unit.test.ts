import assert from 'node:assert/strict';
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
