import { relations } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  pgTable,
  real,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name').notNull().default('Player'),
  youtubeHandle: text('youtube_handle'),
  discordHandle: text('discord_handle'),
  points: integer('points').notNull().default(1000),
  isAdmin: boolean('is_admin').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const registeredPlayers = pgTable(
  'registered_players',
  {
    id: serial('id').primaryKey(),
    copsUserId: integer('cops_user_id').notNull().unique(),
    ownerUid: text('owner_uid').references(() => users.uid, { onDelete: 'set null' }),
    username: text('username').notNull(),
    clanTag: text('clan_tag'),
    clanName: text('clan_name'),
    regionTag: text('region_tag').notNull().default('IN'),
    consentGiven: boolean('consent_given').notNull().default(true),
    isHidden: boolean('is_hidden').notNull().default(false),
    isStreamer: boolean('is_streamer').notNull().default(false),
    isVerified: boolean('is_verified').notNull().default(false),
    verifiedMethod: text('verified_method'),
    verifiedAt: timestamp('verified_at'),
    syncPriority: text('sync_priority').notNull().default('normal'),
    currentSeasonNumber: integer('current_season_number').notNull().default(0),
    currentRank: integer('current_rank').notNull().default(0),
    highestRank: integer('highest_rank').notNull().default(0),
    currentMmr: integer('current_mmr').notNull().default(0),
    globalPosition: integer('global_position').notNull().default(0),
    playerLevel: integer('player_level').notNull().default(1),
    rankedWins: integer('ranked_wins').notNull().default(0),
    rankedLosses: integer('ranked_losses').notNull().default(0),
    rankedKills: integer('ranked_kills').notNull().default(0),
    rankedDeaths: integer('ranked_deaths').notNull().default(0),
    rankedAssists: integer('ranked_assists').notNull().default(0),
    // Current-season-only exact stats (for chat bot & current season displays)
    seasonRankedKills: integer('season_ranked_kills').notNull().default(0),
    seasonRankedDeaths: integer('season_ranked_deaths').notNull().default(0),
    seasonRankedAssists: integer('season_ranked_assists').notNull().default(0),
    seasonRankedWins: integer('season_ranked_wins').notNull().default(0),
    seasonRankedLosses: integer('season_ranked_losses').notNull().default(0),
    seasonCasualKills: integer('season_casual_kills').notNull().default(0),
    seasonCasualDeaths: integer('season_casual_deaths').notNull().default(0),
    seasonCasualAssists: integer('season_casual_assists').notNull().default(0),
    seasonCasualWins: integer('season_casual_wins').notNull().default(0),
    seasonCasualLosses: integer('season_casual_losses').notNull().default(0),
    totalHeadshots: integer('total_headshots').notNull().default(0),
    totalWeaponKills: integer('total_weapon_kills').notNull().default(0),
    bestWeaponName: text('best_weapon_name'),
    possibleGap: boolean('possible_gap').notNull().default(false),
    openToInvites: boolean('open_to_invites').notNull().default(true),
    avgCopsRating: real('avg_cops_rating'),
    consistencyScore: integer('consistency_score'),
    consistencyTier: text('consistency_tier'),
    ratedMatchesCount: integer('rated_matches_count').notNull().default(0),
    lastMatchAt: integer('last_match_at'),
    lastSyncedAt: timestamp('last_synced_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_registered_players_mmr').on(table.currentMmr),
    index('idx_registered_players_region').on(table.regionTag),
  ]
);

export const matches = pgTable(
  'matches',
  {
    id: text('id').primaryKey(),
    gameType: integer('game_type').notNull(),
    gameModeId: integer('game_mode_id').notNull(),
    serverId: integer('server_id').notNull().default(0),
    mapId: integer('map_id').notNull(),
    seasonTag: text('season_tag').notNull().default('current'),
    winningTeam: integer('winning_team').notNull().default(0),
    winCondition: text('win_condition').notNull().default(''),
    scoreTeam0: integer('score_team_0').notNull().default(0),
    scoreTeam1: integer('score_team_1').notNull().default(0),
    factionTeam0: integer('faction_team_0').notNull().default(0),
    factionTeam1: integer('faction_team_1').notNull().default(1),
    startedAt: integer('started_at').notNull(),
    endedAt: integer('ended_at').notNull(),
    replayId: text('replay_id'),
    lobbyAvgMmr: integer('lobby_avg_mmr'),
    lobbyMmrSampleCount: integer('lobby_mmr_sample_count').notNull().default(0),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_matches_ended_at').on(table.endedAt)]
);

export const matchPlayers = pgTable(
  'match_players',
  {
    id: serial('id').primaryKey(),
    matchId: text('match_id')
      .notNull()
      .references(() => matches.id, { onDelete: 'cascade' }),
    copsUserId: integer('cops_user_id').notNull(),
    username: text('username'),
    team: integer('team').notNull(),
    won: boolean('won').notNull().default(false),
    kills: integer('kills').notNull().default(0),
    deaths: integer('deaths').notNull().default(0),
    assists: integer('assists').notNull().default(0),
    damageDealt: integer('damage_dealt').notNull().default(0),
    inputDeviceFlags: integer('input_device_flags').notNull().default(0),
    leftMatch: boolean('left_match').notNull().default(false),
    leaveReason: text('leave_reason'),
    level: integer('level').notNull().default(1),
    matchPresence: real('match_presence').notNull().default(1),
    partyKey: text('party_key'),
  },
  (table) => [
    uniqueIndex('uq_match_players_match_user').on(table.matchId, table.copsUserId),
    index('idx_match_players_cops_user').on(table.copsUserId),
  ]
);

export const profileSnapshots = pgTable(
  'profile_snapshots',
  {
    id: serial('id').primaryKey(),
    copsUserId: integer('cops_user_id').notNull(),
    snapshotDate: text('snapshot_date').notNull(),
    rank: integer('rank').notNull().default(0),
    mmr: integer('mmr').notNull().default(0),
    level: integer('level').notNull().default(1),
    wins: integer('wins').notNull().default(0),
    losses: integer('losses').notNull().default(0),
    kills: integer('kills').notNull().default(0),
    deaths: integer('deaths').notNull().default(0),
    assists: integer('assists').notNull().default(0),
    globalPosition: integer('global_position').notNull().default(0),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_profile_snapshots_user_date').on(table.copsUserId, table.snapshotDate),
  ]
);

export const weaponSnapshots = pgTable(
  'weapon_snapshots',
  {
    id: serial('id').primaryKey(),
    copsUserId: integer('cops_user_id').notNull(),
    snapshotDate: text('snapshot_date').notNull(),
    gameType: integer('game_type').notNull(),
    weaponsJson: text('weapons_json').notNull(),
    totalKills: integer('total_kills').notNull().default(0),
    totalHeadshots: integer('total_headshots').notNull().default(0),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('uq_weapon_snapshots_user_date_type').on(
      table.copsUserId,
      table.snapshotDate,
      table.gameType
    ),
  ]
);

export const streamSessions = pgTable(
  'stream_sessions',
  {
    id: serial('id').primaryKey(),
    ownerUid: text('owner_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    copsUserId: integer('cops_user_id').notNull(),
    streamerName: text('streamer_name').notNull(),
    brandHandle: text('brand_handle').notNull().default('@COpsTracker'),
    themeAccent: text('theme_accent').notNull().default('#F59E0B'),
    goalTitle: text('goal_title').notNull().default('100 Kills This Stream'),
    goalTarget: integer('goal_target').notNull().default(100),
    isLive: boolean('is_live').notNull().default(true),
    startedAt: integer('started_at').notNull(),
    endedAt: integer('ended_at'),
    streamerId: integer('streamer_id'),
    platform: text('platform').notNull().default('youtube'),
    streamTitle: text('stream_title'),
    vodUrl: text('vod_url'),
    baselineMmr: integer('baseline_mmr').notNull().default(0),
    baselineRank: integer('baseline_rank').notNull().default(0),
    baselineWins: integer('baseline_wins').notNull().default(0),
    baselineLosses: integer('baseline_losses').notNull().default(0),
    baselineKills: integer('baseline_kills').notNull().default(0),
    baselineDeaths: integer('baseline_deaths').notNull().default(0),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_stream_sessions_cops_user').on(table.copsUserId),
    index('idx_stream_sessions_streamer').on(table.streamerId),
  ]
);

export const predictions = pgTable('predictions', {
  id: serial('id').primaryKey(),
  ownerUid: text('owner_uid')
    .notNull()
    .references(() => users.uid, { onDelete: 'cascade' }),
  copsUserId: integer('cops_user_id').notNull(),
  title: text('title').notNull(),
  status: text('status').notNull().default('open'),
  outcome: text('outcome'),
  resolvedMatchId: text('resolved_match_id'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const predictionBets = pgTable(
  'prediction_bets',
  {
    id: serial('id').primaryKey(),
    predictionId: integer('prediction_id')
      .notNull()
      .references(() => predictions.id, { onDelete: 'cascade' }),
    userUid: text('user_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    userName: text('user_name').notNull(),
    choice: text('choice').notNull(),
    amount: integer('amount').notNull(),
    payout: integer('payout').notNull().default(0),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('uq_prediction_bets_pred_user').on(table.predictionId, table.userUid),
  ]
);

export const lfgPosts = pgTable(
  'lfg_posts',
  {
    id: serial('id').primaryKey(),
    ownerUid: text('owner_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    copsUserId: integer('cops_user_id').notNull(),
    username: text('username').notNull(),
    rank: integer('rank').notNull().default(0),
    mmr: integer('mmr').notNull().default(0),
    role: text('role').notNull().default('Flex'),
    region: text('region').notNull().default('IN'),
    inputDevice: text('input_device').notNull().default('Touch'),
    openToInvites: boolean('open_to_invites').notNull().default(true),
    note: text('note').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_lfg_posts_created').on(table.createdAt)]
);

// Phase 0: Rate-Limit Queue & Sync Telemetry Logs
export const syncLogs = pgTable(
  'sync_logs',
  {
    id: serial('id').primaryKey(),
    copsUserId: integer('cops_user_id'),
    endpoint: text('endpoint').notNull(),
    status: text('status').notNull(), // 'ok' | 'failed' | 'rate_limited'
    httpStatus: integer('http_status'),
    queueWaitMs: integer('queue_wait_ms').notNull().default(0),
    durationMs: integer('duration_ms').notNull().default(0),
    rateRemaining: integer('rate_remaining'),
    deduped: boolean('deduped').notNull().default(false),
    errorMessage: text('error_message'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_sync_logs_created').on(table.createdAt)]
);

// Phase 0: Lightweight Daily Active Users (DAU) tracking
export const dailyActiveUsers = pgTable(
  'daily_active_users',
  {
    id: serial('id').primaryKey(),
    activityDate: text('activity_date').notNull(), // YYYY-MM-DD (UTC)
    actorKey: text('actor_key').notNull(), // uid or hashed visitor key
    isAuthenticated: boolean('is_authenticated').notNull().default(false),
    lastSeenAt: timestamp('last_seen_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('uq_dau_date_actor').on(table.activityDate, table.actorKey),
    index('idx_dau_date').on(table.activityDate),
  ]
);

// Phase 0: Account Linking & IGN Ownership Verification Claims (v1)
export const ignClaims = pgTable(
  'ign_claims',
  {
    id: serial('id').primaryKey(),
    ownerUid: text('owner_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    copsUserId: integer('cops_user_id').notNull(),
    username: text('username').notNull(),
    challengeCode: text('challenge_code').notNull(),
    proofMethod: text('proof_method').notNull().default('play_1_match'), // 'play_1_match' | 'invite_toggle'
    baselineMatchId: text('baseline_match_id'),
    baselineBlockedFriends: boolean('baseline_blocked_friends').notNull().default(false),
    baselineBlockedClans: boolean('baseline_blocked_clans').notNull().default(false),
    status: text('status').notNull().default('pending'), // 'pending' | 'verified' | 'expired'
    expiresAt: timestamp('expires_at').notNull(),
    verifiedAt: timestamp('verified_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_ign_claims_owner').on(table.ownerUid),
    index('idx_ign_claims_cops_user').on(table.copsUserId),
  ]
);

// Phase 0: Ownership Dispute Queue
export const ownershipDisputes = pgTable(
  'ownership_disputes',
  {
    id: serial('id').primaryKey(),
    claimantUid: text('claimant_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    claimantEmail: text('claimant_email').notNull(),
    copsUserId: integer('cops_user_id').notNull(),
    username: text('username').notNull(),
    currentOwnerUid: text('current_owner_uid'),
    reason: text('reason').notNull(),
    proofNote: text('proof_note').notNull(),
    status: text('status').notNull().default('open'), // 'open' | 'approved' | 'rejected'
    adminNote: text('admin_note'),
    resolvedByUid: text('resolved_by_uid'),
    resolvedAt: timestamp('resolved_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_disputes_status').on(table.status)]
);

// Phase 1.1: C-Ops Rating, Lobby Difficulty & Consistency Score
export const playerMatchRatings = pgTable(
  'player_match_ratings',
  {
    id: serial('id').primaryKey(),
    matchId: text('match_id')
      .notNull()
      .references(() => matches.id, { onDelete: 'cascade' }),
    copsUserId: integer('cops_user_id').notNull(),
    rounds: integer('rounds').notNull().default(1),
    kpr: real('kpr').notNull().default(0),
    dpr: real('dpr').notNull().default(0),
    apr: real('apr').notNull().default(0),
    adr: real('adr').notNull().default(0),
    rawRating: real('raw_rating').notNull().default(1),
    lobbyAvgMmr: integer('lobby_avg_mmr'),
    lobbyMultiplier: real('lobby_multiplier').notNull().default(1),
    finalRating: real('final_rating').notNull().default(1),
    isIncomplete: boolean('is_incomplete').notNull().default(false),
    computedAt: timestamp('computed_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('uq_player_match_ratings_match_user').on(table.matchId, table.copsUserId),
    index('idx_player_match_ratings_user').on(table.copsUserId),
  ]
);

// Phase 1.2: Squads / Private Groups
export const squads = pgTable(
  'squads',
  {
    id: serial('id').primaryKey(),
    name: text('name').notNull(),
    slug: text('slug').notNull().unique(),
    inviteCode: text('invite_code').notNull().unique(),
    ownerUid: text('owner_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    maxMembers: integer('max_members').notNull().default(20),
    lastBatchSyncedAt: timestamp('last_batch_synced_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_squads_owner').on(table.ownerUid)]
);

export const squadMembers = pgTable(
  'squad_members',
  {
    id: serial('id').primaryKey(),
    squadId: integer('squad_id')
      .notNull()
      .references(() => squads.id, { onDelete: 'cascade' }),
    userUid: text('user_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    copsUserId: integer('cops_user_id').notNull(),
    role: text('role').notNull().default('member'), // 'owner' | 'member'
    joinedAt: timestamp('joined_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('uq_squad_members_squad_cops').on(table.squadId, table.copsUserId),
    index('idx_squad_members_squad').on(table.squadId),
    index('idx_squad_members_user').on(table.userUid),
  ]
);

// Phase 1.3: Personal Goals with ETA, Milestones & Streaks
export const playerGoals = pgTable(
  'player_goals',
  {
    id: serial('id').primaryKey(),
    userUid: text('user_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    copsUserId: integer('cops_user_id').notNull(),
    metric: text('metric').notNull(), // 'mmr' | 'kd' | 'cops_rating' | 'kills'
    targetValue: real('target_value').notNull(),
    startValue: real('start_value').notNull(),
    status: text('status').notNull().default('active'), // 'active' | 'completed' | 'archived'
    createdAt: timestamp('created_at').defaultNow().notNull(),
    completedAt: timestamp('completed_at'),
  },
  (table) => [
    index('idx_player_goals_cops_user').on(table.copsUserId),
    index('idx_player_goals_user').on(table.userUid),
  ]
);

export const playerMilestones = pgTable(
  'player_milestones',
  {
    id: serial('id').primaryKey(),
    copsUserId: integer('cops_user_id').notNull(),
    milestoneKey: text('milestone_key').notNull(),
    label: text('label').notNull(),
    currentValue: integer('current_value').notNull().default(0),
    targetValue: integer('target_value').notNull(),
    reachedAt: timestamp('reached_at'),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('uq_player_milestones_user_key').on(table.copsUserId, table.milestoneKey),
    index('idx_player_milestones_user').on(table.copsUserId),
  ]
);

export const playerStreaks = pgTable('player_streaks', {
  copsUserId: integer('cops_user_id').primaryKey(),
  dailyPlayStreak: integer('daily_play_streak').notNull().default(0),
  bestDailyPlayStreak: integer('best_daily_play_streak').notNull().default(0),
  winStreak: integer('win_streak').notNull().default(0),
  bestWinStreak: integer('best_win_streak').notNull().default(0),
  lastMatchDate: text('last_match_date'), // YYYY-MM-DD (UTC)
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// Phase 1.4: Live Streamer Showcase
export const streamerProfiles = pgTable(
  'streamer_profiles',
  {
    id: serial('id').primaryKey(),
    userUid: text('user_uid')
      .notNull()
      .unique()
      .references(() => users.uid, { onDelete: 'cascade' }),
    copsUserId: integer('cops_user_id').notNull(),
    displayName: text('display_name').notNull(),
    bio: text('bio').notNull().default(''),
    languages: text('languages').notNull().default('["EN"]'), // JSON string array
    region: text('region').notNull().default('IN'),
    twitchLogin: text('twitch_login'),
    youtubeChannelId: text('youtube_channel_id'),
    youtubeHandle: text('youtube_handle'),
    kickSlug: text('kick_slug'),
    customStreamUrl: text('custom_stream_url'),
    isApproved: boolean('is_approved').notNull().default(false),
    isFeatured: boolean('is_featured').notNull().default(false),
    queueOpen: boolean('queue_open').notNull().default(false),
    reportCount: integer('report_count').notNull().default(0),
    nextStreamAt: timestamp('next_stream_at'),
    overlayToken: text('overlay_token').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_streamer_profiles_approved').on(table.isApproved),
    index('idx_streamer_profiles_cops').on(table.copsUserId),
  ]
);

export const streamerLiveState = pgTable('streamer_live_state', {
  streamerId: integer('streamer_id')
    .primaryKey()
    .references(() => streamerProfiles.id, { onDelete: 'cascade' }),
  isLive: boolean('is_live').notNull().default(false),
  platform: text('platform').notNull().default('youtube'), // 'twitch' | 'youtube' | 'kick' | 'custom'
  streamTitle: text('stream_title'),
  streamUrl: text('stream_url'),
  embedId: text('embed_id'),
  thumbnailUrl: text('thumbnail_url'),
  viewerCount: integer('viewer_count').notNull().default(0),
  gameVerified: boolean('game_verified').notNull().default(false),
  startedAt: timestamp('started_at'),
  lastSeenLiveAt: timestamp('last_seen_live_at'),
  manualExpiresAt: timestamp('manual_expires_at'),
  lastCheckedAt: timestamp('last_checked_at').defaultNow().notNull(),
});

// Phase 1.5: Viewer Queue (No Autohost Required)
export const viewerQueues = pgTable('viewer_queues', {
  id: serial('id').primaryKey(),
  streamerId: integer('streamer_id')
    .notNull()
    .unique()
    .references(() => streamerProfiles.id, { onDelete: 'cascade' }),
  status: text('status').notNull().default('closed'), // 'open' | 'paused' | 'closed'
  maxSlotsPerLobby: integer('max_slots_per_lobby').notNull().default(4),
  cooldownGames: integer('cooldown_games').notNull().default(1),
  roomCodeEncrypted: text('room_code_encrypted'),
  roomNotes: text('room_notes'),
  roundCounter: integer('round_counter').notNull().default(0),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const viewerQueueEntries = pgTable(
  'viewer_queue_entries',
  {
    id: serial('id').primaryKey(),
    queueId: integer('queue_id')
      .notNull()
      .references(() => viewerQueues.id, { onDelete: 'cascade' }),
    userUid: text('user_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    copsUserId: integer('cops_user_id').notNull(),
    ign: text('ign').notNull(),
    status: text('status').notNull().default('waiting'), // 'waiting' | 'selected' | 'playing' | 'played' | 'skipped' | 'left'
    priorityScore: integer('priority_score').notNull().default(0),
    gamesPlayedToday: integer('games_played_today').notNull().default(0),
    cooldownUntilRound: integer('cooldown_until_round').notNull().default(0),
    joinedAt: timestamp('joined_at').defaultNow().notNull(),
    selectedAt: timestamp('selected_at'),
  },
  (table) => [
    index('idx_viewer_queue_entries_queue').on(table.queueId),
    index('idx_viewer_queue_entries_user').on(table.userUid),
  ]
);

export const matchesRelations = relations(matches, ({ many }) => ({
  players: many(matchPlayers),
  ratings: many(playerMatchRatings),
}));

export const matchPlayersRelations = relations(matchPlayers, ({ one }) => ({
  match: one(matches, {
    fields: [matchPlayers.matchId],
    references: [matches.id],
  }),
}));

export const predictionsRelations = relations(predictions, ({ many }) => ({
  bets: many(predictionBets),
}));

export const predictionBetsRelations = relations(predictionBets, ({ one }) => ({
  prediction: one(predictions, {
    fields: [predictionBets.predictionId],
    references: [predictions.id],
  }),
}));
