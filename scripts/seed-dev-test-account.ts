import 'dotenv/config';
import { eq, inArray } from 'drizzle-orm';
import { db } from '../src/db/index.ts';
import { adjustHypePercent } from '../src/db/liveEvents.ts';
import {
  hypeConfigs,
  matches,
  matchPlayers,
  playerMatchRatings,
  profileSnapshots,
  registeredPlayers,
  streamerProfiles,
  streamSessions,
  users,
  viewerQueueEntries,
  viewerQueues,
  weaponSnapshots,
} from '../src/db/schema.ts';
import { adminAuth } from '../src/lib/firebase-admin.ts';
import { encryptRoomCode } from '../src/lib/roomCrypto.ts';

const COPS_USER_ID = 99900202;
const OVERLAY_TOKEN = 'dev-katsudemo-overlay-token-2026';
const EMAIL = process.env.DEV_TEST_EMAIL || 'studio.test@copshub.in';
const PASSWORD = process.env.DEV_TEST_PASSWORD || 'CopsHubDev#2026';
const DISPLAY_NAME = 'Katsura Test Streamer';
const IS_CLEAN = process.argv.includes('--clean');

function assertGuards() {
  if (process.env.ALLOW_DEV_SEED !== 'true') {
    throw new Error('Refusing to run: ALLOW_DEV_SEED must be "true".');
  }
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Refusing to run: NODE_ENV must not be "production".');
  }
  if (!process.env.ROOM_CODE_SECRET || !process.env.ROOM_CODE_SECRET.trim()) {
    throw new Error('Refusing to run: ROOM_CODE_SECRET must be non-empty.');
  }
}

async function cleanTestAccount() {
  let uid: string | null = null;
  try {
    const fbUser = await adminAuth.getUserByEmail(EMAIL);
    uid = fbUser.uid;
    await adminAuth.deleteUser(uid);
  } catch {
    // Firebase user may not exist
  }

  const spRows = await db
    .select({ id: streamerProfiles.id })
    .from(streamerProfiles)
    .where(eq(streamerProfiles.copsUserId, COPS_USER_ID));
  const spIds = spRows.map((r) => r.id);

  if (spIds.length > 0) {
    const qRows = await db
      .select({ id: viewerQueues.id })
      .from(viewerQueues)
      .where(inArray(viewerQueues.streamerId, spIds));
    const qIds = qRows.map((r) => r.id);
    if (qIds.length > 0) {
      await db.delete(viewerQueueEntries).where(inArray(viewerQueueEntries.queueId, qIds));
      await db.delete(viewerQueues).where(inArray(viewerQueues.id, qIds));
    }
    await db.delete(hypeConfigs).where(inArray(hypeConfigs.streamerId, spIds));
    await db.delete(streamerProfiles).where(inArray(streamerProfiles.id, spIds));
  }

  await db.delete(streamSessions).where(eq(streamSessions.copsUserId, COPS_USER_ID));
  await db.delete(playerMatchRatings).where(eq(playerMatchRatings.copsUserId, COPS_USER_ID));
  await db.delete(matchPlayers).where(eq(matchPlayers.copsUserId, COPS_USER_ID));
  await db.delete(weaponSnapshots).where(eq(weaponSnapshots.copsUserId, COPS_USER_ID));
  await db.delete(profileSnapshots).where(eq(profileSnapshots.copsUserId, COPS_USER_ID));
  await db.delete(registeredPlayers).where(eq(registeredPlayers.copsUserId, COPS_USER_ID));

  if (uid) {
    await db.delete(users).where(eq(users.uid, uid));
  }
  await db.delete(users).where(eq(users.email, EMAIL));

  console.log(JSON.stringify({ cleaned: true, email: EMAIL, copsUserId: COPS_USER_ID }, null, 2));
}

async function seedTestAccount() {
  // 1. Firebase Auth user
  let fbUser;
  try {
    fbUser = await adminAuth.getUserByEmail(EMAIL);
    fbUser = await adminAuth.updateUser(fbUser.uid, {
      password: PASSWORD,
      displayName: DISPLAY_NAME,
      emailVerified: true,
    });
  } catch {
    fbUser = await adminAuth.createUser({
      email: EMAIL,
      password: PASSWORD,
      displayName: DISPLAY_NAME,
      emailVerified: true,
    });
  }
  const uid = fbUser.uid;

  // 2. users
  await db
    .insert(users)
    .values({
      uid,
      email: EMAIL,
      displayName: DISPLAY_NAME,
      points: 2500,
      isAdmin: true,
    })
    .onConflictDoUpdate({
      target: users.uid,
      set: { email: EMAIL, displayName: DISPLAY_NAME, points: 2500, isAdmin: true },
    });

  // 3. registeredPlayers
  await db
    .insert(registeredPlayers)
    .values({
      copsUserId: COPS_USER_ID,
      ownerUid: uid,
      username: 'KatsuDemo',
      clanTag: 'TEST',
      clanName: 'CopsHub QA',
      regionTag: 'IN',
      consentGiven: true,
      isHidden: false,
      isStreamer: true,
      isVerified: true,
      verifiedMethod: 'dev_seed',
      verifiedAt: new Date(),
      currentRank: 11,
      highestRank: 11,
      currentMmr: 1642,
      globalPosition: 420,
      playerLevel: 85,
      rankedWins: 127,
      rankedLosses: 73,
      rankedKills: 2450,
      rankedDeaths: 1591,
      rankedAssists: 512,
    })
    .onConflictDoUpdate({
      target: registeredPlayers.copsUserId,
      set: {
        ownerUid: uid,
        username: 'KatsuDemo',
        clanTag: 'TEST',
        isStreamer: true,
        isVerified: true,
        currentRank: 11,
        currentMmr: 1642,
        rankedWins: 127,
        rankedLosses: 73,
        rankedKills: 2450,
        rankedDeaths: 1591,
      },
    });

  // 4. profileSnapshots (10 daily snapshots 1520 -> 1642, +36 MMR in last 24h)
  await db.delete(profileSnapshots).where(eq(profileSnapshots.copsUserId, COPS_USER_ID));
  const mmrCurve = [1520, 1534, 1548, 1555, 1570, 1582, 1591, 1598, 1606, 1642];
  const nowMs = Date.now();
  await db.insert(profileSnapshots).values(
    mmrCurve.map((mmr, idx) => {
      const daysAgo = 9 - idx;
      const dt = new Date(nowMs - daysAgo * 24 * 60 * 60 * 1000);
      return {
        copsUserId: COPS_USER_ID,
        snapshotDate: dt.toISOString().slice(0, 10),
        rank: 11,
        mmr,
        level: 85,
        wins: 118 + idx,
        losses: 70 + Math.floor(idx / 3),
        kills: 2300 + idx * 15,
        deaths: 1500 + idx * 9,
        assists: 480 + idx * 3,
        globalPosition: 420,
        createdAt: dt,
      };
    })
  );

  // 5. weaponSnapshots (6 top weapons)
  await db.delete(weaponSnapshots).where(eq(weaponSnapshots.copsUserId, COPS_USER_ID));
  const todayStr = new Date().toISOString().slice(0, 10);
  const topWeapons = [
    { weaponId: 1, kills: 840, headshots: 352, deaths: 410, shotsFired: 12400, shotsHit: 3720 }, // M4
    { weaponId: 2, kills: 690, headshots: 331, deaths: 340, shotsFired: 10800, shotsHit: 3132 }, // AK-47
    { weaponId: 18, kills: 410, headshots: 246, deaths: 190, shotsFired: 2100, shotsHit: 945 }, // URatio
    { weaponId: 10, kills: 290, headshots: 116, deaths: 150, shotsFired: 4500, shotsHit: 1350 }, // SG551
    { weaponId: 3, kills: 140, headshots: 67, deaths: 80, shotsFired: 1900, shotsHit: 608 }, // P250
    { weaponId: 16, kills: 80, headshots: 44, deaths: 45, shotsFired: 900, shotsHit: 342 }, // Deagle
  ];
  await db.insert(weaponSnapshots).values(
    topWeapons.map((w) => ({
      copsUserId: COPS_USER_ID,
      snapshotDate: todayStr,
      ...w,
    }))
  );

  // 6. matches + matchPlayers + playerMatchRatings (6 ranked matches over last 24h -> W W L W W)
  await db.delete(playerMatchRatings).where(eq(playerMatchRatings.copsUserId, COPS_USER_ID));
  await db.delete(matchPlayers).where(eq(matchPlayers.copsUserId, COPS_USER_ID));
  const nowSec = Math.floor(nowMs / 1000);
  const matchSpecs = [
    { id: 'dev_seed_m1', mapId: 1, won: true, s0: 13, s1: 8, k: 22, d: 13, a: 4, hoursAgo: 20 },
    { id: 'dev_seed_m2', mapId: 2, won: true, s0: 13, s1: 10, k: 24, d: 15, a: 5, hoursAgo: 16 },
    { id: 'dev_seed_m3', mapId: 3, won: true, s0: 13, s1: 7, k: 26, d: 11, a: 3, hoursAgo: 12 },
    { id: 'dev_seed_m4', mapId: 4, won: false, s0: 9, s1: 13, k: 16, d: 17, a: 2, hoursAgo: 8 },
    { id: 'dev_seed_m5', mapId: 1, won: true, s0: 13, s1: 9, k: 25, d: 14, a: 6, hoursAgo: 3 },
    { id: 'dev_seed_m6', mapId: 2, won: true, s0: 13, s1: 6, k: 21, d: 10, a: 4, hoursAgo: 1 },
  ];
  for (const m of matchSpecs) {
    const endedAt = nowSec - m.hoursAgo * 3600;
    const startedAt = endedAt - 1800;
    await db
      .insert(matches)
      .values({
        id: m.id,
        mapId: m.mapId,
        gameModeId: 1,
        scoreTeam0: m.s0,
        scoreTeam1: m.s1,
        startedAt,
        endedAt,
      })
      .onConflictDoNothing({ target: matches.id });

    await db.insert(matchPlayers).values({
      matchId: m.id,
      copsUserId: COPS_USER_ID,
      username: 'KatsuDemo',
      team: 0,
      won: m.won,
      kills: m.k,
      deaths: m.d,
      assists: m.a,
      damageDealt: m.k * 128,
    });

    await db.insert(playerMatchRatings).values({
      matchId: m.id,
      copsUserId: COPS_USER_ID,
      roundsPlayed: m.s0 + m.s1,
      copsRating: m.won ? 1.24 : 0.92,
      kpr: Number((m.k / (m.s0 + m.s1)).toFixed(2)),
      dpr: Number((m.d / (m.s0 + m.s1)).toFixed(2)),
      apr: Number((m.a / (m.s0 + m.s1)).toFixed(2)),
      adr: 92.5,
      endedAt,
    });
  }

  // 7. streamerProfiles
  const existingSp = await db
    .select()
    .from(streamerProfiles)
    .where(eq(streamerProfiles.userUid, uid))
    .limit(1);

  let streamerId: number;
  if (existingSp[0]) {
    await db
      .update(streamerProfiles)
      .set({
        copsUserId: COPS_USER_ID,
        displayName: 'KatsuDemo',
        isApproved: true,
        queueOpen: true,
        overlayToken: OVERLAY_TOKEN,
      })
      .where(eq(streamerProfiles.id, existingSp[0].id));
    streamerId = existingSp[0].id;
  } else {
    const [insertedSp] = await db
      .insert(streamerProfiles)
      .values({
        userUid: uid,
        copsUserId: COPS_USER_ID,
        displayName: 'KatsuDemo',
        region: 'IN',
        primaryPlatform: 'youtube',
        isApproved: true,
        queueOpen: true,
        overlayToken: OVERLAY_TOKEN,
      })
      .returning({ id: streamerProfiles.id });
    streamerId = insertedSp.id;
  }

  // 8. streamSessions (active live session started 2h ago, baselineMmr: 1606 -> +36 MMR)
  await db.delete(streamSessions).where(eq(streamSessions.copsUserId, COPS_USER_ID));
  await db.insert(streamSessions).values({
    copsUserId: COPS_USER_ID,
    ownerUid: uid,
    brandHandle: 'KatsuDemo',
    themeAccent: '#ff5733',
    goalTitle: 'ROAD TO ELITE OPS',
    goalTarget: 100,
    baselineMmr: 1606,
    isLive: true,
    startedAt: nowSec - 7200,
  });

  // 9. viewerQueues + viewerQueueEntries
  const existingQ = await db
    .select({ id: viewerQueues.id })
    .from(viewerQueues)
    .where(eq(viewerQueues.streamerId, streamerId));
  if (existingQ.length > 0) {
    await db
      .delete(viewerQueueEntries)
      .where(inArray(viewerQueueEntries.queueId, existingQ.map((q) => q.id)));
    await db.delete(viewerQueues).where(eq(viewerQueues.streamerId, streamerId));
  }

  const [queue] = await db
    .insert(viewerQueues)
    .values({
      streamerId,
      status: 'open',
      maxSlotsPerLobby: 4,
      cooldownGames: 1,
      roomCodeEncrypted: encryptRoomCode('COPS-7492'),
      roomNotes: 'Dev QA Lobby',
    })
    .returning({ id: viewerQueues.id });

  await db.insert(viewerQueueEntries).values([
    { queueId: queue.id, userUid: 'seed_v1', copsUserId: 99900211, ign: 'PickedAce', rankLabel: 'Master II', status: 'selected', selectedAt: new Date() },
    { queueId: queue.id, userUid: 'seed_v2', copsUserId: 99900212, ign: 'AlexOP', rankLabel: 'Diamond IV', status: 'waiting' },
    { queueId: queue.id, userUid: 'seed_v3', copsUserId: 99900213, ign: 'RohanCOPS', rankLabel: 'Platinum I', status: 'waiting' },
    { queueId: queue.id, userUid: 'seed_v4', copsUserId: 99900214, ign: 'SniperIND', rankLabel: 'Master I', status: 'waiting' },
    { queueId: queue.id, userUid: 'seed_v5', copsUserId: 99900215, ign: 'Viper99', rankLabel: 'Diamond II', status: 'waiting' },
  ]);

  // 10. hypeConfigs (65% + CUSTOM ROOM AT 100%)
  await db
    .insert(hypeConfigs)
    .values({
      streamerId,
      threshold: 25,
      unlockChallengeText: 'CUSTOM ROOM AT 100%',
    })
    .onConflictDoUpdate({
      target: hypeConfigs.streamerId,
      set: { unlockChallengeText: 'CUSTOM ROOM AT 100%' },
    });
  adjustHypePercent(streamerId, { setPercent: 65 });

  console.log(
    JSON.stringify(
      {
        email: EMAIL,
        password: PASSWORD,
        uid,
        copsUserId: COPS_USER_ID,
        streamerId,
        liveUrl: '/live/katsudemo',
        overlays: {
          stats: `/overlay/${COPS_USER_ID}?transparent=1`,
          alerts: `/overlay/alerts/${streamerId}?token=${encodeURIComponent(OVERLAY_TOKEN)}`,
          queue: `/overlay/queue/${streamerId}?token=${encodeURIComponent(OVERLAY_TOKEN)}`,
          hype: `/overlay/hype/${streamerId}?token=${encodeURIComponent(OVERLAY_TOKEN)}`,
        },
      },
      null,
      2
    )
  );
}

async function main() {
  assertGuards();
  if (IS_CLEAN) {
    await cleanTestAccount();
  } else {
    await seedTestAccount();
  }
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('seed-dev-test-account failed:', err);
    process.exit(1);
  });
