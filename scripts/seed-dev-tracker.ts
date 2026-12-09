import 'dotenv/config';
import { inArray, like, or } from 'drizzle-orm';
import { db } from '../src/db/index.ts';
import {
  clanMembersIndex,
  clans,
  lfgPosts,
  matches,
  matchPlayers,
  playerGoals,
  playerMatchRatings,
  playerMilestones,
  playerStreaks,
  profileSnapshots,
  registeredPlayers,
  squadMembers,
  squads,
  tournamentMatches,
  tournaments,
  tournamentTeams,
  users,
  weaponSnapshots,
} from '../src/db/schema.ts';

// Mandatory Safety Guards (Fail Closed)
if (process.env.ALLOW_DEV_SEED !== 'true') {
  console.error('ABORT: ALLOW_DEV_SEED must be exactly "true" to run this seeder.');
  process.exit(1);
}
if (process.env.NODE_ENV === 'production') {
  console.error('ABORT: Cannot run dev seeder when NODE_ENV === "production".');
  process.exit(1);
}

const QA_USER_UIDS = [
  'dev-qa-user-1',
  'dev-qa-user-2',
  'dev-qa-user-3',
  'dev-qa-user-4',
  'dev-qa-user-5',
  'dev-qa-user-6',
  'dev-qa-user-7',
];
const QA_COPS_IDS = [99900001, 99900002, 99900003, 99900004, 99900005, 99900006, 99900007, 99900008];
const QA_CLAN_IDS = [
  'dev-qa-clan-1',
  'dev-qa-clan-2',
  'dev-qa-clan-3',
  'dev-qa-clan-4',
  'dev-qa-clan-5',
  'dev-qa-clan-6',
];
const QA_SQUAD_SLUGS = ['dev-qa-alpha', 'dev-qa-bravo'];
const QA_TOURNAMENT_SLUGS = ['dev-qa-open-cup', 'dev-qa-live-cup'];

async function cleanSeedData() {
  console.log('Cleaning all dev-qa seeded rows...');

  // 1. Tournaments (cascades teams & matches, but delete explicitly in FK order)
  const existingTournaments = await db
    .select({ id: tournaments.id })
    .from(tournaments)
    .where(inArray(tournaments.slug, QA_TOURNAMENT_SLUGS));
  if (existingTournaments.length > 0) {
    const tIds = existingTournaments.map((t) => t.id);
    await db.delete(tournamentMatches).where(inArray(tournamentMatches.tournamentId, tIds));
    await db.delete(tournamentTeams).where(inArray(tournamentTeams.tournamentId, tIds));
    await db.delete(tournaments).where(inArray(tournaments.id, tIds));
  }

  // 2. Squads
  const existingSquads = await db
    .select({ id: squads.id })
    .from(squads)
    .where(inArray(squads.slug, QA_SQUAD_SLUGS));
  if (existingSquads.length > 0) {
    const sIds = existingSquads.map((s) => s.id);
    await db.delete(squadMembers).where(inArray(squadMembers.squadId, sIds));
    await db.delete(squads).where(inArray(squads.id, sIds));
  }

  // 3. LFG Posts
  await db.delete(lfgPosts).where(inArray(lfgPosts.copsUserId, QA_COPS_IDS));

  // 4. Clans
  await db.delete(clanMembersIndex).where(inArray(clanMembersIndex.clanId, QA_CLAN_IDS));
  await db.delete(clans).where(inArray(clans.id, QA_CLAN_IDS));

  // 5. Matches & Ratings
  await db
    .delete(playerMatchRatings)
    .where(
      or(
        like(playerMatchRatings.matchId, 'dev-qa-match-%'),
        like(playerMatchRatings.matchId, 'deadbeef-0000-4000-8000-0000000000%')
      )
    );
  await db
    .delete(matchPlayers)
    .where(
      or(
        like(matchPlayers.matchId, 'dev-qa-match-%'),
        like(matchPlayers.matchId, 'deadbeef-0000-4000-8000-0000000000%')
      )
    );
  await db
    .delete(matches)
    .where(
      or(
        like(matches.id, 'dev-qa-match-%'),
        like(matches.id, 'deadbeef-0000-4000-8000-0000000000%')
      )
    );

  // 6. Player Goals, Milestones, Streaks, Snapshots
  await db.delete(playerGoals).where(inArray(playerGoals.copsUserId, QA_COPS_IDS));
  await db.delete(playerMilestones).where(inArray(playerMilestones.copsUserId, QA_COPS_IDS));
  await db.delete(playerStreaks).where(inArray(playerStreaks.copsUserId, QA_COPS_IDS));
  await db.delete(weaponSnapshots).where(inArray(weaponSnapshots.copsUserId, QA_COPS_IDS));
  await db.delete(profileSnapshots).where(inArray(profileSnapshots.copsUserId, QA_COPS_IDS));

  // 7. Registered Players & Users
  await db.delete(registeredPlayers).where(inArray(registeredPlayers.copsUserId, QA_COPS_IDS));
  await db
    .delete(users)
    .where(or(inArray(users.uid, QA_USER_UIDS), like(users.email, '%@dev-qa.copshub.in')));

  console.log('Clean complete.');
}

async function seed() {
  const isClean = process.argv.includes('--clean');
  await cleanSeedData();
  if (isClean) {
    process.exit(0);
  }

  console.log('Seeding dev-qa Tracker data...');
  const now = new Date();
  const nowSec = Math.floor(now.getTime() / 1000);

  // 1. Users
  const userRows = QA_USER_UIDS.map((uid, idx) => ({
    uid,
    email: `player${idx + 1}@dev-qa.copshub.in`,
    displayName: `DEVQA Player ${idx + 1}`,
    role: 'user',
    pointsBalance: 1000 + idx * 100,
  }));
  await db.insert(users).values(userRows);

  // 2. Registered Players (8 players across IN, SG, EU, NA)
  const playerRows = [
    {
      copsUserId: 99900001,
      ownerUid: 'dev-qa-user-1',
      username: 'DEVQA_Apex',
      clanId: 'dev-qa-clan-1',
      clanTag: 'DQA1',
      clanName: 'DevQA Vanguard',
      regionTag: 'IN',
      isVerified: true,
      verifiedMethod: 'manual_qa',
      verifiedAt: now,
      currentSeasonNumber: 15,
      currentRank: 7, // Elite Ops
      highestRank: 7,
      currentMmr: 2140,
      globalPosition: 42,
      playerLevel: 120,
      rankedWins: 185,
      rankedLosses: 92,
      rankedKills: 4210,
      rankedDeaths: 2890,
      rankedAssists: 740,
      seasonRankedKills: 640,
      seasonRankedDeaths: 410,
      seasonRankedAssists: 120,
      seasonRankedWins: 32,
      seasonRankedLosses: 14,
      totalHeadshots: 1890,
      totalWeaponKills: 4210,
      bestWeaponName: 'M4',
      avgCopsRating: 1.28,
      consistencyScore: 86,
      consistencyTier: 'S',
      ratedMatchesCount: 24,
      lastMatchAt: nowSec - 1800,
      lastSyncedAt: now,
    },
    {
      copsUserId: 99900002,
      ownerUid: 'dev-qa-user-2',
      username: 'DEVQA_Singa',
      clanId: 'dev-qa-clan-1',
      clanTag: 'DQA1',
      clanName: 'DevQA Vanguard',
      regionTag: 'SG', // Verifies SEA filter
      isVerified: true,
      verifiedMethod: 'manual_qa',
      verifiedAt: now,
      currentSeasonNumber: 15,
      currentRank: 6, // Spec Ops
      highestRank: 6,
      currentMmr: 1920,
      globalPosition: 180,
      playerLevel: 98,
      rankedWins: 140,
      rankedLosses: 88,
      rankedKills: 3100,
      rankedDeaths: 2450,
      rankedAssists: 510,
      avgCopsRating: 1.15,
      ratedMatchesCount: 18,
      lastMatchAt: nowSec - 3600,
      lastSyncedAt: now,
    },
    {
      copsUserId: 99900003,
      ownerUid: 'dev-qa-user-3',
      username: '[DEVQ] UltraLongCriticalOpsName99', // Long-IGN overflow test
      clanId: 'dev-qa-clan-2',
      clanTag: 'DQA2',
      clanName: 'DevQA Titans',
      regionTag: 'EU',
      isVerified: false,
      currentSeasonNumber: 15,
      currentRank: 5, // Master
      highestRank: 5,
      currentMmr: 1760,
      globalPosition: 450,
      playerLevel: 85,
      rankedWins: 110,
      rankedLosses: 82,
      rankedKills: 2400,
      rankedDeaths: 2100,
      rankedAssists: 400,
      avgCopsRating: 1.08,
      ratedMatchesCount: 12,
      lastMatchAt: nowSec - 7200,
      lastSyncedAt: now,
    },
    {
      copsUserId: 99900004,
      ownerUid: 'dev-qa-user-4',
      username: 'DEVQA_North',
      clanId: 'dev-qa-clan-2',
      clanTag: 'DQA2',
      clanName: 'DevQA Titans',
      regionTag: 'NA',
      isVerified: true,
      currentSeasonNumber: 15,
      currentRank: 4, // Diamond
      highestRank: 4,
      currentMmr: 1580,
      globalPosition: 920,
      playerLevel: 70,
      rankedWins: 85,
      rankedLosses: 74,
      rankedKills: 1850,
      rankedDeaths: 1720,
      rankedAssists: 310,
      avgCopsRating: 1.02,
      ratedMatchesCount: 10,
      lastMatchAt: nowSec - 10800,
      lastSyncedAt: now,
    },
    {
      copsUserId: 99900005,
      ownerUid: 'dev-qa-user-5',
      username: 'DEVQA_Plat',
      clanId: 'dev-qa-clan-3',
      clanTag: 'DQA3',
      clanName: 'DevQA Phantoms',
      regionTag: 'IN',
      isVerified: false,
      currentSeasonNumber: 15,
      currentRank: 3, // Platinum
      highestRank: 3,
      currentMmr: 1390,
      globalPosition: 2100,
      playerLevel: 54,
      rankedWins: 62,
      rankedLosses: 59,
      rankedKills: 1320,
      rankedDeaths: 1290,
      rankedAssists: 210,
      avgCopsRating: 0.96,
      ratedMatchesCount: 8,
      lastMatchAt: nowSec - 14400,
      lastSyncedAt: now,
    },
    {
      copsUserId: 99900006,
      ownerUid: 'dev-qa-user-6',
      username: 'DEVQA_Gold',
      clanId: 'dev-qa-clan-3',
      clanTag: 'DQA3',
      clanName: 'DevQA Phantoms',
      regionTag: 'SG',
      isVerified: false,
      currentSeasonNumber: 15,
      currentRank: 2, // Gold
      highestRank: 2,
      currentMmr: 1180,
      globalPosition: 4500,
      playerLevel: 38,
      rankedWins: 40,
      rankedLosses: 45,
      rankedKills: 890,
      rankedDeaths: 950,
      rankedAssists: 140,
      avgCopsRating: 0.89,
      ratedMatchesCount: 6,
      lastMatchAt: nowSec - 18000,
      lastSyncedAt: now,
    },
    {
      copsUserId: 99900007,
      ownerUid: 'dev-qa-user-7',
      username: 'DEVQA_Unranked',
      clanId: 'dev-qa-clan-4',
      clanTag: 'DQA4',
      clanName: 'DevQA Rookies',
      regionTag: 'EU',
      isVerified: false,
      currentSeasonNumber: 15,
      currentRank: 0, // Unranked
      highestRank: 1,
      currentMmr: 950,
      globalPosition: 0,
      playerLevel: 15,
      rankedWins: 4,
      rankedLosses: 6,
      rankedKills: 95,
      rankedDeaths: 110,
      rankedAssists: 18,
      avgCopsRating: 0.82,
      ratedMatchesCount: 2,
      lastMatchAt: nowSec - 21600,
      lastSyncedAt: now,
    },
    {
      copsUserId: 99900008,
      ownerUid: null, // Unclaimed player for Claim CTA
      username: 'DEVQA_Unclaimed',
      clanId: 'dev-qa-clan-5',
      clanTag: 'DQA5',
      clanName: 'DevQA Solo',
      regionTag: 'NA',
      isVerified: false,
      currentSeasonNumber: 15,
      currentRank: 5, // Master
      highestRank: 5,
      currentMmr: 1710,
      globalPosition: 530,
      playerLevel: 76,
      rankedWins: 95,
      rankedLosses: 70,
      rankedKills: 2100,
      rankedDeaths: 1850,
      rankedAssists: 350,
      avgCopsRating: 1.05,
      ratedMatchesCount: 5,
      lastMatchAt: nowSec - 25200,
      lastSyncedAt: now,
    },
  ];
  await db.insert(registeredPlayers).values(playerRows);

  // 3. 14 Daily MMR Snapshots for 99900001 (rising trend)
  const snapshotRows = Array.from({ length: 14 }, (_, i) => {
    const d = new Date(now);
    d.setUTCDate(d.getUTCDate() - (13 - i));
    const dateStr = d.toISOString().slice(0, 10);
    return {
      copsUserId: 99900001,
      snapshotDate: dateStr,
      rank: i >= 10 ? 7 : 6,
      mmr: 1940 + i * 15,
      level: 115 + Math.floor(i / 3),
      wins: 171 + i,
      losses: 90 + Math.floor(i / 5),
      kills: 3900 + i * 24,
      deaths: 2700 + i * 14,
      assists: 690 + i * 4,
      globalPosition: 120 - i * 6,
    };
  });
  await db.insert(profileSnapshots).values(snapshotRows);

  // 4. Weapon Snapshot for 99900001 (10 weapons)
  const weaponsList = [
    { name: 'M4', kills: 1120, deaths: 540, headshots: 490 },
    { name: 'AK47', kills: 940, deaths: 510, headshots: 440 },
    { name: 'URatio', kills: 620, deaths: 280, headshots: 390 },
    { name: 'P250', kills: 380, deaths: 210, headshots: 180 },
    { name: 'GSR1911', kills: 310, deaths: 190, headshots: 140 },
    { name: 'MP7', kills: 260, deaths: 180, headshots: 85 },
    { name: 'SCARH', kills: 210, deaths: 150, headshots: 75 },
    { name: 'AUG', kills: 160, deaths: 120, headshots: 50 },
    { name: 'SG551', kills: 120, deaths: 95, headshots: 25 },
    { name: 'MR96', kills: 90, deaths: 65, headshots: 15 },
  ];
  await db.insert(weaponSnapshots).values({
    copsUserId: 99900001,
    snapshotDate: now.toISOString().slice(0, 10),
    gameType: 1, // Ranked
    weaponsJson: JSON.stringify(weaponsList),
    totalKills: 4210,
    totalHeadshots: 1890,
  });

  // 5. Goals, Milestones, and 4-win Streak for 99900001
  await db.insert(playerGoals).values([
    {
      userUid: 'dev-qa-user-1',
      copsUserId: 99900001,
      metric: 'mmr',
      targetValue: 2250,
      startValue: 1940,
      status: 'active',
    },
    {
      userUid: 'dev-qa-user-1',
      copsUserId: 99900001,
      metric: 'cops_rating',
      targetValue: 1.35,
      startValue: 1.15,
      status: 'active',
    },
  ]);
  await db.insert(playerMilestones).values([
    {
      copsUserId: 99900001,
      milestoneKey: 'ranked_kills_5000',
      label: '5,000 Ranked Kills',
      currentValue: 4210,
      targetValue: 5000,
    },
    {
      copsUserId: 99900001,
      milestoneKey: 'ranked_wins_150',
      label: '150 Ranked Wins',
      currentValue: 185,
      targetValue: 150,
      reachedAt: now,
    },
  ]);
  await db.insert(playerStreaks).values({
    copsUserId: 99900001,
    dailyPlayStreak: 6,
    bestDailyPlayStreak: 12,
    winStreak: 4,
    bestWinStreak: 7,
    lastMatchDate: now.toISOString().slice(0, 10),
  });

  // 6. 24 Archived Matches across 6 maps (Legacy=1, Grounded=2, Raid=3, Soar=4, Bureau=5, Plaza=6)
  // Includes Win (01), Loss (02), and Tied Draw 12-12 (03)
  const mapIds = [1, 2, 3, 4, 5, 6];
  const matchRows = [];
  const matchPlayerRows = [];
  const ratingRows = [];

  for (let i = 1; i <= 24; i++) {
    const pad = String(i).padStart(2, '0');
    const matchId = `deadbeef-0000-4000-8000-0000000000${pad}`;
    const mapId = mapIds[(i - 1) % mapIds.length];
    // Distribute across peak evening hours (18:00 - 23:00 UTC)
    const endedAt = nowSec - i * 3600;
    const startedAt = endedAt - 1400;

    let scoreTeam0 = 13;
    let scoreTeam1 = 8;
    let winningTeam = 0;
    let winCondition = 'elimination';

    if (i === 2) {
      // Loss for 99900001 (on team 0)
      scoreTeam0 = 9;
      scoreTeam1 = 13;
      winningTeam = 1;
    } else if (i === 3) {
      // Tied Draw 12 - 12
      scoreTeam0 = 12;
      scoreTeam1 = 12;
      winningTeam = -1;
      winCondition = 'draw';
    } else if (i % 4 === 0) {
      scoreTeam0 = 10;
      scoreTeam1 = 13;
      winningTeam = 1;
    }

    matchRows.push({
      id: matchId,
      gameType: 1, // Ranked
      gameModeId: 1, // Defuse
      serverId: (i % 4) + 1,
      mapId,
      seasonTag: 'current',
      winningTeam,
      winCondition,
      scoreTeam0,
      scoreTeam1,
      factionTeam0: 0, // Coalition
      factionTeam1: 1, // Breach
      startedAt,
      endedAt,
      lobbyAvgMmr: 1850 + (i % 5) * 40,
      lobbyMmrSampleCount: 4,
    });

    const team0Won = winningTeam === 0;
    const team1Won = winningTeam === 1;

    matchPlayerRows.push(
      {
        matchId,
        copsUserId: 99900001,
        username: 'DEVQA_Apex',
        team: 0,
        won: team0Won,
        kills: 22 + (i % 6),
        deaths: 12 + (i % 4),
        assists: 4,
        damageDealt: 2450,
        level: 120,
      },
      {
        matchId,
        copsUserId: 99900002,
        username: 'DEVQA_Singa',
        team: 0,
        won: team0Won,
        kills: 18,
        deaths: 14,
        assists: 5,
        damageDealt: 1980,
        level: 98,
      },
      {
        matchId,
        copsUserId: 99900003,
        username: '[DEVQ] UltraLongCriticalOpsName99',
        team: 1,
        won: team1Won,
        kills: 19,
        deaths: 16,
        assists: 3,
        damageDealt: 2100,
        level: 85,
      },
      {
        matchId,
        copsUserId: 99900004,
        username: 'DEVQA_North',
        team: 1,
        won: team1Won,
        kills: 15,
        deaths: 17,
        assists: 4,
        damageDealt: 1720,
        level: 70,
      }
    );

    const rounds = scoreTeam0 + scoreTeam1;
    ratingRows.push({
      matchId,
      copsUserId: 99900001,
      rounds,
      kpr: Number(((22 + (i % 6)) / rounds).toFixed(2)),
      dpr: Number(((12 + (i % 4)) / rounds).toFixed(2)),
      apr: Number((4 / rounds).toFixed(2)),
      adr: Number((2450 / rounds).toFixed(1)),
      rawRating: 1.24,
      lobbyAvgMmr: 1850,
      lobbyMultiplier: 1.03,
      finalRating: 1.28,
      isIncomplete: false,
    });
  }

  await db.insert(matches).values(matchRows);
  await db.insert(matchPlayers).values(matchPlayerRows);
  await db.insert(playerMatchRatings).values(ratingRows);

  // 7. 6 Clans with indexed member counts: 5, 3, 3, 2, 1, 1
  const clanRows = [
    { id: 'dev-qa-clan-1', tag: 'DQA1', name: 'DevQA Vanguard', region: 'IN', description: 'QA Clan 1 (5 members)' },
    { id: 'dev-qa-clan-2', tag: 'DQA2', name: 'DevQA Titans', region: 'EU', description: 'QA Clan 2 (3 members, higher Avg MMR)' },
    { id: 'dev-qa-clan-3', tag: 'DQA3', name: 'DevQA Phantoms', region: 'SG', description: 'QA Clan 3 (3 members, lower Avg MMR)' },
    { id: 'dev-qa-clan-4', tag: 'DQA4', name: 'DevQA Rookies', region: 'EU', description: 'QA Clan 4 (2 members)' },
    { id: 'dev-qa-clan-5', tag: 'DQA5', name: 'DevQA Solo', region: 'NA', description: 'QA Clan 5 (1 member)' },
    { id: 'dev-qa-clan-6', tag: 'DQA6', name: 'DevQA Echo', region: 'IN', description: 'QA Clan 6 (1 member)' },
  ];
  await db.insert(clans).values(clanRows);

  const clanMemberRows = [
    // Clan 1: 5 members
    { clanId: 'dev-qa-clan-1', copsUserId: '99900001', username: 'DEVQA_Apex', currentMmr: 2140, currentRank: 7, avgCopsRating: 1.28 },
    { clanId: 'dev-qa-clan-1', copsUserId: '99900002', username: 'DEVQA_Singa', currentMmr: 1920, currentRank: 6, avgCopsRating: 1.15 },
    { clanId: 'dev-qa-clan-1', copsUserId: '99900011', username: 'DEVQA_C1_3', currentMmr: 1800, currentRank: 5, avgCopsRating: 1.1 },
    { clanId: 'dev-qa-clan-1', copsUserId: '99900012', username: 'DEVQA_C1_4', currentMmr: 1750, currentRank: 5, avgCopsRating: 1.05 },
    { clanId: 'dev-qa-clan-1', copsUserId: '99900013', username: 'DEVQA_C1_5', currentMmr: 1700, currentRank: 4, avgCopsRating: 1.0 },
    // Clan 2: 3 members (Avg MMR 1850)
    { clanId: 'dev-qa-clan-2', copsUserId: '99900003', username: '[DEVQ] UltraLongCriticalOpsName99', currentMmr: 1900, currentRank: 5, avgCopsRating: 1.08 },
    { clanId: 'dev-qa-clan-2', copsUserId: '99900004', username: 'DEVQA_North', currentMmr: 1850, currentRank: 4, avgCopsRating: 1.02 },
    { clanId: 'dev-qa-clan-2', copsUserId: '99900021', username: 'DEVQA_C2_3', currentMmr: 1800, currentRank: 4, avgCopsRating: 1.0 },
    // Clan 3: 3 members (Avg MMR 1350 - tests tie-breaker)
    { clanId: 'dev-qa-clan-3', copsUserId: '99900005', username: 'DEVQA_Plat', currentMmr: 1400, currentRank: 3, avgCopsRating: 0.96 },
    { clanId: 'dev-qa-clan-3', copsUserId: '99900006', username: 'DEVQA_Gold', currentMmr: 1350, currentRank: 2, avgCopsRating: 0.89 },
    { clanId: 'dev-qa-clan-3', copsUserId: '99900031', username: 'DEVQA_C3_3', currentMmr: 1300, currentRank: 2, avgCopsRating: 0.88 },
    // Clan 4: 2 members
    { clanId: 'dev-qa-clan-4', copsUserId: '99900007', username: 'DEVQA_Unranked', currentMmr: 1100, currentRank: 0, avgCopsRating: 0.82 },
    { clanId: 'dev-qa-clan-4', copsUserId: '99900041', username: 'DEVQA_C4_2', currentMmr: 1150, currentRank: 1, avgCopsRating: 0.85 },
    // Clan 5: 1 member
    { clanId: 'dev-qa-clan-5', copsUserId: '99900008', username: 'DEVQA_Unclaimed', currentMmr: 1710, currentRank: 5, avgCopsRating: 1.05 },
    // Clan 6: 1 member
    { clanId: 'dev-qa-clan-6', copsUserId: '99900061', username: 'DEVQA_C6_1', currentMmr: 1200, currentRank: 2, avgCopsRating: 0.9 },
  ];
  await db.insert(clanMembersIndex).values(clanMemberRows);

  // 8. 4 Active LFG Posts across IN, SEA, EU, NA
  await db.insert(lfgPosts).values([
    {
      ownerUid: 'dev-qa-user-1',
      copsUserId: 99900001,
      username: 'DEVQA_Apex',
      rank: 7,
      mmr: 2140,
      role: 'IGL',
      region: 'IN',
      inputDevice: 'Touch',
      note: 'LFG Elite Ops ranked 5-stack, comms required.',
    },
    {
      ownerUid: 'dev-qa-user-2',
      copsUserId: 99900002,
      username: 'DEVQA_Singa',
      rank: 6,
      mmr: 1920,
      role: 'Entry',
      region: 'SEA',
      inputDevice: 'Touch',
      note: 'SEA ranked duo/trio, evening grind.',
    },
    {
      ownerUid: 'dev-qa-user-3',
      copsUserId: 99900003,
      username: '[DEVQ] UltraLongCriticalOpsName99',
      rank: 5,
      mmr: 1760,
      role: 'AWPer',
      region: 'EU',
      inputDevice: 'Touch',
      note: 'EU scrims & ranked.',
    },
    {
      ownerUid: 'dev-qa-user-4',
      copsUserId: 99900004,
      username: 'DEVQA_North',
      rank: 4,
      mmr: 1580,
      role: 'Support',
      region: 'NA',
      inputDevice: 'Touch',
      note: 'NA chill ranked.',
    },
  ]);

  // 9. 2 Squads (dev-qa-alpha, dev-qa-bravo)
  const insertedSquads = await db
    .insert(squads)
    .values([
      {
        name: 'DevQA Alpha',
        slug: 'dev-qa-alpha',
        inviteCode: 'DEVQA1',
        ownerUid: 'dev-qa-user-1',
      },
      {
        name: 'DevQA Bravo',
        slug: 'dev-qa-bravo',
        inviteCode: 'DEVQA2',
        ownerUid: 'dev-qa-user-2',
      },
    ])
    .returning();

  await db.insert(squadMembers).values([
    { squadId: insertedSquads[0].id, userUid: 'dev-qa-user-1', copsUserId: 99900001, role: 'owner' },
    { squadId: insertedSquads[0].id, userUid: 'dev-qa-user-2', copsUserId: 99900002, role: 'member' },
    { squadId: insertedSquads[1].id, userUid: 'dev-qa-user-2', copsUserId: 99900002, role: 'owner' },
    { squadId: insertedSquads[1].id, userUid: 'dev-qa-user-4', copsUserId: 99900004, role: 'member' },
  ]);

  // 10. 2 Tournaments (dev-qa-open-cup, dev-qa-live-cup)
  const insertedTournaments = await db
    .insert(tournaments)
    .values([
      {
        slug: 'dev-qa-open-cup',
        title: 'DevQA Open Cup',
        description: 'Open registration QA tournament.',
        organizerUid: 'dev-qa-user-1',
        status: 'registration',
        startsAt: new Date(now.getTime() + 86400000 * 3),
      },
      {
        slug: 'dev-qa-live-cup',
        title: 'DevQA Live Cup',
        description: 'Live bracket QA tournament.',
        organizerUid: 'dev-qa-user-1',
        status: 'in_progress',
        startsAt: new Date(now.getTime() - 3600000),
      },
    ])
    .returning();

  const liveTeams = await db
    .insert(tournamentTeams)
    .values([
      {
        tournamentId: insertedTournaments[1].id,
        name: 'Vanguard Five',
        tag: 'DQA1',
        captainUid: 'dev-qa-user-1',
        rosterCopsIdsJson: JSON.stringify([99900001, 99900002]),
        avgMmr: 2030,
        seed: 1,
      },
      {
        tournamentId: insertedTournaments[1].id,
        name: 'Titans Five',
        tag: 'DQA2',
        captainUid: 'dev-qa-user-3',
        rosterCopsIdsJson: JSON.stringify([99900003, 99900004]),
        avgMmr: 1670,
        seed: 2,
      },
    ])
    .returning();

  await db.insert(tournamentMatches).values({
    tournamentId: insertedTournaments[1].id,
    roundNumber: 1,
    matchIndex: 0,
    teamAId: liveTeams[0].id,
    teamBId: liveTeams[1].id,
    winnerTeamId: liveTeams[0].id,
    scoreA: 13,
    scoreB: 8,
    verifiedCopsMatchId: 'deadbeef-0000-4000-8000-000000000001',
    status: 'verified',
    verifiedAt: now,
  });

  console.log(
    JSON.stringify(
      {
        users: userRows.length,
        registeredPlayers: playerRows.length,
        profileSnapshots: snapshotRows.length,
        weaponSnapshots: 1,
        playerGoals: 2,
        playerMilestones: 2,
        playerStreaks: 1,
        matches: matchRows.length,
        matchPlayers: matchPlayerRows.length,
        playerMatchRatings: ratingRows.length,
        clans: clanRows.length,
        clanMembersIndex: clanMemberRows.length,
        lfgPosts: 4,
        squads: insertedSquads.length,
        tournaments: insertedTournaments.length,
        tournamentTeams: liveTeams.length,
        tournamentMatches: 1,
      },
      null,
      2
    )
  );
  console.log('Seed complete!');
  process.exit(0);
}

seed().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
