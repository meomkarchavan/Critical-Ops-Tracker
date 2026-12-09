import crypto from 'crypto';
import { and, desc, eq, gte } from 'drizzle-orm';
import { db } from './index.ts';
import {
  dailyActiveUsers,
  ignClaims,
  ownershipDisputes,
  registeredPlayers,
  syncLogs,
  users,
} from './schema.ts';
import { copsQueue } from '../worker/copsQueue.ts';
import { fetchCopsApiJson, invalidateCachePrefix, syncRegisteredPlayer } from '../worker/syncEngine.ts';
import { emitAlertEvent } from './alerts.ts';

// Live OpenAPI v2 Schema Verification Pass results (verified directly against openapi.json)
export const VERIFIED_SCHEMA_AUDIT = {
  specUrl: 'https://latest.prod.copsapi.criticalforce.fi/api/public/v2/openapi.json',
  verifiedAt: '2026-12-07',
  schemas: [
    {
      name: 'MatchInfo',
      endpoint: 'GET /matches/fetch',
      confirmedFields: [
        'id',
        'game_type',
        'game_mode_id',
        'server_id',
        'map_id',
        'team_factions',
        'winning_team',
        'win_condition',
        'scores',
        'started_at',
        'ended_at',
        'players (MatchPlayer[])',
        'replay_id',
      ],
      missingFields: ['rounds_played', 'per-match mmr / mmr_delta', 'per-match headshots'],
    },
    {
      name: 'MatchPlayer',
      endpoint: 'Inside MatchInfo.players',
      confirmedFields: [
        'user_id',
        'team',
        'kills',
        'deaths',
        'assists',
        'damage_dealt',
        'input_device_flags',
        'left_match',
        'leave_reason',
        'level',
        'match_presence',
        'party_info',
      ],
      missingFields: ['per-match mmr', 'per-match rank', 'headshots', 'clutches', 'first_bloods'],
    },
    {
      name: 'PlayerMatchStats',
      endpoint: 'Inside AutohostGame.players & AutohostResult.players',
      confirmedFields: [
        'user_id',
        'team',
        'kills',
        'deaths',
        'assists',
        'damage_dealt',
        'input_device_flags',
        'left_match',
        'leave_reason',
        'ping',
        'user_type',
        'is_owner',
      ],
      missingFields: ['per-match mmr', 'party_info', 'match_presence', 'headshots'],
    },
  ],
  fallbackInputs: [
    {
      feature: 'C-Ops Rating (Per-Match & Overall)',
      availableDirectly: 'kills, deaths, assists, damage_dealt, match_presence, left_match, input_device_flags',
      requiredFallback:
        'Derive rounds from scores[0] + scores[1] for ADR/KPR; infer per-match MMR delta from consecutive profile_snapshots.mmr; source Headshot % from daily weapon_snapshots (/stats/weapons).',
    },
    {
      feature: 'Clan Scouting & Rosters',
      availableDirectly: 'clan.basic_info (id, name, tag, emblem_id) + member_rank on /profile & /leaderboards',
      requiredFallback:
        'No dedicated /clan roster endpoint exists in API v2. Aggregate clan rosters in PostgreSQL from registered_players, /leaderboards snapshots, and archived match_players profiles keyed on clan.basic_info.id.',
    },
  ],
};

// In-memory debounce map so DAU inserts happen at most once per (date, actorKey)
const seenDauKeys = new Set<string>();
let seenDauDate = new Date().toISOString().slice(0, 10);

export function recordDailyActiveActor(actorKey: string, isAuthenticated: boolean): void {
  const today = new Date().toISOString().slice(0, 10);
  if (today !== seenDauDate) {
    seenDauKeys.clear();
    seenDauDate = today;
  }

  const compound = `${today}:${actorKey}:${isAuthenticated ? '1' : '0'}`;
  if (seenDauKeys.has(compound)) return;
  seenDauKeys.add(compound);

  void db
    .insert(dailyActiveUsers)
    .values({
      activityDate: today,
      actorKey,
      isAuthenticated,
    })
    .onConflictDoUpdate({
      target: [dailyActiveUsers.activityDate, dailyActiveUsers.actorKey],
      set: {
        isAuthenticated,
        lastSeenAt: new Date(),
      },
    })
    .catch(() => undefined);
}

export function hashVisitorActor(ip: string, ua: string): string {
  return (
    'anon_' +
    crypto
      .createHash('sha256')
      .update(`${ip}|${ua.slice(0, 64)}`)
      .digest('hex')
      .slice(0, 20)
  );
}

export async function getAdminOpsOverview() {
  const queue = copsQueue.getTelemetry();

  const recentLogs = await db
    .select()
    .from(syncLogs)
    .orderBy(desc(syncLogs.id))
    .limit(40);

  const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const last24hLogs = await db
    .select({ status: syncLogs.status, queueWaitMs: syncLogs.queueWaitMs })
    .from(syncLogs)
    .where(gte(syncLogs.createdAt, since24h));

  const failedLast24h = last24hLogs.filter(
    (l) => l.status === 'failed' || l.status === 'rate_limited'
  ).length;

  // 14-day DAU series
  const cutoff14d = new Date(Date.now() - 13 * 86400 * 1000).toISOString().slice(0, 10);
  const dauRows = await db
    .select()
    .from(dailyActiveUsers)
    .where(gte(dailyActiveUsers.activityDate, cutoff14d));

  const dauByDate = new Map<string, { date: string; total: number; authenticated: number }>();
  for (let i = 13; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86400 * 1000).toISOString().slice(0, 10);
    dauByDate.set(d, { date: d, total: 0, authenticated: 0 });
  }
  for (const row of dauRows) {
    const bucket = dauByDate.get(row.activityDate) ?? {
      date: row.activityDate,
      total: 0,
      authenticated: 0,
    };
    bucket.total += 1;
    if (row.isAuthenticated) bucket.authenticated += 1;
    dauByDate.set(row.activityDate, bucket);
  }

  const allPlayers = await db
    .select({ isVerified: registeredPlayers.isVerified })
    .from(registeredPlayers);
  const verifiedPlayersCount = allPlayers.filter((p) => p.isVerified).length;

  const verifiedPlayers = await db
    .select({
      copsUserId: registeredPlayers.copsUserId,
      username: registeredPlayers.username,
      clanTag: registeredPlayers.clanTag,
      regionTag: registeredPlayers.regionTag,
      currentRank: registeredPlayers.currentRank,
      currentMmr: registeredPlayers.currentMmr,
      consentGiven: registeredPlayers.consentGiven,
      isHidden: registeredPlayers.isHidden,
      ownerUid: registeredPlayers.ownerUid,
      lastSyncedAt: registeredPlayers.lastSyncedAt,
    })
    .from(registeredPlayers)
    .where(eq(registeredPlayers.isVerified, true))
    .orderBy(desc(registeredPlayers.lastSyncedAt));

  const disputes = await db
    .select()
    .from(ownershipDisputes)
    .orderBy(desc(ownershipDisputes.id))
    .limit(30);

  const pendingClaims = await db
    .select()
    .from(ignClaims)
    .where(eq(ignClaims.status, 'pending'))
    .orderBy(desc(ignClaims.id))
    .limit(20);

  const todayStr = new Date().toISOString().slice(0, 10);
  const todayDau = dauByDate.get(todayStr) ?? { date: todayStr, total: 0, authenticated: 0 };

  return {
    queue,
    summary: {
      dauToday: todayDau.total,
      authenticatedDauToday: todayDau.authenticated,
      failedSyncs24h: failedLast24h,
      totalTrackedPlayers: allPlayers.length,
      verifiedPlayersCount,
      openDisputesCount: disputes.filter((d) => d.status === 'open').length,
      pendingClaimsCount: pendingClaims.length,
    },
    dauSeries: Array.from(dauByDate.values()),
    recentLogs,
    disputes,
    pendingClaims,
    verifiedPlayers,
    schemaAudit: VERIFIED_SCHEMA_AUDIT,
  };
}

interface RawProfileLight {
  basic_info?: { user_id: number; name: string };
  blocked_friend_requests?: boolean;
  blocked_clan_requests?: boolean;
}

export async function startIgnClaim(
  ownerUid: string,
  query: string,
  proofMethod: 'play_1_match' | 'invite_toggle'
) {
  const params = /^\d+$/.test(query)
    ? new URLSearchParams({ ids: query })
    : new URLSearchParams({ usernames: query });

  const raw = await fetchCopsApiJson<RawProfileLight[] | RawProfileLight>('/profile', params, {
    priority: 'high',
    cacheTtlMs: 0,
  });
  const profile = Array.isArray(raw) ? raw[0] : raw;
  if (!profile?.basic_info?.user_id) {
    throw new Error(`No Critical Ops player found for "${query}".`);
  }

  const copsUserId = profile.basic_info.user_id;
  const username = profile.basic_info.name;

  // Check if already verified by another user
  const existingReg = await db
    .select()
    .from(registeredPlayers)
    .where(eq(registeredPlayers.copsUserId, copsUserId))
    .limit(1);

  if (
    existingReg[0] &&
    existingReg[0].ownerUid &&
    existingReg[0].ownerUid !== ownerUid &&
    existingReg[0].isVerified
  ) {
    throw new Error(
      `IGN "${username}" is already verified by another account. Submit an Ownership Dispute if this is your account.`
    );
  }

  // Capture latest match ID baseline for play_1_match proof
  let baselineMatchId: string | null = null;
  try {
    const history = await fetchCopsApiJson<Array<{ id: string }> | { matches?: Array<{ id: string }> }>(
      '/matches/player',
      new URLSearchParams({ user_id: String(copsUserId) }),
      { priority: 'high', copsUserId, cacheTtlMs: 0 }
    );
    const list = Array.isArray(history) ? history : history?.matches ?? [];
    baselineMatchId = list[0]?.id ?? null;
  } catch {
    baselineMatchId = null;
  }

  // Expire any previous pending claims by this user for this IGN
  await db
    .update(ignClaims)
    .set({ status: 'expired' })
    .where(
      and(
        eq(ignClaims.ownerUid, ownerUid),
        eq(ignClaims.copsUserId, copsUserId),
        eq(ignClaims.status, 'pending')
      )
    );

  const challengeCode = `COPS-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // 60 minutes

  const inserted = await db
    .insert(ignClaims)
    .values({
      ownerUid,
      copsUserId,
      username,
      challengeCode,
      proofMethod,
      baselineMatchId,
      baselineBlockedFriends: Boolean(profile.blocked_friend_requests),
      baselineBlockedClans: Boolean(profile.blocked_clan_requests),
      status: 'pending',
      expiresAt,
    })
    .returning();

  return inserted[0];
}

const ALLOWED_REGIONS = new Set(['IN', 'SG', 'EU', 'NA', 'SA', 'ME', 'AS', 'OC']);

export async function verifyIgnClaim(ownerUid: string, claimId: number, regionTag?: string) {
  const safeRegion =
    regionTag && ALLOWED_REGIONS.has(regionTag.toUpperCase()) ? regionTag.toUpperCase() : null;
  const rows = await db
    .select()
    .from(ignClaims)
    .where(eq(ignClaims.id, claimId))
    .limit(1);
  const claim = rows[0];

  if (!claim || claim.ownerUid !== ownerUid) {
    throw new Error('Verification challenge not found for your account.');
  }
  if (claim.status === 'verified') {
    return { verified: true, claim, message: 'Already verified.' };
  }
  if (claim.status !== 'pending' || new Date(claim.expiresAt).getTime() < Date.now()) {
    await db.update(ignClaims).set({ status: 'expired' }).where(eq(ignClaims.id, claimId));
    throw new Error('This verification challenge has expired. Start a new claim to try again.');
  }

  let proofPassed = false;
  let failureReason = '';

  if (claim.proofMethod === 'invite_toggle') {
    const raw = await fetchCopsApiJson<RawProfileLight[] | RawProfileLight>(
      '/profile',
      new URLSearchParams({ ids: String(claim.copsUserId) }),
      { priority: 'high', copsUserId: claim.copsUserId, cacheTtlMs: 0 }
    );
    const profile = Array.isArray(raw) ? raw[0] : raw;
    if (!profile?.basic_info) {
      throw new Error('Unable to read live Critical Ops profile.');
    }
    const friendsChanged = Boolean(profile.blocked_friend_requests) !== claim.baselineBlockedFriends;
    const clansChanged = Boolean(profile.blocked_clan_requests) !== claim.baselineBlockedClans;
    proofPassed = friendsChanged || clansChanged;
    if (!proofPassed) {
      failureReason =
        'No privacy toggle change detected yet. In Critical Ops Settings, toggle "Block Friend Requests" or "Block Clan Requests", wait ~10 seconds, then click Verify again.';
    }
  } else {
    const history = await fetchCopsApiJson<
      Array<{ id: string; ended_at: number | null }> | { matches?: Array<{ id: string; ended_at: number | null }> }
    >('/matches/player', new URLSearchParams({ user_id: String(claim.copsUserId) }), {
      priority: 'high',
      copsUserId: claim.copsUserId,
      cacheTtlMs: 0,
    });
    const list = Array.isArray(history) ? history : history?.matches ?? [];
    const newest = list[0];
    const claimStartedSec = Math.floor(new Date(claim.createdAt).getTime() / 1000);
    if (
      newest &&
      newest.id !== claim.baselineMatchId &&
      (!newest.ended_at || newest.ended_at >= claimStartedSec - 120)
    ) {
      proofPassed = true;
    } else {
      failureReason =
        'No new completed match detected after the challenge started. Finish 1 Quick/Casual/Ranked match in Critical Ops, then click Verify again.';
    }
  }

  if (!proofPassed) {
    return { verified: false, claim, message: failureReason };
  }

  const now = new Date();
  await db
    .update(ignClaims)
    .set({ status: 'verified', verifiedAt: now })
    .where(eq(ignClaims.id, claimId));

  // Upsert / claim ownership on registered_players — verified profiles automatically archive data in PostgreSQL
  const existingReg = await db
    .select()
    .from(registeredPlayers)
    .where(eq(registeredPlayers.copsUserId, claim.copsUserId))
    .limit(1);

  if (existingReg[0]) {
    await db
      .update(registeredPlayers)
      .set({
        ownerUid,
        isVerified: true,
        verifiedMethod: claim.proofMethod,
        verifiedAt: now,
        consentGiven: true,
        ...(safeRegion ? { regionTag: safeRegion } : {}),
      })
      .where(eq(registeredPlayers.copsUserId, claim.copsUserId));
  } else {
    await db.insert(registeredPlayers).values({
      copsUserId: claim.copsUserId,
      ownerUid,
      username: claim.username,
      regionTag: safeRegion ?? 'IN',
      consentGiven: true,
      isVerified: true,
      verifiedMethod: claim.proofMethod,
      verifiedAt: now,
      syncPriority: 'active',
    });
  }

  try {
    await syncRegisteredPlayer(claim.copsUserId);
  } catch {
    // Non-fatal if immediate sync hits rate limit
  }

  await emitAlertEvent({
    dedupeKey: `new_registration:${claim.copsUserId}`,
    eventType: 'new_registration',
    copsUserId: claim.copsUserId,
    title: `NEW VERIFIED PLAYER · ${claim.username}`,
    message: `${claim.username} claimed and verified their Critical Ops IGN on C-Ops Tracker!`,
    payload: { copsUserId: claim.copsUserId, username: claim.username },
  });

  invalidateCachePrefix('community:');
  return {
    verified: true,
    claim: { ...claim, status: 'verified', verifiedAt: now },
    message: `Ownership of ${claim.username} verified! Your matches and snapshots are now archiving automatically.`,
  };
}

export async function fileOwnershipDispute(options: {
  claimantUid: string;
  claimantEmail: string;
  query: string;
  reason: string;
  proofNote: string;
}) {
  const params = /^\d+$/.test(options.query)
    ? new URLSearchParams({ ids: options.query })
    : new URLSearchParams({ usernames: options.query });

  const raw = await fetchCopsApiJson<RawProfileLight[] | RawProfileLight>('/profile', params, {
    priority: 'high',
  });
  const profile = Array.isArray(raw) ? raw[0] : raw;
  if (!profile?.basic_info?.user_id) {
    throw new Error(`No Critical Ops player found for "${options.query}".`);
  }

  const copsUserId = profile.basic_info.user_id;
  const username = profile.basic_info.name;

  const reg = await db
    .select()
    .from(registeredPlayers)
    .where(eq(registeredPlayers.copsUserId, copsUserId))
    .limit(1);

  const inserted = await db
    .insert(ownershipDisputes)
    .values({
      claimantUid: options.claimantUid,
      claimantEmail: options.claimantEmail,
      copsUserId,
      username,
      currentOwnerUid: reg[0]?.ownerUid ?? null,
      reason: options.reason.slice(0, 120),
      proofNote: options.proofNote.slice(0, 400),
      status: 'open',
    })
    .returning();

  return inserted[0];
}

export async function resolveOwnershipDispute(options: {
  adminUid: string;
  disputeId: number;
  decision: 'approved' | 'rejected';
  adminNote: string;
}) {
  const rows = await db
    .select()
    .from(ownershipDisputes)
    .where(eq(ownershipDisputes.id, options.disputeId))
    .limit(1);
  const dispute = rows[0];
  if (!dispute) {
    throw new Error('Dispute not found.');
  }
  if (dispute.status !== 'open') {
    throw new Error('Dispute is already resolved.');
  }

  const now = new Date();
  await db
    .update(ownershipDisputes)
    .set({
      status: options.decision,
      adminNote: options.adminNote.slice(0, 300),
      resolvedByUid: options.adminUid,
      resolvedAt: now,
    })
    .where(eq(ownershipDisputes.id, options.disputeId));

  if (options.decision === 'approved') {
    const existingReg = await db
      .select()
      .from(registeredPlayers)
      .where(eq(registeredPlayers.copsUserId, dispute.copsUserId))
      .limit(1);

    if (existingReg[0]) {
      await db
        .update(registeredPlayers)
        .set({
          ownerUid: dispute.claimantUid,
          isVerified: true,
          verifiedMethod: 'admin_approved',
          verifiedAt: now,
        })
        .where(eq(registeredPlayers.copsUserId, dispute.copsUserId));
    } else {
      await db.insert(registeredPlayers).values({
        copsUserId: dispute.copsUserId,
        ownerUid: dispute.claimantUid,
        username: dispute.username,
        regionTag: 'IN',
        consentGiven: true,
        isVerified: true,
        verifiedMethod: 'admin_approved',
        verifiedAt: now,
        syncPriority: 'active',
      });
    }
    invalidateCachePrefix('community:');
  }

  return { resolved: true, status: options.decision };
}

export async function updateUserSocialHandles(
  uid: string,
  youtubeHandle: string | null,
  discordHandle: string | null
) {
  const cleanYt = youtubeHandle?.trim() ? youtubeHandle.trim().slice(0, 60) : null;
  const cleanDc = discordHandle?.trim() ? discordHandle.trim().slice(0, 60) : null;
  const updated = await db
    .update(users)
    .set({ youtubeHandle: cleanYt, discordHandle: cleanDc })
    .where(eq(users.uid, uid))
    .returning();
  return updated[0] ?? null;
}
