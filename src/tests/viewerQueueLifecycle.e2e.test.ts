import test from 'node:test';
import assert from 'node:assert/strict';
import { selectNextQueuePlayers, type FairQueueCandidate } from '../lib/queueFairness.ts';
import { normalizeChatUserKey } from '../db/viewerQueue.ts';

type QueueStatus = 'open' | 'paused' | 'closed';
type EntryStatus = 'waiting' | 'selected' | 'playing' | 'skipped' | 'played' | 'left';

interface QueueEntry extends FairQueueCandidate {
  chatUserKey: string;
  chatPlatform: 'youtube' | 'twitch' | 'kick';
  chatUsername: string;
  readyExpiresAt: number | null;
}

class InMemoryViewerQueueSession {
  status: QueueStatus = 'closed';
  maxSlotsPerLobby = 4;
  readyTimeoutSeconds = 120;
  cooldownGames = 1;
  allowGuestChatJoin = true;
  roundCounter = 0;
  private nextId = 1;
  private clock = Date.parse('2026-12-17T18:00:00Z');
  entries: QueueEntry[] = [];

  private tick(ms = 1000): number {
    this.clock += ms;
    return this.clock;
  }

  openQueue(opts: {
    maxSlotsPerLobby: number;
    readyTimeoutSeconds: number;
    cooldownGames: number;
    allowGuestChatJoin: boolean;
  }) {
    this.status = 'open';
    this.maxSlotsPerLobby = opts.maxSlotsPerLobby;
    this.readyTimeoutSeconds = opts.readyTimeoutSeconds;
    this.cooldownGames = opts.cooldownGames;
    this.allowGuestChatJoin = opts.allowGuestChatJoin;
  }

  closeQueue() {
    this.status = 'closed';
  }

  handleChatCommand(platform: 'youtube' | 'twitch' | 'kick', chatUser: string, message: string): { ok: boolean; reply: string } {
    const trimmed = message.trim();
    const chatUserKey = normalizeChatUserKey(platform, chatUser);

    if (trimmed.toLowerCase().startsWith('!join')) {
      if (this.status !== 'open') {
        return { ok: false, reply: 'Queue is currently closed.' };
      }
      const ign = trimmed.slice('!join'.length).trim();
      if (!ign) {
        return { ok: false, reply: 'Usage: !join <IGN>' };
      }

      // Typo fix: if already waiting/selected/playing, update IGN in-place without resetting joinedAt
      const existingActive = this.entries.find(
        (e) => e.chatUserKey === chatUserKey && (e.status === 'waiting' || e.status === 'selected' || e.status === 'playing')
      );
      if (existingActive) {
        existingActive.ign = ign;
        return { ok: true, reply: `Updated IGN to ${ign} at #${this.getPosition(chatUserKey)}.` };
      }

      // Re-join after playing/skipping: preserve gamesPlayedToday & cooldownUntilRound, re-enter waiting
      const previous = this.entries.find((e) => e.chatUserKey === chatUserKey);
      const joinedAt = this.tick();
      if (previous) {
        previous.ign = ign;
        previous.status = 'waiting';
        previous.joinedAt = joinedAt;
        previous.readyExpiresAt = null;
        return { ok: true, reply: `${ign} re-joined at #${this.getPosition(chatUserKey)}.` };
      }

      this.entries.push({
        id: this.nextId++,
        userUid: null,
        copsUserId: null,
        ign,
        status: 'waiting',
        priorityScore: 0,
        gamesPlayedToday: 0,
        cooldownUntilRound: 0,
        joinedAt,
        chatUserKey,
        chatPlatform: platform,
        chatUsername: chatUser,
        readyExpiresAt: null,
      });
      return { ok: true, reply: `${ign} joined at #${this.getPosition(chatUserKey)}.` };
    }

    if (trimmed.toLowerCase() === '!pos') {
      const pos = this.getPosition(chatUserKey);
      if (pos === null) {
        return { ok: false, reply: 'You are not in the queue.' };
      }
      return { ok: true, reply: `You are #${pos} in queue.` };
    }

    return { ok: false, reply: 'Unknown command.' };
  }

  getWaitingOrdered(): QueueEntry[] {
    const waiting = this.entries.filter((e) => e.status === 'waiting');
    return selectNextQueuePlayers(waiting, {
      slots: waiting.length,
      currentRound: this.roundCounter,
    }) as QueueEntry[];
  }

  getPosition(chatUserKey: string): number | null {
    const ordered = this.getWaitingOrdered();
    const idx = ordered.findIndex((e) => e.chatUserKey === chatUserKey);
    return idx >= 0 ? idx + 1 : null;
  }

  pullNext(count = this.maxSlotsPerLobby): QueueEntry[] {
    const waiting = this.entries.filter((e) => e.status === 'waiting');
    const picked = selectNextQueuePlayers(waiting, {
      slots: count,
      currentRound: this.roundCounter,
    }) as QueueEntry[];
    const expiresAt = this.clock + this.readyTimeoutSeconds * 1000;
    for (const p of picked) {
      p.status = 'selected';
      p.readyExpiresAt = expiresAt;
    }
    return picked;
  }

  markPlaying(ign: string) {
    const entry = this.entries.find((e) => e.ign === ign && e.status === 'selected');
    assert.ok(entry, `Expected ${ign} to be selected`);
    entry.status = 'playing';
    entry.readyExpiresAt = null;
  }

  skipAndReplace(ign: string): QueueEntry | null {
    const entry = this.entries.find((e) => e.ign === ign && (e.status === 'selected' || e.status === 'playing'));
    assert.ok(entry, `Expected ${ign} to be in active lobby`);
    entry.status = 'skipped';
    entry.readyExpiresAt = null;
    this.tick();
    const [replacement] = this.pullNext(1);
    return replacement ?? null;
  }

  rotateQueueMatch() {
    this.roundCounter += 1;
    for (const e of this.entries) {
      if (e.status === 'selected' || e.status === 'playing') {
        e.status = 'played';
        e.gamesPlayedToday += 1;
        e.cooldownUntilRound = this.roundCounter + this.cooldownGames;
        e.readyExpiresAt = null;
      }
    }
    this.tick();
    return this.pullNext(this.maxSlotsPerLobby);
  }

  getOverlayPayload() {
    const selected = this.entries
      .filter((e) => e.status === 'selected')
      .map((e) => ({ ign: e.ign, readyExpiresAt: e.readyExpiresAt }));
    const upNext = this.getWaitingOrdered().map((e) => ({ ign: e.ign }));
    return { selected, upNext };
  }
}

test('E2E Sanity: Full Critical Ops Stream Viewer Queue Lifecycle', () => {
  const session = new InMemoryViewerQueueSession();

  // 1. Open Queue
  session.openQueue({
    maxSlotsPerLobby: 4,
    readyTimeoutSeconds: 120,
    cooldownGames: 1,
    allowGuestChatJoin: true,
  });
  assert.equal(session.status, 'open');

  // 2. Multi-Platform Joins (6 viewers across YouTube, Twitch, Kick)
  const joins: Array<['youtube' | 'twitch' | 'kick', string, string]> = [
    ['youtube', '@yt_p1', '!join Player1'],
    ['twitch', 'tw_p2', '!join Player2'],
    ['kick', 'kick_p3', '!join Player3'],
    ['youtube', '@yt_p4', '!join Player4'],
    ['twitch', 'tw_p5', '!join Player5'],
    ['kick', 'kick_p6', '!join Player6'],
  ];
  for (const [platform, user, cmd] of joins) {
    const res = session.handleChatCommand(platform, user, cmd);
    assert.equal(res.ok, true);
  }

  const waitingAfterJoins = session.getWaitingOrdered();
  assert.equal(waitingAfterJoins.length, 6);
  assert.deepEqual(
    waitingAfterJoins.map((e) => e.ign),
    ['Player1', 'Player2', 'Player3', 'Player4', 'Player5', 'Player6']
  );

  // 3. Typo Fix & !pos
  const typoFix = session.handleChatCommand('twitch', 'tw_p2', '!join Player2Fixed');
  assert.equal(typoFix.ok, true);
  const posRes = session.handleChatCommand('twitch', 'tw_p2', '!pos');
  assert.equal(posRes.ok, true);
  assert.match(posRes.reply, /#2/);
  assert.deepEqual(
    session.getWaitingOrdered().map((e) => e.ign),
    ['Player1', 'Player2Fixed', 'Player3', 'Player4', 'Player5', 'Player6']
  );

  // 4. Pull Next 4
  const pulled = session.pullNext(4);
  assert.equal(pulled.length, 4);
  for (const p of pulled) {
    assert.equal(p.status, 'selected');
    assert.ok(typeof p.readyExpiresAt === 'number' && p.readyExpiresAt > 0);
  }
  assert.deepEqual(
    session.getWaitingOrdered().map((e) => e.ign),
    ['Player5', 'Player6']
  );
  const overlay = session.getOverlayPayload();
  assert.equal(overlay.selected.length, 4);
  assert.ok(overlay.selected.every((s) => typeof s.readyExpiresAt === 'number'));
  assert.deepEqual(
    overlay.upNext.map((u) => u.ign),
    ['Player5', 'Player6']
  );

  // 5. In Lobby + AFK Skip
  session.markPlaying('Player1');
  session.markPlaying('Player2Fixed');
  session.markPlaying('Player3');
  for (const ign of ['Player1', 'Player2Fixed', 'Player3']) {
    const entry = session.entries.find((e) => e.ign === ign)!;
    assert.equal(entry.status, 'playing');
    assert.equal(entry.readyExpiresAt, null);
  }

  const replacement = session.skipAndReplace('Player4');
  assert.equal(session.entries.find((e) => e.ign === 'Player4')!.status, 'skipped');
  assert.ok(replacement);
  assert.equal(replacement.ign, 'Player5');
  assert.equal(replacement.status, 'selected');
  assert.ok(typeof replacement.readyExpiresAt === 'number' && replacement.readyExpiresAt > 0);
  assert.deepEqual(
    session.getWaitingOrdered().map((e) => e.ign),
    ['Player6']
  );

  // 6. Match Done & Rotation
  const newLobby = session.rotateQueueMatch();
  for (const ign of ['Player1', 'Player2Fixed', 'Player3', 'Player5']) {
    const entry = session.entries.find((e) => e.ign === ign)!;
    assert.equal(entry.status, 'played');
    assert.equal(entry.gamesPlayedToday, 1);
    assert.ok(entry.cooldownUntilRound > session.roundCounter);
  }
  assert.deepEqual(
    newLobby.map((e) => e.ign),
    ['Player6']
  );

  // 7. Re-Join Fairness
  const rejoinP1 = session.handleChatCommand('youtube', '@yt_p1', '!join Player1');
  assert.equal(rejoinP1.ok, true);
  const joinP7 = session.handleChatCommand('kick', 'kick_p7', '!join Player7');
  assert.equal(joinP7.ok, true);

  const rankedWaiting = session.getWaitingOrdered();
  assert.deepEqual(
    rankedWaiting.map((e) => e.ign),
    ['Player7']
  );
  // Once cooldown expires (next round), Player7 (0 games) is still ranked ahead of Player1 (1 game)
  session.roundCounter += 1;
  const rankedAfterCooldown = session.getWaitingOrdered();
  assert.deepEqual(
    rankedAfterCooldown.map((e) => e.ign),
    ['Player7', 'Player1']
  );

  // 8. Close Queue
  session.closeQueue();
  const rejected = session.handleChatCommand('twitch', 'tw_p8', '!join Player8');
  assert.equal(rejected.ok, false);
  assert.match(rejected.reply, /closed/i);
});
