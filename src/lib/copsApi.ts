import type {
  ApiErrorDetail,
  AutohostControlRequest,
  AutohostCreateRequest,
  AutohostGame,
  ClanStanding,
  LeaderboardEntry,
  LeaderboardResponse,
  LeaderboardType,
  MatchHistoryEntry,
  MatchInfo,
  Profile,
  RateLimitInfo,
  ServerStatusMap,
  WeaponStats,
} from './types';

export class CopsApiError extends Error {
  status: number;
  code: string;
  retryAfter?: number;

  constructor(status: number, detail: ApiErrorDetail) {
    super(detail.message || `Request failed (${status})`);
    this.name = 'CopsApiError';
    this.status = status;
    this.code = detail.code || 'unknown_error';
    this.retryAfter = detail.retry_after;
  }
}

type RateLimitListener = (info: RateLimitInfo) => void;
const rateListeners = new Set<RateLimitListener>();

export function subscribeRateLimit(listener: RateLimitListener): () => void {
  rateListeners.add(listener);
  return () => {
    rateListeners.delete(listener);
  };
}

function emitRateLimit(res: Response): void {
  const limitRaw = res.headers.get('x-ratelimit-limit');
  const remainingRaw = res.headers.get('x-ratelimit-remaining');
  const resetRaw = res.headers.get('x-ratelimit-reset');
  if (limitRaw !== null && remainingRaw !== null && resetRaw !== null) {
    const info: RateLimitInfo = {
      limit: Number(limitRaw),
      remaining: Number(remainingRaw),
      resetAt: Number(resetRaw),
      updatedAt: Date.now(),
    };
    if (Number.isFinite(info.limit) && Number.isFinite(info.remaining)) {
      rateListeners.forEach((fn) => fn(info));
    }
  }
}

async function apiFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Accept: 'application/json',
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...init?.headers,
    },
  });

  emitRateLimit(res);

  const text = await res.text();
  let json: unknown = null;
  if (text) {
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
  }

  if (!res.ok) {
    const errObj =
      json && typeof json === 'object' && 'error' in json
        ? ((json as { error: ApiErrorDetail }).error ?? null)
        : null;
    const retryHeader = res.headers.get('retry-after');
    const retryAfter = errObj?.retry_after ?? (retryHeader ? Number(retryHeader) : undefined);

    const fallbackCode =
      res.status === 429
        ? 'rate_limited'
        : res.status === 403
          ? 'insufficient_permissions'
          : res.status === 401
            ? 'invalid_token'
            : res.status === 503
              ? 'server_unavailable'
              : 'request_failed';

    throw new CopsApiError(res.status, {
      code: errObj?.code ?? fallbackCode,
      message: errObj?.message ?? `Request failed with status ${res.status}`,
      retry_after: Number.isFinite(retryAfter) ? retryAfter : undefined,
    });
  }

  return json as T;
}

export async function checkApiHealth(): Promise<{ configured: boolean }> {
  return apiFetch<{ configured: boolean }>('/api/cops/health');
}

export async function fetchServerStatus(): Promise<ServerStatusMap> {
  return apiFetch<ServerStatusMap>('/api/cops/status/servers');
}

export async function fetchProfilesByUsernames(usernames: string[]): Promise<Profile[]> {
  const clean = usernames.map((u) => u.trim()).filter(Boolean);
  if (clean.length === 0) return [];
  const params = new URLSearchParams({ usernames: clean.join(',') });
  const data = await apiFetch<Profile[] | Profile>(`/api/cops/profile?${params.toString()}`);
  return Array.isArray(data) ? data : [data];
}

export async function fetchProfilesByIds(ids: number[]): Promise<Profile[]> {
  const clean = Array.from(new Set(ids.filter((id) => Number.isInteger(id) && id > 0)));
  if (clean.length === 0) return [];
  const results: Profile[] = [];
  for (let i = 0; i < clean.length; i += 20) {
    const chunk = clean.slice(i, i + 20);
    const params = new URLSearchParams({ ids: chunk.join(',') });
    const data = await apiFetch<Profile[] | Profile>(`/api/cops/profile?${params.toString()}`);
    if (Array.isArray(data)) {
      results.push(...data);
    } else if (data) {
      results.push(data);
    }
  }
  return results;
}

export async function lookupSinglePlayer(query: string): Promise<Profile> {
  const trimmed = query.trim();
  if (!trimmed) {
    throw new CopsApiError(400, {
      code: 'bad_request',
      message: 'Enter a Critical Ops username or numeric User ID.',
    });
  }

  let profiles: Profile[];
  if (/^\d+$/.test(trimmed)) {
    profiles = await fetchProfilesByIds([Number(trimmed)]);
  } else {
    profiles = await fetchProfilesByUsernames([trimmed]);
  }

  if (!profiles || profiles.length === 0) {
    throw new CopsApiError(404, {
      code: 'user_not_found',
      message: `No player found matching "${trimmed}". Check spelling or try their numeric User ID.`,
    });
  }

  return profiles[0];
}

export async function fetchPlayerMatches(userId: number): Promise<MatchHistoryEntry[]> {
  const params = new URLSearchParams({ user_id: String(userId) });
  const data = await apiFetch<MatchHistoryEntry[] | { matches?: MatchHistoryEntry[] }>(
    `/api/cops/matches/player?${params.toString()}`
  );
  if (Array.isArray(data)) return data;
  return data?.matches ?? [];
}

export async function fetchMatchesByIds(ids: string[]): Promise<MatchInfo[]> {
  const clean = ids.map((s) => s.trim()).filter(Boolean);
  if (clean.length === 0) return [];
  const params = new URLSearchParams({ ids: clean.join(',') });
  const data = await apiFetch<MatchInfo[] | { matches?: MatchInfo[] }>(
    `/api/cops/matches/fetch?${params.toString()}`
  );
  if (Array.isArray(data)) return data;
  return data?.matches ?? [];
}

export async function fetchWeaponStats(
  userId: number,
  gameType: 1 | 2
): Promise<WeaponStats[]> {
  const params = new URLSearchParams({
    user_id: String(userId),
    game_type: String(gameType),
  });
  const data = await apiFetch<WeaponStats[] | { weapons?: WeaponStats[] }>(
    `/api/cops/stats/weapons?${params.toString()}`
  );
  if (Array.isArray(data)) return data;
  return data?.weapons ?? [];
}

export async function fetchLeaderboard(
  type: LeaderboardType,
  page = 1,
  rank?: number | null
): Promise<LeaderboardResponse> {
  const params = new URLSearchParams({
    type,
    page: String(page),
  });
  if (rank !== undefined && rank !== null) {
    params.set('rank', String(rank));
  }
  return apiFetch<LeaderboardResponse>(`/api/cops/leaderboards?${params.toString()}`);
}

export async function createAutohostRoom(
  req: AutohostCreateRequest
): Promise<AutohostGame> {
  const data = await apiFetch<{ autohost: AutohostGame }>('/api/cops/autohost/create', {
    method: 'POST',
    body: JSON.stringify(req),
  });
  return data.autohost;
}

export async function pollAutohostRooms(ids: number[]): Promise<AutohostGame[]> {
  const clean = Array.from(new Set(ids.filter((id) => Number.isInteger(id) && id > 0))).slice(0, 50);
  if (clean.length === 0) return [];
  const params = new URLSearchParams({ ids: clean.join(',') });
  const data = await apiFetch<{ autohosts: AutohostGame[] }>(
    `/api/cops/autohost/poll?${params.toString()}`
  );
  return data.autohosts ?? [];
}

export async function controlAutohostRoom(req: AutohostControlRequest): Promise<void> {
  await apiFetch<unknown>('/api/cops/autohost/control', {
    method: 'POST',
    body: JSON.stringify(req),
  });
}

export function aggregateClansFromLeaderboard(entries: LeaderboardEntry[]): ClanStanding[] {
  const byClan = new Map<
    number,
    {
      clan: NonNullable<LeaderboardEntry['clan']>['basic_info'];
      totalScore: number;
      mmrSum: number;
      peakMmr: number;
      topPlayerName: string;
      topPlayerId: number;
      topPosition: number;
      members: ClanStanding['members'];
    }
  >();

  for (const entry of entries) {
    if (!entry.clan?.basic_info) continue;
    const c = entry.clan.basic_info;
    const existing = byClan.get(c.id);
    const member = {
      userId: entry.basic_info.user_id,
      name: entry.basic_info.name,
      position: entry.position,
      score: entry.score,
      mmr: entry.ranked?.mmr ?? 0,
    };

    if (!existing) {
      byClan.set(c.id, {
        clan: c,
        totalScore: entry.score,
        mmrSum: member.mmr,
        peakMmr: member.mmr,
        topPlayerName: member.name,
        topPlayerId: member.userId,
        topPosition: entry.position,
        members: [member],
      });
    } else {
      existing.totalScore += entry.score;
      existing.mmrSum += member.mmr;
      if (member.mmr > existing.peakMmr) existing.peakMmr = member.mmr;
      if (entry.position < existing.topPosition) {
        existing.topPosition = entry.position;
        existing.topPlayerName = member.name;
        existing.topPlayerId = member.userId;
      }
      if (!existing.members.some((m) => m.userId === member.userId)) {
        existing.members.push(member);
      }
    }
  }

  return Array.from(byClan.values())
    .map((item) => ({
      clan: item.clan,
      memberCount: item.members.length,
      totalScore: item.totalScore,
      avgMmr: Math.round(item.mmrSum / item.members.length),
      peakMmr: item.peakMmr,
      topPlayerName: item.topPlayerName,
      topPlayerId: item.topPlayerId,
      topPosition: item.topPosition,
      members: item.members.sort((a, b) => a.position - b.position),
    }))
    .sort((a, b) => {
      if (b.memberCount !== a.memberCount) return b.memberCount - a.memberCount;
      return b.totalScore - a.totalScore;
    });
}

export function getHumanErrorMessage(err: unknown): {
  title: string;
  message: string;
  code: string;
} {
  if (err instanceof CopsApiError) {
    switch (err.code) {
      case 'api_key_not_configured':
        return {
          title: 'API Token Not Configured',
          message:
            'Add your Critical Ops Public API token as COPS_API_KEY in AI Studio Secrets to connect live player stats, leaderboards, and custom room hosting.',
          code: err.code,
        };
      case 'invalid_token':
      case 'token_revoked':
      case 'missing_token':
        return {
          title: 'API Authentication Rejected',
          message:
            'The configured COPS_API_KEY token was rejected or revoked by Critical Ops. Generate a fresh token in-game and update COPS_API_KEY in Secrets.',
          code: err.code,
        };
      case 'insufficient_permissions':
        return {
          title: 'Autohost Permission Required',
          message:
            'This Critical Ops API token does not have the partner Autohost scope enabled. Player stats, leaderboards, and server status remain fully available.',
          code: err.code,
        };
      case 'rate_limited':
        return {
          title: 'API Rate Limit Reached',
          message: err.retryAfter
            ? `Critical Ops API quota reached. Retry available in ${err.retryAfter}s.`
            : 'Critical Ops API quota (60 requests/min) temporarily reached. Please wait a few seconds.',
          code: err.code,
        };
      case 'user_not_found':
        return {
          title: 'Player Not Found',
          message: err.message,
          code: err.code,
        };
      case 'server_unavailable':
        return {
          title: 'Game Server Unavailable',
          message:
            'The selected Critical Ops game server is currently full, restarting, or not accepting new hosted rooms. Try another online regional server.',
          code: err.code,
        };
      default:
        return {
          title: 'Request Error',
          message: err.message,
          code: err.code,
        };
    }
  }
  return {
    title: 'Unexpected Error',
    message: err instanceof Error ? err.message : 'Something went wrong while contacting the server.',
    code: 'unexpected_error',
  };
}
