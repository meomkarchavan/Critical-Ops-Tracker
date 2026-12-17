import test from 'node:test';
import assert from 'node:assert/strict';
import { selectNextQueuePlayers, type FairQueueCandidate } from '../lib/queueFairness.ts';
import { normalizeChatUserKey } from '../db/viewerQueue.ts';

test('normalizeChatUserKey normalizes platform and @handle', () => {
  assert.equal(normalizeChatUserKey('youtube', '@SomeViewer'), 'youtube:someviewer');
  assert.equal(normalizeChatUserKey('twitch', '  ProPlayer99 '), 'twitch:proplayer99');
  assert.equal(normalizeChatUserKey('kick', 'KickUser'), 'kick:kickuser');
});

test('selectNextQueuePlayers handles guest entries (null userUid/copsUserId) and rotation fairness', () => {
  const baseTime = Date.parse('2026-01-01T12:00:00Z');
  const candidates: FairQueueCandidate[] = [
    {
      id: 1,
      userUid: null,
      copsUserId: null,
      ign: 'GuestOne',
      status: 'waiting',
      priorityScore: 0,
      gamesPlayedToday: 0,
      cooldownUntilRound: 0,
      joinedAt: baseTime,
    },
    {
      id: 2,
      userUid: 'uid_2',
      copsUserId: 202,
      ign: 'VerifiedTwo',
      status: 'waiting',
      priorityScore: 0,
      gamesPlayedToday: 1,
      cooldownUntilRound: 0,
      joinedAt: baseTime + 1000,
    },
    {
      id: 3,
      userUid: null,
      copsUserId: null,
      ign: 'GuestThree',
      status: 'waiting',
      priorityScore: 10,
      gamesPlayedToday: 0,
      cooldownUntilRound: 0,
      joinedAt: baseTime + 2000,
    },
    {
      id: 4,
      userUid: null,
      copsUserId: null,
      ign: 'GuestFour',
      status: 'waiting',
      priorityScore: 0,
      gamesPlayedToday: 0,
      cooldownUntilRound: 0,
      joinedAt: baseTime + 3000,
    },
    {
      id: 5,
      userUid: null,
      copsUserId: null,
      ign: 'GuestFive',
      status: 'waiting',
      priorityScore: 0,
      gamesPlayedToday: 0,
      cooldownUntilRound: 0,
      joinedAt: baseTime + 4000,
    },
  ];

  // Pull next 4: GuestThree (0 games, priority 10) first, then GuestOne, GuestFour, GuestFive (0 games, FIFO), before VerifiedTwo (1 game)
  const picked = selectNextQueuePlayers(candidates, { slots: 4, currentRound: 1 });
  assert.deepEqual(
    picked.map((p) => p.ign),
    ['GuestThree', 'GuestOne', 'GuestFour', 'GuestFive']
  );

  // Skip & replace: if GuestOne is marked skipped, pulling 1 replacement picks VerifiedTwo
  candidates[0].status = 'skipped';
  const replacement = selectNextQueuePlayers(
    candidates.filter((c) => !['GuestThree', 'GuestFour', 'GuestFive'].includes(c.ign)),
    { slots: 1, currentRound: 1 }
  );
  assert.deepEqual(
    replacement.map((p) => p.ign),
    ['VerifiedTwo']
  );
});
