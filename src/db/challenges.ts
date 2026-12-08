import { and, asc, desc, eq, gte, inArray, lte, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  challengeParticipants,
  matches,
  matchPlayers,
  playerMatchRatings,
  profileSnapshots,
  registeredPlayers,
  streamerChallenges,
  streamerProfiles,
  users,
} from './schema.ts';
import { getVerifiedPlayerForUid } from './squads.ts';
import {
  computeChallengeScore,
  type ChallengeMatchSample,
  type ChallengeMetric,
} from '../lib/phase2Helpers.ts';

const ALLOWED_METRICS = new Set<ChallengeMetric>([
  'avg_rating',
  'max_kills',
  'avg_adr',
  'mmr_gained',
]);

async function computeScoresForChallenge(
  challenge: typeof streamerChallenges.$inferSelect,
  copsUserIds: number[]
) {
  const uniqueIds = Array.from(new Set(copsUserIds.filter((id) => id > 0)));
  const startSec = Math.floor(new Date(challenge.startsAt).getTime() / 1000);
  const endSec = Math.floor(new Date(challenge.endsAt).getTime() / 1000);
  const startDateStr = new Date(challenge.startsAt).toISOString().slice(0, 10);
  const endDateStr = new Date(challenge.endsAt).toISOString().slice(0, 10);

  const matchRows =
    uniqueIds.length > 0
      ? await db
          .select({
            copsUserId: matchPlayers.copsUserId,
            kills: matchPlayers.kills,
            adr: playerMatchRatings.adr,
            finalRating: playerMatchRatings.finalRating,
            isIncomplete: playerMatchRatings.isIncomplete,
          })
          .from(matchPlayers)
          .innerJoin(matches, eq(matchPlayers.matchId, matches.id))
          .leftJoin(
            playerMatchRatings,
            and(
              eq(playerMatchRatings.matchId, matchPlayers.matchId),
              eq(playerMatchRatings.copsUserId, matchPlayers.copsUserId)
            )
          )
          .where(
            and(
              inArray(matchPlayers.copsUserId, uniqueIds),
              gte(matches.endedAt, startSec),
              lte(matches.endedAt, endSec)
            )
          )
      : [];

  const samplesByUser = new Map<number, ChallengeMatchSample[]>();
  for (const r of matchRows) {
    const arr = samplesByUser.get(r.copsUserId) ?? [];
    arr.push({
      kills: r.kills,
      adr: r.adr ?? 0,
      finalRating: r.finalRating ?? 1,
      isIncomplete: Boolean(r.isIncomplete),
    });
    samplesByUser.set(r.copsUserId, arr);
  }

  // MMR delta from profile_snapshots within [startDateStr, endDateStr]
  const mmrDeltaByUser = new Map<number, number>();
  if (challenge.metric === 'mmr_gained' && uniqueIds.length > 0) {
    const snaps = await db
      .select({
        copsUserId: profileSnapshots.copsUserId,
        snapshotDate: profileSnapshots.snapshotDate,
        mmr: profileSnapshots.mmr,
        id: profileSnapshots.id,
      })
      .from(profileSnapshots)
      .where(
        and(
          inArray(profileSnapshots.copsUserId, uniqueIds),
          gte(profileSnapshots.snapshotDate, startDateStr),
          lte(profileSnapshots.snapshotDate, endDateStr)
        )
      )
      .orderBy(asc(profileSnapshots.id));

    const firstSnap = new Map<number, number>();
    const lastSnap = new Map<number, number>();
    for (const s of snaps) {
      if (!firstSnap.has(s.copsUserId)) firstSnap.set(s.copsUserId, s.mmr);
      lastSnap.set(s.copsUserId, s.mmr);
    }
    for (const uid of uniqueIds) {
      const f = firstSnap.get(uid);
      const l = lastSnap.get(uid);
      mmrDeltaByUser.set(uid, f != null && l != null ? l - f : 0);
    }
  }

  const metric = (ALLOWED_METRICS.has(challenge.metric as ChallengeMetric)
    ? challenge.metric
    : 'avg_rating') as ChallengeMetric;

  const result = new Map<
    number,
    { matchesCount: number; qualified: boolean; score: number | null }
  >();
  for (const uid of uniqueIds) {
    result.set(
      uid,
      computeChallengeScore(
        metric,
        samplesByUser.get(uid) ?? [],
        mmrDeltaByUser.get(uid) ?? 0,
        challenge.minMatches
      )
    );
  }
  return result;
}

export async function getChallengeDetail(challengeId: number, callerUid?: string | null) {
  const rows = await db
    .select({
      challenge: streamerChallenges,
      streamerName: streamerProfiles.displayName,
      streamerOwnerUid: streamerProfiles.userUid,
    })
    .from(streamerChallenges)
    .innerJoin(streamerProfiles, eq(streamerChallenges.streamerId, streamerProfiles.id))
    .where(eq(streamerChallenges.id, challengeId))
    .limit(1);

  if (!rows[0]) return null;
  const { challenge, streamerName, streamerOwnerUid } = rows[0];

  const participants = await db
    .select()
    .from(challengeParticipants)
    .where(eq(challengeParticipants.challengeId, challenge.id));

  const allCopsIds = [
    challenge.streamerCopsUserId,
    ...participants.map((p) => p.copsUserId),
  ];

  const [scoreMap, regRows] = await Promise.all([
    computeScoresForChallenge(challenge, allCopsIds),
    allCopsIds.length > 0
      ? db
          .select({
            copsUserId: registeredPlayers.copsUserId,
            username: registeredPlayers.username,
            clanTag: registeredPlayers.clanTag,
            currentRank: registeredPlayers.currentRank,
          })
          .from(registeredPlayers)
          .where(inArray(registeredPlayers.copsUserId, allCopsIds))
      : Promise.resolve([]),
  ]);

  const regById = new Map(regRows.map((r) => [r.copsUserId, r]));
  const streamerLive = scoreMap.get(challenge.streamerCopsUserId) ?? {
    matchesCount: 0,
    qualified: false,
    score: null,
  };
  const streamerScore =
    challenge.status === 'settled' && challenge.streamerFinalScore != null
      ? challenge.streamerFinalScore
      : streamerLive.score;

  const leaderboard = participants
    .map((p) => {
      const live = scoreMap.get(p.copsUserId) ?? {
        matchesCount: 0,
        qualified: false,
        score: null,
      };
      const reg = regById.get(p.copsUserId);
      const score = challenge.status === 'settled' ? p.finalScore : live.score;
      const qualified = challenge.status === 'settled' ? p.finalScore != null : live.qualified;
      const beatingStreamer =
        challenge.status === 'settled'
          ? p.beatStreamer
          : Boolean(
              qualified &&
                score != null &&
                streamerScore != null &&
                score > streamerScore
            );

      return {
        participantId: p.id,
        userUid: p.userUid,
        copsUserId: p.copsUserId,
        username: reg?.username ?? `Player #${p.copsUserId}`,
        clanTag: reg?.clanTag ?? null,
        currentRank: reg?.currentRank ?? 0,
        matchesCount: live.matchesCount,
        qualified,
        score,
        beatingStreamer,
        pointsAwarded: p.pointsAwarded,
        joinedAt: p.joinedAt,
      };
    })
    .sort((a, b) => {
      if (a.qualified !== b.qualified) return a.qualified ? -1 : 1;
      return (b.score ?? -999999) - (a.score ?? -999999);
    });

  return {
    id: challenge.id,
    streamerId: challenge.streamerId,
    streamerName,
    streamerCopsUserId: challenge.streamerCopsUserId,
    streamerIgn: regById.get(challenge.streamerCopsUserId)?.username ?? streamerName,
    isOwner: Boolean(callerUid && callerUid === streamerOwnerUid),
    isJoined: Boolean(callerUid && participants.some((p) => p.userUid === callerUid)),
    title: challenge.title,
    description: challenge.description,
    metric: challenge.metric as ChallengeMetric,
    minMatches: challenge.minMatches,
    rewardPoints: challenge.rewardPoints,
    startsAt: challenge.startsAt,
    endsAt: challenge.endsAt,
    status: challenge.status,
    streamerMatchesCount: streamerLive.matchesCount,
    streamerBenchmark: streamerScore,
    participantCount: participants.length,
    beatingCount: leaderboard.filter((l) => l.beatingStreamer).length,
    leaderboard,
  };
}

export async function listChallenges(callerUid?: string | null) {
  const rows = await db
    .select({ id: streamerChallenges.id })
    .from(streamerChallenges)
    .orderBy(desc(streamerChallenges.createdAt))
    .limit(30);

  const details = await Promise.all(
    rows.map((r) => getChallengeDetail(r.id, callerUid))
  );
  return details.filter((d): d is NonNullable<typeof d> => d !== null);
}

export async function createChallenge(
  ownerUid: string,
  payload: {
    title: string;
    description?: string;
    metric: string;
    minMatches?: number;
    rewardPoints?: number;
    durationDays?: number;
  }
) {
  const sRows = await db
    .select()
    .from(streamerProfiles)
    .where(eq(streamerProfiles.userUid, ownerUid))
    .limit(1);
  const streamer = sRows[0];
  if (!streamer) {
    const err = new Error('Create a Streamer Profile first.') as Error & { statusCode?: number };
    err.statusCode = 400;
    throw err;
  }

  const title = payload.title.trim().slice(0, 90);
  if (title.length < 3) {
    const err = new Error('Challenge title must be at least 3 characters.') as Error & {
      statusCode?: number;
    };
    err.statusCode = 400;
    throw err;
  }
  const metric = ALLOWED_METRICS.has(payload.metric as ChallengeMetric)
    ? payload.metric
    : 'avg_rating';
  const minMatches = Math.max(1, Math.min(30, Math.round(Number(payload.minMatches) || 5)));
  const rewardPoints = Math.max(50, Math.min(5000, Math.round(Number(payload.rewardPoints) || 500)));
  const durationDays = Math.max(1, Math.min(30, Math.round(Number(payload.durationDays) || 7)));

  const startsAt = new Date();
  const endsAt = new Date(startsAt.getTime() + durationDays * 24 * 60 * 60 * 1000);

  const inserted = await db
    .insert(streamerChallenges)
    .values({
      streamerId: streamer.id,
      streamerCopsUserId: streamer.copsUserId,
      title,
      description: (payload.description ?? '').trim().slice(0, 260),
      metric,
      minMatches,
      rewardPoints,
      startsAt,
      endsAt,
      status: 'active',
    })
    .returning();

  return getChallengeDetail(inserted[0].id, ownerUid);
}

export async function joinChallenge(userUid: string, challengeId: number) {
  const verified = await getVerifiedPlayerForUid(userUid);
  if (!verified) {
    const err = new Error('Verify your Critical Ops IGN in Account before joining challenges.') as Error & {
      statusCode?: number;
    };
    err.statusCode = 403;
    throw err;
  }

  const cRows = await db
    .select()
    .from(streamerChallenges)
    .where(eq(streamerChallenges.id, challengeId))
    .limit(1);
  const challenge = cRows[0];
  if (!challenge || challenge.status !== 'active') {
    const err = new Error('Challenge is not active.') as Error & { statusCode?: number };
    err.statusCode = 400;
    throw err;
  }
  if (Date.now() > new Date(challenge.endsAt).getTime()) {
    const err = new Error('This challenge has already ended.') as Error & { statusCode?: number };
    err.statusCode = 400;
    throw err;
  }
  if (challenge.streamerCopsUserId === verified.copsUserId) {
    const err = new Error('You are the benchmark streamer for this challenge.') as Error & {
      statusCode?: number;
    };
    err.statusCode = 400;
    throw err;
  }

  await db
    .insert(challengeParticipants)
    .values({
      challengeId: challenge.id,
      userUid,
      copsUserId: verified.copsUserId,
    })
    .onConflictDoNothing();

  return getChallengeDetail(challenge.id, userUid);
}

export async function settleChallenge(ownerUid: string, challengeId: number) {
  const sRows = await db
    .select()
    .from(streamerProfiles)
    .where(eq(streamerProfiles.userUid, ownerUid))
    .limit(1);
  if (!sRows[0]) {
    const err = new Error('Streamer profile not found.') as Error & { statusCode?: number };
    err.statusCode = 403;
    throw err;
  }

  const cRows = await db
    .select()
    .from(streamerChallenges)
    .where(
      and(
        eq(streamerChallenges.id, challengeId),
        eq(streamerChallenges.streamerId, sRows[0].id)
      )
    )
    .limit(1);
  const challenge = cRows[0];
  if (!challenge) {
    const err = new Error('Challenge not found.') as Error & { statusCode?: number };
    err.statusCode = 404;
    throw err;
  }
  if (challenge.status !== 'active') {
    const err = new Error('Challenge is already settled or cancelled.') as Error & {
      statusCode?: number;
    };
    err.statusCode = 400;
    throw err;
  }
  if (Date.now() < new Date(challenge.endsAt).getTime()) {
    const err = new Error(
      `Challenge cannot be settled until ${new Date(challenge.endsAt).toLocaleString()}.`
    ) as Error & { statusCode?: number };
    err.statusCode = 400;
    throw err;
  }

  const participants = await db
    .select()
    .from(challengeParticipants)
    .where(eq(challengeParticipants.challengeId, challenge.id));

  const scoreMap = await computeScoresForChallenge(challenge, [
    challenge.streamerCopsUserId,
    ...participants.map((p) => p.copsUserId),
  ]);
  const streamerScore = scoreMap.get(challenge.streamerCopsUserId)?.score ?? 0;

  await db.transaction(async (tx) => {
    const locked = await tx
      .update(streamerChallenges)
      .set({
        status: 'settled',
        streamerFinalScore: streamerScore,
      })
      .where(and(eq(streamerChallenges.id, challenge.id), eq(streamerChallenges.status, 'active')))
      .returning({ id: streamerChallenges.id });

    if (!locked[0]) {
      const err = new Error('Challenge already settled.') as Error & { statusCode?: number };
      err.statusCode = 409;
      throw err;
    }

    for (const p of participants) {
      const res = scoreMap.get(p.copsUserId);
      const finalScore = res?.score ?? null;
      const beat = Boolean(res?.qualified && finalScore != null && finalScore > streamerScore);
      const award = beat ? challenge.rewardPoints : 0;

      await tx
        .update(challengeParticipants)
        .set({
          finalScore,
          beatStreamer: beat,
          pointsAwarded: award,
        })
        .where(eq(challengeParticipants.id, p.id));

      if (award > 0) {
        await tx
          .update(users)
          .set({ points: sql`${users.points} + ${award}` })
          .where(eq(users.uid, p.userUid));
      }
    }
  });

  return getChallengeDetail(challenge.id, ownerUid);
}
