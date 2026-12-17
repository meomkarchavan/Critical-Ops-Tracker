import crypto from 'crypto';
import { and, asc, desc, eq, gte, ilike, inArray, or, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  duelBets,
  hypeConfigs,
  liveDuels,
  marathonParticipants,
  matches,
  matchPlayers,
  playerMatchRatings,
  registeredPlayers,
  rouletteConfigs,
  rouletteSpins,
  streamerProfiles,
  streamGauntlets,
  users,
  weaponMarathons,
  weaponSnapshots,
} from './schema.ts';
import { emitAlertEvent } from './alerts.ts';
import { copsQueue } from '../worker/copsQueue.ts';
import {
  computeDuelBetPayouts,
  computeWeaponMarathonProgress,
  DEFAULT_ROULETTE_OPTIONS,
  evaluateGauntletMatches,
  evaluateRouletteOutcome,
  RollingHypeTracker,
  type GauntletType,
  type RawWeaponStat,
  type RouletteOption,
  type WeaponMarathonProgressItem,
  type WeaponMarathonTarget,
} from '../lib/liveEventsHelpers.ts';

function httpError(statusCode: number, message: string): Error & { statusCode: number } {
  const err = new Error(message) as Error & { statusCode: number };
  err.statusCode = statusCode;
  return err;
}

function safeTokenEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function generateEventSlug(prefix: string): string {
  return `${prefix}-${crypto.randomBytes(4).toString('hex')}`;
}

export const hypeTracker = new RollingHypeTracker({
  windowMs: 60_000,
  userCooldownMs: 15_000,
  burstDisplayMs: 15_000,
});

async function getStreamerByOwnerUid(ownerUid: string) {
  const rows = await db
    .select()
    .from(streamerProfiles)
    .where(eq(streamerProfiles.userUid, ownerUid))
    .limit(1);
  return rows[0] ?? null;
}

async function getPrimaryPlayerForOwner(ownerUid: string) {
  const streamer = await getStreamerByOwnerUid(ownerUid);
  if (streamer) {
    const reg = await db
      .select()
      .from(registeredPlayers)
      .where(eq(registeredPlayers.copsUserId, streamer.copsUserId))
      .limit(1);
    return {
      streamer,
      copsUserId: streamer.copsUserId,
      ign: reg[0]?.username ?? streamer.displayName,
      currentMmr: reg[0]?.currentMmr ?? 0,
    };
  }
  const regs = await db
    .select()
    .from(registeredPlayers)
    .where(eq(registeredPlayers.ownerUid, ownerUid))
    .orderBy(desc(registeredPlayers.isVerified), desc(registeredPlayers.id))
    .limit(1);
  if (!regs[0]) {
    throw httpError(400, 'Verify your Critical Ops IGN in your Account page first.');
  }
  return {
    streamer: null,
    copsUserId: regs[0].copsUserId,
    ign: regs[0].username,
    currentMmr: regs[0].currentMmr,
  };
}

/** Resolve any player by numeric ID or username from DB first, then C-Ops queue fallback. */
async function resolvePlayerTarget(query: string): Promise<{
  copsUserId: number;
  ign: string;
  userUid: string | null;
  currentMmr: number;
}> {
  const trimmed = query.trim();
  if (!trimmed) {
    throw httpError(400, 'Enter an opponent IGN or numeric Critical Ops User ID.');
  }

  if (/^\d+$/.test(trimmed)) {
    const numId = Number(trimmed);
    const existing = await db
      .select()
      .from(registeredPlayers)
      .where(eq(registeredPlayers.copsUserId, numId))
      .limit(1);
    if (existing[0]) {
      return {
        copsUserId: existing[0].copsUserId,
        ign: existing[0].username,
        userUid: existing[0].ownerUid ?? null,
        currentMmr: existing[0].currentMmr,
      };
    }
    const res = await copsQueue.enqueue({
      endpointPath: '/profile',
      query: new URLSearchParams({ ids: String(numId) }),
      priority: 'high',
      copsUserId: numId,
    });
    if (res.ok && res.data) {
      const arr = Array.isArray(res.data) ? res.data : [res.data];
      const prof = arr[0] as {
        basic_info?: { user_id: number; name: string };
        stats?: { ranked?: { mmr?: number } };
      };
      if (prof?.basic_info?.user_id) {
        return {
          copsUserId: prof.basic_info.user_id,
          ign: prof.basic_info.name,
          userUid: null,
          currentMmr: prof.stats?.ranked?.mmr ?? 0,
        };
      }
    }
    throw httpError(404, `Player ID ${trimmed} not found.`);
  }

  const byName = await db
    .select()
    .from(registeredPlayers)
    .where(ilike(registeredPlayers.username, trimmed))
    .limit(1);
  if (byName[0]) {
    return {
      copsUserId: byName[0].copsUserId,
      ign: byName[0].username,
      userUid: byName[0].ownerUid ?? null,
      currentMmr: byName[0].currentMmr,
    };
  }

  const res = await copsQueue.enqueue({
    endpointPath: '/profile',
    query: new URLSearchParams({ usernames: trimmed }),
    priority: 'high',
  });
  if (res.ok && res.data) {
    const arr = Array.isArray(res.data) ? res.data : [res.data];
    const prof = arr[0] as {
      basic_info?: { user_id: number; name: string };
      stats?: { ranked?: { mmr?: number } };
    };
    if (prof?.basic_info?.user_id) {
      return {
        copsUserId: prof.basic_info.user_id,
        ign: prof.basic_info.name,
        userUid: null,
        currentMmr: prof.stats?.ranked?.mmr ?? 0,
      };
    }
  }
  throw httpError(404, `Player "${trimmed}" not found.`);
}

/**
 * Snapshot weapon stats through centralized copsQueue.ts (with safe DB weapon_snapshots fallback).
 */
export async function fetchWeaponSnapshotViaQueue(
  copsUserId: number,
  gameType: 1 | 2 = 1
): Promise<RawWeaponStat[]> {
  try {
    const res = await copsQueue.enqueue({
      endpointPath: '/stats/weapons',
      query: new URLSearchParams({ user_id: String(copsUserId), game_type: String(gameType) }),
      priority: 'high',
      copsUserId,
      cacheTtlMs: 10_000,
    });
    if (res.ok && res.data) {
      const raw = res.data as RawWeaponStat[] | { weapons?: RawWeaponStat[] };
      const list = Array.isArray(raw) ? raw : raw?.weapons ?? [];
      if (list.length > 0) return list;
    }
  } catch {
    // Fallback to DB snapshot
  }

  const snapRows = await db
    .select({ weaponsJson: weaponSnapshots.weaponsJson })
    .from(weaponSnapshots)
    .where(and(eq(weaponSnapshots.copsUserId, copsUserId), eq(weaponSnapshots.gameType, gameType)))
    .orderBy(desc(weaponSnapshots.id))
    .limit(1);

  if (snapRows[0]?.weaponsJson) {
    try {
      return JSON.parse(snapRows[0].weaponsJson) as RawWeaponStat[];
    } catch {
      return [];
    }
  }
  return [];
}

function safeParseJson<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

// ============================================================================
// DELIVERABLE 6: Hype Meter Helpers & Config (used across all event actions)
// ============================================================================
export async function getHypeConfig(streamerId: number) {
  const rows = await db
    .select()
    .from(hypeConfigs)
    .where(eq(hypeConfigs.streamerId, streamerId))
    .limit(1);
  return (
    rows[0] ?? {
      streamerId,
      threshold: 100,
      unlockChallengeText: 'Chat Unlocked: Deagle Only Next Round!',
      lastTriggeredAt: null,
      updatedAt: new Date(),
    }
  );
}

export async function updateHypeConfig(
  ownerUid: string,
  payload: { threshold?: number; unlockChallengeText?: string }
) {
  const streamer = await getStreamerByOwnerUid(ownerUid);
  if (!streamer) throw httpError(404, 'Create a Streamer Profile first.');

  const existing = await getHypeConfig(streamer.id);
  const nextThreshold =
    typeof payload.threshold === 'number' && Number.isFinite(payload.threshold)
      ? Math.max(20, Math.min(2000, Math.round(payload.threshold)))
      : existing.threshold;
  const nextText =
    typeof payload.unlockChallengeText === 'string' && payload.unlockChallengeText.trim()
      ? payload.unlockChallengeText.trim().slice(0, 140)
      : existing.unlockChallengeText;

  await db
    .insert(hypeConfigs)
    .values({
      streamerId: streamer.id,
      threshold: nextThreshold,
      unlockChallengeText: nextText,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: hypeConfigs.streamerId,
      set: {
        threshold: nextThreshold,
        unlockChallengeText: nextText,
        updatedAt: new Date(),
      },
    });

  return getHypeConfig(streamer.id);
}

export async function recordHypeBoost(params: {
  streamerId: number;
  userKey: string;
  displayName: string;
  points: number;
  source: string;
  enforceUserCooldown?: boolean;
}) {
  const cfg = await getHypeConfig(params.streamerId);
  const res = hypeTracker.recordHype({
    streamerId: params.streamerId,
    userKey: params.userKey,
    displayName: params.displayName,
    points: params.points,
    source: params.source,
    threshold: cfg.threshold,
    enforceUserCooldown: params.enforceUserCooldown,
  });

  if (res.justTriggered) {
    await db
      .insert(hypeConfigs)
      .values({
        streamerId: params.streamerId,
        threshold: cfg.threshold,
        unlockChallengeText: cfg.unlockChallengeText,
        lastTriggeredAt: new Date(),
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: hypeConfigs.streamerId,
        set: { lastTriggeredAt: new Date(), updatedAt: new Date() },
      })
      .catch(() => undefined);
  }

  return {
    ...res,
    threshold: cfg.threshold,
    unlockChallengeText: cfg.unlockChallengeText,
  };
}

const manualHypeState = new Map<number, { percent: number; updatedAt: number }>();

export function adjustHypePercent(
  streamerId: number,
  opts: { delta?: number; setPercent?: number }
): { percent: number; updatedAt: number } {
  const prev = manualHypeState.get(streamerId) ?? { percent: 0, updatedAt: Date.now() };
  let next = prev.percent;
  if (typeof opts.setPercent === 'number' && Number.isFinite(opts.setPercent)) {
    next = opts.setPercent;
  } else if (typeof opts.delta === 'number' && Number.isFinite(opts.delta)) {
    next = prev.percent + opts.delta;
  }
  const clamped = Math.min(100, Math.max(0, Math.round(next)));
  const state = { percent: clamped, updatedAt: Date.now() };
  manualHypeState.set(streamerId, state);
  return state;
}

export async function bumpHypeAutoMomentum(streamerId: number, delta: number) {
  try {
    const rows = await db
      .select({ hypeOverlayConfig: streamerProfiles.hypeOverlayConfig })
      .from(streamerProfiles)
      .where(eq(streamerProfiles.id, streamerId))
      .limit(1);
    let autoMomentum = true;
    if (rows[0]?.hypeOverlayConfig) {
      try {
        const parsed = JSON.parse(rows[0].hypeOverlayConfig) as Record<string, unknown>;
        if (parsed.autoMomentum === false) autoMomentum = false;
      } catch {
        // ignore
      }
    }
    if (autoMomentum) {
      adjustHypePercent(streamerId, { delta });
    }
  } catch {
    // non-blocking best-effort
  }
}

export async function getHypeOverlayState(streamerId: number, providedToken: string) {
  const rows = await db
    .select()
    .from(streamerProfiles)
    .where(eq(streamerProfiles.id, streamerId))
    .limit(1);
  const streamer = rows[0];
  if (!streamer) throw httpError(404, 'Streamer not found.');
  if (!providedToken || !safeTokenEqual(providedToken, streamer.overlayToken)) {
    throw httpError(403, 'Invalid or missing overlay token.');
  }

  let savedHypeConfig: Record<string, unknown> | null = null;
  if (streamer.hypeOverlayConfig) {
    try {
      const parsed = JSON.parse(streamer.hypeOverlayConfig);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        savedHypeConfig = parsed as Record<string, unknown>;
      }
    } catch {
      savedHypeConfig = null;
    }
  }

  const cfg = await getHypeConfig(streamer.id);
  const snap = hypeTracker.getSnapshot(streamer.id, cfg.threshold, cfg.unlockChallengeText);
  const manual = manualHypeState.get(streamer.id);
  const effectivePercent = manual ? Math.max(snap.percent, manual.percent) : snap.percent;

  return {
    streamerName: streamer.displayName,
    config: savedHypeConfig,
    updatedAt: manual?.updatedAt ?? Date.now(),
    ...snap,
    percent: effectivePercent,
  };
}

// ============================================================================
// DELIVERABLE 1: Weapon Marathon (Solo + 2-Player Race)
// ============================================================================
export async function listMyMarathons(ownerUid: string) {
  const rows = await db
    .select()
    .from(weaponMarathons)
    .where(eq(weaponMarathons.creatorUid, ownerUid))
    .orderBy(desc(weaponMarathons.createdAt))
    .limit(15);

  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);
  const parts = await db
    .select()
    .from(marathonParticipants)
    .where(inArray(marathonParticipants.marathonId, ids));

  return rows.map((m) => {
    const targets = safeParseJson<WeaponMarathonTarget[]>(m.targetsJson, []);
    const pList = parts
      .filter((p) => p.marathonId === m.id)
      .map((p) => ({
        id: p.id,
        copsUserId: p.copsUserId,
        ign: p.ign,
        completedCount: p.completedCount,
        finishedAt: p.finishedAt,
        progress: safeParseJson<WeaponMarathonProgressItem[]>(p.currentProgressJson, []),
      }));
    return {
      ...m,
      targets,
      participants: pList,
    };
  });
}

export async function createWeaponMarathon(
  ownerUid: string,
  payload: {
    title: string;
    mode: 'solo' | 'race';
    gameType?: number;
    targets: WeaponMarathonTarget[];
    opponentQuery?: string;
  }
) {
  const title = payload.title.trim().slice(0, 90);
  if (!title) throw httpError(400, 'Enter a Weapon Marathon title.');

  const mode: 'solo' | 'race' = payload.mode === 'race' ? 'race' : 'solo';
  const gameType: 1 | 2 = payload.gameType === 2 ? 2 : 1;

  const cleanTargets = (payload.targets ?? [])
    .filter((t) => t && typeof t.weapon === 'string' && t.weapon.trim())
    .slice(0, 8)
    .map((t) => ({
      weapon: t.weapon.trim().slice(0, 32),
      metric: (t.metric === 'headshots' ? 'headshots' : 'kills') as 'kills' | 'headshots',
      target: Math.max(1, Math.min(500, Math.round(Number(t.target) || 10))),
    }));

  if (cleanTargets.length === 0) {
    throw httpError(400, 'Add at least 1 weapon target.');
  }

  const creator = await getPrimaryPlayerForOwner(ownerUid);
  let opponent: Awaited<ReturnType<typeof resolvePlayerTarget>> | null = null;
  if (mode === 'race') {
    if (!payload.opponentQuery?.trim()) {
      throw httpError(400, 'Enter an opponent IGN or User ID for 2-Player Race mode.');
    }
    opponent = await resolvePlayerTarget(payload.opponentQuery);
    if (opponent.copsUserId === creator.copsUserId) {
      throw httpError(400, 'Opponent must be a different player than yourself.');
    }
  }

  const slug = generateEventSlug('wm');
  const [created] = await db
    .insert(weaponMarathons)
    .values({
      slug,
      creatorUid: ownerUid,
      title,
      mode,
      gameType,
      targetsJson: JSON.stringify(cleanTargets),
      status: 'setup',
    })
    .returning();

  const initialProgress: WeaponMarathonProgressItem[] = cleanTargets.map((t) => ({
    weapon: t.weapon,
    metric: t.metric,
    target: t.target,
    current: 0,
    baseline: 0,
    pct: 0,
    completed: false,
  }));

  await db.insert(marathonParticipants).values({
    marathonId: created.id,
    userUid: ownerUid,
    copsUserId: creator.copsUserId,
    ign: creator.ign,
    baselineWeaponsJson: '[]',
    currentProgressJson: JSON.stringify(initialProgress),
    completedCount: 0,
  });

  if (opponent) {
    await db.insert(marathonParticipants).values({
      marathonId: created.id,
      userUid: opponent.userUid,
      copsUserId: opponent.copsUserId,
      ign: opponent.ign,
      baselineWeaponsJson: '[]',
      currentProgressJson: JSON.stringify(initialProgress),
      completedCount: 0,
    });
  }

  return getPublicMarathonOverlay(created.slug);
}

export async function startWeaponMarathon(ownerUid: string, marathonId: number) {
  const rows = await db
    .select()
    .from(weaponMarathons)
    .where(and(eq(weaponMarathons.id, marathonId), eq(weaponMarathons.creatorUid, ownerUid)))
    .limit(1);
  const marathon = rows[0];
  if (!marathon) throw httpError(404, 'Weapon Marathon not found.');
  if (marathon.status !== 'setup') {
    throw httpError(400, 'Only marathons in setup status can be started.');
  }

  const targets = safeParseJson<WeaponMarathonTarget[]>(marathon.targetsJson, []);
  const participants = await db
    .select()
    .from(marathonParticipants)
    .where(eq(marathonParticipants.marathonId, marathon.id));

  const gameType: 1 | 2 = marathon.gameType === 2 ? 2 : 1;
  for (const p of participants) {
    const baseline = await fetchWeaponSnapshotViaQueue(p.copsUserId, gameType);
    const initEval = computeWeaponMarathonProgress(targets, baseline, baseline);
    await db
      .update(marathonParticipants)
      .set({
        baselineWeaponsJson: JSON.stringify(baseline),
        currentProgressJson: JSON.stringify(initEval.items),
        completedCount: 0,
        finishedAt: null,
      })
      .where(eq(marathonParticipants.id, p.id));
  }

  await db
    .update(weaponMarathons)
    .set({
      status: 'active',
      startedAt: new Date(),
      completedAt: null,
      winnerCopsUserId: null,
    })
    .where(eq(weaponMarathons.id, marathon.id));

  return getPublicMarathonOverlay(marathon.slug);
}

export async function refreshWeaponMarathonProgress(
  marathonId: number,
  options: {
    freshWeaponsByPlayer?: Map<number, RawWeaponStat[]>;
    fetchLive?: boolean;
  } = {}
) {
  const rows = await db
    .select()
    .from(weaponMarathons)
    .where(eq(weaponMarathons.id, marathonId))
    .limit(1);
  const marathon = rows[0];
  if (!marathon || marathon.status !== 'active') return null;

  const targets = safeParseJson<WeaponMarathonTarget[]>(marathon.targetsJson, []);
  const participants = await db
    .select()
    .from(marathonParticipants)
    .where(eq(marathonParticipants.marathonId, marathon.id));

  const gameType: 1 | 2 = marathon.gameType === 2 ? 2 : 1;
  let winnerCopsUserId = marathon.winnerCopsUserId;
  let anyJustFinished = false;
  let winnerIgn = '';

  for (const p of participants) {
    if (p.finishedAt) continue;
    let currentWeapons = options.freshWeaponsByPlayer?.get(p.copsUserId);
    if (!currentWeapons) {
      if (options.fetchLive) {
        currentWeapons = await fetchWeaponSnapshotViaQueue(p.copsUserId, gameType);
      } else {
        const snap = await db
          .select({ weaponsJson: weaponSnapshots.weaponsJson })
          .from(weaponSnapshots)
          .where(
            and(eq(weaponSnapshots.copsUserId, p.copsUserId), eq(weaponSnapshots.gameType, gameType))
          )
          .orderBy(desc(weaponSnapshots.id))
          .limit(1);
        currentWeapons = safeParseJson<RawWeaponStat[]>(snap[0]?.weaponsJson, []);
      }
    }

    const baseline = safeParseJson<RawWeaponStat[]>(p.baselineWeaponsJson, []);
    const progress = computeWeaponMarathonProgress(targets, baseline, currentWeapons);
    const finishedAt = progress.allCompleted ? new Date() : null;

    await db
      .update(marathonParticipants)
      .set({
        currentProgressJson: JSON.stringify(progress.items),
        completedCount: progress.completedCount,
        finishedAt,
      })
      .where(eq(marathonParticipants.id, p.id));

    if (finishedAt && !winnerCopsUserId) {
      winnerCopsUserId = p.copsUserId;
      winnerIgn = p.ign;
      anyJustFinished = true;
    }
  }

  if (anyJustFinished && winnerCopsUserId) {
    await db
      .update(weaponMarathons)
      .set({
        status: 'completed',
        completedAt: new Date(),
        winnerCopsUserId,
      })
      .where(eq(weaponMarathons.id, marathon.id));

    const streamer = await getStreamerByOwnerUid(marathon.creatorUid);
    await emitAlertEvent({
      dedupeKey: `marathon_complete:${marathon.id}`,
      eventType: 'marathon_complete',
      copsUserId: winnerCopsUserId,
      streamerId: streamer?.id ?? null,
      title: `WEAPON MARATHON COMPLETE · ${winnerIgn}`,
      message: `${winnerIgn} finished "${marathon.title}" (${targets.length}/${targets.length} weapons cleared)!`,
      payload: { marathonId: marathon.id, slug: marathon.slug, winnerIgn, mode: marathon.mode },
    });
  }

  return getPublicMarathonOverlay(marathon.slug);
}

export async function cancelWeaponMarathon(ownerUid: string, marathonId: number) {
  const rows = await db
    .select()
    .from(weaponMarathons)
    .where(and(eq(weaponMarathons.id, marathonId), eq(weaponMarathons.creatorUid, ownerUid)))
    .limit(1);
  if (!rows[0]) throw httpError(404, 'Weapon Marathon not found.');

  await db
    .update(weaponMarathons)
    .set({ status: 'cancelled' })
    .where(eq(weaponMarathons.id, marathonId));
  return { cancelled: true, id: marathonId };
}

export async function getPublicMarathonOverlay(slugOrId: string) {
  const isNum = /^\d+$/.test(slugOrId.trim());
  const rows = await db
    .select()
    .from(weaponMarathons)
    .where(isNum ? eq(weaponMarathons.id, Number(slugOrId)) : eq(weaponMarathons.slug, slugOrId))
    .limit(1);
  const marathon = rows[0];
  if (!marathon) throw httpError(404, 'Weapon Marathon not found.');

  const targets = safeParseJson<WeaponMarathonTarget[]>(marathon.targetsJson, []);
  const parts = await db
    .select()
    .from(marathonParticipants)
    .where(eq(marathonParticipants.marathonId, marathon.id))
    .orderBy(asc(marathonParticipants.id));

  const participants = parts.map((p) => {
    const progress = safeParseJson<WeaponMarathonProgressItem[]>(p.currentProgressJson, []);
    const overallPct =
      progress.length > 0
        ? Math.round(progress.reduce((s, item) => s + item.pct, 0) / progress.length)
        : 0;
    return {
      id: p.id,
      copsUserId: p.copsUserId,
      ign: p.ign,
      completedCount: p.completedCount,
      totalTargets: targets.length,
      overallPct,
      finishedAt: p.finishedAt,
      progress,
    };
  });

  return {
    id: marathon.id,
    slug: marathon.slug,
    title: marathon.title,
    mode: marathon.mode as 'solo' | 'race',
    gameType: marathon.gameType,
    status: marathon.status as 'setup' | 'active' | 'completed' | 'cancelled',
    startedAt: marathon.startedAt,
    completedAt: marathon.completedAt,
    winnerCopsUserId: marathon.winnerCopsUserId,
    targets,
    participants,
  };
}

// ============================================================================
// DELIVERABLE 2: Live Duel + Atomic Viewer Betting
// ============================================================================
export async function listLiveDuels(viewerUid?: string | null) {
  const rows = await db
    .select()
    .from(liveDuels)
    .orderBy(desc(liveDuels.createdAt))
    .limit(20);

  if (rows.length === 0) return [];
  const duelIds = rows.map((d) => d.id);
  const bets = await db.select().from(duelBets).where(inArray(duelBets.duelId, duelIds));

  return rows.map((d) => {
    const dBets = bets.filter((b) => b.duelId === d.id);
    const poolA = dBets.filter((b) => b.pickedSide === 'a').reduce((s, b) => s + b.amount, 0);
    const poolB = dBets.filter((b) => b.pickedSide === 'b').reduce((s, b) => s + b.amount, 0);
    const totalPool = poolA + poolB;
    const pctA = totalPool > 0 ? Math.round((poolA / totalPool) * 100) : 50;
    const pctB = totalPool > 0 ? 100 - pctA : 50;
    const myBet = viewerUid ? dBets.find((b) => b.userUid === viewerUid) ?? null : null;
    return {
      ...d,
      poolA,
      poolB,
      totalPool,
      pctA,
      pctB,
      totalBettors: dBets.length,
      myBet: myBet
        ? { pickedSide: myBet.pickedSide as 'a' | 'b', amount: myBet.amount, payout: myBet.payout }
        : null,
    };
  });
}

export async function createLiveDuel(
  ownerUid: string,
  payload: {
    title: string;
    metric: 'kills' | 'headshots' | 'mmr_gained' | 'avg_rating';
    windowType: 'timed' | 'match_count';
    durationMinutes?: number;
    matchLimit?: number;
    opponentQuery: string;
  }
) {
  const title = payload.title.trim().slice(0, 90);
  if (!title) throw httpError(400, 'Enter a Live Duel title.');

  const validMetrics = new Set(['kills', 'headshots', 'mmr_gained', 'avg_rating']);
  const metric = validMetrics.has(payload.metric) ? payload.metric : 'kills';
  const windowType = payload.windowType === 'match_count' ? 'match_count' : 'timed';
  const durationMinutes = Math.max(10, Math.min(360, Math.round(Number(payload.durationMinutes) || 60)));
  const matchLimit = Math.max(1, Math.min(20, Math.round(Number(payload.matchLimit) || 5)));

  const creator = await getPrimaryPlayerForOwner(ownerUid);
  const opponent = await resolvePlayerTarget(payload.opponentQuery);
  if (opponent.copsUserId === creator.copsUserId) {
    throw httpError(400, 'Opponent must be a different player than yourself.');
  }

  const slug = generateEventSlug('duel');
  const [created] = await db
    .insert(liveDuels)
    .values({
      slug,
      creatorUid: ownerUid,
      title,
      metric,
      windowType,
      durationMinutes,
      matchLimit,
      playerACopsId: creator.copsUserId,
      playerAIgn: creator.ign,
      playerBCopsId: opponent.copsUserId,
      playerBIgn: opponent.ign,
      status: 'pending',
    })
    .returning();

  return getPublicDuelOverlay(created.slug);
}

export async function startLiveDuel(ownerUid: string, duelId: number) {
  const rows = await db
    .select()
    .from(liveDuels)
    .where(and(eq(liveDuels.id, duelId), eq(liveDuels.creatorUid, ownerUid)))
    .limit(1);
  const duel = rows[0];
  if (!duel) throw httpError(404, 'Live Duel not found.');
  if (duel.status !== 'pending') throw httpError(400, 'Only pending duels can be started.');

  const [regA, regB, weaponsA, weaponsB] = await Promise.all([
    db.select().from(registeredPlayers).where(eq(registeredPlayers.copsUserId, duel.playerACopsId)).limit(1),
    db.select().from(registeredPlayers).where(eq(registeredPlayers.copsUserId, duel.playerBCopsId)).limit(1),
    fetchWeaponSnapshotViaQueue(duel.playerACopsId, 1),
    fetchWeaponSnapshotViaQueue(duel.playerBCopsId, 1),
  ]);

  const hsA = weaponsA.reduce((s, w) => s + (w.h ?? 0), 0);
  const hsB = weaponsB.reduce((s, w) => s + (w.h ?? 0), 0);

  const startsAt = new Date();
  const endsAt =
    duel.windowType === 'timed'
      ? new Date(startsAt.getTime() + duel.durationMinutes * 60_000)
      : null;

  await db
    .update(liveDuels)
    .set({
      baselineAJson: JSON.stringify({ mmr: regA[0]?.currentMmr ?? 0, headshots: hsA }),
      baselineBJson: JSON.stringify({ mmr: regB[0]?.currentMmr ?? 0, headshots: hsB }),
      scoreA: 0,
      scoreB: 0,
      status: 'active',
      startsAt,
      endsAt,
      winnerCopsId: null,
    })
    .where(eq(liveDuels.id, duel.id));

  return getPublicDuelOverlay(duel.slug);
}

export async function placeDuelBet(
  duelId: number,
  userUid: string,
  pickedSide: 'a' | 'b',
  rawAmount: number
) {
  const amount = Math.round(rawAmount);
  if (!Number.isFinite(amount) || amount < 10 || amount > 50_000) {
    throw httpError(400, 'Bet amount must be between 10 and 50,000 points.');
  }
  if (pickedSide !== 'a' && pickedSide !== 'b') {
    throw httpError(400, 'Choose side a or b.');
  }

  let creatorUid = '';
  let buyerName = 'Viewer';

  await db.transaction(async (tx) => {
    const dRows = await tx.select().from(liveDuels).where(eq(liveDuels.id, duelId)).limit(1);
    const duel = dRows[0];
    if (!duel) throw httpError(404, 'Live Duel not found.');
    if (duel.status !== 'pending' && duel.status !== 'active') {
      throw httpError(400, 'Betting is closed for this duel.');
    }
    creatorUid = duel.creatorUid;

    const existingBet = await tx
      .select()
      .from(duelBets)
      .where(and(eq(duelBets.duelId, duelId), eq(duelBets.userUid, userUid)))
      .limit(1);
    if (existingBet[0]) {
      throw httpError(409, 'You already placed a bet on this duel.');
    }

    const updatedUsers = await tx
      .update(users)
      .set({ points: sql`${users.points} - ${amount}` })
      .where(and(eq(users.uid, userUid), sql`${users.points} >= ${amount}`))
      .returning({ displayName: users.displayName });

    if (updatedUsers.length === 0) {
      throw httpError(400, 'Insufficient community points for this bet.');
    }
    buyerName = updatedUsers[0].displayName || 'Viewer';

    await tx.insert(duelBets).values({
      duelId,
      userUid,
      pickedSide,
      amount,
      payout: 0,
    });
  });

  // Boost creator's Hype Meter on viewer duel bets
  if (creatorUid) {
    const streamer = await getStreamerByOwnerUid(creatorUid);
    if (streamer) {
      await recordHypeBoost({
        streamerId: streamer.id,
        userKey: userUid,
        displayName: buyerName,
        points: 12,
        source: 'duel_bet',
      });
    }
  }

  const dRows = await db.select({ slug: liveDuels.slug }).from(liveDuels).where(eq(liveDuels.id, duelId)).limit(1);
  return getPublicDuelOverlay(dRows[0]?.slug ?? String(duelId));
}

async function computeDuelPlayerScore(
  duel: typeof liveDuels.$inferSelect,
  copsUserId: number,
  baseline: { mmr?: number; headshots?: number },
  freshWeapons?: RawWeaponStat[]
): Promise<{ score: number; matchesPlayed: number }> {
  const startSec = duel.startsAt ? Math.floor(new Date(duel.startsAt).getTime() / 1000) : 0;
  const endSec = duel.endsAt ? Math.floor(new Date(duel.endsAt).getTime() / 1000) : null;

  const conds = [
    eq(matchPlayers.copsUserId, copsUserId),
    eq(matches.gameType, 1),
    gte(matches.endedAt, startSec),
  ];

  const mRows = await db
    .select({
      matchId: matches.id,
      endedAt: matches.endedAt,
      kills: matchPlayers.kills,
      finalRating: playerMatchRatings.finalRating,
    })
    .from(matchPlayers)
    .innerJoin(matches, eq(matchPlayers.matchId, matches.id))
    .leftJoin(
      playerMatchRatings,
      and(
        eq(playerMatchRatings.matchId, matches.id),
        eq(playerMatchRatings.copsUserId, copsUserId)
      )
    )
    .where(and(...conds))
    .orderBy(asc(matches.endedAt));

  const bounded = mRows
    .filter((r) => (endSec ? r.endedAt <= endSec : true))
    .slice(0, duel.windowType === 'match_count' ? duel.matchLimit : 200);

  if (duel.metric === 'kills') {
    const kills = bounded.reduce((s, r) => s + r.kills, 0);
    return { score: kills, matchesPlayed: bounded.length };
  }
  if (duel.metric === 'avg_rating') {
    const rated = bounded.filter((r) => typeof r.finalRating === 'number');
    const avg =
      rated.length > 0
        ? Number((rated.reduce((s, r) => s + (r.finalRating ?? 0), 0) / rated.length).toFixed(2))
        : 0;
    return { score: avg, matchesPlayed: bounded.length };
  }
  if (duel.metric === 'mmr_gained') {
    const reg = await db
      .select({ currentMmr: registeredPlayers.currentMmr })
      .from(registeredPlayers)
      .where(eq(registeredPlayers.copsUserId, copsUserId))
      .limit(1);
    const curMmr = reg[0]?.currentMmr ?? baseline.mmr ?? 0;
    return { score: curMmr - (baseline.mmr ?? curMmr), matchesPlayed: bounded.length };
  }
  // headshots
  let curHs = baseline.headshots ?? 0;
  if (freshWeapons && freshWeapons.length > 0) {
    curHs = freshWeapons.reduce((s, w) => s + (w.h ?? 0), 0);
  } else {
    const snap = await db
      .select({ totalHeadshots: weaponSnapshots.totalHeadshots })
      .from(weaponSnapshots)
      .where(and(eq(weaponSnapshots.copsUserId, copsUserId), eq(weaponSnapshots.gameType, 1)))
      .orderBy(desc(weaponSnapshots.id))
      .limit(1);
    if (snap[0]) curHs = snap[0].totalHeadshots;
  }
  return { score: Math.max(0, curHs - (baseline.headshots ?? curHs)), matchesPlayed: bounded.length };
}

export async function settleLiveDuel(duelId: number, ownerUid?: string | null) {
  let winnerIgn = 'Draw';
  let duelTitle = '';
  let duelSlug = '';
  let winnerCopsId: number | null = null;
  let creatorUid = '';

  await db.transaction(async (tx) => {
    const rows = await tx.select().from(liveDuels).where(eq(liveDuels.id, duelId)).limit(1);
    const duel = rows[0];
    if (!duel) throw httpError(404, 'Live Duel not found.');
    if (ownerUid && duel.creatorUid !== ownerUid) {
      throw httpError(403, 'Only the duel creator can manually settle this duel.');
    }
    if (duel.status !== 'active') {
      throw httpError(400, 'Duel is not currently active.');
    }

    const winnerSide: 'a' | 'b' | 'draw' =
      duel.scoreA > duel.scoreB ? 'a' : duel.scoreB > duel.scoreA ? 'b' : 'draw';
    winnerCopsId =
      winnerSide === 'a'
        ? duel.playerACopsId
        : winnerSide === 'b'
          ? duel.playerBCopsId
          : null;
    winnerIgn =
      winnerSide === 'a' ? duel.playerAIgn : winnerSide === 'b' ? duel.playerBIgn : 'Draw';
    duelTitle = duel.title;
    duelSlug = duel.slug;
    creatorUid = duel.creatorUid;

    const bets = await tx.select().from(duelBets).where(eq(duelBets.duelId, duel.id));
    const payouts = computeDuelBetPayouts(
      bets.map((b) => ({
        id: b.id,
        userUid: b.userUid,
        pickedSide: b.pickedSide as 'a' | 'b',
        amount: b.amount,
      })),
      winnerSide
    );

    for (const p of payouts) {
      await tx.update(duelBets).set({ payout: p.payout }).where(eq(duelBets.id, p.betId));
      await tx
        .update(users)
        .set({ points: sql`${users.points} + ${p.payout}` })
        .where(eq(users.uid, p.userUid));
    }

    await tx
      .update(liveDuels)
      .set({
        status: 'completed',
        winnerCopsId,
        endsAt: duel.endsAt ?? new Date(),
      })
      .where(eq(liveDuels.id, duel.id));
  });

  if (creatorUid) {
    const streamer = await getStreamerByOwnerUid(creatorUid);
    await emitAlertEvent({
      dedupeKey: `duel_complete:${duelId}`,
      eventType: 'duel_complete',
      copsUserId: winnerCopsId,
      streamerId: streamer?.id ?? null,
      title: `LIVE DUEL COMPLETE · ${winnerIgn}`,
      message: `${winnerIgn === 'Draw' ? 'Ended in a draw' : `${winnerIgn} won`} "${duelTitle}"! Viewer duel bets paid out.`,
      payload: { duelId, slug: duelSlug, winnerIgn },
    });
  }

  return getPublicDuelOverlay(duelSlug || String(duelId));
}

export async function evaluateLiveDuelProgress(
  duelId: number,
  freshWeaponsByPlayer?: Map<number, RawWeaponStat[]>
) {
  const rows = await db.select().from(liveDuels).where(eq(liveDuels.id, duelId)).limit(1);
  const duel = rows[0];
  if (!duel || duel.status !== 'active') return null;

  const baseA = safeParseJson<{ mmr?: number; headshots?: number }>(duel.baselineAJson, {});
  const baseB = safeParseJson<{ mmr?: number; headshots?: number }>(duel.baselineBJson, {});

  const [resA, resB] = await Promise.all([
    computeDuelPlayerScore(duel, duel.playerACopsId, baseA, freshWeaponsByPlayer?.get(duel.playerACopsId)),
    computeDuelPlayerScore(duel, duel.playerBCopsId, baseB, freshWeaponsByPlayer?.get(duel.playerBCopsId)),
  ]);

  await db
    .update(liveDuels)
    .set({ scoreA: resA.score, scoreB: resB.score })
    .where(eq(liveDuels.id, duel.id));

  const timeExpired = duel.windowType === 'timed' && duel.endsAt && Date.now() >= new Date(duel.endsAt).getTime();
  const matchesReached =
    duel.windowType === 'match_count' &&
    resA.matchesPlayed >= duel.matchLimit &&
    resB.matchesPlayed >= duel.matchLimit;

  if (timeExpired || matchesReached) {
    return settleLiveDuel(duel.id);
  }
  return getPublicDuelOverlay(duel.slug);
}

export async function cancelLiveDuel(ownerUid: string, duelId: number) {
  await db.transaction(async (tx) => {
    const rows = await tx
      .select()
      .from(liveDuels)
      .where(and(eq(liveDuels.id, duelId), eq(liveDuels.creatorUid, ownerUid)))
      .limit(1);
    const duel = rows[0];
    if (!duel) throw httpError(404, 'Live Duel not found.');
    if (duel.status === 'completed' || duel.status === 'cancelled') {
      throw httpError(400, 'Duel already finished.');
    }

    const bets = await tx.select().from(duelBets).where(eq(duelBets.duelId, duel.id));
    for (const b of bets) {
      await tx
        .update(users)
        .set({ points: sql`${users.points} + ${b.amount}` })
        .where(eq(users.uid, b.userUid));
      await tx.update(duelBets).set({ payout: b.amount }).where(eq(duelBets.id, b.id));
    }

    await tx.update(liveDuels).set({ status: 'cancelled' }).where(eq(liveDuels.id, duel.id));
  });

  return { cancelled: true, id: duelId };
}

export async function getPublicDuelOverlay(slugOrId: string) {
  const isNum = /^\d+$/.test(slugOrId.trim());
  const rows = await db
    .select()
    .from(liveDuels)
    .where(isNum ? eq(liveDuels.id, Number(slugOrId)) : eq(liveDuels.slug, slugOrId))
    .limit(1);
  const duel = rows[0];
  if (!duel) throw httpError(404, 'Live Duel not found.');

  // Auto-settle timed duels lazily on poll if deadline passed
  if (duel.status === 'active' && duel.windowType === 'timed' && duel.endsAt && Date.now() >= new Date(duel.endsAt).getTime()) {
    await settleLiveDuel(duel.id).catch(() => undefined);
  }

  const freshRows = await db.select().from(liveDuels).where(eq(liveDuels.id, duel.id)).limit(1);
  const current = freshRows[0] ?? duel;
  const bets = await db.select().from(duelBets).where(eq(duelBets.duelId, current.id));
  const poolA = bets.filter((b) => b.pickedSide === 'a').reduce((s, b) => s + b.amount, 0);
  const poolB = bets.filter((b) => b.pickedSide === 'b').reduce((s, b) => s + b.amount, 0);
  const totalPool = poolA + poolB;
  const pctA = totalPool > 0 ? Math.round((poolA / totalPool) * 100) : 50;
  const pctB = totalPool > 0 ? 100 - pctA : 50;

  return {
    id: current.id,
    slug: current.slug,
    title: current.title,
    metric: current.metric as 'kills' | 'headshots' | 'mmr_gained' | 'avg_rating',
    windowType: current.windowType as 'timed' | 'match_count',
    durationMinutes: current.durationMinutes,
    matchLimit: current.matchLimit,
    playerACopsId: current.playerACopsId,
    playerAIgn: current.playerAIgn,
    playerBCopsId: current.playerBCopsId,
    playerBIgn: current.playerBIgn,
    scoreA: current.scoreA,
    scoreB: current.scoreB,
    status: current.status as 'pending' | 'active' | 'completed' | 'cancelled',
    winnerCopsId: current.winnerCopsId,
    startsAt: current.startsAt,
    endsAt: current.endsAt,
    poolA,
    poolB,
    totalPool,
    pctA,
    pctB,
    totalBettors: bets.length,
  };
}

// ============================================================================
// DELIVERABLE 3: Chat Roulette Loadout Wheel + Auto-Proof
// ============================================================================
export async function getRouletteConfigAndLatest(streamerId: number) {
  const [cfgRows, latestSpins] = await Promise.all([
    db.select().from(rouletteConfigs).where(eq(rouletteConfigs.streamerId, streamerId)).limit(1),
    db
      .select()
      .from(rouletteSpins)
      .where(eq(rouletteSpins.streamerId, streamerId))
      .orderBy(desc(rouletteSpins.id))
      .limit(8),
  ]);

  const options = cfgRows[0]
    ? safeParseJson<RouletteOption[]>(cfgRows[0].optionsJson, DEFAULT_ROULETTE_OPTIONS)
    : DEFAULT_ROULETTE_OPTIONS;
  const spinCostPoints = cfgRows[0]?.spinCostPoints ?? 200;

  return {
    streamerId,
    options: options.length > 0 ? options : DEFAULT_ROULETTE_OPTIONS,
    spinCostPoints,
    recentSpins: latestSpins.map((s) => ({
      id: s.id,
      triggeredByName: s.triggeredByName,
      option: safeParseJson<RouletteOption>(s.selectedOptionJson, DEFAULT_ROULETTE_OPTIONS[0]),
      status: s.status as 'spinning' | 'active' | 'passed' | 'failed' | 'dismissed',
      verifiedMatchId: s.verifiedMatchId,
      createdAt: s.createdAt,
      resolvedAt: s.resolvedAt,
    })),
  };
}

export async function updateRouletteConfig(
  ownerUid: string,
  payload: { options: RouletteOption[]; spinCostPoints?: number }
) {
  const streamer = await getStreamerByOwnerUid(ownerUid);
  if (!streamer) throw httpError(404, 'Create a Streamer Profile first.');

  const validTypes = new Set(['weapon_kills', 'min_rating', 'win_match', 'manual']);
  const cleanOptions: RouletteOption[] = (payload.options ?? [])
    .filter((o) => o && typeof o.label === 'string' && o.label.trim())
    .slice(0, 12)
    .map((o, idx) => ({
      id: (o.id || `opt_${idx + 1}`).slice(0, 32),
      label: o.label.trim().slice(0, 72),
      verify_type: (validTypes.has(o.verify_type) ? o.verify_type : 'manual') as RouletteOption['verify_type'],
      weapon: o.weapon ? String(o.weapon).trim().slice(0, 32) : undefined,
      target: o.target !== undefined ? Number(o.target) : undefined,
    }));

  if (cleanOptions.length < 2) {
    throw httpError(400, 'Add at least 2 roulette wheel challenges.');
  }

  const spinCostPoints = Math.max(
    10,
    Math.min(50_000, Math.round(Number(payload.spinCostPoints) || 200))
  );

  await db
    .insert(rouletteConfigs)
    .values({
      streamerId: streamer.id,
      optionsJson: JSON.stringify(cleanOptions),
      spinCostPoints,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: rouletteConfigs.streamerId,
      set: {
        optionsJson: JSON.stringify(cleanOptions),
        spinCostPoints,
        updatedAt: new Date(),
      },
    });

  return getRouletteConfigAndLatest(streamer.id);
}

export async function triggerRouletteSpin(params: {
  streamerId: number;
  callerUid: string | null;
  callerName?: string | null;
}) {
  const sRows = await db
    .select()
    .from(streamerProfiles)
    .where(eq(streamerProfiles.id, params.streamerId))
    .limit(1);
  const streamer = sRows[0];
  if (!streamer) throw httpError(404, 'Streamer not found.');

  const cfg = await getRouletteConfigAndLatest(streamer.id);
  const isStreamerSelf = Boolean(params.callerUid && params.callerUid === streamer.userUid);
  const selected = cfg.options[Math.floor(Math.random() * cfg.options.length)];

  // Snapshot weapon stats through copsQueue.ts for auto-proof
  const baselineWeapons = await fetchWeaponSnapshotViaQueue(streamer.copsUserId, 1);

  let triggeredByName = params.callerName?.trim() || (isStreamerSelf ? streamer.displayName : 'Viewer');

  const insertedSpin = await db.transaction(async (tx) => {
    if (!isStreamerSelf) {
      if (!params.callerUid) {
        throw httpError(401, 'Sign in to spin the Chat Roulette wheel with points.');
      }
      const deducted = await tx
        .update(users)
        .set({ points: sql`${users.points} - ${cfg.spinCostPoints}` })
        .where(and(eq(users.uid, params.callerUid), sql`${users.points} >= ${cfg.spinCostPoints}`))
        .returning({ displayName: users.displayName });

      if (deducted.length === 0) {
        throw httpError(
          400,
          `Need ${cfg.spinCostPoints.toLocaleString()} community points to spin the wheel.`
        );
      }
      triggeredByName = params.callerName?.trim() || deducted[0].displayName || 'Viewer';
    }

    // Dismiss any previously active spin so the new spin becomes the active overlay challenge
    await tx
      .update(rouletteSpins)
      .set({ status: 'dismissed', resolvedAt: new Date() })
      .where(
        and(
          eq(rouletteSpins.streamerId, streamer.id),
          or(eq(rouletteSpins.status, 'active'), eq(rouletteSpins.status, 'spinning'))
        )
      );

    const [created] = await tx
      .insert(rouletteSpins)
      .values({
        streamerId: streamer.id,
        triggeredByUid: params.callerUid,
        triggeredByName: triggeredByName.slice(0, 48),
        selectedOptionJson: JSON.stringify(selected),
        baselineWeaponsJson: JSON.stringify(baselineWeapons),
        status: 'active',
      })
      .returning();

    return created;
  });

  await recordHypeBoost({
    streamerId: streamer.id,
    userKey: params.callerUid ?? triggeredByName,
    displayName: triggeredByName,
    points: 20,
    source: 'roulette_spin',
  });

  return {
    spin: {
      id: insertedSpin.id,
      triggeredByName: insertedSpin.triggeredByName,
      option: selected,
      status: insertedSpin.status,
      createdAt: insertedSpin.createdAt,
    },
    costPaid: isStreamerSelf ? 0 : cfg.spinCostPoints,
  };
}

export async function resolveRouletteSpinManual(
  ownerUid: string,
  spinId: number,
  nextStatus: 'passed' | 'failed' | 'dismissed'
) {
  const streamer = await getStreamerByOwnerUid(ownerUid);
  if (!streamer) throw httpError(404, 'Streamer profile not found.');

  const rows = await db
    .select()
    .from(rouletteSpins)
    .where(and(eq(rouletteSpins.id, spinId), eq(rouletteSpins.streamerId, streamer.id)))
    .limit(1);
  if (!rows[0]) throw httpError(404, 'Roulette spin not found.');

  await db
    .update(rouletteSpins)
    .set({ status: nextStatus, resolvedAt: new Date() })
    .where(eq(rouletteSpins.id, spinId));

  return { id: spinId, status: nextStatus };
}

export async function getRouletteOverlayState(streamerId: number, providedToken: string) {
  const rows = await db
    .select()
    .from(streamerProfiles)
    .where(eq(streamerProfiles.id, streamerId))
    .limit(1);
  const streamer = rows[0];
  if (!streamer) throw httpError(404, 'Streamer not found.');
  if (!providedToken || !safeTokenEqual(providedToken, streamer.overlayToken)) {
    throw httpError(403, 'Invalid or missing overlay token.');
  }

  const data = await getRouletteConfigAndLatest(streamer.id);
  const latest = data.recentSpins[0] ?? null;

  // Hide resolved spins after 25s so overlay stays clean when idle
  let visibleSpin: typeof latest | null = latest;
  if (
    latest &&
    (latest.status === 'dismissed' ||
      ((latest.status === 'passed' || latest.status === 'failed') &&
        latest.resolvedAt &&
        Date.now() - new Date(latest.resolvedAt).getTime() > 25_000))
  ) {
    visibleSpin = null;
  }

  return {
    streamerName: streamer.displayName,
    options: data.options,
    spinCostPoints: data.spinCostPoints,
    activeSpin: visibleSpin,
  };
}

// ============================================================================
// DELIVERABLE 4: High-Stakes Gauntlet & Session Death-Tax Counter
// ============================================================================
export async function listMyGauntlets(ownerUid: string) {
  const streamer = await getStreamerByOwnerUid(ownerUid);
  if (!streamer) return [];
  return db
    .select()
    .from(streamGauntlets)
    .where(eq(streamGauntlets.streamerId, streamer.id))
    .orderBy(desc(streamGauntlets.startedAt))
    .limit(15);
}

export async function createStreamGauntlet(
  ownerUid: string,
  payload: {
    gauntletType: GauntletType;
    title: string;
    targetCount?: number;
    minRating?: number;
    taxLabel?: string;
    taxPerDeath?: number;
  }
) {
  const streamer = await getStreamerByOwnerUid(ownerUid);
  if (!streamer) throw httpError(404, 'Create a Streamer Profile first.');

  const validTypes = new Set(['win_streak', 'rating_streak', 'death_tax']);
  const gauntletType: GauntletType = validTypes.has(payload.gauntletType)
    ? payload.gauntletType
    : 'win_streak';
  const title =
    payload.title.trim().slice(0, 90) ||
    (gauntletType === 'death_tax' ? 'Session Death-Tax' : 'High-Stakes Gauntlet');
  const targetCount = Math.max(2, Math.min(25, Math.round(Number(payload.targetCount) || 5)));
  const minRating = Math.max(0.5, Math.min(3.0, Number(payload.minRating) || 1.15));
  const taxLabel = (payload.taxLabel ?? 'Push-ups').trim().slice(0, 32) || 'Push-ups';
  const taxPerDeath = Math.max(1, Math.min(100, Math.round(Number(payload.taxPerDeath) || 2)));

  // End any previous active gauntlet of the same type for this streamer
  await db
    .update(streamGauntlets)
    .set({ status: 'ended', updatedAt: new Date() })
    .where(
      and(
        eq(streamGauntlets.streamerId, streamer.id),
        eq(streamGauntlets.gauntletType, gauntletType),
        eq(streamGauntlets.status, 'active')
      )
    );

  const [created] = await db
    .insert(streamGauntlets)
    .values({
      slug: generateEventSlug('gnt'),
      streamerId: streamer.id,
      copsUserId: streamer.copsUserId,
      gauntletType,
      title,
      targetCount,
      minRating,
      taxLabel,
      taxPerDeath,
      status: 'active',
      startedAt: new Date(),
      updatedAt: new Date(),
    })
    .returning();

  return created;
}

export async function endStreamGauntlet(ownerUid: string, gauntletId: number) {
  const streamer = await getStreamerByOwnerUid(ownerUid);
  if (!streamer) throw httpError(404, 'Streamer profile not found.');

  const rows = await db
    .select()
    .from(streamGauntlets)
    .where(and(eq(streamGauntlets.id, gauntletId), eq(streamGauntlets.streamerId, streamer.id)))
    .limit(1);
  if (!rows[0]) throw httpError(404, 'Gauntlet not found.');

  await db
    .update(streamGauntlets)
    .set({ status: 'ended', updatedAt: new Date() })
    .where(eq(streamGauntlets.id, gauntletId));

  return { ended: true, id: gauntletId };
}

export async function getPublicGauntletOverlay(slugOrId: string) {
  const isNum = /^\d+$/.test(slugOrId.trim());
  const rows = await db
    .select()
    .from(streamGauntlets)
    .where(isNum ? eq(streamGauntlets.id, Number(slugOrId)) : eq(streamGauntlets.slug, slugOrId))
    .limit(1);
  const g = rows[0];
  if (!g) throw httpError(404, 'Gauntlet not found.');

  const sRows = await db
    .select({ displayName: streamerProfiles.displayName })
    .from(streamerProfiles)
    .where(eq(streamerProfiles.id, g.streamerId))
    .limit(1);

  return {
    ...g,
    streamerName: sRows[0]?.displayName ?? 'Streamer',
    debtTotal: g.gauntletType === 'death_tax' ? g.sessionDeaths * g.taxPerDeath : 0,
  };
}

// ============================================================================
// AUTOMATIC POST-SYNC EVALUATOR (Called from syncEngine.ts — Zero Extra API Calls)
// ============================================================================
export interface SyncedMatchRecapContext {
  matchId: string;
  gameType: number;
  endedAt: number;
  won: boolean;
  kills: number;
  deaths: number;
  assists: number;
  finalRating: number | null;
}

export async function evaluateLiveEventsAfterSync(params: {
  copsUserId: number;
  rankedWeapons: RawWeaponStat[];
  casualWeapons: RawWeaponStat[];
  newlySavedMatches: SyncedMatchRecapContext[];
}): Promise<void> {
  const { copsUserId, rankedWeapons, casualWeapons, newlySavedMatches } = params;

  // 1. Evaluate active Weapon Marathons participating this player
  try {
    const partRows = await db
      .select({ marathonId: marathonParticipants.marathonId, gameType: weaponMarathons.gameType })
      .from(marathonParticipants)
      .innerJoin(weaponMarathons, eq(marathonParticipants.marathonId, weaponMarathons.id))
      .where(
        and(
          eq(marathonParticipants.copsUserId, copsUserId),
          eq(weaponMarathons.status, 'active')
        )
      );

    for (const row of partRows) {
      const freshMap = new Map<number, RawWeaponStat[]>();
      freshMap.set(copsUserId, row.gameType === 2 ? casualWeapons : rankedWeapons);
      await refreshWeaponMarathonProgress(row.marathonId, { freshWeaponsByPlayer: freshMap });
    }
  } catch (err) {
    console.warn('Marathon post-sync eval deferred:', err instanceof Error ? err.message : err);
  }

  // 2. Evaluate active Live Duels involving this player
  try {
    const activeDuels = await db
      .select({ id: liveDuels.id })
      .from(liveDuels)
      .where(
        and(
          eq(liveDuels.status, 'active'),
          or(eq(liveDuels.playerACopsId, copsUserId), eq(liveDuels.playerBCopsId, copsUserId))
        )
      );

    if (activeDuels.length > 0) {
      const freshMap = new Map<number, RawWeaponStat[]>([[copsUserId, rankedWeapons]]);
      for (const d of activeDuels) {
        await evaluateLiveDuelProgress(d.id, freshMap);
      }
    }
  } catch (err) {
    console.warn('Live Duel post-sync eval deferred:', err instanceof Error ? err.message : err);
  }

  // 3. Evaluate active Chat Roulette spin if a new match completed after the spin
  try {
    const sRows = await db
      .select({ id: streamerProfiles.id, displayName: streamerProfiles.displayName })
      .from(streamerProfiles)
      .where(eq(streamerProfiles.copsUserId, copsUserId))
      .limit(1);
    const streamer = sRows[0];

    if (streamer && newlySavedMatches.length > 0) {
      const activeSpins = await db
        .select()
        .from(rouletteSpins)
        .where(and(eq(rouletteSpins.streamerId, streamer.id), eq(rouletteSpins.status, 'active')))
        .orderBy(desc(rouletteSpins.id))
        .limit(1);

      const spin = activeSpins[0];
      if (spin) {
        const spinCreatedSec = Math.floor(new Date(spin.createdAt).getTime() / 1000);
        const qualifying = newlySavedMatches
          .filter((m) => m.endedAt > spinCreatedSec)
          .sort((a, b) => b.endedAt - a.endedAt)[0];

        if (qualifying) {
          const option = safeParseJson<RouletteOption>(
            spin.selectedOptionJson,
            DEFAULT_ROULETTE_OPTIONS[0]
          );
          const baselineWeapons = safeParseJson<RawWeaponStat[]>(spin.baselineWeaponsJson, []);
          const outcome = evaluateRouletteOutcome(option, {
            won: qualifying.won,
            finalRating: qualifying.finalRating,
            baselineWeapons,
            currentWeapons: qualifying.gameType === 2 ? casualWeapons : rankedWeapons,
          });

          if (outcome === 'passed' || outcome === 'failed') {
            await db
              .update(rouletteSpins)
              .set({
                status: outcome,
                verifiedMatchId: qualifying.matchId,
                resolvedAt: new Date(),
              })
              .where(eq(rouletteSpins.id, spin.id));

            await emitAlertEvent({
              dedupeKey: `roulette_result:${spin.id}`,
              eventType: 'roulette_result',
              copsUserId,
              streamerId: streamer.id,
              title: `CHAT ROULETTE ${outcome.toUpperCase()}`,
              message: `${streamer.displayName} ${outcome === 'passed' ? 'completed' : 'failed'} "${option.label}" (triggered by ${spin.triggeredByName})!`,
              payload: { spinId: spin.id, outcome, label: option.label },
            });
          }
        }
      }
    }
  } catch (err) {
    console.warn('Chat Roulette post-sync eval deferred:', err instanceof Error ? err.message : err);
  }

  // 4. Evaluate active High-Stakes Gauntlets & Death-Tax Counters
  try {
    const activeGauntlets = await db
      .select()
      .from(streamGauntlets)
      .where(and(eq(streamGauntlets.copsUserId, copsUserId), eq(streamGauntlets.status, 'active')));

    for (const g of activeGauntlets) {
      const startSec = Math.floor(new Date(g.startedAt).getTime() / 1000);
      const matchRows = await db
        .select({
          won: matchPlayers.won,
          deaths: matchPlayers.deaths,
          finalRating: playerMatchRatings.finalRating,
        })
        .from(matchPlayers)
        .innerJoin(matches, eq(matchPlayers.matchId, matches.id))
        .leftJoin(
          playerMatchRatings,
          and(
            eq(playerMatchRatings.matchId, matches.id),
            eq(playerMatchRatings.copsUserId, copsUserId)
          )
        )
        .where(
          and(
            eq(matchPlayers.copsUserId, copsUserId),
            eq(matches.gameType, 1),
            gte(matches.endedAt, startSec)
          )
        )
        .orderBy(asc(matches.endedAt));

      const evalRes = evaluateGauntletMatches(
        g.gauntletType as GauntletType,
        g.targetCount,
        g.minRating,
        g.taxPerDeath,
        matchRows
      );

      const nextStatus = evalRes.completed ? 'completed' : 'active';
      await db
        .update(streamGauntlets)
        .set({
          currentProgress: evalRes.currentProgress,
          sessionDeaths: evalRes.sessionDeaths,
          resetCount: evalRes.resetCount,
          status: nextStatus,
          updatedAt: new Date(),
        })
        .where(eq(streamGauntlets.id, g.id));

      if (evalRes.completed) {
        await emitAlertEvent({
          dedupeKey: `gauntlet_complete:${g.id}`,
          eventType: 'gauntlet_complete',
          copsUserId,
          streamerId: g.streamerId,
          title: `GAUNTLET CONQUERED`,
          message: `Completed "${g.title}" (${g.targetCount}/${g.targetCount}) after ${evalRes.resetCount} resets!`,
          payload: { gauntletId: g.id, slug: g.slug, resets: evalRes.resetCount },
        });
      }
    }
  } catch (err) {
    console.warn('Gauntlet post-sync eval deferred:', err instanceof Error ? err.message : err);
  }
}
