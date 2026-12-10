import 'dotenv/config';
import { and, eq, inArray, like, or } from 'drizzle-orm';
import { createPool, db } from '../src/db/index.ts';
import {
  alertEvents,
  hypeConfigs,
  matchPlayers,
  matches,
  profileSnapshots,
  registeredPlayers,
  streamSessions,
  streamerLiveState,
  streamerProfiles,
  users,
  viewerQueueEntries,
  viewerQueues,
} from '../src/db/schema.ts';
import { encryptRoomCode } from '../src/lib/roomCrypto.ts';

const QA_STREAMER_UID = 'qa-test-uid';
const QA_VIEWER_UID = 'qa-viewer-uid';
const QA_WAITING_UID = 'qa-waiting-uid';
const QA_UIDS = [QA_STREAMER_UID, QA_VIEWER_UID, QA_WAITING_UID];

const QA_STREAMER_COPS_ID = 99900101;
const QA_VIEWER_COPS_ID = 99900102;
const QA_WAITING_COPS_ID = 99900103;
const QA_COPS_IDS = [QA_STREAMER_COPS_ID, QA_VIEWER_COPS_ID, QA_WAITING_COPS_ID];

const QA_OVERLAY_TOKEN = 'qa-dev-overlay-token-0123456789abcdef';
const QA_ROOM_CODE = 'QA-ROOM-7492';
const QA_MATCH_IDS = ['qa-seed-match-001', 'qa-seed-match-002', 'qa-seed-match-003'];

function assertDevSeedAllowed(): void {
  const allowSeed = process.env.ALLOW_DEV_SEED === 'true';
  const notProd = process.env.NODE_ENV !== 'production';
  const hasSecret = Boolean(process.env.ROOM_CODE_SECRET?.trim());

  if (!allowSeed || !notProd || !hasSecret) {
    console.error(
      JSON.stringify({
        ok: false,
        error:
          'Refusing to run dev seeder: requires ALLOW_DEV_SEED=true, NODE_ENV!=production, and non-empty ROOM_CODE_SECRET.',
        checks: {
          ALLOW_DEV_SEED: allowSeed,
          NODE_ENV_NOT_PRODUCTION: notProd,
          ROOM_CODE_SECRET_SET: hasSecret,
        },
      })
    );
    process.exit(1);
  }
}

async function cleanQaData(): Promise<{
  deletedUsers: number;
  deletedPlayers: number;
  deletedMatches: number;
}> {
  const qaStreamers = await db
    .select({ id: streamerProfiles.id })
    .from(streamerProfiles)
    .where(inArray(streamerProfiles.userUid, QA_UIDS));
  const qaStreamerIds = qaStreamers.map((s) => s.id);

  if (qaStreamerIds.length > 0) {
    const qaQueues = await db
      .select({ id: viewerQueues.id })
      .from(viewerQueues)
      .where(inArray(viewerQueues.streamerId, qaStreamerIds));
    const qaQueueIds = qaQueues.map((q) => q.id);

    if (qaQueueIds.length > 0) {
      await db.delete(viewerQueueEntries).where(inArray(viewerQueueEntries.queueId, qaQueueIds));
    }
    await db.delete(viewerQueueEntries).where(inArray(viewerQueueEntries.userUid, QA_UIDS));
    await db.delete(viewerQueues).where(inArray(viewerQueues.streamerId, qaStreamerIds));
    await db.delete(hypeConfigs).where(inArray(hypeConfigs.streamerId, qaStreamerIds));
    await db.delete(streamerLiveState).where(inArray(streamerLiveState.streamerId, qaStreamerIds));
    await db
      .delete(alertEvents)
      .where(
        or(
          inArray(alertEvents.streamerId, qaStreamerIds),
          inArray(alertEvents.copsUserId, QA_COPS_IDS),
          like(alertEvents.dedupeKey, 'qa:%')
        )
      );
  } else {
    await db.delete(viewerQueueEntries).where(inArray(viewerQueueEntries.userUid, QA_UIDS));
    await db
      .delete(alertEvents)
      .where(or(inArray(alertEvents.copsUserId, QA_COPS_IDS), like(alertEvents.dedupeKey, 'qa:%')));
  }

  await db
    .delete(streamSessions)
    .where(
      or(
        inArray(streamSessions.ownerUid, QA_UIDS),
        inArray(streamSessions.copsUserId, QA_COPS_IDS)
      )
    );
  await db.delete(streamerProfiles).where(inArray(streamerProfiles.userUid, QA_UIDS));
  await db.delete(profileSnapshots).where(inArray(profileSnapshots.copsUserId, QA_COPS_IDS));
  await db
    .delete(matchPlayers)
    .where(
      or(
        inArray(matchPlayers.matchId, QA_MATCH_IDS),
        inArray(matchPlayers.copsUserId, QA_COPS_IDS)
      )
    );
  const deletedMatches = await db
    .delete(matches)
    .where(inArray(matches.id, QA_MATCH_IDS))
    .returning({ id: matches.id });
  const deletedPlayers = await db
    .delete(registeredPlayers)
    .where(
      or(
        inArray(registeredPlayers.copsUserId, QA_COPS_IDS),
        inArray(registeredPlayers.ownerUid, QA_UIDS)
      )
    )
    .returning({ id: registeredPlayers.id });
  const deletedUsers = await db
    .delete(users)
    .where(inArray(users.uid, QA_UIDS))
    .returning({ uid: users.uid });

  return {
    deletedUsers: deletedUsers.length,
    deletedPlayers: deletedPlayers.length,
    deletedMatches: deletedMatches.length,
  };
}

async function seedQaData() {
  const now = new Date();
  const nowSec = Math.floor(now.getTime() / 1000);
  const today = now.toISOString().slice(0, 10);
  const yesterday = new Date(now.getTime() - 86_400 * 1000).toISOString().slice(0, 10);

  // Clean existing QA rows first so re-running stays deterministic and qa-viewer-uid starts unjoined
  await cleanQaData();

  // 1. Seed QA users
  await db.insert(users).values([
    {
      uid: QA_STREAMER_UID,
      email: 'qa@copshub.in',
      displayName: 'QA Streamer',
      points: 5000,
      isAdmin: false,
    },
    {
      uid: QA_VIEWER_UID,
      email: 'qa-viewer@copshub.in',
      displayName: 'QA Viewer',
      points: 2500,
      isAdmin: false,
    },
    {
      uid: QA_WAITING_UID,
      email: 'qa-waiting@copshub.in',
      displayName: 'QA Waiting',
      points: 1500,
      isAdmin: false,
    },
  ]);

  // 2. Seed registeredPlayers
  await db.insert(registeredPlayers).values([
    {
      copsUserId: QA_STREAMER_COPS_ID,
      ownerUid: QA_STREAMER_UID,
      username: 'QA_Streamer',
      clanTag: 'QA',
      clanName: 'CopsHub QA Squad',
      regionTag: 'IN',
      consentGiven: true,
      isHidden: false,
      isStreamer: true,
      isVerified: true,
      verifiedMethod: 'dev_seed',
      verifiedAt: now,
      syncPriority: 'active',
      currentSeasonNumber: 14,
      currentRank: 7,
      highestRank: 8,
      currentMmr: 2050,
      globalPosition: 42,
      playerLevel: 120,
      rankedWins: 42,
      rankedLosses: 20,
      rankedKills: 840,
      rankedDeaths: 525,
      rankedAssists: 165,
      seasonRankedWins: 42,
      seasonRankedLosses: 20,
      seasonRankedKills: 840,
      seasonRankedDeaths: 525,
      seasonRankedAssists: 165,
      totalHeadshots: 405,
      totalWeaponKills: 840,
      bestWeaponName: 'AK-47',
      avgCopsRating: 1.24,
      consistencyScore: 82,
      consistencyTier: 'Consistent',
      ratedMatchesCount: 3,
      lastMatchAt: nowSec - 600,
      lastSyncedAt: now,
    },
    {
      copsUserId: QA_VIEWER_COPS_ID,
      ownerUid: QA_VIEWER_UID,
      username: 'QA_Viewer',
      regionTag: 'IN',
      consentGiven: true,
      isHidden: false,
      isStreamer: false,
      isVerified: true,
      verifiedMethod: 'dev_seed',
      verifiedAt: now,
      syncPriority: 'normal',
      currentSeasonNumber: 14,
      currentRank: 5,
      highestRank: 6,
      currentMmr: 1680,
      globalPosition: 0,
      playerLevel: 65,
      rankedWins: 25,
      rankedLosses: 19,
      rankedKills: 490,
      rankedDeaths: 410,
      rankedAssists: 95,
      seasonRankedWins: 25,
      seasonRankedLosses: 19,
      seasonRankedKills: 490,
      seasonRankedDeaths: 410,
      seasonRankedAssists: 95,
      totalHeadshots: 190,
      totalWeaponKills: 490,
      bestWeaponName: 'M4',
      lastMatchAt: nowSec - 1800,
      lastSyncedAt: now,
    },
    {
      copsUserId: QA_WAITING_COPS_ID,
      ownerUid: QA_WAITING_UID,
      username: 'QA_Waiting',
      regionTag: 'IN',
      consentGiven: true,
      isHidden: false,
      isStreamer: false,
      isVerified: true,
      verifiedMethod: 'dev_seed',
      verifiedAt: now,
      syncPriority: 'normal',
      currentSeasonNumber: 14,
      currentRank: 4,
      highestRank: 5,
      currentMmr: 1520,
      globalPosition: 0,
      playerLevel: 50,
      rankedWins: 18,
      rankedLosses: 16,
      rankedKills: 320,
      rankedDeaths: 310,
      rankedAssists: 70,
      seasonRankedWins: 18,
      seasonRankedLosses: 16,
      seasonRankedKills: 320,
      seasonRankedDeaths: 310,
      seasonRankedAssists: 70,
      totalHeadshots: 120,
      totalWeaponKills: 320,
      bestWeaponName: 'AUG',
      lastSyncedAt: now,
    },
  ]);

  // 3. Seed approved streamerProfiles for qa-test-uid with deterministic overlayToken
  const [streamer] = await db
    .insert(streamerProfiles)
    .values({
      userUid: QA_STREAMER_UID,
      copsUserId: QA_STREAMER_COPS_ID,
      displayName: 'QA_Streamer',
      bio: 'QA verification streamer profile for CopsHub Studio & OBS overlays.',
      languages: JSON.stringify(['EN', 'HI']),
      region: 'IN',
      primaryPlatform: 'youtube',
      youtubeHandle: 'QA_Streamer',
      isApproved: true,
      isFeatured: false,
      queueOpen: true,
      overlayToken: QA_OVERLAY_TOKEN,
    })
    .returning();

  // 4. Seed streamerLiveState
  await db.insert(streamerLiveState).values({
    streamerId: streamer.id,
    isLive: true,
    platform: 'youtube',
    streamTitle: 'QA Ranked Grind — Road to Spec Ops',
    streamUrl: 'https://www.youtube.com/@QA_Streamer/live',
    gameVerified: true,
    viewerCount: 42,
    startedAt: new Date(now.getTime() - 3600 * 1000),
    lastSeenLiveAt: now,
    manualExpiresAt: new Date(now.getTime() + 4 * 3600 * 1000),
    lastCheckedAt: now,
  });

  // 5. Seed active streamSessions
  const [session] = await db
    .insert(streamSessions)
    .values({
      ownerUid: QA_STREAMER_UID,
      copsUserId: QA_STREAMER_COPS_ID,
      streamerId: streamer.id,
      streamerName: 'QA_Streamer',
      brandHandle: '@QA_Streamer',
      themeAccent: '#F59E0B',
      goalTitle: '100 Kills This Stream',
      goalTarget: 100,
      isLive: true,
      startedAt: nowSec - 3600,
      platform: 'youtube',
      streamTitle: 'QA Ranked Grind — Road to Spec Ops',
      vodUrl: 'https://www.youtube.com/@QA_Streamer/live',
      baselineMmr: 2050,
      baselineRank: 7,
      baselineWins: 42,
      baselineLosses: 20,
      baselineKills: 840,
      baselineDeaths: 525,
    })
    .returning();

  // 6. Seed profileSnapshots
  await db.insert(profileSnapshots).values([
    {
      copsUserId: QA_STREAMER_COPS_ID,
      snapshotDate: yesterday,
      rank: 7,
      mmr: 2012,
      level: 119,
      wins: 40,
      losses: 19,
      kills: 801,
      deaths: 500,
      assists: 155,
      globalPosition: 49,
    },
    {
      copsUserId: QA_STREAMER_COPS_ID,
      snapshotDate: today,
      rank: 7,
      mmr: 2050,
      level: 120,
      wins: 42,
      losses: 20,
      kills: 840,
      deaths: 525,
      assists: 165,
      globalPosition: 42,
    },
  ]);

  // 7. Seed sample matches & matchPlayers inside the active stream session window
  await db.insert(matches).values([
    {
      id: QA_MATCH_IDS[0],
      gameType: 1,
      gameModeId: 15773, // Defuse
      serverId: 1,
      mapId: 619, // Bureau
      seasonTag: 'S14',
      winningTeam: 0,
      winCondition: 'rounds',
      scoreTeam0: 13,
      scoreTeam1: 9,
      startedAt: nowSec - 3100,
      endedAt: nowSec - 2400,
      lobbyAvgMmr: 2035,
      lobbyMmrSampleCount: 10,
    },
    {
      id: QA_MATCH_IDS[1],
      gameType: 1,
      gameModeId: 15773,
      serverId: 1,
      mapId: 615, // Plaza
      seasonTag: 'S14',
      winningTeam: 1,
      winCondition: 'rounds',
      scoreTeam0: 10,
      scoreTeam1: 13,
      startedAt: nowSec - 2200,
      endedAt: nowSec - 1500,
      lobbyAvgMmr: 2045,
      lobbyMmrSampleCount: 10,
    },
    {
      id: QA_MATCH_IDS[2],
      gameType: 1,
      gameModeId: 15773,
      serverId: 1,
      mapId: 613, // Canals
      seasonTag: 'S14',
      winningTeam: 0,
      winCondition: 'rounds',
      scoreTeam0: 13,
      scoreTeam1: 7,
      startedAt: nowSec - 1300,
      endedAt: nowSec - 600,
      lobbyAvgMmr: 2055,
      lobbyMmrSampleCount: 10,
    },
  ]);

  await db.insert(matchPlayers).values([
    {
      matchId: QA_MATCH_IDS[0],
      copsUserId: QA_STREAMER_COPS_ID,
      username: 'QA_Streamer',
      team: 0,
      won: true,
      kills: 24,
      deaths: 14,
      assists: 5,
      damageDealt: 2380,
      inputDeviceFlags: 2,
      level: 120,
    },
    {
      matchId: QA_MATCH_IDS[1],
      copsUserId: QA_STREAMER_COPS_ID,
      username: 'QA_Streamer',
      team: 0,
      won: false,
      kills: 19,
      deaths: 17,
      assists: 4,
      damageDealt: 1950,
      inputDeviceFlags: 2,
      level: 120,
    },
    {
      matchId: QA_MATCH_IDS[2],
      copsUserId: QA_STREAMER_COPS_ID,
      username: 'QA_Streamer',
      team: 0,
      won: true,
      kills: 27,
      deaths: 12,
      assists: 6,
      damageDealt: 2740,
      inputDeviceFlags: 2,
      level: 120,
    },
  ]);

  // 8. Seed open viewerQueues with encrypted QA-ROOM-7492
  const [queue] = await db
    .insert(viewerQueues)
    .values({
      streamerId: streamer.id,
      status: 'open',
      maxSlotsPerLobby: 4,
      cooldownGames: 1,
      roomCodeEncrypted: encryptRoomCode(QA_ROOM_CODE),
      roomNotes: 'QA Custom Defuse Lobby — wait in queue for pull',
      roundCounter: 1,
    })
    .returning();

  // 9. Seed hypeConfigs
  await db.insert(hypeConfigs).values({
    streamerId: streamer.id,
    threshold: 100,
    unlockChallengeText: 'Chat Unlocked: Deagle Only Next Round!',
  });

  // 10. Seed qa-waiting-uid in viewerQueueEntries ('waiting'); qa-viewer-uid remains UNJOINED initially!
  const [waitingEntry] = await db
    .insert(viewerQueueEntries)
    .values({
      queueId: queue.id,
      userUid: QA_WAITING_UID,
      copsUserId: QA_WAITING_COPS_ID,
      ign: 'QA_Waiting',
      status: 'waiting',
      priorityScore: 0,
      gamesPlayedToday: 0,
      cooldownUntilRound: 0,
    })
    .returning();

  // Verify qa-viewer-uid is NOT in viewerQueueEntries
  const viewerCheck = await db
    .select({ id: viewerQueueEntries.id })
    .from(viewerQueueEntries)
    .where(and(eq(viewerQueueEntries.queueId, queue.id), eq(viewerQueueEntries.userUid, QA_VIEWER_UID)));

  return {
    ok: true,
    action: 'seed',
    streamer: {
      streamerId: streamer.id,
      uid: QA_STREAMER_UID,
      copsUserId: QA_STREAMER_COPS_ID,
      displayName: streamer.displayName,
      overlayToken: QA_OVERLAY_TOKEN,
      isApproved: streamer.isApproved,
    },
    session: {
      sessionId: session.id,
      isLive: session.isLive,
      baselineMmr: session.baselineMmr,
    },
    queue: {
      queueId: queue.id,
      status: queue.status,
      roomCodeSeeded: true,
      waitingEntryId: waitingEntry.id,
      qaViewerJoinedInitially: viewerCheck.length > 0,
    },
    accounts: {
      streamer: { uid: QA_STREAMER_UID, copsUserId: QA_STREAMER_COPS_ID, token: 'qa-dev-token' },
      viewer: { uid: QA_VIEWER_UID, copsUserId: QA_VIEWER_COPS_ID, token: 'qa-viewer-token' },
      waiting: { uid: QA_WAITING_UID, copsUserId: QA_WAITING_COPS_ID },
    },
    matchesSeeded: QA_MATCH_IDS.length,
  };
}

async function main() {
  assertDevSeedAllowed();
  const isClean = process.argv.includes('--clean');
  const pool = createPool();
  try {
    if (isClean) {
      const cleaned = await cleanQaData();
      console.log(JSON.stringify({ ok: true, action: 'clean', ...cleaned }, null, 2));
    } else {
      const summary = await seedQaData();
      console.log(JSON.stringify(summary, null, 2));
    }
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error(
    JSON.stringify({
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    })
  );
  process.exit(1);
});
