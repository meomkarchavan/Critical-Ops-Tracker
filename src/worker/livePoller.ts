import { and, desc, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  registeredPlayers,
  streamSessions,
  streamerLiveState,
  streamerProfiles,
  syncLogs,
} from '../db/schema.ts';
import { invalidateCachePrefix } from './syncEngine.ts';
import { emitAlertEvent } from '../db/alerts.ts';

export type PollerProvider = 'youtube' | 'twitch';

interface ProviderBackoffState {
  consecutiveFailures: number;
  backoffUntil: number;
}

const providerBackoff: Record<PollerProvider, ProviderBackoffState> = {
  youtube: { consecutiveFailures: 0, backoffUntil: 0 },
  twitch: { consecutiveFailures: 0, backoffUntil: 0 },
};

export function computePollerBackoffMs(
  consecutiveFailures: number,
  retryAfterHeader?: string | null
): number {
  const MAX_BACKOFF_MS = 30 * 60_000;
  const BASE_BACKOFF_MS = 60_000;

  if (retryAfterHeader && typeof retryAfterHeader === 'string') {
    const trimmed = retryAfterHeader.trim();
    if (/^\d+$/.test(trimmed)) {
      const seconds = Number(trimmed);
      if (Number.isFinite(seconds) && seconds > 0) {
        return Math.min(MAX_BACKOFF_MS, Math.max(1_000, seconds * 1_000));
      }
    } else if (trimmed.length > 0) {
      const parsedMs = Date.parse(trimmed);
      if (!Number.isNaN(parsedMs)) {
        const deltaMs = parsedMs - Date.now();
        if (deltaMs > 0) {
          return Math.min(MAX_BACKOFF_MS, Math.max(1_000, deltaMs));
        }
      }
    }
  }

  const safeFailures = Number.isNaN(consecutiveFailures) || consecutiveFailures <= 0
    ? 1
    : !Number.isFinite(consecutiveFailures)
      ? 30
      : Math.floor(consecutiveFailures);
  const exp = Math.max(0, safeFailures - 1);
  return Math.min(MAX_BACKOFF_MS, BASE_BACKOFF_MS * 2 ** exp);
}

function isProviderBackedOff(provider: PollerProvider): boolean {
  return Date.now() < providerBackoff[provider].backoffUntil;
}

function resetProviderBackoff(provider: PollerProvider): void {
  providerBackoff[provider].consecutiveFailures = 0;
  providerBackoff[provider].backoffUntil = 0;
}

async function logLivePollerEvent(params: {
  endpoint: string;
  status: 'failed' | 'rate_limited';
  httpStatus: number | null;
  durationMs: number;
  rateRemaining?: number | null;
  errorMessage: string;
}): Promise<void> {
  try {
    await db.insert(syncLogs).values({
      copsUserId: null,
      endpoint: params.endpoint,
      status: params.status,
      httpStatus: params.httpStatus,
      queueWaitMs: 0,
      durationMs: Math.max(0, Math.round(params.durationMs)),
      rateRemaining: params.rateRemaining ?? null,
      deduped: false,
      errorMessage: params.errorMessage.slice(0, 300),
    });
  } catch {
    // Non-blocking telemetry
  }
}

async function recordProviderHttpError(params: {
  provider: PollerProvider;
  endpoint: string;
  httpStatus: number | null;
  retryAfterHeader?: string | null;
  durationMs: number;
  rateRemaining?: number | null;
  errorMessage: string;
}): Promise<void> {
  const isRateOrQuota = params.httpStatus === 403 || params.httpStatus === 429;
  if (isRateOrQuota) {
    const state = providerBackoff[params.provider];
    state.consecutiveFailures += 1;
    const backoffMs = computePollerBackoffMs(state.consecutiveFailures, params.retryAfterHeader);
    state.backoffUntil = Date.now() + backoffMs;
  }

  await logLivePollerEvent({
    endpoint: params.endpoint,
    status: isRateOrQuota ? 'rate_limited' : 'failed',
    httpStatus: params.httpStatus,
    durationMs: params.durationMs,
    rateRemaining: params.rateRemaining,
    errorMessage: params.errorMessage,
  });
}

export interface LiveSummaryPayload {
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

let liveSummaryCache: LiveSummaryPayload | null = null;

export function invalidateLiveSummaryCache(): void {
  liveSummaryCache = null;
}

export async function refreshLiveSummaryCache(): Promise<LiveSummaryPayload> {
  const liveRows = await db
    .select({
      streamerId: streamerProfiles.id,
      copsUserId: streamerProfiles.copsUserId,
      displayName: streamerProfiles.displayName,
      isFeatured: streamerProfiles.isFeatured,
      platform: streamerLiveState.platform,
      streamTitle: streamerLiveState.streamTitle,
      viewerCount: streamerLiveState.viewerCount,
      startedAt: streamerLiveState.startedAt,
    })
    .from(streamerLiveState)
    .innerJoin(streamerProfiles, eq(streamerLiveState.streamerId, streamerProfiles.id))
    .where(and(eq(streamerLiveState.isLive, true), eq(streamerProfiles.isApproved, true)));

  liveRows.sort((a, b) => {
    if (a.isFeatured !== b.isFeatured) return a.isFeatured ? -1 : 1;
    if (b.viewerCount !== a.viewerCount) return b.viewerCount - a.viewerCount;
    const aMs = a.startedAt ? new Date(a.startedAt).getTime() : 0;
    const bMs = b.startedAt ? new Date(b.startedAt).getTime() : 0;
    return bMs - aMs;
  });

  const top = liveRows[0] ?? null;
  liveSummaryCache = {
    liveCount: liveRows.length,
    featured: top
      ? {
          streamerId: top.streamerId,
          copsUserId: top.copsUserId,
          displayName: top.displayName,
          platform: top.platform,
          streamTitle: top.streamTitle,
          viewerCount: top.viewerCount,
        }
      : null,
    updatedAt: Date.now(),
  };
  return liveSummaryCache;
}

export async function getCachedLiveSummary(): Promise<LiveSummaryPayload> {
  if (liveSummaryCache && Date.now() - liveSummaryCache.updatedAt < 60_000) {
    return liveSummaryCache;
  }
  return refreshLiveSummaryCache();
}

interface LiveDetection {
  isLive: boolean;
  platform: 'twitch' | 'youtube' | 'kick' | 'custom';
  streamTitle: string | null;
  streamUrl: string | null;
  embedId: string | null;
  thumbnailUrl: string | null;
  viewerCount: number;
  gameVerified: boolean;
  startedAt: Date | null;
}

// Cached Twitch App OAuth token (strictly server-side)
let twitchAccessToken: { token: string; expiresAt: number } | null = null;

async function getTwitchAppToken(): Promise<string | null> {
  const clientId = process.env.TWITCH_CLIENT_ID?.trim();
  const clientSecret = process.env.TWITCH_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) return null;

  if (twitchAccessToken && Date.now() < twitchAccessToken.expiresAt - 60_000) {
    return twitchAccessToken.token;
  }

  if (isProviderBackedOff('twitch')) {
    return null;
  }

  const started = Date.now();
  try {
    const res = await fetch('https://id.twitch.tv/oauth2/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        grant_type: 'client_credentials',
      }),
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) {
      await recordProviderHttpError({
        provider: 'twitch',
        endpoint: 'live_poller:twitch:oauth',
        httpStatus: res.status,
        retryAfterHeader: res.headers.get('retry-after'),
        durationMs: Date.now() - started,
        errorMessage: `Twitch OAuth failed with HTTP ${res.status}`,
      });
      return null;
    }
    const data = (await res.json()) as { access_token?: string; expires_in?: number };
    if (!data.access_token) return null;
    resetProviderBackoff('twitch');
    twitchAccessToken = {
      token: data.access_token,
      expiresAt: Date.now() + (data.expires_in ?? 3600) * 1000,
    };
    return twitchAccessToken.token;
  } catch (err) {
    await recordProviderHttpError({
      provider: 'twitch',
      endpoint: 'live_poller:twitch:oauth',
      httpStatus: null,
      durationMs: Date.now() - started,
      errorMessage: err instanceof Error ? err.message : 'Twitch OAuth network error',
    });
    return null;
  }
}

async function pollTwitchBatch(logins: string[]): Promise<Map<string, LiveDetection>> {
  const results = new Map<string, LiveDetection>();
  if (logins.length === 0 || isProviderBackedOff('twitch')) return results;

  const clientId = process.env.TWITCH_CLIENT_ID?.trim();
  const token = await getTwitchAppToken();
  if (!clientId || !token) return results;

  // Twitch Helix supports up to 100 user_login query params in 1 call
  for (let i = 0; i < logins.length; i += 100) {
    if (isProviderBackedOff('twitch')) break;
    const chunk = logins.slice(i, i + 100);
    const params = new URLSearchParams();
    for (const login of chunk) {
      if (/^[a-zA-Z0-9_]{2,32}$/.test(login)) {
        params.append('user_login', login.toLowerCase());
      }
    }
    const started = Date.now();
    try {
      const res = await fetch(`https://api.twitch.tv/helix/streams?${params.toString()}`, {
        headers: {
          'Client-Id': clientId,
          Authorization: `Bearer ${token}`,
        },
        signal: AbortSignal.timeout(8000),
      });
      const rateRemHeader = res.headers.get('ratelimit-remaining');
      const rateRem = rateRemHeader !== null && /^\d+$/.test(rateRemHeader) ? Number(rateRemHeader) : null;
      if (!res.ok) {
        await recordProviderHttpError({
          provider: 'twitch',
          endpoint: 'live_poller:twitch:streams',
          httpStatus: res.status,
          retryAfterHeader: res.headers.get('retry-after'),
          durationMs: Date.now() - started,
          rateRemaining: rateRem,
          errorMessage: `Twitch streams returned HTTP ${res.status}`,
        });
        if (res.status === 403 || res.status === 429) break;
        continue;
      }
      resetProviderBackoff('twitch');
      const body = (await res.json()) as {
        data?: Array<{
          user_login: string;
          title: string;
          viewer_count: number;
          game_name: string;
          started_at: string;
          thumbnail_url: string;
        }>;
      };
      for (const s of body.data ?? []) {
        const login = s.user_login.toLowerCase();
        const isCops = (s.game_name ?? '').toLowerCase().includes('critical ops');
        results.set(login, {
          isLive: true,
          platform: 'twitch',
          streamTitle: s.title?.slice(0, 140) ?? null,
          streamUrl: `https://www.twitch.tv/${login}`,
          embedId: login,
          thumbnailUrl: s.thumbnail_url
            ? s.thumbnail_url.replace('{width}', '640').replace('{height}', '360')
            : null,
          viewerCount: s.viewer_count ?? 0,
          gameVerified: isCops,
          startedAt: s.started_at ? new Date(s.started_at) : new Date(),
        });
      }
    } catch (err) {
      await recordProviderHttpError({
        provider: 'twitch',
        endpoint: 'live_poller:twitch:streams',
        httpStatus: null,
        durationMs: Date.now() - started,
        errorMessage: err instanceof Error ? err.message : 'Twitch streams network error',
      });
    }
  }
  return results;
}

async function findYoutubeLiveVideoId(channelId: string | null, handle: string | null): Promise<string | null> {
  if (isProviderBackedOff('youtube')) return null;

  // Strictly allowlisted youtube.com URLs only
  let url: string | null = null;
  if (channelId && /^UC[a-zA-Z0-9_-]{18,30}$/.test(channelId)) {
    url = `https://www.youtube.com/channel/${channelId}/live`;
  } else if (handle && /^[a-zA-Z0-9_.-]{2,40}$/.test(handle)) {
    url = `https://www.youtube.com/@${handle}/live`;
  }
  if (!url) return null;

  const started = Date.now();
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; COpsTrackerBot/1.0)',
        Accept: 'text/html',
      },
      redirect: 'follow',
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) {
      if (res.status === 403 || res.status === 429) {
        await recordProviderHttpError({
          provider: 'youtube',
          endpoint: 'live_poller:youtube:live_page',
          httpStatus: res.status,
          retryAfterHeader: res.headers.get('retry-after'),
          durationMs: Date.now() - started,
          errorMessage: `YouTube /live page returned HTTP ${res.status}`,
        });
      }
      return null;
    }
    const html = await res.text();
    // Canonical watch URL appears on live channel pages when streaming
    const canonical = html.match(/<link rel="canonical" href="https:\/\/www\.youtube\.com\/watch\?v=([a-zA-Z0-9_-]{11})"/);
    if (!canonical) return null;
    // Confirm live broadcast marker in page metadata
    if (!html.includes('"isLiveNow":true') && !html.includes('"isLive":true')) {
      return null;
    }
    return canonical[1];
  } catch {
    return null;
  }
}

async function pollYoutubeBatch(
  streamers: Array<{ id: number; youtubeChannelId: string | null; youtubeHandle: string | null }>
): Promise<Map<number, LiveDetection>> {
  const results = new Map<number, LiveDetection>();
  if (streamers.length === 0 || isProviderBackedOff('youtube')) return results;

  const videoIdByStreamer = new Map<number, string>();
  for (const s of streamers) {
    if (isProviderBackedOff('youtube')) break;
    const vid = await findYoutubeLiveVideoId(s.youtubeChannelId, s.youtubeHandle);
    if (vid) videoIdByStreamer.set(s.id, vid);
  }

  if (videoIdByStreamer.size === 0 || isProviderBackedOff('youtube')) return results;

  const apiKey = process.env.YOUTUBE_API_KEY?.trim();
  const videoIds = Array.from(new Set(videoIdByStreamer.values()));

  const videoMeta = new Map<
    string,
    { title: string; viewers: number; startedAt: Date | null; thumb: string | null; isLive: boolean }
  >();

  if (apiKey) {
    // Batched videos.list (1 quota unit for up to 50 videos!)
    for (let i = 0; i < videoIds.length; i += 50) {
      if (isProviderBackedOff('youtube')) break;
      const chunk = videoIds.slice(i, i + 50);
      const started = Date.now();
      try {
        const params = new URLSearchParams({
          part: 'snippet,liveStreamingDetails',
          id: chunk.join(','),
          key: apiKey,
        });
        const res = await fetch(`https://www.googleapis.com/youtube/v3/videos?${params.toString()}`, {
          signal: AbortSignal.timeout(7000),
        });
        if (!res.ok) {
          await recordProviderHttpError({
            provider: 'youtube',
            endpoint: 'live_poller:youtube:videos',
            httpStatus: res.status,
            retryAfterHeader: res.headers.get('retry-after'),
            durationMs: Date.now() - started,
            errorMessage: `YouTube videos.list returned HTTP ${res.status}`,
          });
          if (res.status === 403 || res.status === 429) break;
          continue;
        }
        resetProviderBackoff('youtube');
        const body = (await res.json()) as {
          items?: Array<{
            id: string;
            snippet?: {
              title?: string;
              liveBroadcastContent?: string;
              thumbnails?: { high?: { url?: string }; medium?: { url?: string } };
            };
            liveStreamingDetails?: {
              concurrentViewers?: string;
              actualStartTime?: string;
              actualEndTime?: string;
            };
          }>;
        };
        for (const item of body.items ?? []) {
          const isLive =
            item.snippet?.liveBroadcastContent === 'live' &&
            !item.liveStreamingDetails?.actualEndTime;
          videoMeta.set(item.id, {
            title: item.snippet?.title?.slice(0, 140) ?? 'Live on YouTube',
            viewers: Number(item.liveStreamingDetails?.concurrentViewers ?? 0) || 0,
            startedAt: item.liveStreamingDetails?.actualStartTime
              ? new Date(item.liveStreamingDetails.actualStartTime)
              : new Date(),
            thumb:
              item.snippet?.thumbnails?.high?.url ??
              item.snippet?.thumbnails?.medium?.url ??
              `https://i.ytimg.com/vi/${item.id}/hqdefault.jpg`,
            isLive,
          });
        }
      } catch (err) {
        await recordProviderHttpError({
          provider: 'youtube',
          endpoint: 'live_poller:youtube:videos',
          httpStatus: null,
          durationMs: Date.now() - started,
          errorMessage: err instanceof Error ? err.message : 'YouTube videos.list network error',
        });
      }
    }
  }

  for (const [streamerId, videoId] of videoIdByStreamer.entries()) {
    const meta = videoMeta.get(videoId);
    if (meta && !meta.isLive) continue;
    const title = meta?.title ?? 'Live Critical Ops Stream';
    const isCopsTitle =
      title.toLowerCase().includes('critical ops') ||
      title.toLowerCase().includes('c-ops') ||
      title.toLowerCase().includes('cops');

    results.set(streamerId, {
      isLive: true,
      platform: 'youtube',
      streamTitle: title,
      streamUrl: `https://www.youtube.com/watch?v=${videoId}`,
      embedId: videoId,
      thumbnailUrl: meta?.thumb ?? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      viewerCount: meta?.viewers ?? 0,
      gameVerified: isCopsTitle,
      startedAt: meta?.startedAt ?? new Date(),
    });
  }

  return results;
}

async function pollKickChannel(slug: string): Promise<LiveDetection | null> {
  if (!/^[a-zA-Z0-9_-]{2,40}$/.test(slug)) return null;
  try {
    const res = await fetch(`https://kick.com/api/v2/channels/${encodeURIComponent(slug)}`, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      livestream?: {
        is_live?: boolean;
        session_title?: string;
        viewer_count?: number;
        created_at?: string;
        thumbnail?: { url?: string };
        categories?: Array<{ name?: string }>;
      } | null;
    };
    const ls = data?.livestream;
    if (!ls || !ls.is_live) return null;
    const isCops = (ls.categories ?? []).some((c) =>
      (c.name ?? '').toLowerCase().includes('critical ops')
    );
    return {
      isLive: true,
      platform: 'kick',
      streamTitle: ls.session_title?.slice(0, 140) ?? null,
      streamUrl: `https://kick.com/${slug}`,
      embedId: slug,
      thumbnailUrl: ls.thumbnail?.url ?? null,
      viewerCount: ls.viewer_count ?? 0,
      gameVerified: isCops,
      startedAt: ls.created_at ? new Date(ls.created_at) : new Date(),
    };
  } catch {
    return null;
  }
}

export async function runLivePollerTick(): Promise<void> {
  const approved = await db
    .select()
    .from(streamerProfiles)
    .where(eq(streamerProfiles.isApproved, true));

  if (approved.length === 0) return;

  const existingStates = await db.select().from(streamerLiveState);
  const stateByStreamer = new Map(existingStates.map((s) => [s.streamerId, s]));

  const twitchBackedOff = isProviderBackedOff('twitch');
  const youtubeBackedOff = isProviderBackedOff('youtube');

  // 1. Batch Twitch
  const twitchLogins = twitchBackedOff
    ? []
    : approved.map((s) => s.twitchLogin).filter((v): v is string => Boolean(v));
  const twitchLiveMap = await pollTwitchBatch(twitchLogins);

  // 2. Batch YouTube
  const ytStreamers = youtubeBackedOff
    ? []
    : approved
        .filter((s) => Boolean(s.youtubeChannelId || s.youtubeHandle))
        .map((s) => ({
          id: s.id,
          youtubeChannelId: s.youtubeChannelId,
          youtubeHandle: s.youtubeHandle,
        }));
  const ytLiveMap = await pollYoutubeBatch(ytStreamers);

  const now = new Date();
  const nowSec = Math.floor(now.getTime() / 1000);
  const GRACE_MS = 5 * 60 * 1000; // 5-minute disconnect grace period
  let anyChanged = false;

  for (const streamer of approved) {
    const prev = stateByStreamer.get(streamer.id);
    let detected: LiveDetection | null = null;

    if (streamer.twitchLogin && twitchLiveMap.has(streamer.twitchLogin.toLowerCase())) {
      detected = twitchLiveMap.get(streamer.twitchLogin.toLowerCase())!;
    } else if (ytLiveMap.has(streamer.id)) {
      detected = ytLiveMap.get(streamer.id)!;
    } else if (streamer.kickSlug) {
      detected = await pollKickChannel(streamer.kickSlug);
    }

    if (detected && detected.isLive) {
      await db
        .insert(streamerLiveState)
        .values({
          streamerId: streamer.id,
          isLive: true,
          platform: detected.platform,
          streamTitle: detected.streamTitle,
          streamUrl: detected.streamUrl,
          embedId: detected.embedId,
          thumbnailUrl: detected.thumbnailUrl,
          viewerCount: detected.viewerCount,
          gameVerified: detected.gameVerified,
          startedAt: prev?.isLive && prev.startedAt ? prev.startedAt : detected.startedAt ?? now,
          lastSeenLiveAt: now,
          lastCheckedAt: now,
        })
        .onConflictDoUpdate({
          target: streamerLiveState.streamerId,
          set: {
            isLive: true,
            platform: detected.platform,
            streamTitle: detected.streamTitle,
            streamUrl: detected.streamUrl,
            embedId: detected.embedId,
            thumbnailUrl: detected.thumbnailUrl,
            viewerCount: detected.viewerCount,
            gameVerified: detected.gameVerified,
            startedAt: prev?.isLive && prev.startedAt ? prev.startedAt : detected.startedAt ?? now,
            lastSeenLiveAt: now,
            lastCheckedAt: now,
          },
        });

      // Open a stream_sessions row if transitioning from offline -> live
      const openSess = await db
        .select()
        .from(streamSessions)
        .where(
          and(
            eq(streamSessions.copsUserId, streamer.copsUserId),
            eq(streamSessions.isLive, true)
          )
        )
        .orderBy(desc(streamSessions.id))
        .limit(1);

      if (!openSess[0]) {
        const pRows = await db
          .select()
          .from(registeredPlayers)
          .where(eq(registeredPlayers.copsUserId, streamer.copsUserId))
          .limit(1);
        const player = pRows[0];
        const startSec = detected.startedAt
          ? Math.floor(detected.startedAt.getTime() / 1000)
          : nowSec;
        await db.insert(streamSessions).values({
          ownerUid: streamer.userUid,
          copsUserId: streamer.copsUserId,
          streamerId: streamer.id,
          streamerName: streamer.displayName,
          platform: detected.platform,
          streamTitle: detected.streamTitle,
          vodUrl: detected.streamUrl,
          isLive: true,
          startedAt: startSec,
          baselineMmr: player?.currentMmr ?? 0,
          baselineRank: player?.currentRank ?? 0,
          baselineWins: player?.rankedWins ?? 0,
          baselineLosses: player?.rankedLosses ?? 0,
          baselineKills: player?.rankedKills ?? 0,
          baselineDeaths: player?.rankedDeaths ?? 0,
        });
      }

      if (!prev?.isLive) {
        const startSec = detected.startedAt
          ? Math.floor(detected.startedAt.getTime() / 1000)
          : nowSec;
        await emitAlertEvent({
          dedupeKey: `streamer_live:${streamer.id}:${Math.floor(startSec / 1800)}`,
          eventType: 'streamer_live',
          copsUserId: streamer.copsUserId,
          streamerId: streamer.id,
          title: `LIVE NOW · ${streamer.displayName}`,
          message: detected.streamTitle
            ? `${detected.streamTitle} (${detected.platform.toUpperCase()})`
            : `${streamer.displayName} just went live on ${detected.platform.toUpperCase()}!`,
          payload: {
            streamerId: streamer.id,
            platform: detected.platform,
            streamUrl: detected.streamUrl,
          },
        });
      }

      anyChanged = true;
      continue;
    }

    // Not detected live automatically — check provider backoff, manual Go Live 4-hour expiry, and 5-minute grace period
    if (prev?.isLive) {
      const providerBackedOff =
        (prev.platform === 'twitch' && twitchBackedOff) ||
        (prev.platform === 'youtube' && youtubeBackedOff);
      const manualActive =
        prev.manualExpiresAt && new Date(prev.manualExpiresAt).getTime() > now.getTime();
      const withinGrace =
        prev.lastSeenLiveAt && now.getTime() - new Date(prev.lastSeenLiveAt).getTime() < GRACE_MS;

      if (providerBackedOff || manualActive || withinGrace) {
        await db
          .update(streamerLiveState)
          .set({ lastCheckedAt: now })
          .where(eq(streamerLiveState.streamerId, streamer.id));
        continue;
      }

      // Transition live -> offline and close open stream_sessions
      await db
        .update(streamerLiveState)
        .set({
          isLive: false,
          viewerCount: 0,
          manualExpiresAt: null,
          lastCheckedAt: now,
        })
        .where(eq(streamerLiveState.streamerId, streamer.id));

      await db
        .update(streamSessions)
        .set({
          isLive: false,
          endedAt: nowSec,
          updatedAt: now,
        })
        .where(
          and(
            eq(streamSessions.copsUserId, streamer.copsUserId),
            eq(streamSessions.isLive, true)
          )
        );
      anyChanged = true;
    }
  }

  if (anyChanged) {
    invalidateCachePrefix('live:');
  }
  await refreshLiveSummaryCache();
}

let livePollerStarted = false;
export function startLivePollerWorker(): void {
  if (livePollerStarted) return;
  livePollerStarted = true;

  const tick = async () => {
    try {
      await runLivePollerTick();
    } catch (err) {
      console.warn('Live streamer poller tick deferred:', err instanceof Error ? err.message : err);
    }
  };

  setTimeout(() => {
    void tick();
    setInterval(tick, 90 * 1000);
  }, 45 * 1000);
}
