import crypto from 'crypto';
import { and, desc, eq, gte, inArray } from 'drizzle-orm';
import { db } from './index.ts';
import {
  matchPlayers,
  matches,
  playerMatchRatings,
  registeredPlayers,
  streamSessions,
  streamerLiveState,
  streamerProfiles,
  users,
  viewerQueueEntries,
  viewerQueues,
} from './schema.ts';
import { getVerifiedPlayerForUid } from './squads.ts';
import { MAPS_BY_ID, getRankLabel } from '../lib/constants.ts';
import {
  buildClipSyncExport,
  buildVodDeepLink,
  computeMatchVodOffsets,
  formatHms,
} from '../lib/vodClipSync.ts';
import { invalidateCachePrefix } from '../worker/syncEngine.ts';
import { invalidateLiveSummaryCache } from '../worker/livePoller.ts';
import { isValidDiscordWebhookUrl, parseAlertSettings } from '../lib/phase2Helpers.ts';
import { emitAlertEvent } from './alerts.ts';

export function slugifyStreamerName(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

async function notifyAdminStreamerSignupDiscord(params: {
  streamerId: number;
  displayName: string;
  copsUserId: number;
  region: string;
  primaryPlatform: string;
}): Promise<void> {
  const webhookUrl = process.env.ADMIN_DISCORD_WEBHOOK_URL?.trim();
  if (!webhookUrl || !isValidDiscordWebhookUrl(webhookUrl)) return;

  await fetch(webhookUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      username: 'CopsHub Creator Onboarding',
      embeds: [
        {
          title: `New Auto-Approved Creator · ${params.displayName}`,
          description: `Verified Critical Ops ID \`${params.copsUserId}\` (${params.region}) registered on ${params.primaryPlatform.toUpperCase()}.`,
          color: 0x10b981,
          footer: { text: `Streamer ID #${params.streamerId} · CopsHub` },
          timestamp: new Date().toISOString(),
        },
      ],
    }),
    signal: AbortSignal.timeout(5000),
  }).catch(() => undefined);
}

const ALLOWED_PLATFORMS = new Set(['twitch', 'youtube', 'kick', 'custom']);
const ALLOWED_REGIONS = new Set(['IN', 'SG', 'EU', 'NA', 'SA', 'ME', 'AS', 'OC']);

export function validateHttpsUrl(raw: string | null | undefined): string | null {
  if (!raw || !raw.trim()) return null;
  const trimmed = raw.trim();
  if (trimmed.length > 500) {
    throw new Error('URL is too long.');
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Invalid URL format. Please provide a full https:// URL.');
  }
  if (parsed.protocol !== 'https:') {
    throw new Error('Only secure https:// URLs are allowed.');
  }
  return parsed.toString();
}

export function sanitizeSlug(raw: string | null | undefined, maxLen = 40): string | null {
  if (!raw || !raw.trim()) return null;
  const cleaned = raw.trim().replace(/^@/, '').slice(0, maxLen);
  if (!/^[a-zA-Z0-9_.-]{2,40}$/.test(cleaned)) {
    throw new Error(`Invalid handle format: "${cleaned}". Use letters, numbers, underscores, or hyphens.`);
  }
  return cleaned;
}

export function sanitizeYoutubeChannelId(raw: string | null | undefined): string | null {
  if (!raw || !raw.trim()) return null;
  const cleaned = raw.trim().slice(0, 40);
  if (!/^UC[a-zA-Z0-9_-]{18,30}$/.test(cleaned)) {
    throw new Error('YouTube Channel ID must start with "UC" (e.g., UCxxxxxxxxxxxxxxxxxxxxxx).');
  }
  return cleaned;
}

export async function getMyStreamerProfile(userUid: string) {
  const rows = await db
    .select()
    .from(streamerProfiles)
    .where(eq(streamerProfiles.userUid, userUid))
    .limit(1);
  let profile = rows[0] ?? null;
  if (!profile) {
    const verifiedRows = await db
      .select({
        copsUserId: registeredPlayers.copsUserId,
        username: registeredPlayers.username,
        regionTag: registeredPlayers.regionTag,
      })
      .from(registeredPlayers)
      .where(and(eq(registeredPlayers.ownerUid, userUid), eq(registeredPlayers.isVerified, true)))
      .limit(1);

    const verified = verifiedRows[0];
    if (!verified) return null;

    const token = crypto.randomBytes(24).toString('hex');
    const [inserted] = await db
      .insert(streamerProfiles)
      .values({
        userUid,
        copsUserId: verified.copsUserId,
        displayName: verified.username,
        region: verified.regionTag || 'IN',
        primaryPlatform: 'youtube',
        overlayToken: token,
        isApproved: true,
      })
      .onConflictDoNothing({ target: streamerProfiles.userUid })
      .returning();

    if (inserted) {
      profile = inserted;
    } else {
      const retry = await db
        .select()
        .from(streamerProfiles)
        .where(eq(streamerProfiles.userUid, userUid))
        .limit(1);
      profile = retry[0] ?? null;
      if (!profile) return null;
    }
  }

  const [liveRows, queueRows] = await Promise.all([
    db
      .select()
      .from(streamerLiveState)
      .where(eq(streamerLiveState.streamerId, profile.id))
      .limit(1),
    db
      .select()
      .from(viewerQueues)
      .where(eq(viewerQueues.streamerId, profile.id))
      .limit(1),
  ]);

  let parsedLangs: string[] = ['EN'];
  try {
    const arr = JSON.parse(profile.languages);
    if (Array.isArray(arr) && arr.length > 0) parsedLangs = arr.map(String);
  } catch {
    parsedLangs = ['EN'];
  }

  return {
    ...profile,
    languages: parsedLangs,
    alertSettings: parseAlertSettings(profile.alertSettingsJson),
    liveState: liveRows[0] ?? null,
    queue: queueRows[0]
      ? {
          id: queueRows[0].id,
          status: queueRows[0].status,
          maxSlotsPerLobby: queueRows[0].maxSlotsPerLobby,
          cooldownGames: queueRows[0].cooldownGames,
          hasRoomCode: Boolean(queueRows[0].roomCodeEncrypted),
          roomNotes: queueRows[0].roomNotes,
          roundCounter: queueRows[0].roundCounter,
        }
      : null,
  };
}

export type PrimaryStreamPlatform = 'youtube' | 'twitch' | 'kick' | 'custom';

export function sanitizePrimaryPlatform(raw: string | null | undefined): PrimaryStreamPlatform {
  const v = (raw ?? '').trim().toLowerCase();
  if (v === 'youtube' || v === 'twitch' || v === 'kick' || v === 'custom') return v;
  return 'youtube';
}

export interface PublicStreamerLinks {
  streamerId: number;
  displayName: string;
  primaryPlatform: PrimaryStreamPlatform;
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

export async function getPublicStreamerByPlayerId(
  copsUserId: number
): Promise<PublicStreamerLinks | null> {
  const rows = await db
    .select({
      streamerId: streamerProfiles.id,
      displayName: streamerProfiles.displayName,
      primaryPlatform: streamerProfiles.primaryPlatform,
      twitchLogin: streamerProfiles.twitchLogin,
      youtubeHandle: streamerProfiles.youtubeHandle,
      youtubeChannelId: streamerProfiles.youtubeChannelId,
      kickSlug: streamerProfiles.kickSlug,
      customStreamUrl: streamerProfiles.customStreamUrl,
      isLive: streamerLiveState.isLive,
      livePlatform: streamerLiveState.platform,
      liveStreamUrl: streamerLiveState.streamUrl,
    })
    .from(streamerProfiles)
    .leftJoin(streamerLiveState, eq(streamerLiveState.streamerId, streamerProfiles.id))
    .where(and(eq(streamerProfiles.copsUserId, copsUserId), eq(streamerProfiles.isApproved, true)))
    .limit(1);

  const row = rows[0];
  if (!row) return null;

  const youtubeUrl = row.youtubeHandle
    ? `https://www.youtube.com/@${encodeURIComponent(row.youtubeHandle.replace(/^@/, ''))}`
    : row.youtubeChannelId
      ? `https://www.youtube.com/channel/${encodeURIComponent(row.youtubeChannelId)}`
      : null;

  const twitchUrl = row.twitchLogin
    ? `https://www.twitch.tv/${encodeURIComponent(row.twitchLogin)}`
    : null;

  const kickUrl = row.kickSlug
    ? `https://kick.com/${encodeURIComponent(row.kickSlug)}`
    : null;

  const customStreamUrl = validateHttpsUrl(row.customStreamUrl);
  const liveStreamUrl = validateHttpsUrl(row.liveStreamUrl);

  return {
    streamerId: row.streamerId,
    displayName: row.displayName,
    primaryPlatform: sanitizePrimaryPlatform(row.primaryPlatform),
    isLive: Boolean(row.isLive),
    livePlatform: row.livePlatform ?? null,
    liveStreamUrl,
    twitchLogin: row.twitchLogin ?? null,
    youtubeHandle: row.youtubeHandle ?? null,
    youtubeChannelId: row.youtubeChannelId ?? null,
    kickSlug: row.kickSlug ?? null,
    customStreamUrl,
    youtubeUrl,
    twitchUrl,
    kickUrl,
  };
}

export async function upsertStreamerProfile(
  userUid: string,
  input: {
    displayName: string;
    bio?: string;
    languages?: string[];
    region?: string;
    primaryPlatform?: string;
    twitchLogin?: string | null;
    youtubeChannelId?: string | null;
    youtubeHandle?: string | null;
    kickSlug?: string | null;
    customStreamUrl?: string | null;
    nextStreamAt?: string | null;
  }
) {
  const verified = await getVerifiedPlayerForUid(userUid);
  if (!verified) {
    throw new Error(
      'You must claim & verify a Critical Ops IGN in your Account page before enabling Streamer Mode.'
    );
  }

  const cleanName = input.displayName.trim().slice(0, 48);
  if (cleanName.length < 2) {
    throw new Error('Streamer display name must be at least 2 characters.');
  }

  const cleanBio = (input.bio ?? '').trim().slice(0, 240);
  const cleanLangs = Array.isArray(input.languages) && input.languages.length > 0
    ? input.languages
        .map((l) => String(l).trim().toUpperCase().slice(0, 8))
        .filter(Boolean)
        .slice(0, 4)
    : ['EN'];

  const region =
    input.region && ALLOWED_REGIONS.has(input.region.toUpperCase())
      ? input.region.toUpperCase()
      : verified.regionTag || 'IN';

  const primaryPlatform = sanitizePrimaryPlatform(input.primaryPlatform);
  const twitchLogin = sanitizeSlug(input.twitchLogin, 32)?.toLowerCase() ?? null;
  const youtubeChannelId = sanitizeYoutubeChannelId(input.youtubeChannelId);
  const youtubeHandle = sanitizeSlug(input.youtubeHandle, 40);
  const kickSlug = sanitizeSlug(input.kickSlug, 40)?.toLowerCase() ?? null;
  const customStreamUrl = validateHttpsUrl(input.customStreamUrl);

  if (!twitchLogin && !youtubeChannelId && !youtubeHandle && !kickSlug && !customStreamUrl) {
    throw new Error(
      'Add at least one streaming channel (Twitch login, YouTube handle/ID, Kick slug, or Custom HTTPS stream URL).'
    );
  }

  let nextStreamDate: Date | null = null;
  if (input.nextStreamAt) {
    const parsed = new Date(input.nextStreamAt);
    if (!Number.isNaN(parsed.getTime())) {
      nextStreamDate = parsed;
    }
  }

  const userRows = await db.select().from(users).where(eq(users.uid, userUid)).limit(1);
  const isAdmin = Boolean(userRows[0]?.isAdmin);

  const existingRows = await db
    .select()
    .from(streamerProfiles)
    .where(eq(streamerProfiles.userUid, userUid))
    .limit(1);

  let profileId: number;
  if (existingRows[0]) {
    profileId = existingRows[0].id;
    await db
      .update(streamerProfiles)
      .set({
        copsUserId: verified.copsUserId,
        displayName: cleanName,
        bio: cleanBio,
        languages: JSON.stringify(cleanLangs),
        region,
        primaryPlatform,
        twitchLogin,
        youtubeChannelId,
        youtubeHandle,
        kickSlug,
        customStreamUrl,
        nextStreamAt: nextStreamDate,
        ...(isAdmin ? { isApproved: true } : {}),
      })
      .where(eq(streamerProfiles.id, profileId));
  } else {
    const overlayToken = crypto.randomBytes(16).toString('hex');
    const inserted = await db
      .insert(streamerProfiles)
      .values({
        userUid,
        copsUserId: verified.copsUserId,
        displayName: cleanName,
        bio: cleanBio,
        languages: JSON.stringify(cleanLangs),
        region,
        primaryPlatform,
        twitchLogin,
        youtubeChannelId,
        youtubeHandle,
        kickSlug,
        customStreamUrl,
        isApproved: true, // Verified IGN owners auto-approved on initial creation only
        isFeatured: false,
        queueOpen: false,
        nextStreamAt: nextStreamDate,
        overlayToken,
      })
      .returning();
    profileId = inserted[0].id;
    void notifyAdminStreamerSignupDiscord({
      streamerId: profileId,
      displayName: cleanName,
      copsUserId: verified.copsUserId,
      region,
      primaryPlatform,
    }).catch(() => undefined);
  }

  // Ensure live state & viewer queue rows exist
  const defaultPlatform = twitchLogin
    ? 'twitch'
    : youtubeChannelId || youtubeHandle
      ? 'youtube'
      : kickSlug
        ? 'kick'
        : 'custom';

  await db
    .insert(streamerLiveState)
    .values({
      streamerId: profileId,
      isLive: false,
      platform: defaultPlatform,
    })
    .onConflictDoNothing();

  await db
    .insert(viewerQueues)
    .values({
      streamerId: profileId,
      status: 'closed',
      maxSlotsPerLobby: 4,
      cooldownGames: 1,
    })
    .onConflictDoNothing();

  await db
    .update(registeredPlayers)
    .set({ isStreamer: true })
    .where(eq(registeredPlayers.copsUserId, verified.copsUserId));

  invalidateCachePrefix('live:');
  return getMyStreamerProfile(userUid);
}

function extractYoutubeVideoId(url: string): string | null {
  try {
    const parsed = new URL(url);
    if (parsed.hostname.includes('youtu.be')) {
      const id = parsed.pathname.replace(/^\//, '').split('/')[0];
      return /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
    }
    if (parsed.hostname.includes('youtube.com')) {
      const v = parsed.searchParams.get('v');
      if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) return v;
      const liveMatch = parsed.pathname.match(/^\/live\/([a-zA-Z0-9_-]{11})/);
      if (liveMatch) return liveMatch[1];
    }
  } catch {
    return null;
  }
  return null;
}

export async function setManualLiveState(
  userUid: string,
  input: {
    isLive: boolean;
    platform?: string;
    streamTitle?: string;
    streamUrl?: string | null;
  }
) {
  const verified = await getVerifiedPlayerForUid(userUid);
  if (!verified) {
    throw new Error('Verified Critical Ops IGN required.');
  }

  const rows = await db
    .select()
    .from(streamerProfiles)
    .where(eq(streamerProfiles.userUid, userUid))
    .limit(1);
  const profile = rows[0];
  if (!profile) {
    throw new Error('Create your Streamer Profile first before toggling Go Live.');
  }

  const now = new Date();
  const nowSec = Math.floor(now.getTime() / 1000);

  if (input.isLive) {
    const platform =
      input.platform && ALLOWED_PLATFORMS.has(input.platform)
        ? input.platform
        : profile.twitchLogin
          ? 'twitch'
          : profile.youtubeChannelId || profile.youtubeHandle
            ? 'youtube'
            : profile.kickSlug
              ? 'kick'
              : 'custom';

    const validatedUrl = validateHttpsUrl(input.streamUrl) ?? buildDefaultChannelUrl(profile, platform);
    const title = (input.streamTitle ?? `${profile.displayName} — Live Critical Ops Ranked`).trim().slice(0, 140);
    const expiresAt = new Date(now.getTime() + 4 * 60 * 60 * 1000); // 4-hour safety cap

    let embedId: string | null = null;
    if (platform === 'twitch') embedId = profile.twitchLogin;
    else if (platform === 'kick') embedId = profile.kickSlug;
    else if (platform === 'youtube' && validatedUrl) {
      embedId = extractYoutubeVideoId(validatedUrl);
    }

    await db
      .insert(streamerLiveState)
      .values({
        streamerId: profile.id,
        isLive: true,
        platform,
        streamTitle: title,
        streamUrl: validatedUrl,
        embedId,
        gameVerified: true,
        startedAt: now,
        lastSeenLiveAt: now,
        manualExpiresAt: expiresAt,
        lastCheckedAt: now,
      })
      .onConflictDoUpdate({
        target: streamerLiveState.streamerId,
        set: {
          isLive: true,
          platform,
          streamTitle: title,
          streamUrl: validatedUrl,
          embedId,
          gameVerified: true,
          startedAt: now,
          lastSeenLiveAt: now,
          manualExpiresAt: expiresAt,
          lastCheckedAt: now,
        },
      });

    // Open a stream session if none is currently live for this streamer
    const openSessions = await db
      .select()
      .from(streamSessions)
      .where(and(eq(streamSessions.copsUserId, profile.copsUserId), eq(streamSessions.isLive, true)))
      .orderBy(desc(streamSessions.id))
      .limit(1);

    if (!openSessions[0]) {
      await db.insert(streamSessions).values({
        ownerUid: userUid,
        copsUserId: profile.copsUserId,
        streamerId: profile.id,
        streamerName: profile.displayName,
        brandHandle: profile.youtubeHandle ? `@${profile.youtubeHandle}` : `@${profile.displayName}`,
        platform,
        streamTitle: title,
        vodUrl: validatedUrl,
        isLive: true,
        startedAt: nowSec,
        baselineMmr: verified.currentMmr,
        baselineRank: verified.currentRank,
        baselineWins: verified.rankedWins,
        baselineLosses: verified.rankedLosses,
        baselineKills: verified.rankedKills,
        baselineDeaths: verified.rankedDeaths,
      });
    } else {
      await db
        .update(streamSessions)
        .set({
          streamerId: profile.id,
          platform,
          streamTitle: title,
          vodUrl: validatedUrl ?? openSessions[0].vodUrl,
          updatedAt: now,
        })
        .where(eq(streamSessions.id, openSessions[0].id));
    }

    await emitAlertEvent({
      dedupeKey: `streamer_live:${profile.id}:${Math.floor(nowSec / 1800)}`,
      eventType: 'streamer_live',
      copsUserId: profile.copsUserId,
      streamerId: profile.id,
      title: `LIVE NOW · ${profile.displayName}`,
      message: `${title} (${platform.toUpperCase()})`,
      payload: {
        streamerId: profile.id,
        platform,
        streamUrl: validatedUrl,
      },
    });
  } else {
    await db
      .update(streamerLiveState)
      .set({
        isLive: false,
        manualExpiresAt: null,
        lastCheckedAt: now,
      })
      .where(eq(streamerLiveState.streamerId, profile.id));

    await db
      .update(streamSessions)
      .set({
        isLive: false,
        endedAt: nowSec,
        updatedAt: now,
      })
      .where(and(eq(streamSessions.copsUserId, profile.copsUserId), eq(streamSessions.isLive, true)));
  }

  invalidateCachePrefix('live:');
  invalidateLiveSummaryCache();
  return getMyStreamerProfile(userUid);
}

function buildDefaultChannelUrl(
  profile: typeof streamerProfiles.$inferSelect,
  platform: string
): string | null {
  if (platform === 'twitch' && profile.twitchLogin) {
    return `https://www.twitch.tv/${profile.twitchLogin}`;
  }
  if (platform === 'youtube') {
    if (profile.youtubeHandle) return `https://www.youtube.com/@${profile.youtubeHandle}/live`;
    if (profile.youtubeChannelId) return `https://www.youtube.com/channel/${profile.youtubeChannelId}/live`;
  }
  if (platform === 'kick' && profile.kickSlug) {
    return `https://kick.com/${profile.kickSlug}`;
  }
  return profile.customStreamUrl ?? null;
}

export async function getLiveShowcaseDirectory(filters?: {
  platform?: string;
  language?: string;
  queueOpen?: boolean;
}) {
  const approved = await db
    .select()
    .from(streamerProfiles)
    .where(eq(streamerProfiles.isApproved, true));

  if (approved.length === 0) {
    return { live: [], offline: [], totalApproved: 0 };
  }

  const streamerIds = approved.map((s) => s.id);
  const copsIds = Array.from(new Set(approved.map((s) => s.copsUserId)));

  const [liveRows, playerRows, queueRows] = await Promise.all([
    db.select().from(streamerLiveState).where(inArray(streamerLiveState.streamerId, streamerIds)),
    db.select().from(registeredPlayers).where(inArray(registeredPlayers.copsUserId, copsIds)),
    db.select().from(viewerQueues).where(inArray(viewerQueues.streamerId, streamerIds)),
  ]);

  const queueIds = queueRows.map((q) => q.id);
  const waitingCounts = new Map<number, number>();
  if (queueIds.length > 0) {
    const activeEntries = await db
      .select({ queueId: viewerQueueEntries.queueId, status: viewerQueueEntries.status })
      .from(viewerQueueEntries)
      .where(inArray(viewerQueueEntries.queueId, queueIds));
    for (const e of activeEntries) {
      if (e.status === 'waiting' || e.status === 'selected' || e.status === 'playing') {
        waitingCounts.set(e.queueId, (waitingCounts.get(e.queueId) ?? 0) + 1);
      }
    }
  }

  const liveByStreamer = new Map(liveRows.map((l) => [l.streamerId, l]));
  const playerByCops = new Map(playerRows.map((p) => [p.copsUserId, p]));
  const queueByStreamer = new Map(queueRows.map((q) => [q.streamerId, q]));

  // Fetch recent matches for currently live streamers for the Live C-Ops Stats Sidebar
  const liveCopsIds = approved
    .filter((s) => liveByStreamer.get(s.id)?.isLive)
    .map((s) => s.copsUserId);

  const recentMatchesByCops = new Map<
    number,
    Array<{
      matchId: string;
      mapName: string;
      won: boolean;
      kills: number;
      deaths: number;
      assists: number;
      score: string;
      endedAt: number;
      rating: number | null;
    }>
  >();

  const todayWinsByCops = new Map<number, { wins: number; losses: number }>();

  if (liveCopsIds.length > 0) {
    const startOfTodaySec = Math.floor(new Date().setUTCHours(0, 0, 0, 0) / 1000);
    const matchRows = await db
      .select({
        copsUserId: matchPlayers.copsUserId,
        matchId: matches.id,
        mapId: matches.mapId,
        scoreTeam0: matches.scoreTeam0,
        scoreTeam1: matches.scoreTeam1,
        team: matchPlayers.team,
        won: matchPlayers.won,
        kills: matchPlayers.kills,
        deaths: matchPlayers.deaths,
        assists: matchPlayers.assists,
        endedAt: matches.endedAt,
      })
      .from(matchPlayers)
      .innerJoin(matches, eq(matchPlayers.matchId, matches.id))
      .where(inArray(matchPlayers.copsUserId, liveCopsIds))
      .orderBy(desc(matches.endedAt))
      .limit(120);

    const matchIds = Array.from(new Set(matchRows.map((r) => r.matchId)));
    const ratingRows =
      matchIds.length > 0
        ? await db
            .select({
              matchId: playerMatchRatings.matchId,
              copsUserId: playerMatchRatings.copsUserId,
              finalRating: playerMatchRatings.finalRating,
            })
            .from(playerMatchRatings)
            .where(inArray(playerMatchRatings.matchId, matchIds))
        : [];
    const ratingMap = new Map(ratingRows.map((r) => [`${r.matchId}:${r.copsUserId}`, r.finalRating]));

    for (const r of matchRows) {
      if (r.endedAt >= startOfTodaySec) {
        const cur = todayWinsByCops.get(r.copsUserId) ?? { wins: 0, losses: 0 };
        if (r.won) cur.wins += 1;
        else cur.losses += 1;
        todayWinsByCops.set(r.copsUserId, cur);
      }
      const list = recentMatchesByCops.get(r.copsUserId) ?? [];
      if (list.length < 5) {
        const myScore = r.team === 0 ? r.scoreTeam0 : r.scoreTeam1;
        const oppScore = r.team === 0 ? r.scoreTeam1 : r.scoreTeam0;
        list.push({
          matchId: r.matchId,
          mapName: MAPS_BY_ID[r.mapId] ?? `Map #${r.mapId}`,
          won: r.won,
          kills: r.kills,
          deaths: r.deaths,
          assists: r.assists,
          score: `${myScore}–${oppScore}`,
          endedAt: r.endedAt,
          rating: ratingMap.get(`${r.matchId}:${r.copsUserId}`) ?? null,
        });
        recentMatchesByCops.set(r.copsUserId, list);
      }
    }
  }

  const enriched = approved.map((s) => {
    const live = liveByStreamer.get(s.id);
    const player = playerByCops.get(s.copsUserId);
    const queue = queueByStreamer.get(s.id);
    let languages: string[] = ['EN'];
    try {
      const parsed = JSON.parse(s.languages);
      if (Array.isArray(parsed) && parsed.length > 0) languages = parsed.map(String);
    } catch {
      languages = ['EN'];
    }

    const platform = live?.platform || (s.twitchLogin ? 'twitch' : s.youtubeHandle || s.youtubeChannelId ? 'youtube' : s.kickSlug ? 'kick' : 'custom');
    const isQueueOpen = queue?.status === 'open';
    const todayWL = todayWinsByCops.get(s.copsUserId) ?? { wins: 0, losses: 0 };

    return {
      id: s.id,
      copsUserId: s.copsUserId,
      displayName: s.displayName,
      slug: slugifyStreamerName(s.displayName),
      bio: s.bio,
      languages,
      region: s.region,
      primaryPlatform: sanitizePrimaryPlatform(s.primaryPlatform),
      twitchLogin: s.twitchLogin,
      youtubeChannelId: s.youtubeChannelId,
      youtubeHandle: s.youtubeHandle,
      kickSlug: s.kickSlug,
      customStreamUrl: s.customStreamUrl,
      isFeatured: s.isFeatured,
      nextStreamAt: s.nextStreamAt,
      isLive: Boolean(live?.isLive),
      liveState: {
        platform,
        streamTitle: live?.streamTitle ?? null,
        streamUrl: live?.streamUrl ?? buildDefaultChannelUrl(s, platform),
        embedId: live?.embedId ?? (platform === 'twitch' ? s.twitchLogin : platform === 'kick' ? s.kickSlug : null),
        thumbnailUrl: live?.thumbnailUrl ?? null,
        viewerCount: live?.viewerCount ?? 0,
        gameVerified: Boolean(live?.gameVerified),
        startedAt: live?.startedAt ?? null,
      },
      copsStats: player
        ? {
            username: player.username,
            clanTag: player.clanTag,
            rank: player.currentRank,
            rankLabel: getRankLabel(player.currentRank),
            mmr: player.currentMmr,
            avgCopsRating: player.avgCopsRating,
            consistencyScore: player.consistencyScore,
            consistencyTier: player.consistencyTier,
            todayWins: todayWL.wins,
            todayLosses: todayWL.losses,
            recentMatches: recentMatchesByCops.get(s.copsUserId) ?? [],
          }
        : null,
      queue: queue
        ? {
            id: queue.id,
            status: queue.status,
            isOpen: isQueueOpen,
            maxSlotsPerLobby: queue.maxSlotsPerLobby,
            activeCount: waitingCounts.get(queue.id) ?? 0,
          }
        : null,
    };
  });

  const filtered = enriched.filter((item) => {
    if (filters?.platform && filters.platform !== 'all' && item.liveState.platform !== filters.platform) {
      return false;
    }
    if (
      filters?.language &&
      filters.language !== 'ALL' &&
      !item.languages.includes(filters.language.toUpperCase())
    ) {
      return false;
    }
    if (filters?.queueOpen && !item.queue?.isOpen) {
      return false;
    }
    return true;
  });

  const live = filtered
    .filter((i) => i.isLive)
    .sort((a, b) => {
      if (a.isFeatured !== b.isFeatured) return a.isFeatured ? -1 : 1;
      if (b.liveState.viewerCount !== a.liveState.viewerCount) {
        return b.liveState.viewerCount - a.liveState.viewerCount;
      }
      const aStart = a.liveState.startedAt ? new Date(a.liveState.startedAt).getTime() : 0;
      const bStart = b.liveState.startedAt ? new Date(b.liveState.startedAt).getTime() : 0;
      return bStart - aStart;
    });

  const offline = filtered
    .filter((i) => !i.isLive)
    .sort((a, b) => {
      if (a.isFeatured !== b.isFeatured) return a.isFeatured ? -1 : 1;
      return (b.copsStats?.mmr ?? 0) - (a.copsStats?.mmr ?? 0);
    });

  return {
    live,
    offline,
    totalApproved: approved.length,
  };
}

export async function getStreamerProfileBySlug(rawSlug: string) {
  const q = rawSlug.trim();
  if (!q) return null;

  const normalizedQuery = q.toLowerCase();
  const slugifiedQuery = slugifyStreamerName(q);
  const numericId = /^\d+$/.test(q) ? Number(q) : null;

  const directory = await getLiveShowcaseDirectory();
  const all = [...directory.live, ...directory.offline];

  return (
    all.find((s) => {
      if (numericId !== null && s.copsUserId === numericId) return true;
      if (s.displayName.toLowerCase() === normalizedQuery) return true;
      if (slugifiedQuery && slugifyStreamerName(s.displayName) === slugifiedQuery) return true;
      return false;
    }) ?? null
  );
}

export async function reportStreamerOffGame(streamerId: number) {
  const rows = await db
    .select()
    .from(streamerProfiles)
    .where(eq(streamerProfiles.id, streamerId))
    .limit(1);
  if (!rows[0]) throw new Error('Streamer not found.');

  await db
    .update(streamerProfiles)
    .set({ reportCount: rows[0].reportCount + 1 })
    .where(eq(streamerProfiles.id, streamerId));
  return { reported: true };
}

export async function listAdminStreamers() {
  const profiles = await db
    .select()
    .from(streamerProfiles)
    .orderBy(desc(streamerProfiles.createdAt));

  if (profiles.length === 0) return [];

  const streamerIds = profiles.map((p) => p.id);
  const copsIds = Array.from(new Set(profiles.map((p) => p.copsUserId)));

  const [liveRows, playerRows] = await Promise.all([
    db.select().from(streamerLiveState).where(inArray(streamerLiveState.streamerId, streamerIds)),
    db.select().from(registeredPlayers).where(inArray(registeredPlayers.copsUserId, copsIds)),
  ]);

  const liveMap = new Map(liveRows.map((l) => [l.streamerId, l]));
  const playerMap = new Map(playerRows.map((p) => [p.copsUserId, p]));

  return profiles.map((p) => ({
    ...p,
    username: playerMap.get(p.copsUserId)?.username ?? `#${p.copsUserId}`,
    isVerifiedIgn: Boolean(playerMap.get(p.copsUserId)?.isVerified),
    isLive: Boolean(liveMap.get(p.id)?.isLive),
    livePlatform: liveMap.get(p.id)?.platform ?? null,
    viewerCount: liveMap.get(p.id)?.viewerCount ?? 0,
  }));
}

export async function moderateStreamer(
  streamerId: number,
  updates: { isApproved?: boolean; isFeatured?: boolean; resetReports?: boolean }
) {
  const rows = await db
    .select()
    .from(streamerProfiles)
    .where(eq(streamerProfiles.id, streamerId))
    .limit(1);
  if (!rows[0]) throw new Error('Streamer profile not found.');

  await db
    .update(streamerProfiles)
    .set({
      ...(updates.isApproved !== undefined ? { isApproved: Boolean(updates.isApproved) } : {}),
      ...(updates.isFeatured !== undefined ? { isFeatured: Boolean(updates.isFeatured) } : {}),
      ...(updates.resetReports ? { reportCount: 0 } : {}),
    })
    .where(eq(streamerProfiles.id, streamerId));

  invalidateCachePrefix('live:');
  return { updated: true };
}

// ============================================================================
// Phase 1.6: Match-to-VOD Link & ClipSync Export
// ============================================================================

export async function createOrUpdateVodSession(
  userUid: string,
  input: {
    sessionId?: number;
    platform: string;
    streamTitle: string;
    vodUrl: string;
    startedAt: number; // unix sec
    endedAt?: number | null; // unix sec
  }
) {
  const verified = await getVerifiedPlayerForUid(userUid);
  if (!verified) {
    throw new Error('Verified Critical Ops IGN required to save VOD sessions.');
  }

  const platform = ALLOWED_PLATFORMS.has(input.platform) ? input.platform : 'youtube';
  const vodUrl = validateHttpsUrl(input.vodUrl);
  if (!vodUrl) throw new Error('Please provide a valid https:// VOD URL.');

  const title = input.streamTitle.trim().slice(0, 140) || `${verified.username} Stream VOD`;
  const startedAt = Math.floor(Number(input.startedAt));
  if (!Number.isFinite(startedAt) || startedAt <= 0) {
    throw new Error('Invalid stream start timestamp.');
  }
  const endedAt =
    input.endedAt !== undefined && input.endedAt !== null && Number.isFinite(Number(input.endedAt))
      ? Math.max(startedAt + 60, Math.floor(Number(input.endedAt)))
      : null;

  if (input.sessionId) {
    const existing = await db
      .select()
      .from(streamSessions)
      .where(eq(streamSessions.id, input.sessionId))
      .limit(1);
    if (!existing[0] || existing[0].ownerUid !== userUid) {
      throw new Error('VOD session not found or not owned by you.');
    }
    const updated = await db
      .update(streamSessions)
      .set({
        platform,
        streamTitle: title,
        vodUrl,
        startedAt,
        endedAt,
        updatedAt: new Date(),
      })
      .where(eq(streamSessions.id, input.sessionId))
      .returning();
    return updated[0];
  }

  const streamerRows = await db
    .select({ id: streamerProfiles.id })
    .from(streamerProfiles)
    .where(eq(streamerProfiles.userUid, userUid))
    .limit(1);

  const inserted = await db
    .insert(streamSessions)
    .values({
      ownerUid: userUid,
      copsUserId: verified.copsUserId,
      streamerId: streamerRows[0]?.id ?? null,
      streamerName: verified.username,
      platform,
      streamTitle: title,
      vodUrl,
      isLive: false,
      startedAt,
      endedAt,
      baselineMmr: verified.currentMmr,
      baselineRank: verified.currentRank,
    })
    .returning();

  return inserted[0];
}

export async function getVodSessionsForPlayer(copsUserId: number) {
  const sessions = await db
    .select()
    .from(streamSessions)
    .where(eq(streamSessions.copsUserId, copsUserId))
    .orderBy(desc(streamSessions.startedAt))
    .limit(15);

  if (sessions.length === 0) return [];

  const earliestStart = Math.min(...sessions.map((s) => s.startedAt)) - 300;
  const playerMatches = await db
    .select({
      matchId: matches.id,
      mapId: matches.mapId,
      gameType: matches.gameType,
      scoreTeam0: matches.scoreTeam0,
      scoreTeam1: matches.scoreTeam1,
      startedAt: matches.startedAt,
      endedAt: matches.endedAt,
      team: matchPlayers.team,
      won: matchPlayers.won,
      kills: matchPlayers.kills,
      deaths: matchPlayers.deaths,
      assists: matchPlayers.assists,
      damageDealt: matchPlayers.damageDealt,
    })
    .from(matchPlayers)
    .innerJoin(matches, eq(matchPlayers.matchId, matches.id))
    .where(and(eq(matchPlayers.copsUserId, copsUserId), gte(matches.endedAt, earliestStart)))
    .orderBy(desc(matches.startedAt))
    .limit(150);

  const matchIds = playerMatches.map((m) => m.matchId);
  const ratingRows =
    matchIds.length > 0
      ? await db
          .select({
            matchId: playerMatchRatings.matchId,
            finalRating: playerMatchRatings.finalRating,
            adr: playerMatchRatings.adr,
          })
          .from(playerMatchRatings)
          .where(
            and(
              eq(playerMatchRatings.copsUserId, copsUserId),
              inArray(playerMatchRatings.matchId, matchIds)
            )
          )
      : [];
  const ratingByMatch = new Map(ratingRows.map((r) => [r.matchId, r]));

  return sessions.map((s) => {
    const windowEnd = s.endedAt ?? (s.isLive ? Math.floor(Date.now() / 1000) : s.startedAt + 6 * 3600);
    const matched = playerMatches
      .filter((m) => m.endedAt >= s.startedAt && m.startedAt <= windowEnd + 300)
      .reverse()
      .map((m) => {
        const { startOffsetSec, endOffsetSec } = computeMatchVodOffsets(
          s.startedAt,
          m.startedAt,
          m.endedAt
        );
        const deepLink = s.vodUrl
          ? buildVodDeepLink(s.vodUrl, s.platform, startOffsetSec)
          : null;
        const myScore = m.team === 0 ? m.scoreTeam0 : m.scoreTeam1;
        const oppScore = m.team === 0 ? m.scoreTeam1 : m.scoreTeam0;
        const r = ratingByMatch.get(m.matchId);
        return {
          matchId: m.matchId,
          mapName: MAPS_BY_ID[m.mapId] ?? `Map #${m.mapId}`,
          won: m.won,
          score: `${myScore}–${oppScore}`,
          kills: m.kills,
          deaths: m.deaths,
          assists: m.assists,
          damageDealt: m.damageDealt,
          copsRating: r?.finalRating ?? null,
          adr: r?.adr ?? null,
          startOffsetSec,
          endOffsetSec,
          offsetFormatted: formatHms(startOffsetSec),
          deepLink,
        };
      });

    return {
      id: s.id,
      copsUserId: s.copsUserId,
      streamerName: s.streamerName,
      platform: s.platform,
      streamTitle: s.streamTitle || `${s.streamerName} Stream`,
      vodUrl: s.vodUrl,
      isLive: s.isLive,
      startedAt: s.startedAt,
      endedAt: s.endedAt,
      matchedMatches: matched,
    };
  });
}

export async function getVodLinksByMatchIds(copsUserId: number, matchIds: string[]) {
  if (matchIds.length === 0) return {};
  const sessions = await getVodSessionsForPlayer(copsUserId);
  const result: Record<
    string,
    { sessionId: number; vodUrl: string; deepLink: string; offsetFormatted: string; streamTitle: string }
  > = {};

  const targetSet = new Set(matchIds);
  for (const s of sessions) {
    if (!s.vodUrl) continue;
    for (const m of s.matchedMatches) {
      if (targetSet.has(m.matchId) && m.deepLink && !result[m.matchId]) {
        result[m.matchId] = {
          sessionId: s.id,
          vodUrl: s.vodUrl,
          deepLink: m.deepLink,
          offsetFormatted: m.offsetFormatted,
          streamTitle: s.streamTitle,
        };
      }
    }
  }
  return result;
}

export async function exportClipSyncJsonForSession(sessionId: number) {
  const rows = await db
    .select()
    .from(streamSessions)
    .where(eq(streamSessions.id, sessionId))
    .limit(1);
  const session = rows[0];
  if (!session) throw new Error('Stream session not found.');

  const windowEnd =
    session.endedAt ?? (session.isLive ? Math.floor(Date.now() / 1000) : session.startedAt + 6 * 3600);

  const playerMatches = await db
    .select({
      matchId: matches.id,
      mapId: matches.mapId,
      scoreTeam0: matches.scoreTeam0,
      scoreTeam1: matches.scoreTeam1,
      startedAt: matches.startedAt,
      endedAt: matches.endedAt,
      team: matchPlayers.team,
      won: matchPlayers.won,
      kills: matchPlayers.kills,
      deaths: matchPlayers.deaths,
      assists: matchPlayers.assists,
      damageDealt: matchPlayers.damageDealt,
    })
    .from(matchPlayers)
    .innerJoin(matches, eq(matchPlayers.matchId, matches.id))
    .where(
      and(
        eq(matchPlayers.copsUserId, session.copsUserId),
        gte(matches.endedAt, session.startedAt)
      )
    )
    .orderBy(matches.startedAt)
    .limit(60);

  const inWindow = playerMatches.filter((m) => m.startedAt <= windowEnd + 300);
  const matchIds = inWindow.map((m) => m.matchId);
  const ratingRows =
    matchIds.length > 0
      ? await db
          .select({
            matchId: playerMatchRatings.matchId,
            finalRating: playerMatchRatings.finalRating,
            adr: playerMatchRatings.adr,
            lobbyAvgMmr: playerMatchRatings.lobbyAvgMmr,
          })
          .from(playerMatchRatings)
          .where(
            and(
              eq(playerMatchRatings.copsUserId, session.copsUserId),
              inArray(playerMatchRatings.matchId, matchIds)
            )
          )
      : [];
  const ratingMap = new Map(ratingRows.map((r) => [r.matchId, r]));

  return buildClipSyncExport({
    streamTitle: session.streamTitle || `${session.streamerName} Critical Ops Stream`,
    sourceUrl: session.vodUrl || '',
    sessionStartedAt: session.startedAt,
    matches: inWindow.map((m) => {
      const myScore = m.team === 0 ? m.scoreTeam0 : m.scoreTeam1;
      const oppScore = m.team === 0 ? m.scoreTeam1 : m.scoreTeam0;
      const r = ratingMap.get(m.matchId);
      return {
        matchId: m.matchId,
        mapName: MAPS_BY_ID[m.mapId] ?? `Map #${m.mapId}`,
        won: m.won,
        myScore,
        oppScore,
        kills: m.kills,
        deaths: m.deaths,
        assists: m.assists,
        adr: r?.adr ?? 0,
        finalRating: r?.finalRating ?? 1.0,
        lobbyAvgMmr: r?.lobbyAvgMmr ?? null,
        startedAt: m.startedAt,
        endedAt: m.endedAt,
      };
    }),
  });
}
