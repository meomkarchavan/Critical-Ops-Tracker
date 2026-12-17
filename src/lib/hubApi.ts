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

export type OverlayLayout = 'pill' | 'card' | 'bar';
export type OverlayScope = 'stream' | 'overall';
export type OverlayFormStyle = 'letters' | 'dots' | 'off';

export interface StatsOverlayConfig {
  layout: OverlayLayout;
  scope: OverlayScope;
  form: OverlayFormStyle;
  formCount: 5 | 10;
  opacity: number;
  scale: number;
  accent: string;
  kd: boolean;
  delta: boolean;
  streak: boolean;
  label: string;
}

export const DEFAULT_STATS_OVERLAY_CONFIG: StatsOverlayConfig = {
  layout: 'pill',
  scope: 'stream',
  form: 'letters',
  formCount: 5,
  opacity: 85,
  scale: 100,
  accent: '#ff5733',
  kd: true,
  delta: true,
  streak: true,
  label: '',
};

export interface StreamOverlayPayload {
  ign: string;
  division: string;
  rankIcon: number | null;
  mmr: number;
  stream: {
    deltaMmr: number;
    wins: number;
    losses: number;
    draws: number;
    kd: number;
    winRate: number;
  };
  overall: {
    wins: number;
    losses: number;
    kd: number;
    winRate: number;
    peakMmr: number;
  };
  recentForm: Array<'W' | 'L' | 'D'>;
  winStreak: number;
  config: Partial<StatsOverlayConfig> | null;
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
  let data: Record<string, unknown> = {};
  try {
    data = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    data = {};
  }
  if (!res.ok) {
    const errObj = data?.error as { message?: string } | undefined;
    const msg = errObj?.message || `Request failed (${res.status})`;
    const err = new Error(msg) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  return data as T;
}

export function fetchCommunityLeaderboard(params: {
  period: 'daily' | 'weekly' | 'season' | 'all_time';
  metric: 'mmr_gained' | 'mmr' | 'kills' | 'wins' | 'headshots' | 'kd';
  mode?: 'ranked' | 'casual';
  region: string;
  rank: string;
}) {
  const qs = new URLSearchParams({
    period: params.period,
    metric: params.metric,
    mode: params.mode ?? 'ranked',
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

export type InsightsSectionParam = 'overview' | 'arsenal' | 'goals';

export function fetchPlayerInsights(copsUserId: number, section?: InsightsSectionParam) {
  const qs = section ? `?section=${section}` : '';
  return apiJson<PlayerInsightsResponse>(`/api/insights/${copsUserId}${qs}`);
}

export function fetchHallOfFame() {
  return apiJson<HallOfFameResponse>('/api/hall-of-fame');
}

export function fetchStreamOverlay(copsUserId: number) {
  return apiJson<StreamOverlayPayload>(`/api/overlay/${copsUserId}`);
}

export function saveStreamerOverlayConfigApi(
  token: string,
  config: Partial<StatsOverlayConfig>
) {
  return apiJson<{ ok: boolean; config: StatsOverlayConfig }>(
    '/api/streamer/overlay-config',
    { method: 'PATCH', token, body: config }
  );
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
  verifiedPlayers?: Array<{
    copsUserId: number;
    username: string;
    clanTag: string | null;
    regionTag: string;
    currentRank: number;
    currentMmr: number;
    consentGiven: boolean;
    isHidden: boolean;
    ownerUid: string | null;
    lastSyncedAt: string | null;
  }>;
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

export interface FullMatchPlayerEntry {
  copsUserId: number;
  username: string;
  team: number;
  won: boolean;
  kills: number;
  deaths: number;
  assists: number;
  damageDealt: number;
  inputDeviceFlags: number;
  leftMatch: boolean;
  leaveReason: string | null;
  level: number;
  partyKey: string | null;
  rating: {
    finalRating: number;
    rawRating: number;
    adr: number;
    kpr: number;
    dpr: number;
    apr: number;
    rounds: number;
    lobbyMultiplier: number;
    isIncomplete: boolean;
  } | null;
}

export interface FullMatchDetailResponse {
  archived: boolean;
  match: {
    id: string;
    gameType: number;
    gameModeId: number;
    serverId: number;
    mapId: number;
    winningTeam: number;
    winCondition: string;
    scoreTeam0: number;
    scoreTeam1: number;
    factionTeam0: number;
    factionTeam1: number;
    startedAt: number;
    endedAt: number;
    replayId: string | null;
    lobbyAvgMmr: number | null;
    lobbyMmrSampleCount: number;
    advantageLabel: 'Underdog' | 'Even' | 'Favored' | null;
  };
  players: FullMatchPlayerEntry[];
  vodLink: {
    sessionId: number;
    streamerName: string;
    copsUserId: number;
    platform: string;
    streamTitle: string;
    vodUrl: string;
    deepLink: string;
    offsetFormatted: string;
  } | null;
}

export function fetchFullMatchDetail(matchId: string, viewerCopsUserId?: number) {
  const qs = viewerCopsUserId ? `?viewer_id=${viewerCopsUserId}` : '';
  return apiJson<FullMatchDetailResponse>(`/api/matches/${encodeURIComponent(matchId)}${qs}`);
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
    alertSettings?: {
      rank_up: boolean;
      new_peak_mmr: boolean;
      win_streak: boolean;
      big_match: boolean;
      shop_redemption: boolean;
      queue_join: boolean;
      new_registration: boolean;
    };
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
    primaryPlatform?: string;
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
  readyExpiresAt?: string | null;
  platform?: string;
  chatUsername?: string | null;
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
    readyTimeoutSeconds?: number;
    allowGuestChatJoin?: boolean;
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

export type QueueOverlayLayout = 'card' | 'pill' | 'minimal';
export type QueueJoinHintMode = 'url' | 'command';

export interface QueueOverlayConfig {
  layout: QueueOverlayLayout;
  autoHideWhenClosed: boolean;
  maxVisible: 3 | 5 | 8;
  showPicked: boolean;
  showJoinHint: boolean;
  joinHintMode: QueueJoinHintMode;
  label: string;
  opacity: number;
  scale: number;
  accent: string;
}

export const DEFAULT_QUEUE_OVERLAY_CONFIG: QueueOverlayConfig = {
  layout: 'card',
  autoHideWhenClosed: true,
  maxVisible: 5,
  showPicked: true,
  showJoinHint: true,
  joinHintMode: 'url',
  label: 'VIEWER GAMES',
  opacity: 85,
  scale: 100,
  accent: '#ff5733',
};

export function fetchQueueOverlay(streamerId: number, overlayToken: string) {
  return apiJson<{
    streamerDisplayName: string;
    slug?: string;
    status: string;
    maxSlotsPerLobby: number;
    totalWaiting: number;
    config?: Partial<QueueOverlayConfig> | null;
    nowPlaying: Array<{
      ign: string;
      clanTag: string | null;
      rankLabel: string;
      status: string;
      platform?: string;
      readyExpiresAt?: string | null;
    }>;
    upNext: Array<{
      position: number;
      ign: string;
      clanTag: string | null;
      rankLabel: string;
      gamesPlayedToday: number;
      platform?: string;
    }>;
  }>(`/api/queues/overlay/${streamerId}?token=${encodeURIComponent(overlayToken)}`);
}

export function saveQueueOverlayConfigApi(
  token: string,
  queueConfig: Partial<QueueOverlayConfig>
) {
  return apiJson<{ ok: boolean; config: QueueOverlayConfig }>(
    '/api/streamer/overlay-config',
    { method: 'PATCH', token, body: { type: 'queue', queueConfig } }
  );
}

export function rotateQueueMatchApi(token: string, queueId: number, autoPickCount?: number) {
  return apiJson<{ selectedCount: number; state: ViewerQueueStateResponse }>(
    `/api/queue/${queueId}/rotate`,
    { method: 'POST', token, body: { autoPickCount: autoPickCount ?? 0 } }
  );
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
    readyTimeoutSeconds?: number;
    allowGuestChatJoin?: boolean;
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
  action: 'playing' | 'kick' | 'skip' | 'priority' | 'skip_and_replace'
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

// ============================================================================
// Phase 2: Alerts, Follows, OBS Alerts, Live Summary, Points Shop, Challenges, Quests
// ============================================================================

export interface LiveSummaryResponse {
  liveCount: number;
  featured: {
    streamerId: number;
    copsUserId: number;
    displayName: string;
    platform: string;
    streamTitle: string | null;
    viewerCount: number;
  } | null;
  updatedAt: number;
}

export function fetchLiveSummary() {
  return apiJson<LiveSummaryResponse>('/api/live/summary');
}

export interface FollowedPlayerItem {
  id: number;
  targetCopsUserId: number;
  username: string;
  clanTag: string | null;
  currentRank: number;
  currentMmr: number;
  notifyRankUp: boolean;
  notifyPeak: boolean;
  notifyStreak: boolean;
  notifyLive: boolean;
  createdAt: string;
}

export function fetchMyFollows(token: string) {
  return apiJson<{ follows: FollowedPlayerItem[] }>('/api/follows/mine', { token });
}

export function followPlayerApi(
  token: string,
  copsUserId: number,
  prefs?: {
    notifyRankUp?: boolean;
    notifyPeak?: boolean;
    notifyStreak?: boolean;
    notifyLive?: boolean;
  }
) {
  return apiJson<{ follow: FollowedPlayerItem }>(`/api/follows/${copsUserId}`, {
    method: 'POST',
    token,
    body: prefs ?? {},
  });
}

export function unfollowPlayerApi(token: string, copsUserId: number) {
  return apiJson<{ unfollowed: boolean; targetCopsUserId: number }>(`/api/follows/${copsUserId}`, {
    method: 'DELETE',
    token,
  });
}

export interface UserAlertChannelsResponse {
  channels: {
    inAppEnabled: boolean;
    hasDiscordWebhook: boolean;
    discordWebhookMasked: string | null;
    telegramChatId: string | null;
    telegramLinkCode: string | null;
    whatsappPhone: string | null;
    webPushSubscriptionCount?: number;
    serverCapabilities: {
      telegramConfigured: boolean;
      whatsappConfigured: boolean;
      webPushConfigured?: boolean;
    };
  };
}

export function fetchMyAlertChannels(token: string) {
  return apiJson<UserAlertChannelsResponse>('/api/me/alert-channels', { token });
}

export function updateMyAlertChannels(
  token: string,
  payload: {
    discordWebhookUrl?: string | null;
    telegramChatId?: string | null;
    generateTelegramCode?: boolean;
    whatsappPhone?: string | null;
    inAppEnabled?: boolean;
  }
) {
  return apiJson<UserAlertChannelsResponse>('/api/me/alert-channels', {
    method: 'PATCH',
    token,
    body: payload,
  });
}

export function testMyAlertChannels(token: string) {
  return apiJson<{
    result: { inApp: boolean; discord: boolean | null; telegram: boolean | null; whatsapp: boolean | null };
  }>('/api/me/alert-channels/test', { method: 'POST', token });
}

export interface InAppNotificationItem {
  id: number;
  eventId: number;
  eventType: string;
  copsUserId: number | null;
  title: string;
  message: string;
  isRead: boolean;
  createdAt: string;
}

export function fetchMyNotifications(token: string) {
  return apiJson<{ unreadCount: number; notifications: InAppNotificationItem[] }>(
    '/api/notifications',
    { token }
  );
}

export function markNotificationsReadApi(token: string, ids?: number[]) {
  return apiJson<{ ok: boolean }>('/api/notifications/read', {
    method: 'POST',
    token,
    body: ids ? { ids } : {},
  });
}

export interface StreamerAlertSettingsPayload {
  rank_up: boolean;
  new_peak_mmr: boolean;
  win_streak: boolean;
  big_match: boolean;
  post_match_recap: boolean;
  shop_redemption: boolean;
  queue_join: boolean;
  new_registration: boolean;
}

export function updateStudioAlertSettingsApi(
  token: string,
  partial: Partial<StreamerAlertSettingsPayload>
) {
  return apiJson<{ alertSettings: StreamerAlertSettingsPayload }>('/api/studio/alerts/settings', {
    method: 'PATCH',
    token,
    body: partial,
  });
}

export function sendStudioTestAlertApi(token: string, eventType: string) {
  return apiJson<{ alert: { id: number; title: string; message: string } }>(
    '/api/studio/alerts/test',
    {
      method: 'POST',
      token,
      body: { eventType },
    }
  );
}

export type AlertsPosition = 'top-center' | 'top-right' | 'bottom-center';
export type AlertsAnimation = 'drop' | 'expand' | 'pop';
export type AlertsDurationSec = 4 | 6 | 8;

export interface AlertsOverlayConfig {
  position: AlertsPosition;
  animation: AlertsAnimation;
  durationSec: AlertsDurationSec;
  opacity: number;
  scale: number;
  accent: string;
  sound: boolean;
  volume: number;
  enabledEvents: {
    match_recap: boolean;
    rank_up: boolean;
    rank_down: boolean;
    win_streak: boolean;
    peak_mmr: boolean;
    viewer_picked: boolean;
  };
}

export const DEFAULT_ALERTS_OVERLAY_CONFIG: AlertsOverlayConfig = {
  position: 'top-center',
  animation: 'drop',
  durationSec: 6,
  opacity: 88,
  scale: 100,
  accent: '#ff5733',
  sound: false,
  volume: 50,
  enabledEvents: {
    match_recap: true,
    rank_up: true,
    rank_down: false,
    win_streak: true,
    peak_mmr: true,
    viewer_picked: true,
  },
};

export interface OverlayAlertEventItem {
  id: number;
  eventType: string;
  title: string;
  message: string;
  payload?: Record<string, unknown> | null;
  createdAt: string;
}

export function fetchOverlayAlerts(streamerId: number, token: string, afterId: number) {
  const qs = new URLSearchParams({ token, afterId: String(afterId) });
  return apiJson<{
    latestId: number;
    alerts: OverlayAlertEventItem[];
    config?: Partial<AlertsOverlayConfig> | null;
  }>(`/api/overlay/alerts/${streamerId}?${qs.toString()}`);
}

export function saveAlertsOverlayConfigApi(
  token: string,
  alertsConfig: Partial<AlertsOverlayConfig>
) {
  return apiJson<{ ok: boolean; config: AlertsOverlayConfig }>(
    '/api/streamer/overlay-config',
    { method: 'PATCH', token, body: { type: 'alerts', alertsConfig } }
  );
}

export type TestAlertType =
  | 'match_recap'
  | 'rank_up'
  | 'rank_down'
  | 'win_streak'
  | 'peak_mmr'
  | 'viewer_picked';

export function sendAlertsTestTriggerApi(token: string, type: TestAlertType) {
  return apiJson<{ ok: boolean; id: number | null; eventType: string }>(
    '/api/streamer/overlays/test-alert',
    { method: 'POST', token, body: { type } }
  );
}

// Points Shop
export interface PublicShopItem {
  id: number;
  streamerId: number;
  streamerName: string;
  streamerCopsUserId: number;
  title: string;
  description: string;
  itemType: 'map_pick' | 'weapon_challenge' | 'priority_queue' | 'custom' | string;
  costPoints: number;
  cooldownMinutes: number;
  maxPerStream: number | null;
  isActive: boolean;
  createdAt: string;
}

export interface ShopRedemptionItem {
  id: number;
  itemId: number;
  itemTitle: string;
  itemType: string;
  streamerId: number;
  streamerName?: string;
  buyerUid?: string;
  buyerIgn?: string | null;
  note: string;
  costPaid: number;
  status: 'pending' | 'fulfilled' | 'refunded' | string;
  priorityPassUnused: boolean;
  createdAt: string;
  resolvedAt: string | null;
}

export function fetchPublicShopItems(streamerId?: number) {
  const qs = streamerId ? `?streamerId=${streamerId}` : '';
  return apiJson<{ items: PublicShopItem[] }>(`/api/shop/items${qs}`);
}

export function fetchStudioShop(token: string) {
  return apiJson<{
    streamerId: number | null;
    items: Array<Omit<PublicShopItem, 'streamerName' | 'streamerCopsUserId'>>;
    redemptions: ShopRedemptionItem[];
  }>('/api/studio/shop', { token });
}

export function createShopItemApi(
  token: string,
  payload: {
    title: string;
    description?: string;
    itemType: string;
    costPoints: number;
    cooldownMinutes?: number;
    maxPerStream?: number | null;
  }
) {
  return apiJson<{ item: PublicShopItem }>('/api/studio/shop/items', {
    method: 'POST',
    token,
    body: payload,
  });
}

export function updateShopItemApi(
  token: string,
  itemId: number,
  payload: Partial<{
    title: string;
    description: string;
    costPoints: number;
    cooldownMinutes: number;
    maxPerStream: number | null;
    isActive: boolean;
  }>
) {
  return apiJson<{ item: PublicShopItem }>(`/api/studio/shop/items/${itemId}`, {
    method: 'PATCH',
    token,
    body: payload,
  });
}

export function deleteShopItemApi(token: string, itemId: number) {
  return apiJson<{ deleted: boolean }>(`/api/studio/shop/items/${itemId}`, {
    method: 'DELETE',
    token,
  });
}

export function redeemShopItemApi(token: string, itemId: number, note?: string) {
  return apiJson<{
    redemption: ShopRedemptionItem;
    remainingPoints: number;
    priorityAppliedNow: boolean;
    priorityPassSaved: boolean;
  }>(`/api/shop/redeem/${itemId}`, {
    method: 'POST',
    token,
    body: { note: note ?? '' },
  });
}

export function resolveShopRedemptionApi(
  token: string,
  redemptionId: number,
  action: 'fulfilled' | 'refunded'
) {
  return apiJson<{ redemption: ShopRedemptionItem }>(
    `/api/shop/redemptions/${redemptionId}/resolve`,
    {
      method: 'POST',
      token,
      body: { action },
    }
  );
}

export function fetchMyRedemptions(token: string) {
  return apiJson<{ redemptions: ShopRedemptionItem[] }>('/api/shop/redemptions/mine', { token });
}

// Beat the Streamer Challenges
export interface ChallengeLeaderboardRow {
  participantId: number;
  userUid: string;
  copsUserId: number;
  username: string;
  clanTag: string | null;
  currentRank: number;
  matchesCount: number;
  qualified: boolean;
  score: number | null;
  beatingStreamer: boolean;
  pointsAwarded: number;
  joinedAt: string;
}

export interface StreamerChallengeDetail {
  id: number;
  streamerId: number;
  streamerName: string;
  streamerCopsUserId: number;
  streamerIgn: string;
  title: string;
  description: string;
  metric: 'avg_rating' | 'max_kills' | 'avg_adr' | 'mmr_gained' | string;
  minMatches: number;
  rewardPoints: number;
  startsAt: string;
  endsAt: string;
  status: 'active' | 'settled' | 'cancelled' | string;
  streamerMatchesCount: number;
  streamerBenchmark: number | null;
  participantCount: number;
  isJoined: boolean;
  isOwner: boolean;
  leaderboard: ChallengeLeaderboardRow[];
}

export function fetchChallenges(token?: string | null) {
  return apiJson<{ challenges: StreamerChallengeDetail[] }>('/api/challenges', {
    token: token ?? undefined,
  });
}

export function createChallengeApi(
  token: string,
  payload: {
    title: string;
    description?: string;
    metric: string;
    minMatches?: number;
    rewardPoints?: number;
    durationDays?: number;
  }
) {
  return apiJson<{ challenge: StreamerChallengeDetail }>('/api/challenges', {
    method: 'POST',
    token,
    body: payload,
  });
}

export function joinChallengeApi(token: string, challengeId: number) {
  return apiJson<{ challenge: StreamerChallengeDetail }>(`/api/challenges/${challengeId}/join`, {
    method: 'POST',
    token,
  });
}

export function settleChallengeApi(token: string, challengeId: number) {
  return apiJson<{ challenge: StreamerChallengeDetail }>(`/api/challenges/${challengeId}/settle`, {
    method: 'POST',
    token,
  });
}

// Periodic Quests
export interface PeriodicQuestItem {
  id: number;
  userUid: string;
  copsUserId: number;
  periodType: 'weekly' | 'monthly' | string;
  periodKey: string;
  questKey: string;
  title: string;
  targetValue: number;
  currentValue: number;
  rewardPoints: number;
  completedAt: string | null;
  claimedAt: string | null;
}

export interface PlayerPeriodicQuestsResponse {
  weekKey: string;
  weekResetAt: string;
  monthKey: string;
  monthResetAt: string;
  weekly: PeriodicQuestItem[];
  monthly: PeriodicQuestItem[];
}

export function fetchPlayerPeriodicQuests(copsUserId: number) {
  return apiJson<PlayerPeriodicQuestsResponse>(`/api/quests/${copsUserId}`);
}

export function claimPeriodicQuestApi(token: string, questProgressId: number) {
  return apiJson<{
    quest: PeriodicQuestItem;
    pointsAwarded: number;
    newBalance: number;
  }>(`/api/quests/${questProgressId}/claim`, {
    method: 'POST',
    token,
  });
}

// ============================================================================
// Phase 3A: Meta Overview, Replay Vault, Clans & Scouting, Tournaments, Seasons
// ============================================================================

export interface MetaOverviewData {
  generatedAt: string;
  cacheTtlHours: number;
  sampleWindows: {
    heatmapDays: number;
    metaWeeks: number;
    heatmapMatches: number;
    mapMetaMatches: number;
    mapMetaGameScope: 'ranked' | 'all';
    weaponSnapshotCount: number;
  };
  servers: Array<{
    id: number;
    name: string;
    region?: string;
    status?: string;
    load?: number;
  }>;
  heatmaps: Array<{
    regionKey: string;
    serverId: number | null;
    label: string;
    status: string | null;
    totalMatches: number;
    peakHourUtc: number;
    peakMatches: number;
    hours: Array<{ hourUtc: number; matches: number; intensity: number }>;
  }>;
  mapMeta: Array<{
    mapId: number;
    mapName: string;
    matches: number;
    pickRatePct: number;
    pickRateDeltaPct: number;
    coalitionWinRatePct: number;
    breachWinRatePct: number;
    avgRounds: number;
    avgDurationSec: number;
    weeklyPickRates: Array<{ week: string; pickRatePct: number; matches: number }>;
  }>;
  weaponMeta: Array<{
    name: string;
    kills: number;
    headshots: number;
    killSharePct: number;
    killShareDeltaPct: number;
    avgHsPct: number;
    weeklyShares: Array<{ week: string; killSharePct: number; hsPct: number }>;
  }>;
  weeks: string[];
}

export function fetchMetaOverview(forceRefresh = false) {
  return apiJson<MetaOverviewData>(`/api/meta/overview${forceRefresh ? '?refresh=1' : ''}`);
}

export interface VaultEntryItem {
  id: number;
  entryType: 'replay' | 'clip';
  matchId: string | null;
  replayId: string | null;
  clipUrl: string | null;
  clipProvider: 'youtube' | 'twitch' | 'kick' | 'medal' | 'streamable' | null;
  clipEmbedId: string | null;
  mapId: number | null;
  mapName: string | null;
  title: string;
  note: string;
  tags: string[];
  submitterCopsUserId: number;
  submitterIgn: string;
  upvoteCount: number;
  reportCount: number;
  isHidden: boolean;
  upvotedByViewer: boolean;
  matchScore: { scoreTeam0: number; scoreTeam1: number; endedAt: number } | null;
  createdAt: string;
}

export function fetchVaultEntries(
  params: {
    type?: 'all' | 'replay' | 'clip';
    mapId?: number | null;
    sort?: 'top' | 'new';
    tag?: string;
    matchId?: string;
    limit?: number;
  } = {},
  token?: string | null
) {
  const sp = new URLSearchParams();
  if (params.type && params.type !== 'all') sp.set('type', params.type);
  if (params.mapId) sp.set('mapId', String(params.mapId));
  if (params.sort) sp.set('sort', params.sort);
  if (params.tag) sp.set('tag', params.tag);
  if (params.matchId) sp.set('matchId', params.matchId);
  if (params.limit) sp.set('limit', String(params.limit));
  const qs = sp.toString();
  return apiJson<{ entries: VaultEntryItem[] }>(`/api/vault${qs ? `?${qs}` : ''}`, {
    token: token ?? undefined,
  });
}

export function createVaultEntryApi(
  token: string,
  payload: {
    entryType: 'replay' | 'clip';
    matchId?: string | null;
    replayId?: string | null;
    clipUrl?: string | null;
    mapId?: number | null;
    title: string;
    note?: string;
    tags?: string;
  }
) {
  return apiJson<{ entry: VaultEntryItem }>('/api/vault', {
    method: 'POST',
    token,
    body: payload,
  });
}

export function toggleVaultUpvoteApi(token: string, entryId: number) {
  return apiJson<{ entryId: number; upvoted: boolean; upvoteCount: number }>(
    `/api/vault/${entryId}/upvote`,
    { method: 'POST', token }
  );
}

export function reportVaultEntryApi(token: string, entryId: number) {
  return apiJson<{ id: number; reportCount: number }>(`/api/vault/${entryId}/report`, {
    method: 'POST',
    token,
  });
}

export function fetchAdminVaultEntries(token: string) {
  return apiJson<{ entries: VaultEntryItem[] }>('/api/admin/vault', { token });
}

export function moderateVaultEntryAdmin(
  token: string,
  entryId: number,
  payload: { isHidden?: boolean; resetReports?: boolean }
) {
  return apiJson<{ entry: VaultEntryItem }>(`/api/admin/vault/${entryId}`, {
    method: 'PATCH',
    token,
    body: payload,
  });
}

export interface ClanLeaderboardItem {
  clanId: string;
  tag: string;
  name: string;
  region: string;
  memberCount: number;
  avgMmr: number;
  topMmr: number;
  avgCopsRating: number | null;
  weeklyWins: number;
  weeklyMatches: number;
  weeklyMmrGained: number;
  seasonWins: number;
  seasonLosses: number;
  winRate: number;
  topPlayers: Array<{ copsUserId: number; username: string; mmr: number; rank: number }>;
}

export function fetchClanStandings(period: 'weekly' | 'season' = 'weekly') {
  return apiJson<{ period: 'weekly' | 'season'; clans: ClanLeaderboardItem[] }>(
    `/api/clans/leaderboard?period=${period}`
  );
}

export interface ClanScoutingReportData {
  clan: {
    id: string;
    tag: string;
    name: string;
    description: string;
    region: string;
    updatedAt: string;
  };
  overview: {
    memberCount: number;
    avgMmr: number;
    topMmr: number;
    avgCopsRating: number | null;
    combinedWins: number;
    combinedLosses: number;
    combinedWinRate: number;
    archivedMatchesAnalyzed: number;
  };
  roster: Array<{
    copsUserId: number;
    username: string;
    currentMmr: number;
    currentRank: number;
    avgCopsRating: number | null;
    rankedWins: number;
    rankedLosses: number;
    isVerifiedOwner: boolean;
    lastSeenAt: string;
  }>;
  scouting: {
    mapPool: Array<{
      mapId: number;
      mapName: string;
      games: number;
      wins: number;
      winRate: number;
      avgKills: number;
    }>;
    bestMap: { mapId: number; mapName: string; games: number; winRate: number } | null;
    banWorthyMap: { mapId: number; mapName: string; games: number; winRate: number } | null;
    inputSplit: {
      touchPct: number;
      gamepadPct: number;
      kbmPct: number;
      samples: number;
    };
    stackTendency: {
      avgStackSize: number;
      multiStackMatchPct: number;
      corePairs: Array<{
        playerAId: number;
        playerAName: string;
        playerBId: number;
        playerBName: string;
        gamesTogether: number;
        winRate: number;
      }>;
    };
    recentForm: Array<{
      matchId: string;
      mapId: number;
      mapName: string;
      won: boolean;
      scoreTeam0: number;
      scoreTeam1: number;
      clanMembersInMatch: number;
      endedAt: number;
    }>;
  };
}

export function fetchClanScoutingReport(clanId: string) {
  return apiJson<ClanScoutingReportData>(`/api/clans/${encodeURIComponent(clanId)}`);
}

export function triggerClanBackfillAdmin(token: string) {
  return apiJson<{ clansIndexed: number; membersIndexed: number }>('/api/admin/clans/backfill', {
    method: 'POST',
    token,
  });
}

export interface TournamentSummaryItem {
  id: number;
  slug: string;
  title: string;
  description: string;
  organizerUid: string;
  format: string;
  maxTeams: number;
  teamSize: number;
  status: 'registration' | 'pickems_open' | 'in_progress' | 'completed' | string;
  pickemRewardPoints: number;
  startsAt: string;
  createdAt: string;
  teamCount: number;
  pickemCount: number;
}

export interface TournamentDetailData {
  tournament: {
    id: number;
    slug: string;
    title: string;
    description: string;
    organizerUid: string;
    format: string;
    maxTeams: number;
    teamSize: number;
    status: 'registration' | 'pickems_open' | 'in_progress' | 'completed' | string;
    pickemRewardPoints: number;
    startsAt: string;
    createdAt: string;
    championTeamId: number | null;
  };
  teams: Array<{
    id: number;
    name: string;
    tag: string;
    captainUid: string;
    avgMmr: number;
    seed: number | null;
    pickemVotes: number;
    roster: Array<{ copsUserId: number; username: string; mmr: number; rank: number }>;
  }>;
  matches: Array<{
    id: number;
    roundNumber: number;
    matchIndex: number;
    teamAId: number | null;
    teamBId: number | null;
    winnerTeamId: number | null;
    scoreA: number | null;
    scoreB: number | null;
    verifiedCopsMatchId: string | null;
    status: 'pending' | 'disputed' | 'verified';
    verifiedAt: string | null;
  }>;
  pickemTotalVotes: number;
  viewerPickem: { pickedWinnerTeamId: number; pointsAwarded: number } | null;
  viewerIsOrganizer: boolean;
  viewerCaptainTeamId: number | null;
}

export function fetchTournaments(status?: string) {
  const qs = status && status !== 'all' ? `?status=${encodeURIComponent(status)}` : '';
  return apiJson<{ tournaments: TournamentSummaryItem[] }>(`/api/tournaments${qs}`);
}

export function createTournamentApi(
  token: string,
  payload: {
    title: string;
    description?: string;
    maxTeams?: number;
    teamSize?: number;
    pickemRewardPoints?: number;
    startsAt?: string;
  }
) {
  return apiJson<{ tournament: TournamentSummaryItem }>('/api/tournaments', {
    method: 'POST',
    token,
    body: payload,
  });
}

export function fetchTournamentDetail(slug: string, token?: string | null) {
  return apiJson<TournamentDetailData>(`/api/tournaments/${encodeURIComponent(slug)}`, {
    token: token ?? undefined,
  });
}

export function registerTournamentTeamApi(
  token: string,
  slug: string,
  payload: { name: string; tag: string; rosterCopsIds: number[] }
) {
  return apiJson<{ team: { id: number; name: string; tag: string; avgMmr: number } }>(
    `/api/tournaments/${encodeURIComponent(slug)}/teams`,
    { method: 'POST', token, body: payload }
  );
}

export function advanceTournamentStageApi(
  token: string,
  slug: string,
  nextStatus: 'pickems_open' | 'in_progress'
) {
  return apiJson<{ slug: string; status: string }>(
    `/api/tournaments/${encodeURIComponent(slug)}/advance-stage`,
    { method: 'POST', token, body: { nextStatus } }
  );
}

export function submitTournamentPickemApi(
  token: string,
  slug: string,
  pickedWinnerTeamId: number
) {
  return apiJson<{ pickem: { pickedWinnerTeamId: number } }>(
    `/api/tournaments/${encodeURIComponent(slug)}/pickem`,
    { method: 'POST', token, body: { pickedWinnerTeamId } }
  );
}

export function verifyTournamentMatchApi(
  token: string,
  slug: string,
  tmId: number,
  payload: {
    copsMatchId?: string;
    organizerOverrideWinnerTeamId?: number;
    scoreAOverride?: number;
    scoreBOverride?: number;
  }
) {
  return apiJson<{
    verified: boolean;
    disputed?: boolean;
    reason?: string;
    winnerTeamId?: number;
    scoreA?: number;
    scoreB?: number;
    tournamentCompleted?: boolean;
    pickemWinnersPaid?: number;
  }>(`/api/tournaments/${encodeURIComponent(slug)}/matches/${tmId}/verify`, {
    method: 'POST',
    token,
    body: payload,
  });
}

export interface SeasonRecapListItem {
  seasonNumber: number;
  title: string;
  generatedAt: string;
}

export interface SeasonRecapData {
  seasonNumber: number;
  title: string;
  generatedAt: string;
  totals: {
    trackedPlayers: number;
    archivedMatches: number;
    indexedClans: number;
  };
  topMmr: Array<{
    copsUserId: number;
    username: string;
    clanTag: string | null;
    clanId: string | null;
    currentMmr: number;
    currentRank: number;
    rankedWins: number;
    rankedLosses: number;
  }>;
  highestRating: {
    minMatchesUsed: number;
    players: Array<{
      copsUserId: number;
      username: string;
      clanTag: string | null;
      clanId: string | null;
      avgRating: number;
      matchesRated: number;
      currentMmr: number;
    }>;
  };
  mostWins: Array<{
    copsUserId: number;
    username: string;
    clanTag: string | null;
    clanId: string | null;
    rankedWins: number;
    rankedLosses: number;
    winRate: number;
    currentMmr: number;
  }>;
  topClans: Array<{
    clanId: string;
    tag: string;
    name: string;
    memberCount: number;
    avgMmr: number;
    avgCopsRating: number | null;
    seasonWins: number;
  }>;
  mapMeta: Array<{
    mapId: number;
    mapName: string;
    matches: number;
    pickRatePct: number;
    coalitionWinRatePct: number;
    breachWinRatePct: number;
  }>;
  weaponMeta: Array<{
    name: string;
    kills: number;
    killSharePct: number;
    avgHsPct: number;
  }>;
}

export function fetchSeasonRecapsList() {
  return apiJson<{ seasons: SeasonRecapListItem[] }>('/api/seasons');
}

export function fetchSeasonRecap(seasonNumber: number) {
  return apiJson<{ recap: SeasonRecapData }>(`/api/seasons/${seasonNumber}`);
}

export function generateSeasonRecapAdmin(
  token: string,
  seasonNumber: number,
  title?: string
) {
  return apiJson<{ recap: SeasonRecapData }>(
    `/api/admin/seasons/${seasonNumber}/generate-recap`,
    { method: 'POST', token, body: { title } }
  );
}

// ============================================================================
// Phase 3B: Web Push, Data Export, Public Cached API v1 & Unified Mod Queue
// ============================================================================

export function fetchVapidPublicKey() {
  return apiJson<{ configured: boolean; publicKey: string | null }>('/api/push/vapid-public-key');
}

export function subscribeWebPushApi(
  token: string,
  subscription: { endpoint: string; keys: { p256dh: string; auth: string } }
) {
  return apiJson<{ subscribed: boolean; id: number }>('/api/push/subscribe', {
    method: 'POST',
    token,
    body: subscription,
  });
}

export function unsubscribeWebPushApi(token: string, endpoint?: string) {
  return apiJson<{ unsubscribed: boolean }>('/api/push/unsubscribe', {
    method: 'DELETE',
    token,
    body: endpoint ? { endpoint } : {},
  });
}

export async function triggerPlayerHistoryDownload(
  copsUserId: number,
  format: 'csv' | 'json',
  token?: string | null
): Promise<void> {
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`/api/export/player/${copsUserId}?format=${format}`, { headers });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body?.error?.message || `Export failed (HTTP ${res.status}).`);
  }
  const blob = await res.blob();
  const disp = res.headers.get('content-disposition') ?? '';
  const match = disp.match(/filename="([^"]+)"/);
  const filename = match ? match[1] : `cops-player-${copsUserId}-history.${format}`;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export interface PublicPlayerSummary {
  copsUserId: number;
  username: string;
  clanId: string | null;
  clanTag: string | null;
  clanName: string | null;
  region: string;
  isVerified: boolean;
  rank: number;
  rankLabel: string;
  mmr: number;
  globalPosition: number;
  avgCopsRating: number | null;
  consistencyScore: number | null;
  consistencyTier: string | null;
  rankedWins: number;
  rankedLosses: number;
  winRatePct: number;
  kd: number;
  bestWeaponName: string | null;
  streak: { type: 'win' | 'loss'; count: number } | null;
  recentMatches: Array<{
    matchId: string;
    mapName: string;
    gameType: string;
    won: boolean;
    score: string;
    kills: number;
    deaths: number;
    assists: number;
    copsRating: number | null;
    endedAt: number;
  }>;
  cachedAt: string;
}

export interface PublicClanSummary {
  clan: {
    id: string;
    tag: string;
    name: string;
    region: string;
    memberCount: number;
    avgMmr: number;
    totalKills: number;
    totalWins: number;
    totalLosses: number;
    avgCopsRating: number | null;
  };
  topMembers: Array<{
    copsUserId: number;
    username: string;
    currentMmr: number;
    currentRank: number;
    avgCopsRating: number | null;
  }>;
  mapPool: Array<{
    mapId: number;
    mapName: string;
    matches: number;
    wins: number;
    winRatePct: number;
  }>;
  bestMap: { mapName: string; winRatePct: number; matches: number } | null;
  banWorthyMap: { mapName: string; winRatePct: number; matches: number } | null;
  cachedAt: string;
}

export interface PublicLeaderboardSummary {
  region: string;
  limit: number;
  entries: Array<{
    position: number;
    copsUserId: number;
    username: string;
    clanTag: string | null;
    region: string;
    rank: number;
    rankLabel: string;
    mmr: number;
    avgCopsRating: number | null;
    rankedWins: number;
    rankedLosses: number;
    isVerified: boolean;
  }>;
  cachedAt: string;
}

export function fetchPublicPlayerApi(copsUserId: number) {
  return apiJson<PublicPlayerSummary>(`/api/v1/public/player/${copsUserId}`);
}

export function fetchPublicClanApi(clanId: string) {
  return apiJson<PublicClanSummary>(`/api/v1/public/clan/${encodeURIComponent(clanId)}`);
}

export function fetchPublicLeaderboardApi(region?: string, limit = 10) {
  const qs = new URLSearchParams();
  if (region && region !== 'ALL') qs.set('region', region);
  qs.set('limit', String(limit));
  return apiJson<PublicLeaderboardSummary>(`/api/v1/public/leaderboard?${qs.toString()}`);
}

export interface EmbedPlayerResponse {
  found: boolean;
  copsUserId: number;
  player: PublicPlayerSummary | null;
}

export interface EmbedClanResponse {
  found: boolean;
  clanId: string;
  clan: PublicClanSummary | null;
}

export function fetchEmbedPlayer(copsUserId: number) {
  return apiJson<EmbedPlayerResponse>(`/api/embed/player/${copsUserId}`);
}

export function fetchEmbedClan(clanId: string) {
  return apiJson<EmbedClanResponse>(`/api/embed/clan/${encodeURIComponent(clanId)}`);
}

export interface AdminAuditLogItem {
  id: number;
  adminUid: string;
  adminLabel: string;
  action: string;
  targetType: string;
  targetId: string;
  note: string;
  createdAt: string;
}

export interface AdminDisputedMatchItem {
  id: number;
  tournamentId: number;
  tournamentSlug: string;
  tournamentTitle: string;
  roundNumber: number;
  matchIndex: number;
  teamA: { id: number; name: string; tag: string } | null;
  teamB: { id: number; name: string; tag: string } | null;
  verifiedCopsMatchId: string | null;
  status: string;
}

export function fetchAdminAuditLogs(token: string, limit = 50) {
  return apiJson<{ logs: AdminAuditLogItem[] }>(`/api/admin/audit-logs?limit=${limit}`, { token });
}

export function fetchAdminDisputedMatches(token: string) {
  return apiJson<{ matches: AdminDisputedMatchItem[] }>('/api/admin/tournaments/disputed', { token });
}

export function resolveAdminDisputedMatch(
  token: string,
  tmId: number,
  payload:
    | { action: 'reset'; note?: string }
    | { action: 'override'; slug: string; winnerTeamId: number; scoreA?: number; scoreB?: number; note?: string }
) {
  return apiJson<Record<string, unknown>>(`/api/admin/tournaments/matches/${tmId}/resolve`, {
    method: 'POST',
    token,
    body: payload,
  });
}

// ============================================================================
// Streamer Live Events & OBS Overlay Suite (6 Formats)
// ============================================================================

export interface WeaponMarathonTargetDto {
  weapon: string;
  metric: 'kills' | 'headshots';
  target: number;
}

export interface WeaponMarathonProgressItemDto {
  weapon: string;
  metric: 'kills' | 'headshots';
  target: number;
  current: number;
  baseline: number;
  pct: number;
  completed: boolean;
}

export interface WeaponMarathonParticipantDto {
  id: number;
  copsUserId: number;
  ign: string;
  progress: WeaponMarathonProgressItemDto[];
  completedCount: number;
  totalTargets: number;
  overallPct: number;
  finishedAt: string | null;
}

export interface WeaponMarathonDto {
  id: number;
  slug: string;
  title: string;
  mode: 'solo' | 'race';
  gameType: number;
  status: 'setup' | 'active' | 'completed' | 'cancelled' | string;
  targets: WeaponMarathonTargetDto[];
  startedAt: string | null;
  completedAt: string | null;
  winnerCopsUserId: number | null;
  participants: WeaponMarathonParticipantDto[];
}

export function fetchMyMarathons(token: string) {
  return apiJson<{ marathons: WeaponMarathonDto[] }>('/api/marathons/my', { token });
}

export function createMarathonApi(
  token: string,
  payload: {
    title: string;
    mode: 'solo' | 'race';
    gameType?: number;
    targets: WeaponMarathonTargetDto[];
    opponentQuery?: string;
  }
) {
  return apiJson<{ marathon: WeaponMarathonDto }>('/api/marathons', {
    method: 'POST',
    token,
    body: payload,
  });
}

export function startMarathonApi(token: string, id: number) {
  return apiJson<{ marathon: WeaponMarathonDto }>(`/api/marathons/${id}/start`, {
    method: 'POST',
    token,
  });
}

export function refreshMarathonApi(token: string, id: number) {
  return apiJson<{ marathon: WeaponMarathonDto }>(`/api/marathons/${id}/refresh`, {
    method: 'POST',
    token,
  });
}

export function cancelMarathonApi(token: string, id: number) {
  return apiJson<{ cancelled: boolean; id: number }>(`/api/marathons/${id}/cancel`, {
    method: 'POST',
    token,
  });
}

export function fetchPublicMarathonOverlay(slug: string) {
  return apiJson<{ marathon: WeaponMarathonDto }>(`/api/overlay/marathon/${encodeURIComponent(slug)}`);
}

// 2. Live Duels
export interface LiveDuelDto {
  id: number;
  slug: string;
  creatorUid?: string;
  title: string;
  metric: 'kills' | 'headshots' | 'mmr_gained' | 'avg_rating' | string;
  windowType: 'timed' | 'match_count' | string;
  durationMinutes: number;
  matchLimit: number;
  playerACopsId: number;
  playerAIgn: string;
  playerBCopsId: number;
  playerBIgn: string;
  scoreA: number;
  scoreB: number;
  status: 'pending' | 'active' | 'completed' | 'cancelled' | string;
  winnerCopsId: number | null;
  startsAt: string | null;
  endsAt: string | null;
  poolA: number;
  poolB: number;
  totalPool: number;
  pctA: number;
  pctB: number;
  totalBettors: number;
  myBet?: {
    pickedSide: 'a' | 'b';
    amount: number;
    payout: number;
  } | null;
}

export function fetchLiveDuels(token?: string | null) {
  return apiJson<{ duels: LiveDuelDto[] }>('/api/duels', { token: token ?? undefined });
}

export function createLiveDuelApi(
  token: string,
  payload: {
    title: string;
    metric: 'kills' | 'headshots' | 'mmr_gained' | 'avg_rating';
    windowType: 'timed' | 'match_count';
    durationMinutes?: number;
    matchLimit?: number;
    opponentQuery: string;
  }
) {
  return apiJson<{ duel: LiveDuelDto }>('/api/duels', {
    method: 'POST',
    token,
    body: payload,
  });
}

export function startLiveDuelApi(token: string, id: number) {
  return apiJson<{ duel: LiveDuelDto }>(`/api/duels/${id}/start`, {
    method: 'POST',
    token,
  });
}

export function settleLiveDuelApi(token: string, id: number) {
  return apiJson<{ duel: LiveDuelDto }>(`/api/duels/${id}/settle`, {
    method: 'POST',
    token,
  });
}

export function cancelLiveDuelApi(token: string, id: number) {
  return apiJson<{ cancelled: boolean; id: number }>(`/api/duels/${id}/cancel`, {
    method: 'POST',
    token,
  });
}

export function placeDuelBetApi(token: string, duelId: number, pickedSide: 'a' | 'b', amount: number) {
  return apiJson<{ bet: { pickedSide: 'a' | 'b'; amount: number }; remainingPoints: number }>(
    `/api/duels/${duelId}/bet`,
    {
      method: 'POST',
      token,
      body: { pickedSide, amount },
    }
  );
}

export function fetchPublicDuelOverlay(slug: string) {
  return apiJson<{ duel: LiveDuelDto }>(`/api/overlay/duel/${encodeURIComponent(slug)}`);
}

// 3. Chat Roulette
export interface RouletteOptionDto {
  id: string;
  label: string;
  verify_type: 'weapon_kills' | 'min_rating' | 'win_match' | 'manual';
  weapon?: string;
  target?: number;
}

export interface RouletteSpinDto {
  id: number;
  triggeredByName: string;
  option: RouletteOptionDto;
  status: 'spinning' | 'active' | 'passed' | 'failed' | 'dismissed' | string;
  verifiedMatchId?: string | null;
  createdAt: string;
  resolvedAt?: string | null;
}

export interface RouletteConfigResponse {
  streamerId: number;
  spinCostPoints: number;
  options: RouletteOptionDto[];
  recentSpins: RouletteSpinDto[];
}

export function fetchRouletteConfig(streamerId: number) {
  return apiJson<RouletteConfigResponse>(`/api/roulette/${streamerId}`);
}

export function saveRouletteConfigApi(
  token: string,
  payload: { options: RouletteOptionDto[]; spinCostPoints: number }
) {
  return apiJson<RouletteConfigResponse>('/api/studio/roulette/config', {
    method: 'PUT',
    token,
    body: payload,
  });
}

export function triggerRouletteSpinApi(token: string, streamerId: number) {
  return apiJson<{ spin: RouletteSpinDto; costPaid: number }>(
    `/api/roulette/${streamerId}/spin`,
    {
      method: 'POST',
      token,
    }
  );
}

export function resolveRouletteSpinApi(
  token: string,
  spinId: number,
  status: 'passed' | 'failed' | 'dismissed'
) {
  return apiJson<{ id: number; status: string }>(`/api/studio/roulette/resolve/${spinId}`, {
    method: 'POST',
    token,
    body: { status },
  });
}

export function fetchRouletteOverlay(streamerId: number, token: string) {
  const qs = new URLSearchParams({ token });
  return apiJson<{
    streamerName: string;
    options: RouletteOptionDto[];
    spinCostPoints: number;
    activeSpin: RouletteSpinDto | null;
  }>(`/api/overlay/roulette/${streamerId}?${qs.toString()}`);
}

// 4. Gauntlet & Death-Tax
export interface StreamGauntletDto {
  id: number;
  slug: string;
  streamerId: number;
  streamerName?: string;
  copsUserId: number;
  gauntletType: 'win_streak' | 'rating_streak' | 'death_tax' | string;
  title: string;
  targetCount: number;
  minRating: number;
  taxLabel: string;
  taxPerDeath: number;
  currentProgress: number;
  sessionDeaths: number;
  resetCount: number;
  debtTotal?: number;
  status: 'active' | 'completed' | 'ended' | string;
  startedAt: string;
  updatedAt: string;
}

export function fetchMyGauntlets(token: string) {
  return apiJson<{ gauntlets: StreamGauntletDto[] }>('/api/gauntlets/my', { token });
}

export function createGauntletApi(
  token: string,
  payload: {
    gauntletType: 'win_streak' | 'rating_streak' | 'death_tax';
    title: string;
    targetCount?: number;
    minRating?: number;
    taxLabel?: string;
    taxPerDeath?: number;
  }
) {
  return apiJson<{ gauntlet: StreamGauntletDto }>('/api/gauntlets', {
    method: 'POST',
    token,
    body: payload,
  });
}

export function endGauntletApi(token: string, id: number) {
  return apiJson<{ ended: boolean; id: number }>(`/api/gauntlets/${id}/end`, {
    method: 'POST',
    token,
  });
}

export function fetchPublicGauntletOverlay(slug: string) {
  return apiJson<{ gauntlet: StreamGauntletDto }>(`/api/overlay/gauntlet/${encodeURIComponent(slug)}`);
}

export type HypeOverlayLayout = 'bar' | 'pill' | 'vertical';
export type HypeDecayPerMin = 0 | 2 | 5;

export interface HypeOverlayConfig {
  layout: HypeOverlayLayout;
  label: string;
  goalLabel: string;
  autoMomentum: boolean;
  decayPerMin: HypeDecayPerMin;
  autoHideWhenIdle: boolean;
  opacity: number;
  scale: number;
  accent: string;
}

export const DEFAULT_HYPE_OVERLAY_CONFIG: HypeOverlayConfig = {
  layout: 'bar',
  label: 'STREAM HYPE',
  goalLabel: 'CUSTOM ROOM AT 100%',
  autoMomentum: true,
  decayPerMin: 0,
  autoHideWhenIdle: false,
  opacity: 85,
  scale: 100,
  accent: '#ff5733',
};

// 6. Hype Meter
export interface HypeOverlayStateDto {
  streamerId: number;
  streamerName: string;
  currentScore: number;
  threshold: number;
  percent: number;
  updatedAt?: number;
  config?: Partial<HypeOverlayConfig> | null;
  triggered: boolean;
  triggeredRecently: boolean;
  unlockChallengeText: string;
  topChatter: { name: string; count: number } | null;
  recentBurstCount: number;
  cooldownRemainingSec: number;
}

export function saveHypeOverlayConfigApi(
  token: string,
  hypeConfig: Partial<HypeOverlayConfig>
) {
  return apiJson<{ ok: boolean; config: HypeOverlayConfig }>(
    '/api/streamer/overlay-config',
    { method: 'PATCH', token, body: { type: 'hype', hypeConfig } }
  );
}

export function adjustHypeMeterApi(
  token: string,
  payload: { delta?: number; setPercent?: number }
) {
  return apiJson<{ ok: boolean; percent: number; updatedAt: number }>(
    '/api/streamer/hype/adjust',
    { method: 'POST', token, body: payload }
  );
}

export function fetchStudioHype(token: string) {
  return apiJson<{
    config: { streamerId: number; threshold: number; unlockChallengeText: string };
    state: HypeOverlayStateDto;
  }>('/api/studio/hype', { token });
}

export function saveStudioHypeApi(
  token: string,
  payload: { threshold: number; unlockChallengeText: string }
) {
  return apiJson<{ config: { streamerId: number; threshold: number; unlockChallengeText: string } }>(
    '/api/studio/hype',
    {
      method: 'PUT',
      token,
      body: payload,
    }
  );
}

export function triggerStudioHypeTestApi(token: string, points = 35) {
  return apiJson<{
    accepted: boolean;
    cooldownRemainingSec: number;
    currentScore: number;
    justTriggered: boolean;
    threshold: number;
    unlockChallengeText: string;
  }>('/api/studio/hype/test', {
    method: 'POST',
    token,
    body: { points },
  });
}

export function fetchHypeOverlay(streamerId: number, token: string) {
  const qs = new URLSearchParams({ token });
  return apiJson<HypeOverlayStateDto>(`/api/overlay/hype/${streamerId}?${qs.toString()}`);
}






export type PrimaryStreamPlatform = 'youtube' | 'twitch' | 'kick' | 'custom';

export interface PublicStreamerLinks {
  streamerId: number;
  displayName: string;
  primaryPlatform?: PrimaryStreamPlatform;
  isLive: boolean;
  livePlatform: string | null;
  liveStreamUrl: string | null;
  twitchLogin: string | null;
  youtubeHandle: string | null;
  youtubeChannelId: string | null;
  kickSlug: string | null;
  customStreamUrl: string | null;
  youtubeUrl: string | null;
  twitchUrl: string | null;
  kickUrl: string | null;
}

export async function fetchPublicStreamerByPlayerId(
  copsUserId: number
): Promise<PublicStreamerLinks | null> {
  const res = await fetch(`/api/streamer/by-player/${copsUserId}`);
  if (!res.ok) return null;
  const data = (await res.json()) as { streamer?: PublicStreamerLinks | null };
  return data.streamer ?? null;
}

export interface StreamerChannelFields {
  primaryPlatform?: string | null;
  youtubeHandle?: string | null;
  youtubeChannelId?: string | null;
  twitchLogin?: string | null;
  kickSlug?: string | null;
  customStreamUrl?: string | null;
  youtubeUrl?: string | null;
  twitchUrl?: string | null;
  kickUrl?: string | null;
}

export function getPrimaryChannelInfo(streamer: StreamerChannelFields): {
  platform: PrimaryStreamPlatform;
  url: string | null;
  label: string;
} {
  const ytUrl =
    streamer.youtubeUrl ??
    (streamer.youtubeHandle
      ? `https://www.youtube.com/@${encodeURIComponent(streamer.youtubeHandle.replace(/^@/, ''))}`
      : streamer.youtubeChannelId
        ? `https://www.youtube.com/channel/${encodeURIComponent(streamer.youtubeChannelId)}`
        : null);
  const twUrl =
    streamer.twitchUrl ??
    (streamer.twitchLogin ? `https://www.twitch.tv/${encodeURIComponent(streamer.twitchLogin)}` : null);
  const kickUrl =
    streamer.kickUrl ??
    (streamer.kickSlug ? `https://kick.com/${encodeURIComponent(streamer.kickSlug)}` : null);
  const customUrl =
    streamer.customStreamUrl && streamer.customStreamUrl.startsWith('https://')
      ? streamer.customStreamUrl
      : null;

  const candidates: Array<{ platform: PrimaryStreamPlatform; url: string | null; label: string }> = [
    { platform: 'youtube', url: ytUrl, label: 'YouTube' },
    { platform: 'twitch', url: twUrl, label: 'Twitch' },
    { platform: 'kick', url: kickUrl, label: 'Kick' },
    { platform: 'custom', url: customUrl, label: 'Stream' },
  ];

  const preferred = (streamer.primaryPlatform ?? 'youtube').toLowerCase();
  const primary = candidates.find((c) => c.platform === preferred && c.url);
  if (primary) return primary;

  const fallback = candidates.find((c) => c.url);
  return fallback ?? { platform: 'youtube', url: null, label: 'Channel' };
}

export function getPrimaryChannelUrl(streamer: StreamerChannelFields): string | null {
  return getPrimaryChannelInfo(streamer).url;
}
