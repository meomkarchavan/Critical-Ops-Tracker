import assert from 'node:assert/strict';
import {
  computeConsistencyScore,
  computeLobbyAvgMmr,
  computeLobbyMultiplier,
  computePlayerMatchRating,
  getLobbyAdvantageLabel,
} from '../lib/ratingFormula.ts';
import { projectGoalEta } from '../lib/etaMath.ts';
import { canAccessRoomCode, selectNextQueuePlayers } from '../lib/queueFairness.ts';
import {
  buildClipSyncExport,
  buildMatchVodLink,
  buildVodDeepLink,
  findOverlappingVodSession,
  formatHms,
} from '../lib/vodClipSync.ts';

let passed = 0;
function test(name: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

console.log('Running C-Ops Tracker Phase 1 Unit Tests...\n');

// 1. ratingFormula tests
test('ratingFormula: average 0.70 KPR / 0.70 DPR / 0.20 APR / 75 ADR scores ~1.00 across 50% W/L', () => {
  const winGame = computePlayerMatchRating({
    kills: 14,
    deaths: 14,
    assists: 4,
    damageDealt: 1500,
    scoreTeam0: 13,
    scoreTeam1: 7,
    won: true,
    leftMatch: false,
  });
  const lossGame = computePlayerMatchRating({
    kills: 14,
    deaths: 14,
    assists: 4,
    damageDealt: 1500,
    scoreTeam0: 7,
    scoreTeam1: 13,
    won: false,
    leftMatch: false,
  });
  const avg = (winGame.finalRating + lossGame.finalRating) / 2;
  assert.ok(Math.abs(avg - 1.0) <= 0.02, `Expected ~1.00, got ${avg}`);
  assert.equal(winGame.isIncomplete, false);
  assert.equal(winGame.rounds, 20);
  assert.equal(winGame.adr, 75);
});

test('ratingFormula: handles rounds = 0 safely without NaN and flags isIncomplete', () => {
  const res = computePlayerMatchRating({
    kills: 3,
    deaths: 2,
    assists: 1,
    damageDealt: 320,
    scoreTeam0: 0,
    scoreTeam1: 0,
    won: false,
    leftMatch: false,
  });
  assert.equal(res.rounds, 1);
  assert.equal(res.isIncomplete, true);
  assert.ok(Number.isFinite(res.finalRating));
  assert.ok(res.finalRating >= 0.1 && res.finalRating <= 2.5);
});

test('ratingFormula: flags leftMatch = true as incomplete even in full 20-round game', () => {
  const res = computePlayerMatchRating({
    kills: 10,
    deaths: 10,
    assists: 2,
    damageDealt: 1200,
    scoreTeam0: 13,
    scoreTeam1: 7,
    won: true,
    leftMatch: true,
  });
  assert.equal(res.isIncomplete, true);
});

test('ratingFormula: lobby avg MMR degrades to null when < 6 cached samples, bounds multiplier [0.90, 1.12]', () => {
  assert.equal(computeLobbyAvgMmr([1500, 1600, 1700, 1800, 1900]), null);
  const avg = computeLobbyAvgMmr([1500, 1600, 1700, 1800, 1900, 2000]);
  assert.equal(avg, 1750);
  assert.equal(computeLobbyMultiplier(null, 1500), 1.0);
  assert.equal(computeLobbyMultiplier(2500, 1000), 1.12); // clamped upper
  assert.equal(computeLobbyMultiplier(1000, 2500), 0.9); // clamped lower
  assert.equal(getLobbyAdvantageLabel(1900, 1700), 'Underdog');
  assert.equal(getLobbyAdvantageLabel(1500, 1700), 'Favored');
  assert.equal(getLobbyAdvantageLabel(1720, 1700), 'Even');
});

test('ratingFormula: Consistency Score maps stdDev cleanly to 0..100 and tiers', () => {
  const rockSolid = computeConsistencyScore([1.1, 1.12, 1.09, 1.11, 1.1, 1.08]);
  assert.ok(rockSolid && rockSolid.score >= 90 && rockSolid.tier === 'Rock Solid');

  const volatile = computeConsistencyScore([0.35, 1.9, 0.4, 1.85, 0.45, 1.8]);
  assert.ok(volatile && volatile.score < 40 && volatile.tier === 'Volatile');
});

// 2. ETA slope math tests
test('etaMath: positive trend projects exact ETA and optimistic bound', () => {
  const res = projectGoalEta({
    startValue: 1500,
    currentValue: 1600,
    targetValue: 1700,
    todayDate: '2026-12-08',
    points: [
      { date: '2026-12-01', value: 1500 },
      { date: '2026-12-03', value: 1540 },
      { date: '2026-12-05', value: 1580 },
      { date: '2026-12-06', value: 1600 },
    ],
  });
  assert.equal(res.status, 'on_track');
  assert.equal(res.progressPct, 50);
  assert.equal(res.expectedDays, 5); // 20 MMR/day -> 100 remaining = 5d
  assert.equal(res.etaDate, '2026-12-13');
  assert.ok(res.optimisticDays !== null && res.optimisticDays <= res.expectedDays!);
});

test('etaMath: flat and negative trends return off_pace without bogus date', () => {
  const flat = projectGoalEta({
    startValue: 1500,
    currentValue: 1500,
    targetValue: 1800,
    points: [
      { date: '2026-12-01', value: 1500 },
      { date: '2026-12-02', value: 1500 },
      { date: '2026-12-03', value: 1500 },
    ],
  });
  assert.equal(flat.status, 'off_pace');
  assert.equal(flat.etaDate, null);

  const negative = projectGoalEta({
    startValue: 1600,
    currentValue: 1520,
    targetValue: 1800,
    points: [
      { date: '2026-12-01', value: 1600 },
      { date: '2026-12-03', value: 1560 },
      { date: '2026-12-05', value: 1520 },
    ],
  });
  assert.equal(negative.status, 'off_pace');
  assert.equal(negative.etaDate, null);
});

test('etaMath: fewer than 3 snapshots returns insufficient_data', () => {
  const res = projectGoalEta({
    startValue: 1500,
    currentValue: 1550,
    targetValue: 1700,
    points: [
      { date: '2026-12-01', value: 1500 },
      { date: '2026-12-02', value: 1550 },
    ],
  });
  assert.equal(res.status, 'insufficient_data');
  assert.equal(res.message, 'Need more recent games');
});

// 3. Viewer Queue fair rotation & room-code guard tests
test('queueFairness: prioritizes lowest gamesPlayedToday, respects cooldown, FIFO tie-breaker', () => {
  const picked = selectNextQueuePlayers(
    [
      {
        id: 1,
        userUid: 'u1',
        copsUserId: 101,
        ign: 'Alpha',
        status: 'waiting',
        priorityScore: 0,
        gamesPlayedToday: 2,
        cooldownUntilRound: 0,
        joinedAt: 1000,
      },
      {
        id: 2,
        userUid: 'u2',
        copsUserId: 102,
        ign: 'Bravo',
        status: 'waiting',
        priorityScore: 0,
        gamesPlayedToday: 0,
        cooldownUntilRound: 0,
        joinedAt: 3000,
      },
      {
        id: 3,
        userUid: 'u3',
        copsUserId: 103,
        ign: 'Charlie',
        status: 'waiting',
        priorityScore: 0,
        gamesPlayedToday: 0,
        cooldownUntilRound: 0,
        joinedAt: 2000,
      },
      {
        id: 4,
        userUid: 'u4',
        copsUserId: 104,
        ign: 'OnCooldown',
        status: 'waiting',
        priorityScore: 5,
        gamesPlayedToday: 0,
        cooldownUntilRound: 4, // currentRound = 2 -> blocked
        joinedAt: 500,
      },
    ],
    { slots: 2, currentRound: 2 }
  );

  assert.deepEqual(
    picked.map((p) => p.ign),
    ['Charlie', 'Bravo']
  );
});

test('queueFairness: room-code anti-snipe guard blocks waiting/anonymous and allows selected/playing/owner', () => {
  assert.equal(
    canAccessRoomCode({ requesterUid: null, streamerOwnerUid: 'owner1', entryStatus: null }),
    false
  );
  assert.equal(
    canAccessRoomCode({ requesterUid: 'viewer1', streamerOwnerUid: 'owner1', entryStatus: 'waiting' }),
    false
  );
  assert.equal(
    canAccessRoomCode({ requesterUid: 'viewer1', streamerOwnerUid: 'owner1', entryStatus: 'played' }),
    false
  );
  assert.equal(
    canAccessRoomCode({ requesterUid: 'viewer1', streamerOwnerUid: 'owner1', entryStatus: 'selected' }),
    true
  );
  assert.equal(
    canAccessRoomCode({ requesterUid: 'viewer1', streamerOwnerUid: 'owner1', entryStatus: 'playing' }),
    true
  );
  assert.equal(
    canAccessRoomCode({ requesterUid: 'owner1', streamerOwnerUid: 'owner1', entryStatus: null }),
    true
  );
});

// 4. Match-to-VOD & ClipSync JSON tests
test('vodClipSync: computes 10s pre-roll/post-roll offsets, deep links, and ClipSync schema', () => {
  const session = {
    id: 7,
    platform: 'youtube',
    streamTitle: 'Road to Spec Ops Live',
    vodUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    startedAt: 1_700_000_000,
    endedAt: 1_700_010_000,
  };
  const found = findOverlappingVodSession(1_700_000_610, [session]);
  assert.ok(found && found.id === 7);

  const link = buildMatchVodLink(session, 1_700_000_610, 1_700_001_510);
  assert.equal(link.startOffsetSec, 600); // 610 - 10s pre-roll
  assert.equal(link.endOffsetSec, 1520); // 1510 + 10s post-roll
  assert.equal(link.deepLinkUrl, 'https://youtu.be/dQw4w9WgXcQ?t=600');
  assert.equal(formatHms(600), '00:10:00');

  assert.equal(
    buildVodDeepLink('https://www.twitch.tv/videos/123456789', 'twitch', 3665),
    'https://www.twitch.tv/videos/123456789?t=1h1m5s'
  );

  const exported = buildClipSyncExport({
    streamTitle: session.streamTitle,
    sourceUrl: session.vodUrl,
    sessionStartedAt: session.startedAt,
    matches: [
      {
        matchId: 'm1',
        mapName: 'Raid',
        kills: 24,
        deaths: 9,
        assists: 4,
        won: true,
        myScore: 13,
        oppScore: 8,
        adr: 112.4,
        finalRating: 1.42,
        lobbyAvgMmr: 1850,
        startedAt: 1_700_000_610,
        endedAt: 1_700_001_510,
      },
      {
        matchId: 'm2',
        mapName: 'Port',
        kills: 12,
        deaths: 14,
        assists: 3,
        won: false,
        myScore: 7,
        oppScore: 13,
        adr: 68,
        finalRating: 0.91,
        lobbyAvgMmr: null,
        startedAt: 1_700_002_010,
        endedAt: 1_700_003_000,
      },
    ],
  });

  assert.equal(exported.stream_title, 'Road to Spec Ops Live');
  assert.equal(exported.clips.length, 2);
  assert.equal(exported.clips[0].priority, 'highlight');
  assert.equal(exported.clips[0].title, 'Raid — 24/9 (1.42 Rating) W 13-8');
  assert.ok(exported.clips[0].hook_note.length < 120);
  assert.equal(exported.clips[1].priority, 'maybe');
});

console.log(`\nAll ${passed} Phase 1 unit tests passed.`);
