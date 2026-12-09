import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildHourlyHeatmaps,
  buildSingleElimSeedOrder,
  generateSingleElimBracket,
  getNextBracketSlot,
  sanitizeTags,
  sanitizeText,
  shiftHeatmapToLocal,
  validateClipUrl,
  verifyTournamentMatchRoster,
} from '../lib/phase3Helpers.ts';
import {
  buildCsvDocument,
  escapeHtml,
  escapeXml,
  injectSeoMetaIntoHtml,
  IpRateLimiter,
  sanitizeCsvCell,
  sanitizeDownloadFilename,
} from '../lib/phase3bHelpers.ts';
import { normalizeUiLang, SUPPORTED_LOCALES, translate } from '../lib/i18n.ts';

test('phase3Helpers: sanitizeText, sanitizeTags, and validateClipUrl', () => {
  assert.equal(sanitizeText('  <b>hello</b>\nworld  ', 50), '<b>hello</b> world');
  assert.equal(sanitizeText('abcdef', 3), 'abc');
  assert.equal(sanitizeTags(' Ranked, #Clutch , ranked , , Aim '), 'ranked,clutch,aim');

  assert.equal(validateClipUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ').valid, true);
  assert.equal(validateClipUrl('https://clips.twitch.tv/ExampleSlug').valid, true);
  assert.equal(validateClipUrl('https://evil.example.com/clip.mp4').valid, false);
  assert.equal(validateClipUrl('javascript:alert(1)').valid, false);
});

test('phase3Helpers: single-elimination bracket generation and slot progression', () => {
  assert.deepEqual(buildSingleElimSeedOrder(4), [1, 4, 2, 3]);
  assert.deepEqual(buildSingleElimSeedOrder(8), [1, 8, 4, 5, 2, 7, 3, 6]);
  assert.deepEqual(getNextBracketSlot(1, 0), { nextRound: 2, nextMatchIndex: 0, slot: 'teamA' });
  assert.deepEqual(getNextBracketSlot(1, 1), { nextRound: 2, nextMatchIndex: 0, slot: 'teamB' });

  const bracket = generateSingleElimBracket([
    { id: 1, avgMmr: 2100 },
    { id: 2, avgMmr: 1900 },
    { id: 3, avgMmr: 1700 },
  ]);
  assert.equal(bracket.bracketSize, 4);
  assert.equal(bracket.totalRounds, 2);
  assert.equal(bracket.matches.length, 3);
});

test('phase3Helpers: verifyTournamentMatchRoster validates team rosters and winner', () => {
  const ok = verifyTournamentMatchRoster({
    teamAId: 10,
    teamBId: 20,
    teamSize: 3,
    rosterA: [1, 2, 3],
    rosterB: [4, 5, 6],
    scoreTeam0: 13,
    scoreTeam1: 8,
    winningTeam: 0,
    matchPlayers: [
      { copsUserId: 1, team: 0 },
      { copsUserId: 2, team: 0 },
      { copsUserId: 4, team: 1 },
      { copsUserId: 5, team: 1 },
    ],
  });
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.equal(ok.winnerTeamId, 10);
    assert.equal(ok.scoreA, 13);
    assert.equal(ok.scoreB, 8);
  }

  const fail = verifyTournamentMatchRoster({
    teamAId: 10,
    teamBId: 20,
    teamSize: 3,
    rosterA: [1, 2],
    rosterB: [4, 5],
    scoreTeam0: 13,
    scoreTeam1: 8,
    winningTeam: 0,
    matchPlayers: [
      { copsUserId: 1, team: 0 },
      { copsUserId: 4, team: 1 },
    ],
  });
  assert.equal(fail.ok, false);
});

test('phase3Helpers: hourly heatmaps and timezone shifting preserve totals', () => {
  const heatmaps = buildHourlyHeatmaps([
    { serverId: 1, startedAt: 1700000000 },
    { serverId: 1, startedAt: 1700000100 },
  ]);
  const globalRegion = heatmaps.find((h) => h.regionKey === 'all');
  assert.ok(globalRegion);
  assert.equal(globalRegion.hours.length, 24);
  assert.equal(globalRegion.totalMatches, 2);

  const shifted = shiftHeatmapToLocal(globalRegion.hours, -330);
  assert.equal(shifted.length, 24);
  assert.equal(shifted.reduce((acc, b) => acc + b.matches, 0), 2);
});

test('phase3bHelpers: SEO HTML escaping blocks XSS payloads', () => {
  const rawHtml =
    '<!doctype html><html><head><title>Default</title><meta name="description" content="Old" /><meta property="og:title" content="Old" /></head><body></body></html>';
  const malicious = '"><script>alert(1)</script>&<img src=x>';
  const rendered = injectSeoMetaIntoHtml(rawHtml, {
    title: `${malicious} — CopsHub`,
    description: `Stats for ${malicious}`,
    canonicalUrl: 'https://copshub.in/p/123',
    ogType: 'profile',
  });

  assert.ok(!rendered.includes('<script>alert(1)</script>'));
  assert.ok(rendered.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.equal(escapeHtml(`"a"&'b'<c>`), '&quot;a&quot;&amp;&#39;b&#39;&lt;c&gt;');
  assert.equal(escapeXml(`<tag attr="1">`), '&lt;tag attr=&quot;1&quot;&gt;');
});

test('phase3bHelpers: CSV formula injection sanitization, filename sanitization, and IpRateLimiter', () => {
  assert.equal(sanitizeCsvCell('=CMD("calc")'), `"'=CMD(""calc"")"`);
  assert.equal(sanitizeCsvCell('+1+1'), `'+1+1`);
  assert.equal(sanitizeCsvCell('normal_user'), 'normal_user');

  const csv = buildCsvDocument(['Player', 'Note'], [['Alice', '=SUM(A1:A2)']]);
  assert.ok(csv.includes('Player,Note'));
  assert.ok(csv.includes(`'=SUM(A1:A2)`));

  assert.equal(sanitizeDownloadFilename('../evil/name?.csv'), 'evil-name-csv');
  assert.equal(sanitizeDownloadFilename('   ', 'fallback'), 'fallback');

  const limiter = new IpRateLimiter(2, 60_000);
  assert.equal(limiter.check('1.2.3.4').allowed, true);
  assert.equal(limiter.check('1.2.3.4').allowed, true);
  assert.equal(limiter.check('1.2.3.4').allowed, false);
  assert.equal(limiter.check('5.6.7.8').allowed, true);
});

test('i18n: locale normalization and translation interpolation', () => {
  assert.equal(SUPPORTED_LOCALES.length, 5);
  assert.equal(normalizeUiLang('hi'), 'hinglish');
  assert.equal(normalizeUiLang('unknown'), 'en');
  assert.ok(translate('en', 'nav.overview').length > 0);
  assert.ok(translate('ar', 'nav.overview').length > 0);
});
