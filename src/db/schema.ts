import { relations } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  pgTable,
  primaryKey,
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
    clanId: text('clan_id'),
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
    index('idx_registered_players_owner_uid').on(table.ownerUid),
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
  (table) => [
    index('idx_matches_ended_at').on(table.endedAt),
    index('idx_matches_time_window').on(table.startedAt, table.endedAt),
    index('idx_matches_game_type_started').on(table.gameType, table.startedAt),
  ]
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
    index('idx_weapon_snapshots_date_type').on(table.snapshotDate, table.gameType),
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
    brandHandle: text('brand_handle').notNull().default('copshub.in'),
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
    index('idx_stream_sessions_owner_live').on(table.ownerUid, table.isLive),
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
    index('idx_ign_claims_status').on(table.status),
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
    primaryPlatform: text('primary_platform').notNull().default('youtube'),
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
    alertSettingsJson: text('alert_settings_json')
      .notNull()
      .default(
        '{"rank_up":true,"new_peak_mmr":true,"win_streak":true,"big_match":true,"shop_redemption":true,"queue_join":true,"new_registration":false}'
      ),
    statsOverlayConfig: text('stats_overlay_config'),
    alertsOverlayConfig: text('alerts_overlay_config'),
    queueOverlayConfig: text('queue_overlay_config'),
    hypeOverlayConfig: text('hype_overlay_config'),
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
  readyTimeoutSeconds: integer('ready_timeout_seconds').notNull().default(120),
  allowGuestChatJoin: boolean('allow_guest_chat_join').notNull().default(true),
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
      .references(() => users.uid, { onDelete: 'cascade' }),
    copsUserId: integer('cops_user_id'),
    ign: text('ign').notNull(),
    platform: text('platform').notNull().default('web'), // 'youtube' | 'twitch' | 'kick' | 'web'
    chatUserKey: text('chat_user_key'),
    chatUsername: text('chat_username'),
    status: text('status').notNull().default('waiting'), // 'waiting' | 'selected' | 'playing' | 'played' | 'skipped' | 'left'
    priorityScore: integer('priority_score').notNull().default(0),
    gamesPlayedToday: integer('games_played_today').notNull().default(0),
    cooldownUntilRound: integer('cooldown_until_round').notNull().default(0),
    joinedAt: timestamp('joined_at').defaultNow().notNull(),
    selectedAt: timestamp('selected_at'),
    readyExpiresAt: timestamp('ready_expires_at'),
  },
  (table) => [
    index('idx_viewer_queue_entries_queue').on(table.queueId),
    index('idx_viewer_queue_entries_user').on(table.userUid),
    index('idx_viewer_queue_entries_queue_status').on(table.queueId, table.status),
    index('idx_viewer_queue_entries_chat_key').on(table.queueId, table.chatUserKey),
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

// ============================================================
// Phase 2: Retention Loops, Alerts & Stream Economy
// ============================================================

export const alertEvents = pgTable(
  'alert_events',
  {
    id: serial('id').primaryKey(),
    dedupeKey: text('dedupe_key').notNull().unique(),
    eventType: text('event_type').notNull(), // 'rank_up'|'new_peak_mmr'|'win_streak'|'big_match'|'streamer_live'|'shop_redemption'|'queue_join'|'new_registration'
    copsUserId: integer('cops_user_id'),
    streamerId: integer('streamer_id'),
    title: text('title').notNull(),
    message: text('message').notNull(),
    payloadJson: text('payload_json').notNull().default('{}'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_alert_events_streamer_id').on(table.streamerId, table.id),
    index('idx_alert_events_cops_created').on(table.copsUserId, table.createdAt),
  ]
);

export const playerFollows = pgTable(
  'player_follows',
  {
    id: serial('id').primaryKey(),
    followerUid: text('follower_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    targetCopsUserId: integer('target_cops_user_id').notNull(),
    notifyRankUp: boolean('notify_rank_up').notNull().default(true),
    notifyPeak: boolean('notify_peak').notNull().default(true),
    notifyStreak: boolean('notify_streak').notNull().default(true),
    notifyLive: boolean('notify_live').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('uq_player_follows_follower_target').on(
      table.followerUid,
      table.targetCopsUserId
    ),
    index('idx_player_follows_target').on(table.targetCopsUserId),
  ]
);

export const userAlertChannels = pgTable('user_alert_channels', {
  userUid: text('user_uid')
    .primaryKey()
    .references(() => users.uid, { onDelete: 'cascade' }),
  discordWebhookUrl: text('discord_webhook_url'),
  telegramChatId: text('telegram_chat_id'),
  telegramLinkCode: text('telegram_link_code'),
  whatsappPhone: text('whatsapp_phone'),
  inAppEnabled: boolean('in_app_enabled').notNull().default(true),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const inAppNotifications = pgTable(
  'in_app_notifications',
  {
    id: serial('id').primaryKey(),
    userUid: text('user_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    eventId: integer('event_id')
      .notNull()
      .references(() => alertEvents.id, { onDelete: 'cascade' }),
    isRead: boolean('is_read').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('uq_in_app_notifications_user_event').on(table.userUid, table.eventId),
    index('idx_in_app_notifications_user_read_created').on(
      table.userUid,
      table.isRead,
      table.createdAt
    ),
  ]
);

export const shopItems = pgTable(
  'shop_items',
  {
    id: serial('id').primaryKey(),
    streamerId: integer('streamer_id')
      .notNull()
      .references(() => streamerProfiles.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    itemType: text('item_type').notNull(), // 'map_pick'|'weapon_challenge'|'priority_queue'|'custom'
    costPoints: integer('cost_points').notNull(),
    cooldownMinutes: integer('cooldown_minutes').notNull().default(0),
    maxPerStream: integer('max_per_stream'),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_shop_items_streamer_active').on(table.streamerId, table.isActive)]
);

export const shopRedemptions = pgTable(
  'shop_redemptions',
  {
    id: serial('id').primaryKey(),
    itemId: integer('item_id')
      .notNull()
      .references(() => shopItems.id, { onDelete: 'cascade' }),
    streamerId: integer('streamer_id')
      .notNull()
      .references(() => streamerProfiles.id, { onDelete: 'cascade' }),
    buyerUid: text('buyer_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    buyerIgn: text('buyer_ign').notNull(),
    note: text('note').notNull().default(''),
    costPaid: integer('cost_paid').notNull(),
    status: text('status').notNull().default('pending'), // 'pending'|'fulfilled'|'refunded'
    priorityPassUnused: boolean('priority_pass_unused').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    resolvedAt: timestamp('resolved_at'),
  },
  (table) => [
    index('idx_shop_redemptions_streamer_status_created').on(
      table.streamerId,
      table.status,
      table.createdAt
    ),
    index('idx_shop_redemptions_buyer').on(table.buyerUid, table.createdAt),
  ]
);

export const streamerChallenges = pgTable(
  'streamer_challenges',
  {
    id: serial('id').primaryKey(),
    streamerId: integer('streamer_id')
      .notNull()
      .references(() => streamerProfiles.id, { onDelete: 'cascade' }),
    streamerCopsUserId: integer('streamer_cops_user_id').notNull(),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    metric: text('metric').notNull(), // 'avg_rating'|'max_kills'|'avg_adr'|'mmr_gained'
    minMatches: integer('min_matches').notNull().default(5),
    rewardPoints: integer('reward_points').notNull().default(500),
    startsAt: timestamp('starts_at').notNull(),
    endsAt: timestamp('ends_at').notNull(),
    status: text('status').notNull().default('active'), // 'active'|'settled'|'cancelled'
    streamerFinalScore: real('streamer_final_score'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_streamer_challenges_status_ends').on(table.status, table.endsAt)]
);

export const challengeParticipants = pgTable(
  'challenge_participants',
  {
    id: serial('id').primaryKey(),
    challengeId: integer('challenge_id')
      .notNull()
      .references(() => streamerChallenges.id, { onDelete: 'cascade' }),
    userUid: text('user_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    copsUserId: integer('cops_user_id').notNull(),
    joinedAt: timestamp('joined_at').defaultNow().notNull(),
    finalScore: real('final_score'),
    beatStreamer: boolean('beat_streamer').notNull().default(false),
    pointsAwarded: integer('points_awarded').notNull().default(0),
  },
  (table) => [
    uniqueIndex('uq_challenge_participants_challenge_cops').on(
      table.challengeId,
      table.copsUserId
    ),
    index('idx_challenge_participants_user').on(table.userUid),
  ]
);

export const playerQuestProgress = pgTable(
  'player_quest_progress',
  {
    id: serial('id').primaryKey(),
    userUid: text('user_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    copsUserId: integer('cops_user_id').notNull(),
    periodType: text('period_type').notNull(), // 'weekly'|'monthly'
    periodKey: text('period_key').notNull(),
    questKey: text('quest_key').notNull(),
    title: text('title').notNull(),
    targetValue: integer('target_value').notNull(),
    currentValue: integer('current_value').notNull().default(0),
    rewardPoints: integer('reward_points').notNull(),
    completedAt: timestamp('completed_at'),
    claimedAt: timestamp('claimed_at'),
  },
  (table) => [
    uniqueIndex('uq_player_quest_progress_cops_period_key').on(
      table.copsUserId,
      table.periodKey,
      table.questKey
    ),
    index('idx_player_quest_progress_user_period').on(table.userUid, table.periodKey),
  ]
);

// ============================================================
// Phase 3A: Replay Vault, Clans & Scouting, Tournaments, Season Recaps
// ============================================================

export const vaultEntries = pgTable(
  'vault_entries',
  {
    id: serial('id').primaryKey(),
    entryType: text('entry_type').notNull(), // 'replay' | 'clip'
    matchId: text('match_id').references(() => matches.id, { onDelete: 'set null' }),
    replayId: text('replay_id'),
    clipUrl: text('clip_url'),
    mapId: integer('map_id'),
    title: text('title').notNull(),
    note: text('note').notNull().default(''),
    tags: text('tags').notNull().default(''),
    submitterUid: text('submitter_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    submitterCopsUserId: integer('submitter_cops_user_id').notNull(),
    submitterIgn: text('submitter_ign').notNull(),
    upvoteCount: integer('upvote_count').notNull().default(0),
    reportCount: integer('report_count').notNull().default(0),
    isHidden: boolean('is_hidden').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_vault_entries_visible_type_created').on(
      table.isHidden,
      table.entryType,
      table.createdAt
    ),
    index('idx_vault_entries_match').on(table.matchId),
  ]
);

export const vaultUpvotes = pgTable(
  'vault_upvotes',
  {
    entryId: integer('entry_id')
      .notNull()
      .references(() => vaultEntries.id, { onDelete: 'cascade' }),
    userUid: text('user_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [primaryKey({ columns: [table.entryId, table.userUid] })]
);

export const clans = pgTable(
  'clans',
  {
    id: text('id').primaryKey(),
    tag: text('tag').notNull(),
    name: text('name').notNull(),
    verifiedCaptainUid: text('verified_captain_uid').references(() => users.uid, {
      onDelete: 'set null',
    }),
    description: text('description').notNull().default(''),
    region: text('region').notNull().default('GLOBAL'),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('idx_clans_tag').on(table.tag)]
);

export const clanMembersIndex = pgTable(
  'clan_members_index',
  {
    clanId: text('clan_id')
      .notNull()
      .references(() => clans.id, { onDelete: 'cascade' }),
    copsUserId: text('cops_user_id').notNull(),
    username: text('username').notNull(),
    currentMmr: integer('current_mmr').notNull().default(0),
    currentRank: integer('current_rank').notNull().default(0),
    avgCopsRating: real('avg_cops_rating'),
    lastSeenAt: timestamp('last_seen_at').defaultNow().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.clanId, table.copsUserId] }),
    index('idx_clan_members_clan_mmr').on(table.clanId, table.currentMmr),
    index('idx_clan_members_cops_user').on(table.copsUserId),
  ]
);

export const tournaments = pgTable(
  'tournaments',
  {
    id: serial('id').primaryKey(),
    slug: text('slug').notNull().unique(),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    organizerUid: text('organizer_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    format: text('format').notNull().default('single_elim'), // 'single_elim'
    maxTeams: integer('max_teams').notNull().default(8),
    teamSize: integer('team_size').notNull().default(5),
    status: text('status').notNull().default('registration'), // 'registration' | 'pickems_open' | 'in_progress' | 'completed'
    pickemRewardPoints: integer('pickem_reward_points').notNull().default(300),
    startsAt: timestamp('starts_at').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_tournaments_status_starts').on(table.status, table.startsAt)]
);

export const tournamentTeams = pgTable(
  'tournament_teams',
  {
    id: serial('id').primaryKey(),
    tournamentId: integer('tournament_id')
      .notNull()
      .references(() => tournaments.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    tag: text('tag').notNull(),
    captainUid: text('captain_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    rosterCopsIdsJson: text('roster_cops_ids_json').notNull().default('[]'),
    avgMmr: integer('avg_mmr').notNull().default(0),
    seed: integer('seed'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_tournament_teams_tournament').on(table.tournamentId),
    uniqueIndex('uq_tournament_teams_tournament_captain').on(
      table.tournamentId,
      table.captainUid
    ),
  ]
);

export const tournamentMatches = pgTable(
  'tournament_matches',
  {
    id: serial('id').primaryKey(),
    tournamentId: integer('tournament_id')
      .notNull()
      .references(() => tournaments.id, { onDelete: 'cascade' }),
    roundNumber: integer('round_number').notNull(),
    matchIndex: integer('match_index').notNull(),
    teamAId: integer('team_a_id').references(() => tournamentTeams.id, { onDelete: 'set null' }),
    teamBId: integer('team_b_id').references(() => tournamentTeams.id, { onDelete: 'set null' }),
    winnerTeamId: integer('winner_team_id').references(() => tournamentTeams.id, {
      onDelete: 'set null',
    }),
    scoreA: integer('score_a'),
    scoreB: integer('score_b'),
    verifiedCopsMatchId: text('verified_cops_match_id'),
    status: text('status').notNull().default('pending'), // 'pending' | 'disputed' | 'verified'
    verifiedAt: timestamp('verified_at'),
  },
  (table) => [
    uniqueIndex('uq_tournament_matches_slot').on(
      table.tournamentId,
      table.roundNumber,
      table.matchIndex
    ),
    index('idx_tournament_matches_tournament').on(table.tournamentId),
  ]
);

export const tournamentPickems = pgTable(
  'tournament_pickems',
  {
    id: serial('id').primaryKey(),
    tournamentId: integer('tournament_id')
      .notNull()
      .references(() => tournaments.id, { onDelete: 'cascade' }),
    userUid: text('user_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    pickedWinnerTeamId: integer('picked_winner_team_id')
      .notNull()
      .references(() => tournamentTeams.id, { onDelete: 'cascade' }),
    pointsAwarded: integer('points_awarded').notNull().default(0),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('uq_tournament_pickems_tournament_user').on(table.tournamentId, table.userUid),
  ]
);

export const seasonRecaps = pgTable('season_recaps', {
  seasonNumber: integer('season_number').primaryKey(),
  title: text('title').notNull(),
  summaryJson: text('summary_json').notNull(),
  generatedByUid: text('generated_by_uid').references(() => users.uid, {
    onDelete: 'set null',
  }),
  generatedAt: timestamp('generated_at').defaultNow().notNull(),
});

// ============================================================================
// Phase 3B: Web Push Subscriptions & Unified Admin Audit Logs
// ============================================================================

export const webPushSubscriptions = pgTable(
  'web_push_subscriptions',
  {
    id: serial('id').primaryKey(),
    userUid: text('user_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    endpoint: text('endpoint').notNull().unique(),
    p256dh: text('p256dh').notNull(),
    auth: text('auth').notNull(),
    userAgent: text('user_agent').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_web_push_subscriptions_user_uid').on(table.userUid)]
);

export const adminAuditLogs = pgTable(
  'admin_audit_logs',
  {
    id: serial('id').primaryKey(),
    adminUid: text('admin_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    action: text('action').notNull(),
    targetType: text('target_type').notNull(), // 'dispute' | 'streamer' | 'vault' | 'tournament_match' | 'season' | 'clan'
    targetId: text('target_id').notNull(),
    note: text('note').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_admin_audit_logs_created_at').on(table.createdAt)]
);

// ============================================================================
// Streamer Live Events & OBS Overlay Suite (6 Formats)
// ============================================================================

export const weaponMarathons = pgTable(
  'weapon_marathons',
  {
    id: serial('id').primaryKey(),
    slug: text('slug').notNull().unique(),
    creatorUid: text('creator_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    mode: text('mode').notNull().default('solo'), // 'solo' | 'race'
    gameType: integer('game_type').notNull().default(1), // 1 = Ranked, 2 = Casual
    targetsJson: text('targets_json').notNull().default('[]'),
    status: text('status').notNull().default('setup'), // 'setup' | 'active' | 'completed' | 'cancelled'
    startedAt: timestamp('started_at'),
    completedAt: timestamp('completed_at'),
    winnerCopsUserId: integer('winner_cops_user_id'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_weapon_marathons_creator').on(table.creatorUid),
    index('idx_weapon_marathons_status').on(table.status),
  ]
);

export const marathonParticipants = pgTable(
  'marathon_participants',
  {
    id: serial('id').primaryKey(),
    marathonId: integer('marathon_id')
      .notNull()
      .references(() => weaponMarathons.id, { onDelete: 'cascade' }),
    userUid: text('user_uid').references(() => users.uid, { onDelete: 'set null' }),
    copsUserId: integer('cops_user_id').notNull(),
    ign: text('ign').notNull(),
    baselineWeaponsJson: text('baseline_weapons_json').notNull().default('[]'),
    currentProgressJson: text('current_progress_json').notNull().default('[]'),
    completedCount: integer('completed_count').notNull().default(0),
    finishedAt: timestamp('finished_at'),
  },
  (table) => [
    uniqueIndex('uq_marathon_participants_marathon_player').on(table.marathonId, table.copsUserId),
    index('idx_marathon_participants_cops_user').on(table.copsUserId),
  ]
);

export const liveDuels = pgTable(
  'live_duels',
  {
    id: serial('id').primaryKey(),
    slug: text('slug').notNull().unique(),
    creatorUid: text('creator_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    metric: text('metric').notNull().default('kills'), // 'kills' | 'headshots' | 'mmr_gained' | 'avg_rating'
    windowType: text('window_type').notNull().default('timed'), // 'timed' | 'match_count'
    durationMinutes: integer('duration_minutes').notNull().default(60),
    matchLimit: integer('match_limit').notNull().default(5),
    playerACopsId: integer('player_a_cops_id').notNull(),
    playerAIgn: text('player_a_ign').notNull(),
    playerBCopsId: integer('player_b_cops_id').notNull(),
    playerBIgn: text('player_b_ign').notNull(),
    baselineAJson: text('baseline_a_json').notNull().default('{}'),
    baselineBJson: text('baseline_b_json').notNull().default('{}'),
    scoreA: real('score_a').notNull().default(0),
    scoreB: real('score_b').notNull().default(0),
    status: text('status').notNull().default('pending'), // 'pending' | 'active' | 'completed' | 'cancelled'
    winnerCopsId: integer('winner_cops_id'),
    startsAt: timestamp('starts_at'),
    endsAt: timestamp('ends_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_live_duels_status').on(table.status),
    index('idx_live_duels_creator').on(table.creatorUid),
  ]
);

export const duelBets = pgTable(
  'duel_bets',
  {
    id: serial('id').primaryKey(),
    duelId: integer('duel_id')
      .notNull()
      .references(() => liveDuels.id, { onDelete: 'cascade' }),
    userUid: text('user_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    pickedSide: text('picked_side').notNull(), // 'a' | 'b'
    amount: integer('amount').notNull(),
    payout: integer('payout').notNull().default(0),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('uq_duel_bets_duel_user').on(table.duelId, table.userUid),
    index('idx_duel_bets_duel').on(table.duelId),
  ]
);

export const rouletteConfigs = pgTable('roulette_configs', {
  streamerId: integer('streamer_id')
    .primaryKey()
    .references(() => streamerProfiles.id, { onDelete: 'cascade' }),
  optionsJson: text('options_json').notNull().default('[]'),
  spinCostPoints: integer('spin_cost_points').notNull().default(200),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const rouletteSpins = pgTable(
  'roulette_spins',
  {
    id: serial('id').primaryKey(),
    streamerId: integer('streamer_id')
      .notNull()
      .references(() => streamerProfiles.id, { onDelete: 'cascade' }),
    triggeredByUid: text('triggered_by_uid').references(() => users.uid, { onDelete: 'set null' }),
    triggeredByName: text('triggered_by_name').notNull().default('Streamer'),
    selectedOptionJson: text('selected_option_json').notNull(),
    baselineWeaponsJson: text('baseline_weapons_json').notNull().default('[]'),
    status: text('status').notNull().default('active'), // 'spinning' | 'active' | 'passed' | 'failed' | 'dismissed'
    verifiedMatchId: text('verified_match_id'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    resolvedAt: timestamp('resolved_at'),
  },
  (table) => [
    index('idx_roulette_spins_streamer_status').on(table.streamerId, table.status),
  ]
);

export const streamGauntlets = pgTable(
  'stream_gauntlets',
  {
    id: serial('id').primaryKey(),
    slug: text('slug').notNull().unique(),
    streamerId: integer('streamer_id')
      .notNull()
      .references(() => streamerProfiles.id, { onDelete: 'cascade' }),
    copsUserId: integer('cops_user_id').notNull(),
    gauntletType: text('gauntlet_type').notNull().default('win_streak'), // 'win_streak' | 'rating_streak' | 'death_tax'
    title: text('title').notNull(),
    targetCount: integer('target_count').notNull().default(5),
    minRating: real('min_rating').notNull().default(1.15),
    taxLabel: text('tax_label').notNull().default('Push-ups'),
    taxPerDeath: integer('tax_per_death').notNull().default(2),
    currentProgress: integer('current_progress').notNull().default(0),
    sessionDeaths: integer('session_deaths').notNull().default(0),
    resetCount: integer('reset_count').notNull().default(0),
    status: text('status').notNull().default('active'), // 'active' | 'completed' | 'ended'
    startedAt: timestamp('started_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_stream_gauntlets_streamer').on(table.streamerId),
    index('idx_stream_gauntlets_cops_status').on(table.copsUserId, table.status),
  ]
);

export const hypeConfigs = pgTable('hype_configs', {
  streamerId: integer('streamer_id')
    .primaryKey()
    .references(() => streamerProfiles.id, { onDelete: 'cascade' }),
  threshold: integer('threshold').notNull().default(100),
  unlockChallengeText: text('unlock_challenge_text')
    .notNull()
    .default('Chat Unlocked: Deagle Only Next Round!'),
  lastTriggeredAt: timestamp('last_triggered_at'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});



