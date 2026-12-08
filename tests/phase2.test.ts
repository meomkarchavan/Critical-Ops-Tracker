import 'dotenv/config';
import assert from 'node:assert/strict';
import test from 'node:test';
import { eq, inArray } from 'drizzle-orm';
import {
  classifyWeaponCategory,
  computeChallengeScore,
  computeWeaponMasteryTier,
  evaluateQuestProgress,
  getIsoWeekWindow,
  getMonthWindow,
  isValidDiscordWebhookUrl,
  maskWebhookUrl,
} from '../src/lib/phase2Helpers.ts';
import { db } from '../src/db/index.ts';
import {
  alertEvents,
  playerQuestProgress,
  registeredPlayers,
  shopItems,
  shopRedemptions,
  streamerProfiles,
  users,
} from '../src/db/schema.ts';
import {
  consumeUnusedPriorityPass,
  createShopItem,
  redeemShopItem,
  resolveShopRedemption,
} from '../src/db/shop.ts';
import { claimPeriodicQuest } from '../src/db/quests.ts';

// ============================================================================
// 1. Discord Webhook Validation & Masking
// ============================================================================
test('Discord webhook validator accepts valid Discord webhook URLs and rejects unsafe URLs', () => {
  const valid1 =
    'https://discord.com/api/webhooks/123456789012345678/AbCdEfGhIjKlMnOpQrStUvWxYz_0123456789-abc';
  const valid2 = 'https://discordapp.com/api/webhooks/9876543210/token-value_12345';

  assert.equal(isValidDiscordWebhookUrl(valid1), true);
  assert.equal(isValidDiscordWebhookUrl(valid2), true);

  const masked = maskWebhookUrl(valid1);
  assert.ok(masked);
  assert.ok(masked.startsWith('https://discord.com/api/webhooks/123456789012345678/AbCdEf'));
  assert.ok(!masked.includes('GhIjKlMnOpQr'));

  // Reject non-HTTPS, internal/metadata hosts, query strings, ports, path traversal, arbitrary domains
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
    'https://discord.com/api/webhooks/12345/abc/../../other',
    'https://user:pass@discord.com/api/webhooks/12345/abcdef',
  ];

  for (const url of invalidUrls) {
    assert.equal(isValidDiscordWebhookUrl(url), false, `Expected invalid URL: ${url}`);
  }
});

// ============================================================================
// 2. Beat the Streamer Scoring & Min-Match Filtering
// ============================================================================
test('Beat the Streamer scoring computes all 4 metrics, filters incomplete matches, and enforces minMatches', () => {
  const samples = [
    { kills: 22, adr: 94.5, finalRating: 1.32, isIncomplete: false },
    { kills: 18, adr: 81.0, finalRating: 1.08, isIncomplete: false },
    { kills: 40, adr: 150.0, finalRating: 2.1, isIncomplete: true }, // Must be ignored!
    { kills: 14, adr: 72.5, finalRating: 0.96, isIncomplete: false },
  ];

  // avg_rating: (1.32 + 1.08 + 0.96) / 3 = 1.12, 3 valid matches >= min 3
  const avgRating = computeChallengeScore('avg_rating', samples, 45, 3);
  assert.equal(avgRating.matchesCount, 3);
  assert.equal(avgRating.qualified, true);
  assert.equal(avgRating.score, 1.12);

  // max_kills: incomplete 40-kill game excluded -> max is 22
  const maxKills = computeChallengeScore('max_kills', samples, 45, 3);
  assert.equal(maxKills.score, 22);
  assert.equal(maxKills.qualified, true);

  // avg_adr: (94.5 + 81.0 + 72.5) / 3 = 82.666 -> 82.7
  const avgAdr = computeChallengeScore('avg_adr', samples, 45, 3);
  assert.equal(avgAdr.score, 82.7);

  // mmr_gained: 45, fails qualification when minMatches = 5
  const mmrUnqualified = computeChallengeScore('mmr_gained', samples, 45, 5);
  assert.equal(mmrUnqualified.matchesCount, 3);
  assert.equal(mmrUnqualified.qualified, false);
  assert.equal(mmrUnqualified.score, 45);

  // Zero valid matches
  const empty = computeChallengeScore(
    'avg_rating',
    [{ kills: 30, adr: 120, finalRating: 1.9, isIncomplete: true }],
    0,
    2
  );
  assert.equal(empty.matchesCount, 0);
  assert.equal(empty.qualified, false);
  assert.equal(empty.score, null);
});

// ============================================================================
// 3. Weekly & Monthly Quest Evaluation + Period Windows
// ============================================================================
test('Weekly and monthly quest progress evaluator filters game types and incomplete matches accurately', () => {
  const week = getIsoWeekWindow(new Date('2026-06-10T15:00:00Z')); // Wednesday
  assert.match(week.periodKey, /^\d{4}-W\d{2}$/);
  assert.equal(week.endSec - week.startSec, 7 * 86400);

  const month = getMonthWindow(new Date('2026-06-10T15:00:00Z'));
  assert.equal(month.periodKey, '2026-06');
  assert.equal(month.startSec, Math.floor(Date.UTC(2026, 5, 1) / 1000));
  assert.equal(month.endSec, Math.floor(Date.UTC(2026, 6, 1) / 1000));

  const matchRows = [
    { gameType: 1, won: true, kills: 20, damageDealt: 2400, finalRating: 1.25, isIncomplete: false },
    { gameType: 1, won: true, kills: 15, damageDealt: 1800, finalRating: 1.1, isIncomplete: false },
    { gameType: 1, won: false, kills: 25, damageDealt: 2900, finalRating: 1.3, isIncomplete: true },
    { gameType: 2, won: true, kills: 30, damageDealt: 3100, finalRating: 1.4, isIncomplete: false },
  ];

  // Ranked wins: only gameType === 1 & won === true -> 2
  assert.equal(evaluateQuestProgress('weekly_ranked_wins', matchRows), 2);
  // High rating (>= 1.15, completed): row 0 (1.25) and row 3 (1.40); row 2 excluded because incomplete
  assert.equal(evaluateQuestProgress('weekly_high_rating_matches', matchRows), 2);
  // Total damage across all matches: 2400 + 1800 + 2900 + 3100 = 10200
  assert.equal(evaluateQuestProgress('weekly_total_damage', matchRows), 10200);
  // Monthly ranked kills: gameType === 1 -> 20 + 15 + 25 = 60
  assert.equal(evaluateQuestProgress('monthly_ranked_kills', matchRows), 60);
  // Monthly consistent (>= 1.05, completed): rows 0, 1, 3 -> 3
  assert.equal(evaluateQuestProgress('monthly_consistent_matches', matchRows), 3);
});

// ============================================================================
// 4. Weapon Mastery Tiers (Bronze -> Platinum across Categories)
// ============================================================================
test('Weapon mastery tiers classify categories and enforce kills + headshot thresholds', () => {
  assert.equal(classifyWeaponCategory('AK-47'), 'rifle_smg');
  assert.equal(classifyWeaponCategory('Deagle'), 'pistol');
  assert.equal(classifyWeaponCategory('URatio'), 'sniper');
  assert.equal(classifyWeaponCategory('FP6'), 'shotgun');
  assert.equal(classifyWeaponCategory('Karambit'), 'melee');

  // AK-47 progression: Bronze (100k), Silver (500k + 25% HS), Gold (1500k + 35% HS), Platinum (5000k + 45% HS)
  assert.equal(computeWeaponMasteryTier('AK-47', 40, 20).tier, 'Unranked');
  assert.equal(computeWeaponMasteryTier('AK-47', 120, 10).tier, 'Bronze');
  // Has 600 kills but only 20% HS -> stays Bronze until 25% HS!
  const blockedSilver = computeWeaponMasteryTier('AK-47', 600, 120);
  assert.equal(blockedSilver.tier, 'Bronze');
  assert.equal(blockedSilver.nextTier, 'Silver');
  assert.ok(blockedSilver.nextRequirementText.includes('25% HS'));

  // Meets Silver (600 kills, 30% HS)
  assert.equal(computeWeaponMasteryTier('AK-47', 600, 180).tier, 'Silver');
  // Meets Gold (1800 kills, 40% HS)
  assert.equal(computeWeaponMasteryTier('AK-47', 1800, 720).tier, 'Gold');
  // Meets Platinum (5200 kills, 48% HS)
  const plat = computeWeaponMasteryTier('AK-47', 5200, 2496);
  assert.equal(plat.tier, 'Platinum');
  assert.equal(plat.nextTier, null);
  assert.equal(plat.progressPct, 100);

  // Pistol & Melee lower thresholds
  assert.equal(computeWeaponMasteryTier('Deagle', 2000, 1000).tier, 'Platinum');
  assert.equal(computeWeaponMasteryTier('Karambit', 750, 0).tier, 'Platinum');
  assert.equal(computeWeaponMasteryTier('URatio', 900, 270).tier, 'Gold');
  assert.equal(computeWeaponMasteryTier('FP6', 50, 0).tier, 'Bronze');
});

// ============================================================================
// 5. Atomic PostgreSQL Transactions: Points Shop & Quest Double-Claim Guard
// ============================================================================
test('Atomic Points Shop redemption, concurrency guard, priority pass, refund, and Quest double-claim prevention', async () => {
  const suffix = `t_${Date.now()}_${Math.floor(Math.random() * 10000)}`;
  const ownerUid = `test_owner_${suffix}`;
  const buyerUid = `test_buyer_${suffix}`;
  const syntheticCopsId = 900_000_000 + Math.floor(Math.random() * 90_000_000);

  let streamerId: number | null = null;
  let mapItemId: number | null = null;
  let passItemId: number | null = null;
  let questRowId: number | null = null;

  try {
    // Seed temporary test accounts
    await db.insert(users).values([
      { uid: ownerUid, email: `${ownerUid}@example.test`, displayName: 'TestStreamer', points: 1000 },
      { uid: buyerUid, email: `${buyerUid}@example.test`, displayName: 'TestViewer', points: 600 },
    ]);

    await db.insert(registeredPlayers).values({
      copsUserId: syntheticCopsId,
      username: `TestIGN_${suffix.slice(-6)}`,
      ownerUid,
      isVerified: true,
    });

    const [streamer] = await db
      .insert(streamerProfiles)
      .values({
        userUid: ownerUid,
        copsUserId: syntheticCopsId,
        displayName: 'TestStreamer',
        isApproved: true,
        overlayToken: `tok_${suffix}`,
      })
      .returning({ id: streamerProfiles.id });
    streamerId = streamer.id;

    // Create 2 shop items: custom map pick (400 pts) + priority queue pass (200 pts)
    const mapItem = await createShopItem(ownerUid, {
      title: 'Pick Next Map',
      itemType: 'map_pick',
      costPoints: 400,
      cooldownMinutes: 0,
    });
    mapItemId = mapItem.id;

    const passItem = await createShopItem(ownerUid, {
      title: 'Priority Pass',
      itemType: 'priority_queue',
      costPoints: 200,
      cooldownMinutes: 0,
    });
    passItemId = passItem.id;

    // Concurrency test: buyer has 600 pts and tries two simultaneous 400-pt redemptions.
    // Exactly ONE must succeed (leaving 200 pts) and ONE must fail with insufficient points!
    const [r1, r2] = await Promise.allSettled([
      redeemShopItem(buyerUid, mapItemId, 'Bureau'),
      redeemShopItem(buyerUid, mapItemId, 'Legacy'),
    ]);
    const fulfilled = [r1, r2].filter((r) => r.status === 'fulfilled');
    const rejected = [r1, r2].filter((r) => r.status === 'rejected');
    assert.equal(fulfilled.length, 1, 'Only 1 concurrent redemption should succeed');
    assert.equal(rejected.length, 1, 'Second concurrent redemption must be rejected atomically');

    const winningRedemption = (
      fulfilled[0] as PromiseFulfilledResult<Awaited<ReturnType<typeof redeemShopItem>>>
    ).value;
    assert.equal(winningRedemption.remainingPoints, 200);

    // Redeem Priority Queue Pass with remaining 200 pts -> leaves 0 pts & stores unused 1-time pass
    const passRes = await redeemShopItem(buyerUid, passItemId);
    assert.equal(passRes.remainingPoints, 0);
    assert.equal(passRes.priorityPassUnused, true);

    // Consuming unused pass returns +10 once, then 0 on second attempt
    assert.equal(await consumeUnusedPriorityPass(streamerId, buyerUid), 10);
    assert.equal(await consumeUnusedPriorityPass(streamerId, buyerUid), 0);

    // Refund the map pick redemption -> restores 400 pts atomically
    await resolveShopRedemption(ownerUid, winningRedemption.redemption.id, 'refunded');
    const [afterRefund] = await db
      .select({ points: users.points })
      .from(users)
      .where(eq(users.uid, buyerUid));
    assert.equal(afterRefund.points, 400);

    // Attempting to refund the same redemption twice MUST fail
    await assert.rejects(
      () => resolveShopRedemption(ownerUid, winningRedemption.redemption.id, 'refunded'),
      /already resolved|not found/i
    );

    // Quest atomic double-claim test: create 1 completed quest worth 250 pts
    const [qRow] = await db
      .insert(playerQuestProgress)
      .values({
        userUid: buyerUid,
        copsUserId: syntheticCopsId,
        periodType: 'weekly',
        periodKey: `TEST-${suffix}`,
        questKey: 'weekly_ranked_wins',
        title: 'Win 8 Ranked Matches',
        targetValue: 8,
        currentValue: 8,
        rewardPoints: 250,
        completedAt: new Date(),
      })
      .returning({ id: playerQuestProgress.id });
    questRowId = qRow.id;

    // Fire two parallel claim calls -> only ONE succeeds, final points = 400 + 250 = 650
    const [c1, c2] = await Promise.allSettled([
      claimPeriodicQuest(buyerUid, questRowId),
      claimPeriodicQuest(buyerUid, questRowId),
    ]);
    assert.equal([c1, c2].filter((c) => c.status === 'fulfilled').length, 1);
    assert.equal([c1, c2].filter((c) => c.status === 'rejected').length, 1);

    const [finalBuyer] = await db
      .select({ points: users.points })
      .from(users)
      .where(eq(users.uid, buyerUid));
    assert.equal(finalBuyer.points, 650);
  } finally {
    // Clean up 100% of synthetic test records
    if (questRowId) {
      await db.delete(playerQuestProgress).where(eq(playerQuestProgress.id, questRowId));
    }
    if (streamerId) {
      await db.delete(alertEvents).where(eq(alertEvents.streamerId, streamerId));
      await db.delete(shopRedemptions).where(eq(shopRedemptions.streamerId, streamerId));
      await db.delete(shopItems).where(eq(shopItems.streamerId, streamerId));
      await db.delete(streamerProfiles).where(eq(streamerProfiles.id, streamerId));
    }
    await db.delete(registeredPlayers).where(eq(registeredPlayers.copsUserId, syntheticCopsId));
    await db.delete(users).where(inArray(users.uid, [ownerUid, buyerUid]));
  }
});
