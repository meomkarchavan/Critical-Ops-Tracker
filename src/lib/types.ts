export interface PlayerLevel {
  level: number;
  current_xp: number;
  next_level_xp: number;
}

export interface ProfileBasicInfo {
  user_id: number;
  name: string;
  user_type: number;
  icon_id: number;
  player_level: PlayerLevel;
  last_seen_time: string;
}

export interface MatchStats {
  k: number;
  d: number;
  a: number;
  w: number;
  l: number;
}

export interface SeasonStats {
  season: number;
  ranked: MatchStats;
  casual: MatchStats;
  custom: MatchStats;
}

export interface RankedStats {
  placement_matches_left: number;
  wins: number;
  losses: number;
  highest_rank: number;
  mmr: number;
  global_position: number;
  rank: number;
}

export interface LeaderboardPosition {
  position: number;
  score: number;
}

export interface ProfileStats {
  seasonal_stats: SeasonStats[];
  ranked: RankedStats;
  leaderboard_data?: LeaderboardPosition | null;
}

export interface ClanBasicInfo {
  id: number;
  name: string;
  tag: string;
  emblem_id: number;
}

export interface ClanMembership {
  basic_info: ClanBasicInfo;
  member_rank: number;
  joined: string;
}

export interface BanInfo {
  type: number;
  reason: number;
  days_left: number;
}

export interface Profile {
  basic_info: ProfileBasicInfo;
  account_age: string;
  blocked_friend_requests: boolean;
  blocked_clan_requests: boolean;
  party_invite_permissions: number;
  ban?: BanInfo | null;
  stats: ProfileStats;
  clan?: ClanMembership | null;
}

export interface WeaponStats {
  weapon_id: number;
  name: string;
  k: number;
  a: number;
  h: number;
}

export interface MatchHistoryEntry {
  id: string;
  game_type: 1 | 2;
  game_mode_id: number;
  map_id: number;
  team: number;
  result: 1 | 2 | 3;
  left_match: boolean;
  scores: number[];
  ended_at: number | null;
  replay_id: string | null;
}

export interface MatchPlayer {
  user_id: number;
  team: number;
  kills: number;
  deaths: number;
  assists: number;
  damage_dealt: number;
  input_device_flags: number;
  left_match: boolean;
  leave_reason: string | null;
  level: number;
  match_presence: number;
  party_info?: Record<string, unknown> | null;
}

export interface MatchInfo {
  id: string;
  game_type: 1 | 2;
  game_mode_id: number;
  server_id: number;
  map_id: number;
  team_factions: number[];
  winning_team: number;
  win_condition: string;
  scores: number[];
  started_at: number;
  ended_at: number;
  players: MatchPlayer[];
  replay_id: string | null;
}

export type LeaderboardType =
  | 'mmr'
  | 'kills'
  | 'deaths'
  | 'assists'
  | 'matches'
  | 'wins'
  | 'losses'
  | 'xp'
  | 'mvp';

export interface LeaderboardEntry {
  position: number;
  score: number;
  basic_info: ProfileBasicInfo;
  ranked: RankedStats;
  clan?: ClanMembership | null;
}

export interface LeaderboardResponse {
  entries: LeaderboardEntry[];
  leaderboard_size: number;
}

export interface ServerStatus {
  name: string;
  status: 'online' | 'offline';
}

export type ServerStatusMap = Record<string, ServerStatus>;

export interface PlayerMatchStats {
  user_id: number;
  team: number;
  kills: number;
  deaths: number;
  assists: number;
  damage_dealt: number;
  input_device_flags: number;
  left_match: boolean;
  leave_reason: string | null;
  ping: number;
  user_type: number;
  is_owner: boolean;
}

export interface AutohostRoom {
  id: number;
  code: string | null;
  name: string;
  map_id: number;
  game_mode_id: number;
  has_password: boolean;
}

export interface AutohostResult {
  match_id: string | null;
  map_id: number;
  team_factions: number[];
  winning_team: number;
  win_condition: string;
  scores: number[];
  started_at: number;
  ended_at: number;
  map_variation: number;
  rounds_played: number;
  players: PlayerMatchStats[];
}

export interface AutohostGame {
  id: number;
  status: 'open' | 'ended';
  created_at: number;
  updated_at: number;
  ended_at: number | null;
  pending_expires_at: number | null;
  server_id: number;
  room: AutohostRoom;
  player_count: number;
  match_started_at: number | null;
  match_state: string | null;
  round: number;
  scores: number[];
  players: PlayerMatchStats[];
  results: AutohostResult[];
  replay_id: string | null;
  rejection_reason: string | null;
}

export interface AutohostCreateRequest {
  server_id: number;
  room_name: string;
  password?: string;
  map_id: number;
  game_mode_id: number;
}

export type AutohostControlCommand =
  | 'kick'
  | 'restart'
  | 'room_owner_add'
  | 'room_owner_remove'
  | 'close';

export interface AutohostControlRequest {
  id: number;
  command: AutohostControlCommand;
  user_id?: number;
}

export interface RateLimitInfo {
  limit: number;
  remaining: number;
  resetAt: number;
  updatedAt: number;
}

export interface ApiErrorDetail {
  code: string;
  message: string;
  retry_after?: number;
}

export interface ClanStanding {
  clan: ClanBasicInfo;
  memberCount: number;
  totalScore: number;
  avgMmr: number;
  peakMmr: number;
  topPlayerName: string;
  topPlayerId: number;
  topPosition: number;
  members: Array<{
    userId: number;
    name: string;
    position: number;
    score: number;
    mmr: number;
  }>;
}

export interface RecentPlayer {
  userId: number;
  name: string;
  clanTag?: string;
  mmr?: number;
  rank?: number;
  searchedAt: number;
}

export type AppView =
  | 'overview'
  | 'profile'
  | 'community'
  | 'leaderboards'
  | 'live'
  | 'compare'
  | 'streamer'
  | 'rooms'
  | 'account'
  | 'squad'
  | 'admin';
