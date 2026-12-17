/**
 * Viewer Queue Fair-Rotation Selection & Anti-Snipe Room Code Authorization Guard.
 */

export type QueueEntryStatus = 'waiting' | 'selected' | 'playing' | 'played' | 'skipped' | 'left';

export interface FairQueueCandidate {
  id: number;
  userUid: string | null;
  copsUserId: number | null;
  ign: string;
  status: QueueEntryStatus;
  priorityScore: number;
  gamesPlayedToday: number;
  cooldownUntilRound: number;
  joinedAt: Date | string | number;
}

function toMs(val: Date | string | number): number {
  if (val instanceof Date) return val.getTime();
  if (typeof val === 'number') return val;
  return Date.parse(val) || 0;
}

/**
 * Selects up to `slots` waiting players who are off cooldown, prioritizing:
 *  1) Lowest gamesPlayedToday (fair rotation so everyone gets a turn)
 *  2) Highest priorityScore
 *  3) Earliest joinedAt (FIFO)
 */
export function selectNextQueuePlayers<T extends FairQueueCandidate>(
  entries: T[],
  options: { slots: number; currentRound: number }
): T[] {
  const slots = Math.max(0, Math.floor(options.slots));
  if (slots === 0) return [];

  const eligible = entries.filter(
    (e) => e.status === 'waiting' && e.cooldownUntilRound <= options.currentRound
  );

  eligible.sort(
    (a, b) =>
      a.gamesPlayedToday - b.gamesPlayedToday ||
      b.priorityScore - a.priorityScore ||
      toMs(a.joinedAt) - toMs(b.joinedAt) ||
      a.id - b.id
  );

  return eligible.slice(0, slots);
}

/**
 * Strict Anti-Snipe Room Code Guard:
 * Only the streamer who owns the queue OR a viewer whose active status is
 * 'selected' or 'playing' may view the private custom-room code.
 */
export function canAccessRoomCode(params: {
  requesterUid: string | null | undefined;
  streamerOwnerUid: string;
  entryStatus: QueueEntryStatus | null | undefined;
}): boolean {
  if (!params.requesterUid) return false;
  if (params.requesterUid === params.streamerOwnerUid) return true;
  return params.entryStatus === 'selected' || params.entryStatus === 'playing';
}
