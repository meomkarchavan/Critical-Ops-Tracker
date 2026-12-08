import type { RegisteredPlayerRecord } from './AuthContext';

export interface CommunityLeaderboardEntry {
  copsUserId: number;
  username: string;
  clanTag: string | null;
  clanName: string | null;
  regionTag: string;
  currentRank: number;
  highestRank: number;
  currentMmr: number;
  globalPosition: number;
  playerLevel: number;
  rankedWins: number;
  rankedLosses: number;
  rankedKills: number;
  rankedDeaths: number;
  totalHeadshots: number;
  hsPct: number;
  kd: number;
  mmrGained: number;
  bestWeaponName: string | null;
  isStreamer: boolean;
  possibleGap: boolean;
  lastSyncedAt: string | null;
}

export interface CommunityBoardResponse {
  totalTrackedPlayers: number;
  risingPlayer: CommunityLeaderboardEntry | null;
  entries: CommunityLeaderboardEntry[];
  topCommunityWeapons: Array<{ weapon: string; players: number; totalKills: number }>;
}

export interface PlayerRatingOverview {
  avgCopsRating: number | null;
  consistencyScore: number | null;
  consistencyTier: string | null;
  ratedMatchesCount: number;
  recentRatings: Array<{
    matchId: string;
    mapId: number;
    endedAt: number;
    won: boolean;
    kills: number;
    deaths: number;
    assists: number;
    rounds: number;
    adr: number;
    rawRating: number;
    lobbyAvgMmr: number | null;
    lobbyMultiplier: number;
    finalRating: number;
    isIncomplete: boolean;
  }>;
}

export interface PlayerGoalProgressItem {
  id: number;
  metric: 'mmr' | 'kd' | 'cops_rating' | 'kills';
  targetValue: number;
  startValue: number;
  currentValue: number;
  progressPct: number;
  status: string;
  eta: {
    status: 'reached' | 'projected' | 'insufficient_data' | 'stalled';
    dailySlope: number;
    expectedDays: number | null;
    optimisticDays: number | null;
    expectedDate: string | null;
    optimisticDate: string | null;
    message: string;
  };
  createdAt: string;
}

export interface PlayerGoalsAndProgressResponse {
  goals: PlayerGoalProgressItem[];
  milestones: Array<{
    key: string;
    label: string;
    currentValue: number;
    targetValue: number;
    remaining: number;
    reachedAt: string | null;
  }>;
  streaks: {
    dailyPlayStreak: number;
    bestDailyPlayStreak: number;
    winStreak: number;
    bestWinStreak: number;
    lastMatchDate: string | null;
  };
}

export interface MatchVodLink {
  sessionId: number;
  vodUrl: string;
  deepLink: string;
  offsetFormatted: string;
  streamTitle: string;
}

export interface PlayerInsightsResponse {
  isRegistered: boolean;
  player: RegisteredPlayerRecord | null;
  ratingOverview?: PlayerRatingOverview | null;
  goalsProgress?: PlayerGoalsAndProgressResponse | null;
  matchVodLinks?: Record<string, MatchVodLink>;
  mmrHistory: Array<{ date: string; mmr: number; rank: number; wins: number; losses: number }>;
  mapStats: Array<{
    mapId: number;
    mapName: string;
    games: number;
    wins: number;
    kills: number;
    deaths: number;
    damage: number;
    winRate: number;
    kd: number;
    avgDamage: number;
  }>;
  modeStats: Array<{
    modeId: number;
    modeName: string;
    games: number;
    wins: number;
    kills: number;
    deaths: number;
    winRate: number;
    kd: number;
  }>;
  bestMap: { mapId: number; mapName: string; winRate: number; games: number; kd: number } | null;
  worstMap: { mapId: number; mapName: string; winRate: number; games: number; kd: number } | null;
  duoSynergy: Array<{
    copsUserId: number;
    username: string;
    games: number;
    wins: number;
    partyGames: number;
    winRate: number;
  }>;
  form: {
    sampleSize: number;
    kd: number;
    winRate: number;
    seasonKd: number;
    status: 'Hot' | 'Steady' | 'Cold';
  };
  tiltAlert: { lossStreak: number } | null;
  reliability: { score: number; completed: number; leftCount: number };
  inputDevices: Array<{
    device: string;
    games: number;
    wins: number;
    kills: number;
    deaths: number;
    winRate: number;
    kd: number;
  }>;
  playtime: {
    byHour: Array<{ hour: number; games: number; wins: number }>;
    byDay: Array<{ day: number; games: number; wins: number }>;
  };
  sessions: Array<{
    startedAt: number;
    endedAt: number;
    games: number;
    wins: number;
    losses: number;
    kills: number;
    deaths: number;
    bestMap: string;
  }>;
  estimatedPercentile: number | null;
  nextRankEstimate: { nextRankLabel: string; mmrNeeded: number } | null;
  autoInsights: string[];
  badges: Array<{ title: string; detail: string }>;
  dailyQuests: Array<{
    id: string;
    title: string;
    current: number;
    target: number;
    rewardXp: number;
  }>;
  wrapped: {
    archivedMatches: number;
    wins: number;
    bestMap: string;
    bestMapWinRate: number;
    topWeapon: string;
    highestKillGame: number;
    highestDamageGame: number;
    longestWinStreak: number;
    peakMmr: number;
  };
  archivedMatches: Array<{
    matchId: string;
    gameType: number;
    gameModeId: number;
    mapId: number;
    seasonTag: string;
    scoreTeam0: number;
    scoreTeam1: number;
    winningTeam: number;
    startedAt: number;
    endedAt: number;
    replayId: string | null;
    team: number;
    won: boolean;
    kills: number;
    deaths: number;
    assists: number;
    damageDealt: number;
    inputDeviceFlags: number;
    leftMatch: boolean;
    leaveReason: string | null;
    partyKey: string | null;
  }>;
}

export interface HallOfFameResponse {
  mostKillsSingleMatch: {
    copsUserId: number;
    username: string | null;
    kills: number;
    deaths: number;
    mapName: string;
    endedAt: number;
  } | null;
  highestDamageSingleMatch: {
    copsUserId: number;
    username: string | null;
    damageDealt: number;
    mapName: string;
    endedAt: number;
  } | null;
  highestCommunityMmr: RegisteredPlayerRecord | null;
  mostHeadshots: RegisteredPlayerRecord | null;
}

export interface StreamOverlayPayload {
  player: {
    copsUserId: number;
    username: string;
    clanTag: string | null;
    rank: number;
    rankLabel: string;
    mmr: number;
    globalPosition: number;
  } | null;
  session: {
    id: number;
    brandHandle: string;
    themeAccent: string;
    goalTitle: string;
    goalTarget: number;
    isLive: boolean;
    startedAt: number;
  } | null;
  stats: {
    wins: number;
    losses: number;
    kills: number;
    deaths: number;
    kd: number;
    mmrDelta: number;
  };
  latestMatch: {
    mapName: string;
    modeName: string;
    won: boolean;
    score: string;
    kills: number;
    deaths: number;
    assists: number;
    endedAt: number;
  } | null;
  youtubeChapters: Array<{
    timestamp: string;
    line: string;
    matchId: string;
    replayId: string | null;
  }>;
}

export interface PredictionItem {
  id: number;
  ownerUid: string;
  copsUserId: number;
  title: string;
  status: string;
  outcome: string | null;
  resolvedMatchId: string | null;
  createdAt: string;
  winPool: number;
  lossPool: number;
  totalBettors: number;
  bets: Array<{
    id: number;
    userName: string;
    choice: string;
    amount: number;
    payout: number;
  }>;
}

export interface PredictionsFeedResponse {
  predictions: PredictionItem[];
  pointsLeaderboard: Array<{ uid: string; displayName: string; points: number }>;
}

export interface LfgPostItem {
  id: number;
  ownerUid: string;
  copsUserId: number;
  username: string;
  rank: number;
  mmr: number;
  role: string;
  region: string;
  inputDevice: string;
  openToInvites: boolean;
  note: string;
  createdAt: string;
}

async function apiJson<T>(
  url: string,
  options: {
    method?: string;
    token?: string | null;
    body?: Record<string, unknown>;
  } = {}
): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }
  if (options.body) {
    headers['Content-Type'] = 'application/json';
  }
  const res = await fetch(url, {
    method: options.method ?? 'GET',
    headers,
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : {};
  if (!res.ok) {
    const msg = data?.error?.message || `Request failed (${res.status})`;
    throw new Error(msg);
  }
  return data as T;
}

export function fetchCommunityLeaderboard(params: {
  period: 'daily' | 'weekly' | 'season';
  metric: 'mmr_gained' | 'mmr' | 'kills' | 'wins' | 'headshots' | 'kd';
  region: string;
  rank: string;
}) {
  const qs = new URLSearchParams({
    period: params.period,
    metric: params.metric,
    region: params.region,
  });
  if (params.rank !== '') qs.set('rank', params.rank);
  return apiJson<CommunityBoardResponse>(`/api/community/leaderboard?${qs.toString()}`);
}

export function registerCommunityPlayer(
  token: string,
  payload: { query: string; regionTag: string; consentGiven: boolean; isStreamer?: boolean }
) {
  return apiJson<{ registered: boolean; sync: { copsUserId: number; username: string; newMatchesSaved: number } }>(
    '/api/community/register',
    { method: 'POST', token, body: payload }
  );
}

export function syncCommunityPlayer(token: string, copsUserId: number) {
  return apiJson<{ synced: boolean; sync: { copsUserId: number; username: string; newMatchesSaved: number } }>(
    `/api/community/sync/${copsUserId}`,
    { method: 'POST', token }
  );
}

export function updatePlayerVisibility(token: string, copsUserId: number, isHidden: boolean) {
  return apiJson<{ copsUserId: number; isHidden: boolean }>(
    `/api/community/visibility/${copsUserId}`,
    { method: 'PATCH', token, body: { isHidden } }
  );
}

export function deletePlayerArchive(token: string, copsUserId: number) {
  return apiJson<{ deleted: boolean; copsUserId: number }>(
    `/api/community/player/${copsUserId}`,
    { method: 'DELETE', token }
  );
}

export function fetchPlayerInsights(copsUserId: number) {
  return apiJson<PlayerInsightsResponse>(`/api/insights/${copsUserId}`);
}

export function fetchHallOfFame() {
  return apiJson<HallOfFameResponse>('/api/hall-of-fame');
}

export function fetchStreamOverlay(copsUserId: number) {
  return apiJson<StreamOverlayPayload>(`/api/overlay/${copsUserId}`);
}

export function startStreamSession(
  token: string,
  payload: {
    copsUserId: number;
    brandHandle: string;
    themeAccent: string;
    goalTitle: string;
    goalTarget: number;
  }
) {
  return apiJson<{ session: { id: number } }>('/api/streamer/session', {
    method: 'POST',
    token,
    body: payload,
  });
}

export function endStreamSession(token: string, sessionId: number) {
  return apiJson<{ ended: boolean }>(`/api/streamer/session/${sessionId}/end`, {
    method: 'POST',
    token,
  });
}

export function fetchPredictionsFeed() {
  return apiJson<PredictionsFeedResponse>('/api/predictions');
}

export function createPrediction(token: string, payload: { copsUserId: number; title: string }) {
  return apiJson<{ prediction: PredictionItem }>('/api/predictions', {
    method: 'POST',
    token,
    body: payload,
  });
}

export function placePredictionBet(
  token: string,
  predictionId: number,
  payload: { choice: 'win' | 'loss'; amount: number }
) {
  return apiJson<{ placed: boolean; remainingPoints: number }>(
    `/api/predictions/${predictionId}/bet`,
    { method: 'POST', token, body: payload }
  );
}

export function resolvePrediction(
  token: string,
  predictionId: number,
  outcome: 'win' | 'loss'
) {
  return apiJson<{ resolved: boolean }>(`/api/predictions/${predictionId}/resolve`, {
    method: 'POST',
    token,
    body: { outcome },
  });
}

export function fetchLfgPosts(openOnly: boolean) {
  return apiJson<{ posts: LfgPostItem[] }>(`/api/lfg?open_only=${openOnly ? 'true' : 'false'}`);
}

export function createLfgPost(
  token: string,
  payload: {
    copsUserId: number;
    role: string;
    region: string;
    inputDevice: string;
    openToInvites: boolean;
    note: string;
  }
) {
  return apiJson<{ post: LfgPostItem }>('/api/lfg', {
    method: 'POST',
    token,
    body: payload,
  });
}

export function deleteLfgPost(token: string, postId: number) {
  return apiJson<{ deleted: boolean }>(`/api/lfg/${postId}`, {
    method: 'DELETE',
    token,
  });
}

export function runBotCommand(
  command: string,
  scope: 'ranked' | 'all' = 'ranked',
  token?: string | null
) {
  return apiJson<{ command: string; scope: 'ranked' | 'all'; reply: string; source: string }>(
    '/api/bot/command',
    {
      method: 'POST',
      token: token ?? undefined,
      body: { command, scope },
    }
  );
}

// Phase 0: Account Linking, IGN Verification, Ownership Disputes & Admin Ops
export interface IgnClaimItem {
  id: number;
  ownerUid: string;
  copsUserId: number;
  username: string;
  challengeCode: string;
  proofMethod: 'play_1_match' | 'invite_toggle';
  baselineMatchId: string | null;
  baselineBlockedFriends: boolean;
  baselineBlockedClans: boolean;
  status: 'pending' | 'verified' | 'expired';
  expiresAt: string;
  verifiedAt: string | null;
  createdAt: string;
}

export interface OwnershipDisputeItem {
  id: number;
  claimantUid: string;
  claimantEmail: string;
  copsUserId: number;
  username: string;
  currentOwnerUid: string | null;
  reason: string;
  proofNote: string;
  status: 'open' | 'approved' | 'rejected';
  adminNote: string | null;
  resolvedByUid: string | null;
  resolvedAt: string | null;
  createdAt: string;
}

export interface SyncLogItem {
  id: number;
  copsUserId: number | null;
  endpoint: string;
  status: string;
  httpStatus: number | null;
  queueWaitMs: number;
  durationMs: number;
  rateRemaining: number | null;
  deduped: boolean;
  errorMessage: string | null;
  createdAt: string;
}

export interface AdminOpsOverview {
  queue: {
    queueDepth: number;
    inFlightCount: number;
    totalRequests: number;
    dedupedHits: number;
    failedRequests: number;
    rateLimitedCount: number;
    avgQueueLagMs: number;
    maxQueueLagMs: number;
    rateLimit: {
      limit: number;
      remaining: number;
      resetAt: number;
      backoffUntil: number;
    };
  };
  summary: {
    dauToday: number;
    authenticatedDauToday: number;
    failedSyncs24h: number;
    totalTrackedPlayers: number;
    verifiedPlayersCount: number;
    openDisputesCount: number;
    pendingClaimsCount: number;
  };
  dauSeries: Array<{ date: string; total: number; authenticated: number }>;
  recentLogs: SyncLogItem[];
  disputes: OwnershipDisputeItem[];
  pendingClaims: IgnClaimItem[];
  schemaAudit: {
    specUrl: string;
    verifiedAt: string;
    schemas: Array<{
      name: string;
      endpoint: string;
      confirmedFields: string[];
      missingFields: string[];
    }>;
    fallbackInputs: Array<{
      feature: string;
      availableDirectly: string;
      requiredFallback: string;
    }>;
  };
}

export function updateMySocials(
  token: string,
  payload: { youtubeHandle: string; discordHandle: string }
) {
  return apiJson<{ user: unknown }>('/api/me/socials', {
    method: 'PATCH',
    token,
    body: payload,
  });
}

export function fetchMyClaimsAndDisputes(token: string) {
  return apiJson<{ claims: IgnClaimItem[]; disputes: OwnershipDisputeItem[] }>(
    '/api/claims/mine',
    { token }
  );
}

export function startIgnClaimApi(
  token: string,
  payload: { query: string; proofMethod: 'play_1_match' | 'invite_toggle' }
) {
  return apiJson<{ claim: IgnClaimItem }>('/api/claims/start', {
    method: 'POST',
    token,
    body: payload,
  });
}

export function verifyIgnClaimApi(token: string, claimId: number, regionTag?: string) {
  return apiJson<{ verified: boolean; claim: IgnClaimItem; message: string }>(
    `/api/claims/${claimId}/verify`,
    { method: 'POST', token, body: regionTag ? { regionTag } : {} }
  );
}

export function submitOwnershipDispute(
  token: string,
  payload: { query: string; reason: string; proofNote: string }
) {
  return apiJson<{ dispute: OwnershipDisputeItem }>('/api/disputes', {
    method: 'POST',
    token,
    body: payload,
  });
}

export function fetchAdminOpsOverview(token: string) {
  return apiJson<AdminOpsOverview>('/api/admin/overview', { token });
}

export function resolveDisputeAdmin(
  token: string,
  disputeId: number,
  payload: { decision: 'approved' | 'rejected'; adminNote: string }
) {
  return apiJson<{ resolved: boolean; status: string }>(
    `/api/admin/disputes/${disputeId}/resolve`,
    { method: 'POST', token, body: payload }
  );
}

// ============================================================================
// Phase 1 API Types & Helpers
// ============================================================================

export interface MatchRatingsDetailResponse {
  matchId: string;
  archived: boolean;
  lobbyAvgMmr?: number | null;
  lobbyMmrSampleCount?: number;
  lobbyTag?: 'Underdog' | 'Even' | 'Favored' | null;
  rounds?: number;
  ratings: Array<{
    copsUserId: number;
    rounds: number;
    kpr: number;
    dpr: number;
    apr: number;
    adr: number;
    rawRating: number;
    lobbyAvgMmr: number | null;
    lobbyMultiplier: number;
    finalRating: number;
    isIncomplete: boolean;
  }>;
}

export function fetchMatchRatings(matchId: string, viewerCopsUserId?: number) {
  const qs = viewerCopsUserId ? `?viewer_id=${viewerCopsUserId}` : '';
  return apiJson<MatchRatingsDetailResponse>(`/api/matches/${encodeURIComponent(matchId)}/ratings${qs}`);
}

export function triggerAdminBackfillRatings(token: string) {
  return apiJson<{
    backfilled: boolean;
    matchesProcessed: number;
    ratingsSaved: number;
    playersRefreshed: number;
  }>('/api/admin/backfill-ratings', { method: 'POST', token });
}

// Phase 1.2 Squads
export interface SquadSummaryItem {
  id: number;
  name: string;
  slug: string;
  inviteCode: string;
  maxMembers: number;
  role: string;
  memberCount: number;
  createdAt: string;
}

export interface SquadDetailResponse {
  squad: {
    id: number;
    name: string;
    slug: string;
    inviteCode: string;
    ownerUid: string;
    maxMembers: number;
    memberCount: number;
    lastBatchSyncedAt: string | null;
    createdAt: string;
  };
  period: '24h' | '7d' | 'season';
  isOwner: boolean;
  isMember: boolean;
  members: Array<{
    userUid: string;
    copsUserId: number;
    username: string;
    clanTag: string | null;
    role: string;
    currentRank: number;
    currentMmr: number;
    mmrGained: number;
    kills: number;
    deaths: number;
    winRate: number;
    matchesPlayed: number;
    avgCopsRating: number | null;
    consistencyScore: number | null;
    joinedAt: string;
  }>;
  frequentTeammates: Array<{
    copsUserId: number;
    username: string;
    gamesTogether: number;
  }>;
}

export function fetchMySquads(token: string) {
  return apiJson<{ squads: SquadSummaryItem[] }>('/api/squads/mine', { token });
}

export function createSquadApi(token: string, name: string) {
  return apiJson<{ squad: SquadSummaryItem }>('/api/squads', {
    method: 'POST',
    token,
    body: { name },
  });
}

export function fetchSquadDetail(slug: string, period: '24h' | '7d' | 'season', token?: string | null) {
  return apiJson<SquadDetailResponse>(`/api/squads/${encodeURIComponent(slug)}?period=${period}`, {
    token: token ?? undefined,
  });
}

export function joinSquadApi(token: string, inviteCode: string) {
  return apiJson<{ joined: boolean; alreadyMember: boolean; squadSlug: string; squadName: string }>(
    `/api/squads/join/${encodeURIComponent(inviteCode)}`,
    { method: 'POST', token }
  );
}

export function removeSquadMemberApi(token: string, squadId: number, targetUid: string) {
  return apiJson<{ removed: boolean }>(
    `/api/squads/${squadId}/members/${encodeURIComponent(targetUid)}`,
    { method: 'DELETE', token }
  );
}

export function regenerateSquadInviteApi(token: string, squadId: number) {
  return apiJson<{ inviteCode: string }>(`/api/squads/${squadId}/regenerate-invite`, {
    method: 'POST',
    token,
  });
}

// Phase 1.3 Goals
export function fetchPlayerGoals(copsUserId: number) {
  return apiJson<PlayerGoalsAndProgressResponse>(`/api/goals/${copsUserId}`);
}

export function createPlayerGoalApi(
  token: string,
  payload: { copsUserId: number; metric: 'mmr' | 'kd' | 'cops_rating' | 'kills'; targetValue: number }
) {
  return apiJson<{ goal: unknown }>('/api/goals', {
    method: 'POST',
    token,
    body: payload,
  });
}

export function archivePlayerGoalApi(token: string, goalId: number) {
  return apiJson<{ archived: boolean }>(`/api/goals/${goalId}`, {
    method: 'DELETE',
    token,
  });
}

// Phase 1.4 Live Streamer Showcase
export interface LiveStreamerItem {
  id: number;
  copsUserId: number;
  displayName: string;
  bio: string;
  languages: string[];
  region: string;
  twitchLogin: string | null;
  youtubeChannelId: string | null;
  youtubeHandle: string | null;
  kickSlug: string | null;
  customStreamUrl: string | null;
  isFeatured: boolean;
  nextStreamAt: string | null;
  isLive: boolean;
  liveState: {
    platform: 'twitch' | 'youtube' | 'kick' | 'custom';
    streamTitle: string | null;
    streamUrl: string | null;
    embedId: string | null;
    thumbnailUrl: string | null;
    viewerCount: number;
    gameVerified: boolean;
    startedAt: string | null;
  };
  copsStats: {
    username: string;
    clanTag: string | null;
    rank: number;
    rankLabel: string;
    mmr: number;
    avgCopsRating: number | null;
    consistencyScore: number | null;
    consistencyTier: string | null;
    todayWins: number;
    todayLosses: number;
    recentMatches: Array<{
      matchId: string;
      mapName: string;
      won: boolean;
      kills: number;
      deaths: number;
      assists: number;
      score: string;
      endedAt: number;
      rating: number | null;
    }>;
  } | null;
  queue: {
    id: number;
    status: string;
    isOpen: boolean;
    maxSlotsPerLobby: number;
    activeCount: number;
  } | null;
}

export interface MyStreamerProfileResponse {
  profile: {
    id: number;
    copsUserId: number;
    displayName: string;
    bio: string;
    languages: string[];
    region: string;
    twitchLogin: string | null;
    youtubeChannelId: string | null;
    youtubeHandle: string | null;
    kickSlug: string | null;
    customStreamUrl: string | null;
    isApproved: boolean;
    isFeatured: boolean;
    queueOpen: boolean;
    nextStreamAt: string | null;
    overlayToken: string;
    liveState: {
      isLive: boolean;
      platform: string;
      streamTitle: string | null;
      streamUrl: string | null;
      manualExpiresAt: string | null;
    } | null;
    queue: {
      id: number;
      status: string;
      maxSlotsPerLobby: number;
      cooldownGames: number;
      hasRoomCode: boolean;
      roomNotes: string | null;
      roundCounter: number;
    } | null;
  } | null;
}

export function fetchLiveDirectory(filters?: {
  platform?: string;
  language?: string;
  queueOpen?: boolean;
}) {
  const qs = new URLSearchParams();
  if (filters?.platform && filters.platform !== 'all') qs.set('platform', filters.platform);
  if (filters?.language && filters.language !== 'ALL') qs.set('language', filters.language);
  if (filters?.queueOpen) qs.set('queue_open', 'true');
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return apiJson<{ live: LiveStreamerItem[]; offline: LiveStreamerItem[]; totalApproved: number }>(
    `/api/live${suffix}`
  );
}

export function fetchMyStreamerProfile(token: string) {
  return apiJson<MyStreamerProfileResponse>('/api/streamer/profile/me', { token });
}

export function saveStreamerProfileApi(
  token: string,
  payload: {
    displayName: string;
    bio: string;
    languages: string[];
    region: string;
    twitchLogin?: string | null;
    youtubeChannelId?: string | null;
    youtubeHandle?: string | null;
    kickSlug?: string | null;
    customStreamUrl?: string | null;
    nextStreamAt?: string | null;
  }
) {
  return apiJson<MyStreamerProfileResponse>('/api/streamer/profile', {
    method: 'POST',
    token,
    body: payload,
  });
}

export function toggleManualLiveApi(
  token: string,
  payload: { isLive: boolean; platform?: string; streamTitle?: string; streamUrl?: string | null }
) {
  return apiJson<MyStreamerProfileResponse>('/api/streamer/manual-live', {
    method: 'POST',
    token,
    body: payload,
  });
}

export function reportStreamerApi(streamerId: number) {
  return apiJson<{ reported: boolean }>(`/api/live/${streamerId}/report`, { method: 'POST' });
}

export interface AdminStreamerRow {
  id: number;
  userUid: string;
  copsUserId: number;
  username: string;
  isVerifiedIgn: boolean;
  displayName: string;
  twitchLogin: string | null;
  youtubeHandle: string | null;
  youtubeChannelId: string | null;
  kickSlug: string | null;
  customStreamUrl: string | null;
  isApproved: boolean;
  isFeatured: boolean;
  reportCount: number;
  isLive: boolean;
  livePlatform: string | null;
  viewerCount: number;
  createdAt: string;
}

export function fetchAdminStreamers(token: string) {
  return apiJson<{ streamers: AdminStreamerRow[] }>('/api/admin/streamers', { token });
}

export function moderateStreamerAdmin(
  token: string,
  streamerId: number,
  payload: { isApproved?: boolean; isFeatured?: boolean; resetReports?: boolean }
) {
  return apiJson<{ updated: boolean }>(`/api/admin/streamers/${streamerId}`, {
    method: 'PATCH',
    token,
    body: payload,
  });
}

// Phase 1.5 Viewer Queue
export interface ViewerQueueEntryItem {
  id: number;
  userUid: string;
  copsUserId: number;
  ign: string;
  clanTag: string | null;
  rankLabel: string;
  mmr: number;
  avgCopsRating: number | null;
  status: string;
  priorityScore: number;
  gamesPlayedToday: number;
  cooldownUntilRound: number;
  onCooldown: boolean;
  joinedAt: string;
  selectedAt: string | null;
  position?: number;
}

export interface ViewerQueueStateResponse {
  queue: {
    id: number;
    streamerId: number;
    streamerDisplayName: string;
    status: 'open' | 'paused' | 'closed';
    maxSlotsPerLobby: number;
    cooldownGames: number;
    roundCounter: number;
    hasRoomCode: boolean;
    roomNotes: string | null;
  };
  nowPlaying: ViewerQueueEntryItem[];
  waiting: ViewerQueueEntryItem[];
  totalWaiting: number;
  callerAccess: {
    isOwner: boolean;
    canViewRoomCode: boolean;
    myEntry: ViewerQueueEntryItem | null;
    myPosition: number | null;
  };
}

export function fetchStreamerQueue(streamerId: number, token?: string | null) {
  return apiJson<ViewerQueueStateResponse>(`/api/queues/streamer/${streamerId}`, {
    token: token ?? undefined,
  });
}

export function fetchQueueOverlay(streamerId: number, overlayToken: string) {
  return apiJson<{
    streamerDisplayName: string;
    status: string;
    maxSlotsPerLobby: number;
    totalWaiting: number;
    nowPlaying: Array<{ ign: string; clanTag: string | null; rankLabel: string; status: string }>;
    upNext: Array<{
      position: number;
      ign: string;
      clanTag: string | null;
      rankLabel: string;
      gamesPlayedToday: number;
    }>;
  }>(`/api/queues/overlay/${streamerId}?token=${encodeURIComponent(overlayToken)}`);
}

export function fetchQueueRoomCode(token: string, queueId: number) {
  return apiJson<{ queueId: number; roomCode: string | null; roomNotes: string | null; status: string }>(
    `/api/queues/${queueId}/room-code`,
    { token }
  );
}

export function updateQueueSettingsApi(
  token: string,
  queueId: number,
  payload: {
    status?: string;
    maxSlotsPerLobby?: number;
    cooldownGames?: number;
    roomCode?: string;
    roomNotes?: string;
  }
) {
  return apiJson<ViewerQueueStateResponse>(`/api/queues/${queueId}/settings`, {
    method: 'PATCH',
    token,
    body: payload,
  });
}

export function joinViewerQueueApi(token: string, queueId: number) {
  return apiJson<ViewerQueueStateResponse>(`/api/queues/${queueId}/join`, {
    method: 'POST',
    token,
  });
}

export function leaveViewerQueueApi(token: string, queueId: number) {
  return apiJson<ViewerQueueStateResponse>(`/api/queues/${queueId}/leave`, {
    method: 'POST',
    token,
  });
}

export function pullNextQueuePlayersApi(token: string, queueId: number, count?: number) {
  return apiJson<{ selectedCount: number; state: ViewerQueueStateResponse }>(
    `/api/queues/${queueId}/pull-next`,
    { method: 'POST', token, body: count ? { count } : {} }
  );
}

export function markQueueMatchDoneApi(token: string, queueId: number) {
  return apiJson<ViewerQueueStateResponse>(`/api/queues/${queueId}/mark-done`, {
    method: 'POST',
    token,
  });
}

export function manageQueueEntryApi(
  token: string,
  queueId: number,
  entryId: number,
  action: 'playing' | 'kick' | 'skip' | 'priority'
) {
  return apiJson<ViewerQueueStateResponse>(`/api/queues/${queueId}/entries/${entryId}`, {
    method: 'POST',
    token,
    body: { action },
  });
}

// Phase 1.6 VOD Sessions & ClipSync Export
export interface VodSessionItem {
  id: number;
  copsUserId: number;
  streamerName: string;
  platform: string;
  streamTitle: string;
  vodUrl: string | null;
  isLive: boolean;
  startedAt: number;
  endedAt: number | null;
  matchedMatches: Array<{
    matchId: string;
    mapName: string;
    won: boolean;
    score: string;
    kills: number;
    deaths: number;
    assists: number;
    damageDealt: number;
    copsRating: number | null;
    adr: number | null;
    startOffsetSec: number;
    endOffsetSec: number;
    offsetFormatted: string;
    deepLink: string | null;
  }>;
}

export function fetchVodSessions(copsUserId: number) {
  return apiJson<{ sessions: VodSessionItem[] }>(`/api/vod/sessions/${copsUserId}`);
}

export function saveVodSessionApi(
  token: string,
  payload: {
    sessionId?: number;
    platform: string;
    streamTitle: string;
    vodUrl: string;
    startedAt: number;
    endedAt?: number | null;
  }
) {
  return apiJson<{ session: { id: number } }>('/api/vod/sessions', {
    method: 'POST',
    token,
    body: payload,
  });
}

export function fetchClipSyncExportJson(sessionId: number) {
  return apiJson<{
    stream_title: string;
    source_url: string;
    clips: Array<{
      title: string;
      start: number;
      end: number;
      priority: 'high' | 'medium' | 'low';
      tags: string[];
      hook_note: string;
    }>;
  }>(`/api/vod/sessions/${sessionId}/clipsync`);
}

