import 'dotenv/config';
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { eq, inArray } from 'drizzle-orm';

import {
  buildHourlyHeatmaps,
  buildSingleElimSeedOrder,
  generateSingleElimBracket,
  getNextBracketSlot,
  sanitizeTags,
  sanitizeText,
  shiftHeatmapToLocal,
  validateClipUrl,
  verifyTournamentMatchRoster,
} from '../src/lib/phase3Helpers.ts';

import { createPool, db } from '../src/db/index.ts';
import {
  matches,
  matchPlayers,
  registeredPlayers,
  tournamentMatches,
  tournamentPickems,
  tournaments,
  tournamentTeams,
  users,
  vaultEntries,
  vaultUpvotes,
} from '../src/db/schema.ts';
import { createVaultEntry, toggleVaultUpvote } from '../src/db/vault.ts';
import {
  advanceTournamentStage,
  createTournament,
  getTournamentDetail,
  registerTournamentTeam,
  submitTournamentPickem,
  verifyTournamentMatch,
} from '../src/db/tournaments.ts';

after(async () => {
  await createPool().end();
});

// ============================================================================
// 1. Clip URL Allowlist & Text/Tag Sanitization
// ============================================================================

test('validateClipUrl accepts allowed HTTPS clip hosts and extracts embed IDs', () => {
  const ytWatch = validateClipUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
  assert.equal(ytWatch.valid, true);
  assert.equal(ytWatch.provider, 'youtube');
  assert.equal(ytWatch.embedId, 'dQw4w9WgXcQ');

  const ytShort = validateClipUrl('https://youtu.be/abc123XYZ');
  assert.equal(ytShort.valid, true);
  assert.equal(ytShort.provider, 'youtube');
  assert.equal(ytShort.embedId, 'abc123XYZ');

  const twitchClip = validateClipUrl('https://clips.twitch.tv/FunClutchClip123');
  assert.equal(twitchClip.valid, true);
  assert.equal(twitchClip.provider, 'twitch');
  assert.equal(twitchClip.embedId, 'FunClutchClip123');

  const twitchChannelClip = validateClipUrl('https://www.twitch.tv/proplayer/clip/InsaneAce99');
  assert.equal(twitchChannelClip.valid, true);
  assert.equal(twitchChannelClip.provider, 'twitch');
  assert.equal(twitchChannelClip.embedId, 'InsaneAce99');

  const kick = validateClipUrl('https://kick.com/streamer/clips/clip_012345');
  assert.equal(kick.valid, true);
  assert.equal(kick.provider, 'kick');

  const medal = validateClipUrl('https://medal.tv/games/critical-ops/clips/abcdef123');
  assert.equal(medal.valid, true);
  assert.equal(medal.provider, 'medal');

  const streamable = validateClipUrl('https://streamable.com/xy12ab');
  assert.equal(streamable.valid, true);
  assert.equal(streamable.provider, 'streamable');
  assert.equal(streamable.embedId, 'xy12ab');
});

test('validateClipUrl rejects unsafe protocols, spoofing hosts, localhost, credentials, ports, and bare homepages', () => {
  const rejectedUrls = [
    'http://www.youtube.com/watch?v=dQw4w9WgXcQ',
    'javascript:alert(1)',
    'https://127.0.0.1/clip/123',
    'https://youtube.com.evil.com/watch?v=dQw4w9WgXcQ',
    'https://user:pass@youtube.com/watch?v=dQw4w9WgXcQ',
    'https://youtube.com:8443/watch?v=dQw4w9WgXcQ',
    'https://youtube.com/',
    'https://evil.example.org/video.mp4',
    '',
  ];

  for (const url of rejectedUrls) {
    const res = validateClipUrl(url);
    assert.equal(res.valid, false, `Expected rejection for URL: ${url}`);
  }
});

test('sanitizeText and sanitizeTags clean control chars and deduplicate tags', () => {
  assert.equal(sanitizeText('  Hello\u0000\n\tWorld  ', 50), 'Hello World');
  assert.equal(sanitizeText('abcdef', 3), 'abc');
  assert.equal(
    sanitizeTags(' 1v5, ACE!!, 1v5, Clutch-Round, a, b, c, d, e '),
    '1v5,ace,clutch-round,a,b,c'
  );
});

// ============================================================================
// 2. 24-Hour Queue Heatmap Bucketing & Local Timezone Shift
// ============================================================================

test('buildHourlyHeatmaps buckets UTC hours per region and computes peak + local shift wrapping', () => {
  const baseUtcDay = Date.UTC(2026, 5, 10, 0, 0, 0) / 1000;
  const rows = [
    { serverId: 10, startedAt: baseUtcDay + 22 * 3600 },
    { serverId: 10, startedAt: baseUtcDay + 22 * 3600 + 600 },
    { serverId: 10, startedAt: baseUtcDay + 23 * 3600 },
    { serverId: 20, startedAt: baseUtcDay + 22 * 3600 },
  ];

  const maps = buildHourlyHeatmaps(rows);
  assert.equal(maps.length, 3); // 'all', '10', '20'
  assert.equal(maps[0].regionKey, 'all');
  assert.equal(maps[0].totalMatches, 4);
  assert.equal(maps[0].peakHourUtc, 22);
  assert.equal(maps[0].peakMatches, 3);
  assert.equal(maps[0].hours[22].intensity, 100);

  // Shift UTC+5 (tzOffsetMinutes = -300 -> shiftHours = +5): UTC 22 wraps to local hour 3
  const shifted = shiftHeatmapToLocal(maps[0].hours, -300);
  assert.equal(shifted.length, 24);
  assert.equal(shifted[3].hourUtc, 22);
  assert.equal(shifted[3].matches, 3);
  assert.equal(shifted[4].hourUtc, 23);
  assert.equal(shifted[4].matches, 1);
});

// ============================================================================
// 3. Single-Elimination Bracket MMR Seeding & BYE Auto-Advance
// ============================================================================

test('generateSingleElimBracket seeds 6 teams into 8-slot bracket with #1 and #2 BYEs and finals separation', () => {
  const seedOrder8 = buildSingleElimSeedOrder(8);
  assert.deepEqual(seedOrder8, [1, 8, 4, 5, 2, 7, 3, 6]);

  const teams = [
    { id: 101, avgMmr: 1600 },
    { id: 102, avgMmr: 2400 }, // #1
    { id: 103, avgMmr: 2250 }, // #2
    { id: 104, avgMmr: 1950 }, // #4
    { id: 105, avgMmr: 2100 }, // #3
    { id: 106, avgMmr: 1750 }, // #5
  ];

  const bracket = generateSingleElimBracket(teams, 8);
  assert.equal(bracket.bracketSize, 8);
  assert.equal(bracket.totalRounds, 3);
  assert.equal(bracket.seededTeams[0].id, 102); // #1 seed
  assert.equal(bracket.seededTeams[1].id, 103); // #2 seed

  const r1 = bracket.matches.filter((m) => m.roundNumber === 1);
  const r2 = bracket.matches.filter((m) => m.roundNumber === 2);
  assert.equal(r1.length, 4);
  assert.equal(r2.length, 2);

  // Match 0 is #1 vs #8(BYE) -> #1 auto-advances to R2:M0 teamA
  assert.equal(r1[0].teamAId, 102);
  assert.equal(r1[0].teamBId, null);
  assert.equal(r1[0].status, 'verified');
  assert.equal(r1[0].winnerTeamId, 102);
  assert.equal(r2[0].teamAId, 102);

  // Match 2 is #2 vs #7(BYE) -> #2 auto-advances to R2:M1 teamA (opposite half -> only meets #1 in Finals)
  assert.equal(r1[2].teamAId, 103);
  assert.equal(r1[2].teamBId, null);
  assert.equal(r1[2].status, 'verified');
  assert.equal(r1[2].winnerTeamId, 103);
  assert.equal(r2[1].teamAId, 103);

  const nextFromSemi0 = getNextBracketSlot(2, 0);
  const nextFromSemi1 = getNextBracketSlot(2, 1);
  assert.deepEqual(nextFromSemi0, { nextRound: 3, nextMatchIndex: 0, slot: 'teamA' });
  assert.deepEqual(nextFromSemi1, { nextRound: 3, nextMatchIndex: 0, slot: 'teamB' });
});

// ============================================================================
// 4. Tournament Match Roster & Side Verification
// ============================================================================

test('verifyTournamentMatchRoster handles normal sides, reversed sides, low roster match, and draws', () => {
  const rosterA = [1, 2, 3, 4, 5];
  const rosterB = [11, 12, 13, 14, 15];

  // Normal orientation: Team A on side 0, Team B on side 1, Team A wins 13-9
  const normal = verifyTournamentMatchRoster({
    teamAId: 500,
    teamBId: 600,
    rosterA,
    rosterB,
    teamSize: 5,
    matchPlayers: [
      { copsUserId: 1, team: 0 },
      { copsUserId: 2, team: 0 },
      { copsUserId: 3, team: 0 },
      { copsUserId: 11, team: 1 },
      { copsUserId: 12, team: 1 },
      { copsUserId: 13, team: 1 },
    ],
    scoreTeam0: 13,
    scoreTeam1: 9,
    winningTeam: 0,
  });
  assert.equal(normal.ok, true);
  if (normal.ok) {
    assert.equal(normal.teamASide, 0);
    assert.equal(normal.scoreA, 13);
    assert.equal(normal.scoreB, 9);
    assert.equal(normal.winnerTeamId, 500);
  }

  // Reversed orientation: Team A on side 1, Team B on side 0, side 1 wins 13-11 -> Team A wins
  const reversed = verifyTournamentMatchRoster({
    teamAId: 500,
    teamBId: 600,
    rosterA,
    rosterB,
    teamSize: 5,
    matchPlayers: [
      { copsUserId: 1, team: 1 },
      { copsUserId: 2, team: 1 },
      { copsUserId: 3, team: 1 },
      { copsUserId: 11, team: 0 },
      { copsUserId: 12, team: 0 },
      { copsUserId: 13, team: 0 },
    ],
    scoreTeam0: 11,
    scoreTeam1: 13,
    winningTeam: 1,
  });
  assert.equal(reversed.ok, true);
  if (reversed.ok) {
    assert.equal(reversed.teamASide, 1);
    assert.equal(reversed.scoreA, 13);
    assert.equal(reversed.scoreB, 11);
    assert.equal(reversed.winnerTeamId, 500);
  }

  // Roster mismatch: only 2/5 of Team B present (need ceil(5/2) = 3)
  const lowRoster = verifyTournamentMatchRoster({
    teamAId: 500,
    teamBId: 600,
    rosterA,
    rosterB,
    teamSize: 5,
    matchPlayers: [
      { copsUserId: 1, team: 0 },
      { copsUserId: 2, team: 0 },
      { copsUserId: 3, team: 0 },
      { copsUserId: 11, team: 1 },
      { copsUserId: 12, team: 1 },
    ],
    scoreTeam0: 13,
    scoreTeam1: 5,
    winningTeam: 0,
  });
  assert.equal(lowRoster.ok, false);

  // Draw rejection when winningTeam is neither 0 nor 1 and scores are tied
  const draw = verifyTournamentMatchRoster({
    teamAId: 500,
    teamBId: 600,
    rosterA,
    rosterB,
    teamSize: 5,
    matchPlayers: [
      { copsUserId: 1, team: 0 },
      { copsUserId: 2, team: 0 },
      { copsUserId: 3, team: 0 },
      { copsUserId: 11, team: 1 },
      { copsUserId: 12, team: 1 },
      { copsUserId: 13, team: 1 },
    ],
    scoreTeam0: 12,
    scoreTeam1: 12,
    winningTeam: -1,
  });
  assert.equal(draw.ok, false);
});

// ============================================================================
// 5. Live PostgreSQL Transactional Tests (with strict finally cleanup)
// ============================================================================

test('Live DB: Vault atomic upvote toggle increments to 1 and decrements cleanly back to 0', async () => {
  const suffix = `t3a_${Date.now()}_${Math.floor(Math.random() * 10000)}`;
  const testUid = `test_uid_${suffix}`;
  const testCopsId = 980_000_000 + Math.floor(Math.random() * 1_000_000);
  let createdEntryId: number | null = null;

  try {
    await db.insert(users).values({
      uid: testUid,
      email: `${suffix}@test.local`,
      displayName: 'Vault Tester',
      points: 1000,
    });

    await db.insert(registeredPlayers).values({
      copsUserId: testCopsId,
      username: `VaultUser_${suffix.slice(-4)}`,
      ownerUid: testUid,
      isVerified: true,
    });

    const entry = await createVaultEntry(testUid, {
      entryType: 'clip',
      clipUrl: 'https://youtu.be/dQw4w9WgXcQ',
      title: 'Test 1v4 Clutch on Bureau',
      note: 'Automated transactional upvote test',
      tags: '1v4,clutch',
    });
    createdEntryId = entry.id;
    assert.equal(entry.upvoteCount, 0);

    const up = await toggleVaultUpvote(entry.id, testUid);
    assert.equal(up.upvoted, true);
    assert.equal(up.upvoteCount, 1);

    const down = await toggleVaultUpvote(entry.id, testUid);
    assert.equal(down.upvoted, false);
    assert.equal(down.upvoteCount, 0);
  } finally {
    if (createdEntryId !== null) {
      await db.delete(vaultUpvotes).where(eq(vaultUpvotes.entryId, createdEntryId));
      await db.delete(vaultEntries).where(eq(vaultEntries.id, createdEntryId));
    }
    await db.delete(registeredPlayers).where(eq(registeredPlayers.copsUserId, testCopsId));
    await db.delete(users).where(eq(users.uid, testUid));
  }
});

test('Live DB: Tournament Finals verification pays winning Pickem atomically with double-credit guard', async () => {
  const suffix = `cup_${Date.now()}_${Math.floor(Math.random() * 10000)}`;
  const orgUid = `org_${suffix}`;
  const capAUid = `capA_${suffix}`;
  const capBUid = `capB_${suffix}`;
  const voterUid = `voter_${suffix}`;
  const allUids = [orgUid, capAUid, capBUid, voterUid];

  const baseCops = 985_000_000 + Math.floor(Math.random() * 500_000);
  const copsA1 = baseCops + 1;
  const copsB1 = baseCops + 2;
  const localMatchId = `local_match_${suffix}`;
  let createdTournamentId: number | null = null;

  try {
    await db.insert(users).values([
      { uid: orgUid, email: `${orgUid}@test.local`, displayName: 'Org', points: 1000 },
      { uid: capAUid, email: `${capAUid}@test.local`, displayName: 'Cap A', points: 1000 },
      { uid: capBUid, email: `${capBUid}@test.local`, displayName: 'Cap B', points: 1000 },
      { uid: voterUid, email: `${voterUid}@test.local`, displayName: 'Voter', points: 1000 },
    ]);

    await db.insert(registeredPlayers).values([
      { copsUserId: copsA1, username: 'CapA_IGN', ownerUid: capAUid, isVerified: true, currentMmr: 2100 },
      { copsUserId: copsB1, username: 'CapB_IGN', ownerUid: capBUid, isVerified: true, currentMmr: 1900 },
    ]);

    // Seed local match + players so verifyTournamentMatch executes with ZERO external C-Ops API calls
    await db.insert(matches).values({
      id: localMatchId,
      gameType: 1,
      gameModeId: 1,
      serverId: 1,
      mapId: 1,
      winningTeam: 0,
      winCondition: 'rounds',
      scoreTeam0: 13,
      scoreTeam1: 7,
      factionTeam0: 0,
      factionTeam1: 1,
      startedAt: Math.floor(Date.now() / 1000) - 1800,
      endedAt: Math.floor(Date.now() / 1000) - 600,
    });
    await db.insert(matchPlayers).values([
      { matchId: localMatchId, copsUserId: copsA1, team: 0, won: true, kills: 24, deaths: 10, assists: 4 },
      { matchId: localMatchId, copsUserId: copsB1, team: 1, won: false, kills: 12, deaths: 18, assists: 2 },
    ]);

    const cup = await createTournament(orgUid, true, {
      title: `Phase3A Test Cup ${suffix.slice(-4)}`,
      maxTeams: 4,
      teamSize: 1,
      pickemRewardPoints: 450,
    });
    createdTournamentId = cup.id;

    const teamA = await registerTournamentTeam(cup.slug, capAUid, {
      name: 'Alpha Squad',
      tag: 'ALP',
      rosterCopsIds: [copsA1],
    });
    await registerTournamentTeam(cup.slug, capBUid, {
      name: 'Bravo Squad',
      tag: 'BRV',
      rosterCopsIds: [copsB1],
    });

    await advanceTournamentStage(cup.slug, orgUid, true, 'pickems_open');
    await submitTournamentPickem(cup.slug, voterUid, teamA.id);
    await advanceTournamentStage(cup.slug, orgUid, true, 'in_progress');

    const detailBefore = await getTournamentDetail(cup.slug, voterUid);
    assert.ok(detailBefore);
    assert.equal(detailBefore.matches.length, 1); // 2 teams => 1 Finals match
    const finalsMatch = detailBefore.matches[0];

    // 1st verification: completes tournament and pays out 450 pts to voterUid
    const res1 = await verifyTournamentMatch({
      slug: cup.slug,
      tournamentMatchId: finalsMatch.id,
      actorUid: capAUid,
      isAdmin: false,
      copsMatchId: localMatchId,
    });
    assert.equal(res1.verified, true);
    assert.equal(res1.winnerTeamId, teamA.id);
    assert.equal(res1.tournamentCompleted, true);
    assert.equal(res1.pickemWinnersPaid, 1);

    const [voterAfter1] = await db
      .select({ points: users.points })
      .from(users)
      .where(eq(users.uid, voterUid));
    assert.equal(voterAfter1.points, 1450);

    // 2nd verification attempt by organizer/admin must NOT double-credit points
    const res2 = await verifyTournamentMatch({
      slug: cup.slug,
      tournamentMatchId: finalsMatch.id,
      actorUid: orgUid,
      isAdmin: true,
      copsMatchId: localMatchId,
    });
    assert.equal(res2.verified, true);
    assert.equal(res2.pickemWinnersPaid, 0);

    const [voterAfter2] = await db
      .select({ points: users.points })
      .from(users)
      .where(eq(users.uid, voterUid));
    assert.equal(voterAfter2.points, 1450);
  } finally {
    if (createdTournamentId !== null) {
      await db.delete(tournamentPickems).where(eq(tournamentPickems.tournamentId, createdTournamentId));
      await db.delete(tournamentMatches).where(eq(tournamentMatches.tournamentId, createdTournamentId));
      await db.delete(tournamentTeams).where(eq(tournamentTeams.tournamentId, createdTournamentId));
      await db.delete(tournaments).where(eq(tournaments.id, createdTournamentId));
    }
    await db.delete(matchPlayers).where(eq(matchPlayers.matchId, localMatchId));
    await db.delete(matches).where(eq(matches.id, localMatchId));
    await db.delete(registeredPlayers).where(inArray(registeredPlayers.copsUserId, [copsA1, copsB1]));
    await db.delete(users).where(inArray(users.uid, allUids));
  }
});
