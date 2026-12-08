import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeDuelBetPayouts,
  computeWeaponMarathonProgress,
  DEFAULT_ROULETTE_OPTIONS,
  evaluateGauntletMatches,
  evaluateRouletteOutcome,
  findWeaponMetricValue,
  MARATHON_PRESETS,
  RollingHypeTracker,
} from '../lib/liveEventsHelpers.ts';

test('Weapon Marathon: weapon-delta diffing, normalization, clamping, and completion', () => {
  const baseline = [
    { name: 'AK-47', k: 120, h: 45 },
    { name: 'Deagle', k: 30, h: 12 },
    { name: 'URatio', k: 50, h: 20 },
  ];
  const current = [
    { name: 'ak47', k: 142, h: 55 }, // +22 kills (target 20 -> completed)
    { name: 'DEAGLE', k: 36, h: 10 }, // +6 kills (target 10 -> 60%), HS clamped to 0
    { name: 'U-Ratio', k: 60, h: 28 }, // +10 kills (target 10 -> completed)
  ];

  const res = computeWeaponMarathonProgress(
    [
      { weapon: 'AK-47', metric: 'kills', target: 20 },
      { weapon: 'Deagle', metric: 'kills', target: 10 },
      { weapon: 'URatio', metric: 'kills', target: 10 },
      { weapon: 'Deagle', metric: 'headshots', target: 5 },
    ],
    baseline,
    current
  );

  assert.equal(res.totalTargets, 4);
  assert.equal(res.completedCount, 2);
  assert.equal(res.allCompleted, false);
  assert.equal(res.items[0].current, 22);
  assert.equal(res.items[0].completed, true);
  assert.equal(res.items[1].current, 6);
  assert.equal(res.items[1].pct, 60);
  assert.equal(res.items[2].completed, true);
  // Never negative even if API snapshot resets
  assert.equal(res.items[3].current, 0);
  assert.equal(findWeaponMetricValue(current, 'ak-47', 'headshots'), 55);
  assert.ok(MARATHON_PRESETS.length >= 3);
});

test('Live Duel: betting payouts split total pool proportionally and refund on draw', () => {
  const bets = [
    { id: 1, userUid: 'u1', pickedSide: 'a' as const, amount: 100 },
    { id: 2, userUid: 'u2', pickedSide: 'a' as const, amount: 300 },
    { id: 3, userUid: 'u3', pickedSide: 'b' as const, amount: 600 },
  ];

  const payoutsA = computeDuelBetPayouts(bets, 'a');
  assert.equal(payoutsA.length, 2);
  // Total pool = 1000, side A pool = 400 -> u1 gets 250, u2 gets 750
  assert.equal(payoutsA[0].payout, 250);
  assert.equal(payoutsA[1].payout, 750);

  const payoutsDraw = computeDuelBetPayouts(bets, 'draw');
  assert.equal(payoutsDraw.length, 3);
  assert.equal(payoutsDraw[0].payout, 100);
  assert.equal(payoutsDraw[2].payout, 600);
});

test('Chat Roulette: auto-proof evaluates weapon_kills, min_rating, win_match, and manual', () => {
  const baseWeapons = [{ name: 'Deagle', k: 40, h: 15 }];
  const nextWeaponsPass = [{ name: 'Deagle', k: 46, h: 18 }];
  const nextWeaponsFail = [{ name: 'Deagle', k: 42, h: 15 }];

  assert.equal(
    evaluateRouletteOutcome(DEFAULT_ROULETTE_OPTIONS[0], {
      won: false,
      finalRating: 1.0,
      baselineWeapons: baseWeapons,
      currentWeapons: nextWeaponsPass,
    }),
    'passed'
  );

  assert.equal(
    evaluateRouletteOutcome(DEFAULT_ROULETTE_OPTIONS[0], {
      won: true,
      finalRating: 1.4,
      baselineWeapons: baseWeapons,
      currentWeapons: nextWeaponsFail,
    }),
    'failed'
  );

  assert.equal(
    evaluateRouletteOutcome(
      { id: 'r1', label: '1.30+ Rating', verify_type: 'min_rating', target: 1.3 },
      { won: false, finalRating: 1.32, baselineWeapons: [], currentWeapons: [] }
    ),
    'passed'
  );

  assert.equal(
    evaluateRouletteOutcome(
      { id: 'w1', label: 'Win Next Match', verify_type: 'win_match' },
      { won: false, finalRating: 1.5, baselineWeapons: [], currentWeapons: [] }
    ),
    'failed'
  );

  assert.equal(
    evaluateRouletteOutcome(
      { id: 'm1', label: 'No Armor', verify_type: 'manual' },
      { won: true, finalRating: 1.5, baselineWeapons: [], currentWeapons: [] }
    ),
    'manual_pending'
  );
});

test('Gauntlet & Death-Tax: win-or-reset streaks, rating streaks, and death-tax math', () => {
  // Win streak target 3: W, W, L (reset 1), W, W, W (completed!)
  const winRun = evaluateGauntletMatches('win_streak', 3, 1.0, 2, [
    { won: true, deaths: 8, finalRating: 1.2 },
    { won: true, deaths: 10, finalRating: 1.1 },
    { won: false, deaths: 15, finalRating: 0.8 },
    { won: true, deaths: 7, finalRating: 1.3 },
    { won: true, deaths: 9, finalRating: 1.25 },
    { won: true, deaths: 6, finalRating: 1.4 },
  ]);
  assert.equal(winRun.completed, true);
  assert.equal(winRun.currentProgress, 3);
  assert.equal(winRun.resetCount, 1);
  assert.equal(winRun.sessionDeaths, 55);

  // Rating streak >= 1.15 target 3
  const ratingRun = evaluateGauntletMatches('rating_streak', 3, 1.15, 2, [
    { won: true, deaths: 10, finalRating: 1.22 },
    { won: true, deaths: 12, finalRating: 1.05 }, // reset 1
    { won: false, deaths: 11, finalRating: 1.18 },
  ]);
  assert.equal(ratingRun.completed, false);
  assert.equal(ratingRun.currentProgress, 1);
  assert.equal(ratingRun.resetCount, 1);

  // Death-tax: 1 death = 2 push-ups across 3 matches (12 + 9 + 14 = 35 deaths -> 70 debt)
  const deathTax = evaluateGauntletMatches('death_tax', 5, 1.0, 2, [
    { won: true, deaths: 12, finalRating: 1.1 },
    { won: false, deaths: 9, finalRating: 0.9 },
    { won: true, deaths: 14, finalRating: 1.0 },
  ]);
  assert.equal(deathTax.sessionDeaths, 35);
  assert.equal(deathTax.debtTotal, 70);
  assert.equal(deathTax.completed, false);
});

test('Hype Meter: 60s rolling window, 15s user cooldown, top chatter crown, and 100% burst', () => {
  const tracker = new RollingHypeTracker({
    windowMs: 60_000,
    userCooldownMs: 15_000,
    burstDisplayMs: 15_000,
  });

  const t0 = 1_700_000_000_000;
  const r1 = tracker.recordHype({
    streamerId: 7,
    userKey: 'u1',
    displayName: 'Alpha',
    points: 40,
    source: '!hype',
    threshold: 100,
    enforceUserCooldown: true,
    now: t0,
  });
  assert.equal(r1.accepted, true);
  assert.equal(r1.currentScore, 40);
  assert.equal(r1.justTriggered, false);

  // Within 15s cooldown -> rejected
  const rCooldown = tracker.recordHype({
    streamerId: 7,
    userKey: 'u1',
    displayName: 'Alpha',
    points: 40,
    source: '!hype',
    threshold: 100,
    enforceUserCooldown: true,
    now: t0 + 5_000,
  });
  assert.equal(rCooldown.accepted, false);
  assert.equal(rCooldown.cooldownRemainingSec, 10);

  // Another user pushes meter past 100% -> triggers burst!
  const r2 = tracker.recordHype({
    streamerId: 7,
    userKey: 'u2',
    displayName: 'Bravo',
    points: 65,
    source: 'duel_bet',
    threshold: 100,
    enforceUserCooldown: false,
    now: t0 + 10_000,
  });
  assert.equal(r2.accepted, true);
  assert.equal(r2.currentScore, 105);
  assert.equal(r2.justTriggered, true);

  // Alpha sends again after cooldown -> Alpha becomes Top Chatter (2 vs 1)
  const r3 = tracker.recordHype({
    streamerId: 7,
    userKey: 'u1',
    displayName: 'Alpha',
    points: 15,
    source: '!clutch',
    threshold: 100,
    enforceUserCooldown: true,
    now: t0 + 20_000,
  });
  assert.equal(r3.accepted, true);

  const snapActive = tracker.getSnapshot(7, 100, 'Deagle Only!', t0 + 20_000);
  assert.equal(snapActive.percent, 100);
  assert.equal(snapActive.triggered, true);
  assert.equal(snapActive.topChatter?.name, 'Alpha');
  assert.equal(snapActive.topChatter?.count, 2);

  // After 61 seconds from t0 + 20s, rolling window drains to 0
  const snapExpired = tracker.getSnapshot(7, 100, 'Deagle Only!', t0 + 85_000);
  assert.equal(snapExpired.currentScore, 0);
  assert.equal(snapExpired.percent, 0);
  assert.equal(snapExpired.triggered, false);
});
