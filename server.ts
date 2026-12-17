import 'dotenv/config';
import crypto from 'crypto';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { and, desc, eq } from 'drizzle-orm';
import { db } from './src/db/index.ts';
import {
  alertEvents,
  ignClaims,
  lfgPosts,
  ownershipDisputes,
  predictionBets,
  predictions,
  profileSnapshots,
  registeredPlayers,
  streamerProfiles,
  streamSessions,
  users,
  weaponSnapshots,
} from './src/db/schema.ts';
import { getUserByUid } from './src/db/users.ts';
import {
  executeChatBotCommand,
  getCommunityBoard,
  getHallOfFame,
  getLfgDirectory,
  getPlayerInsights,
  getPredictionsFeed,
  getStreamOverlayPayload,
  renderDynamicBadgeSvg,
  type BotChannelContext,
} from './src/db/community.ts';
import { sanitizeBotTextReply } from './src/lib/botTextHelpers.ts';
import {
  fileOwnershipDispute,
  getAdminOpsOverview,
  hashVisitorActor,
  recordDailyActiveActor,
  resolveOwnershipDispute,
  startIgnClaim,
  updateUserSocialHandles,
  verifyIgnClaim,
} from './src/db/phase0.ts';
import {
  invalidateAuthUserCache,
  isRequestAdmin,
  optionalAuth,
  requireAdmin,
  requireAuth,
  type AuthRequest,
} from './src/middleware/auth.ts';
import {
  backfillAllMatchRatings,
  getFullMatchDetail,
  getMatchRatingsDetail,
} from './src/db/ratings.ts';
import {
  archivePlayerGoal,
  createPlayerGoal,
  getPlayerGoalsAndProgress,
} from './src/db/goals.ts';
import {
  createSquad,
  getSquadDetailBySlug,
  joinSquadByInviteCode,
  listUserSquads,
  regenerateSquadInvite,
  removeSquadMember,
} from './src/db/squads.ts';
import {
  createOrUpdateVodSession,
  exportClipSyncJsonForSession,
  getLiveShowcaseDirectory,
  getMyStreamerProfile,
  getPublicStreamerByPlayerId,
  getStreamerProfileBySlug,
  getVodSessionsForPlayer,
  listAdminStreamers,
  moderateStreamer,
  reportStreamerOffGame,
  setManualLiveState,
  upsertStreamerProfile,
} from './src/db/streamers.ts';
import {
  getPublicQueueState,
  getQueueOverlayState,
  getQueueRoomCodeAuthorized,
  joinViewerQueue,
  leaveViewerQueue,
  markQueueMatchDone,
  rotateQueueMatch,
  pullNextQueuePlayers,
  updateQueueEntryByOwner,
  updateQueueSettings,
} from './src/db/viewerQueue.ts';
import { copsQueue } from './src/worker/copsQueue.ts';
import { getCachedLiveSummary, startLivePollerWorker } from './src/worker/livePoller.ts';
import {
  emitAlertEvent,
  emitTestStudioAlert,
  followPlayer,
  getStreamerOverlayAlerts,
  getUserAlertChannels,
  getUserNotifications,
  listMyFollows,
  markNotificationsRead,
  sendTestAlertChannelPing,
  unfollowPlayer,
  updateStreamerAlertSettings,
  updateUserAlertChannels,
} from './src/db/alerts.ts';
import {
  createShopItem,
  deleteShopItem,
  listMyRedemptions,
  listPublicShopItems,
  listStreamerShopItems,
  redeemShopItem,
  resolveShopRedemption,
  updateShopItem,
} from './src/db/shop.ts';
import {
  createChallenge,
  getChallengeDetail,
  joinChallenge,
  listChallenges,
  settleChallenge,
} from './src/db/challenges.ts';
import { claimPeriodicQuest, getPlayerPeriodicQuests } from './src/db/quests.ts';
import type { AlertEventType } from './src/lib/phase2Helpers.ts';
import {
  cancelLiveDuel,
  cancelWeaponMarathon,
  createLiveDuel,
  createStreamGauntlet,
  createWeaponMarathon,
  endStreamGauntlet,
  getHypeConfig,
  adjustHypePercent,
  getHypeOverlayState,
  getPublicDuelOverlay,
  getPublicGauntletOverlay,
  getPublicMarathonOverlay,
  getRouletteConfigAndLatest,
  getRouletteOverlayState,
  listLiveDuels,
  listMyGauntlets,
  listMyMarathons,
  placeDuelBet,
  recordHypeBoost,
  refreshWeaponMarathonProgress,
  resolveRouletteSpinManual,
  settleLiveDuel,
  startLiveDuel,
  startWeaponMarathon,
  triggerRouletteSpin,
  updateHypeConfig,
  updateRouletteConfig,
} from './src/db/liveEvents.ts';
import { cachePassiveServerStatus, getMetaOverview } from './src/db/meta.ts';
import {
  createVaultEntry,
  listAdminVaultEntries,
  listVaultEntries,
  moderateVaultEntry,
  reportVaultEntry,
  toggleVaultUpvote,
} from './src/db/vault.ts';
import {
  backfillClansFromRegisteredPlayers,
  getClanLeaderboard,
  getClanScoutingReport,
  indexPlayerClan,
} from './src/db/clans.ts';
import {
  advanceTournamentStage,
  createTournament,
  getTournamentDetail,
  listTournaments,
  registerTournamentTeam,
  submitTournamentPickem,
  verifyTournamentMatch,
} from './src/db/tournaments.ts';
import {
  generateSeasonRecap,
  getSeasonRecap,
  listSeasonRecaps,
} from './src/db/seasons.ts';
import {
  deletePushSubscription,
  getVapidConfig,
  savePushSubscription,
} from './src/db/webPush.ts';
import {
  buildPlayerHistoryExport,
  getPublicClanApiPayload,
  getPublicLeaderboardApiPayload,
  getPublicPlayerApiPayload,
} from './src/db/exportAndPublic.ts';
import {
  listAdminAuditLogs,
  listDisputedTournamentMatches,
  logAdminAction,
  resetDisputedTournamentMatch,
} from './src/db/moderation.ts';
import {
  generateCoreSitemapXml,
  generateMatchesSitemapXml,
  generatePlayersSitemapXml,
  generateRobotsTxt,
  generateSitemapIndexXml,
  generateSitemapXml,
  getCanonicalBaseUrl,
  renderHtmlWithSeoMeta,
  resolveCanonicalPlayerRedirect,
} from './src/server/seoMeta.ts';
import { IpRateLimiter } from './src/lib/phase3bHelpers.ts';
import {
  fetchCopsApiJson,
  getCached,
  invalidateCachePrefix,
  resolvePredictionWithPayouts,
  setCached,
  startAdaptiveSyncWorker,
  syncRegisteredPlayer,
} from './src/worker/syncEngine.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;

const LEADERBOARD_TYPES = new Set([
  'mmr',
  'kills',
  'deaths',
  'assists',
  'matches',
  'wins',
  'losses',
  'xp',
  'mvp',
]);

const AUTOHOST_COMMANDS = new Set([
  'kick',
  'restart',
  'room_owner_add',
  'room_owner_remove',
  'close',
]);

const USER_REQUIRED_COMMANDS = new Set([
  'kick',
  'room_owner_add',
  'room_owner_remove',
]);

function getApiKey(): string | null {
  const key = process.env.COPS_API_KEY?.trim();
  return key && key.length > 0 ? key : null;
}

function sendError(
  res: Response,
  status: number,
  code: string,
  message: string,
  retryAfter?: number
): void {
  res.status(status).json({
    error: {
      code,
      message,
      ...(typeof retryAfter === 'number' ? { retry_after: retryAfter } : {}),
    },
  });
}

function parsePositiveInt(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isInteger(raw) && raw > 0) return raw;
  if (typeof raw === 'string' && /^\d+$/.test(raw.trim())) {
    const parsed = Number(raw.trim());
    if (Number.isSafeInteger(parsed) && parsed > 0) return parsed;
  }
  return null;
}

async function forwardToCopsApi(
  res: Response,
  endpointPath: string,
  options: {
    method?: 'GET' | 'POST';
    query?: URLSearchParams;
    body?: Record<string, unknown>;
  } = {}
): Promise<void> {
  const method = options.method ?? 'GET';
  const cacheTtlMs =
    method === 'GET'
      ? endpointPath === '/status/servers'
        ? 15_000
        : endpointPath === '/autohost/poll'
          ? 2_000
          : 8_000
      : 0;

  const result = await copsQueue.enqueue({
    endpointPath,
    method,
    query: options.query,
    body: options.body,
    priority: 'high',
    cacheTtlMs,
  });

  if (result.headers.limit !== null) res.setHeader('x-ratelimit-limit', result.headers.limit);
  if (result.headers.remaining !== null) res.setHeader('x-ratelimit-remaining', result.headers.remaining);
  if (result.headers.reset !== null) res.setHeader('x-ratelimit-reset', result.headers.reset);
  if (result.headers.retryAfter !== null) res.setHeader('retry-after', result.headers.retryAfter);

  if (!result.ok) {
    if (result.data && typeof result.data === 'object' && 'error' in result.data) {
      res.status(result.status).json(result.data);
      return;
    }
    const retryAfter = result.headers.retryAfter ? Number(result.headers.retryAfter) : undefined;
    sendError(
      res,
      result.status,
      result.status === 429 ? 'rate_limited' : 'upstream_error',
      result.rawText || `Critical Ops API returned HTTP ${result.status}`,
      Number.isFinite(retryAfter) ? retryAfter : undefined
    );
    return;
  }

  // Phase 3A: passive zero-extra-call hooks on successful C-Ops API proxy responses
  if (result.data) {
    if (endpointPath === '/status/servers') {
      cachePassiveServerStatus(result.data);
    } else if (endpointPath === '/profile') {
      const profiles = Array.isArray(result.data) ? result.data : [result.data];
      for (const p of profiles) {
        if (!p || typeof p !== 'object') continue;
        const prof = p as {
          basic_info?: { user_id?: number; name?: string };
          stats?: { ranked?: { mmr?: number; rank?: number } };
          clan?: { basic_info?: { id?: number; tag?: string; name?: string } } | null;
        };
        if (prof.basic_info?.user_id && prof.basic_info.name && prof.clan !== undefined) {
          void indexPlayerClan({
            copsUserId: prof.basic_info.user_id,
            username: prof.basic_info.name,
            clanId: prof.clan?.basic_info?.id ?? null,
            clanTag: prof.clan?.basic_info?.tag ?? null,
            clanName: prof.clan?.basic_info?.name ?? null,
            currentMmr: prof.stats?.ranked?.mmr ?? 0,
            currentRank: prof.stats?.ranked?.rank ?? 0,
          }).catch(() => {});
        }
      }
    } else if (endpointPath === '/leaderboards') {
      const lb = result.data as {
        entries?: Array<{
          user_id?: number;
          name?: string;
          basic_info?: { user_id?: number; name?: string };
          ranked?: { mmr?: number; rank?: number };
          clan?: {
            id?: number;
            tag?: string;
            name?: string;
            basic_info?: { id?: number; tag?: string; name?: string };
          } | null;
          value?: number;
          score?: number;
        }>;
      };
      if (Array.isArray(lb.entries)) {
        const isMmrLb = options.query?.get('type') === 'mmr';
        for (const entry of lb.entries) {
          const uid = entry?.basic_info?.user_id ?? entry?.user_id;
          const uname = entry?.basic_info?.name ?? entry?.name;
          const cInfo = entry?.clan?.basic_info ?? entry?.clan;
          if (uid && uname && cInfo?.tag) {
            const mmr =
              entry.ranked?.mmr ??
              (isMmrLb ? (entry.score ?? entry.value ?? 0) : 0);
            void indexPlayerClan({
              copsUserId: uid,
              username: uname,
              clanId: cInfo.id ?? null,
              clanTag: cInfo.tag,
              clanName: cInfo.name ?? cInfo.tag,
              currentMmr: typeof mmr === 'number' ? mmr : 0,
              currentRank: entry.ranked?.rank ?? 0,
            }).catch(() => {});
          }
        }
      }
    }
  }

  res.status(result.status).json(result.data ?? {});
}

async function startServer(): Promise<void> {
  const app = express();
  app.set('trust proxy', true);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '64kb' }));

  const isProdHost = (req: Request): boolean => {
    const host = (req.hostname || '').toLowerCase();
    return host === 'copshub.in' || host === 'www.copshub.in';
  };

  // Block search engines from indexing non-production hosts (dev.copshub.in, *.run.app)
  app.use((req: Request, res: Response, next) => {
    if (!isProdHost(req)) {
      res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
    }
    next();
  });

  // Lightweight non-blocking DAU tracking across API routes
  app.use('/api', optionalAuth, (req: AuthRequest, _res: Response, next) => {
    if (req.path !== '/cops/health' && !req.path.startsWith('/admin')) {
      if (req.user?.uid) {
        recordDailyActiveActor(`uid:${req.user.uid}`, true);
      } else {
        const ip = String(req.headers['x-forwarded-for'] ?? req.socket.remoteAddress ?? 'unknown')
          .split(',')[0]
          .trim();
        const ua = String(req.headers['user-agent'] ?? '');
        recordDailyActiveActor(hashVisitorActor(ip, ua), false);
      }
    }
    next();
  });

  app.get('/api/cops/health', (_req: Request, res: Response) => {
    res.json({
      configured: Boolean(getApiKey()),
    });
  });

  app.get('/api/cops/status/servers', async (_req: Request, res: Response) => {
    await forwardToCopsApi(res, '/status/servers');
  });

  app.get('/api/cops/profile', async (req: Request, res: Response) => {
    const rawIds = typeof req.query.ids === 'string' ? req.query.ids.trim() : '';
    const rawUsernames = typeof req.query.usernames === 'string' ? req.query.usernames.trim() : '';

    if (!rawIds && !rawUsernames) {
      sendError(res, 400, 'bad_request', 'Provide either ids or usernames.');
      return;
    }

    const query = new URLSearchParams();
    if (rawIds) {
      const idList = rawIds.split(',').map((s) => s.trim()).filter(Boolean);
      if (idList.length === 0 || idList.length > 50 || idList.some((s) => !/^\d+$/.test(s))) {
        sendError(res, 400, 'bad_request', 'ids must be 1 to 50 positive integers.');
        return;
      }
      query.set('ids', idList.join(','));
    }
    if (rawUsernames) {
      const nameList = rawUsernames.split(',').map((s) => s.trim()).filter(Boolean);
      if (nameList.length === 0 || nameList.length > 50 || nameList.some((n) => n.length > 40)) {
        sendError(res, 400, 'bad_request', 'usernames must contain 1 to 50 valid player names.');
        return;
      }
      query.set('usernames', nameList.join(','));
    }

    await forwardToCopsApi(res, '/profile', { query });
  });

  app.get('/api/cops/matches/player', async (req: Request, res: Response) => {
    const userId = parsePositiveInt(req.query.user_id);
    if (!userId) {
      sendError(res, 400, 'bad_request', 'user_id must be a positive integer.');
      return;
    }
    const query = new URLSearchParams({ user_id: String(userId) });
    await forwardToCopsApi(res, '/matches/player', { query });
  });

  app.get('/api/cops/matches/fetch', async (req: Request, res: Response) => {
    const rawIds = typeof req.query.ids === 'string' ? req.query.ids.trim() : '';
    const idList = rawIds.split(',').map((s) => s.trim()).filter(Boolean);
    if (
      idList.length === 0 ||
      idList.length > 20 ||
      idList.some((id) => !/^[0-9a-fA-F]{16,128}$/.test(id))
    ) {
      sendError(res, 400, 'bad_request', 'ids must be 1 to 20 valid match hex IDs.');
      return;
    }
    const query = new URLSearchParams({ ids: idList.join(',') });
    await forwardToCopsApi(res, '/matches/fetch', { query });
  });

  app.get('/api/cops/stats/weapons', async (req: Request, res: Response) => {
    const userId = parsePositiveInt(req.query.user_id);
    const gameType = parsePositiveInt(req.query.game_type);
    if (!userId || (gameType !== 1 && gameType !== 2)) {
      sendError(res, 400, 'bad_request', 'user_id must be positive and game_type must be 1 (Ranked) or 2 (Casual).');
      return;
    }
    const query = new URLSearchParams({
      user_id: String(userId),
      game_type: String(gameType),
    });
    await forwardToCopsApi(res, '/stats/weapons', { query });
  });

  app.get('/api/cops/leaderboards', async (req: Request, res: Response) => {
    const type = typeof req.query.type === 'string' ? req.query.type.trim() : '';
    if (!LEADERBOARD_TYPES.has(type)) {
      sendError(res, 400, 'bad_request', 'Invalid leaderboard type.');
      return;
    }
    const query = new URLSearchParams({ type });

    if (req.query.page !== undefined && req.query.page !== '') {
      const page = parsePositiveInt(req.query.page);
      if (!page) {
        sendError(res, 400, 'bad_request', 'page must be a positive integer.');
        return;
      }
      query.set('page', String(page));
    }

    if (req.query.rank !== undefined && req.query.rank !== '') {
      const rawRank = String(req.query.rank).trim();
      if (!/^[0-9]$/.test(rawRank)) {
        sendError(res, 400, 'bad_request', 'rank must be an integer between 0 and 9.');
        return;
      }
      query.set('rank', rawRank);
    }

    await forwardToCopsApi(res, '/leaderboards', { query });
  });

  if (process.env.ENABLE_AUTOHOST === 'true') {
    app.post('/api/cops/autohost/create', async (req: Request, res: Response) => {
      const body = req.body as Record<string, unknown> | undefined;
      const serverId = parsePositiveInt(body?.server_id);
      const mapId = parsePositiveInt(body?.map_id);
      const gameModeId = parsePositiveInt(body?.game_mode_id);
      const roomName = typeof body?.room_name === 'string' ? body.room_name.trim() : '';
      const password = typeof body?.password === 'string' ? body.password : '';

      if (!serverId || !mapId || !gameModeId) {
        sendError(res, 400, 'bad_request', 'server_id, map_id, and game_mode_id must be positive integers.');
        return;
      }
      if (!roomName || roomName.length > 32) {
        sendError(res, 400, 'bad_request', 'room_name must be between 1 and 32 characters.');
        return;
      }
      if (password.length > 32) {
        sendError(res, 400, 'bad_request', 'password must be 32 characters or fewer.');
        return;
      }

      const payload: Record<string, unknown> = {
        server_id: serverId,
        room_name: roomName,
        map_id: mapId,
        game_mode_id: gameModeId,
      };
      if (password.length > 0) {
        payload.password = password;
      }

      await forwardToCopsApi(res, '/autohost/create', {
        method: 'POST',
        body: payload,
      });
    });

    app.get('/api/cops/autohost/poll', async (req: Request, res: Response) => {
      const rawIds = typeof req.query.ids === 'string' ? req.query.ids.trim() : '';
      const idList = rawIds.split(',').map((s) => s.trim()).filter(Boolean);
      if (idList.length === 0 || idList.length > 50 || idList.some((s) => !/^\d+$/.test(s))) {
        sendError(res, 400, 'bad_request', 'ids must be 1 to 50 positive integers.');
        return;
      }
      const query = new URLSearchParams({ ids: idList.join(',') });
      await forwardToCopsApi(res, '/autohost/poll', { query });
    });

    app.post('/api/cops/autohost/control', async (req: Request, res: Response) => {
      const body = req.body as Record<string, unknown> | undefined;
      const id = parsePositiveInt(body?.id);
      const command = typeof body?.command === 'string' ? body.command.trim() : '';
      const userId = body?.user_id !== undefined && body?.user_id !== null ? parsePositiveInt(body.user_id) : null;

      if (!id || !AUTOHOST_COMMANDS.has(command)) {
        sendError(res, 400, 'bad_request', 'Provide a valid game id and control command.');
        return;
      }
      if (USER_REQUIRED_COMMANDS.has(command) && !userId) {
        sendError(res, 400, 'bad_request', `Command "${command}" requires a positive integer user_id.`);
        return;
      }

      const payload: Record<string, unknown> = {
        id,
        command,
        ...(userId ? { user_id: userId } : {}),
      };

      await forwardToCopsApi(res, '/autohost/control', {
        method: 'POST',
        body: payload,
      });
    });
  } else {
    app.use('/api/cops/autohost', (_req: Request, res: Response) => {
      sendError(res, 404, 'not_found', 'Endpoint not enabled.');
    });
  }

  const VALID_REGIONS = new Set(['IN', 'GLOBAL', 'EU', 'NA', 'SEA', 'SA', 'ME', 'AS']);
  const VALID_METRICS = new Set(['mmr_gained', 'mmr', 'kills', 'wins', 'headshots', 'kd']);
  const VALID_PERIODS = new Set(['daily', 'weekly', 'season']);
  const VALID_HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

  const manualSyncCooldown = new Map<number, number>();

  function mountCommunityRoutes(appInstance: express.Express): void {
    // Current authenticated user profile + their registered Critical Ops accounts
    appInstance.get('/api/me', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const uid = req.user!.uid;
      const user = await getUserByUid(uid);
      const players = await db
        .select()
        .from(registeredPlayers)
        .where(eq(registeredPlayers.ownerUid, uid))
        .orderBy(desc(registeredPlayers.id));
      res.json({ user, registeredPlayers: players });
    } catch (err) {
      console.error('GET /api/me failed:', err);
      sendError(res, 500, 'server_error', 'Unable to load your account profile.');
    }
  });

  // Public Community Leaderboard (cached 45s)
  app.get('/api/community/leaderboard', async (req: Request, res: Response) => {
    try {
      const periodRaw = typeof req.query.period === 'string' ? req.query.period.trim() : 'weekly';
      const metricRaw = typeof req.query.metric === 'string' ? req.query.metric.trim() : 'mmr_gained';
      const modeRaw = typeof req.query.mode === 'string' ? req.query.mode.trim() : 'ranked';
      const regionRaw = typeof req.query.region === 'string' ? req.query.region.trim().toUpperCase() : 'ALL';
      const rankRaw = typeof req.query.rank === 'string' ? req.query.rank.trim() : '';

      const period =
        periodRaw === 'all_time' || VALID_PERIODS.has(periodRaw)
          ? (periodRaw as 'daily' | 'weekly' | 'season' | 'all_time')
          : 'weekly';
      const metric = VALID_METRICS.has(metricRaw)
        ? (metricRaw as 'mmr_gained' | 'mmr' | 'kills' | 'wins' | 'headshots' | 'kd')
        : 'mmr_gained';
      const mode: 'ranked' | 'casual' = modeRaw === 'casual' ? 'casual' : 'ranked';
      const region = regionRaw === 'ALL' || VALID_REGIONS.has(regionRaw) ? regionRaw : 'ALL';
      const rank = /^[0-8]$/.test(rankRaw) ? Number(rankRaw) : null;

      const cacheKey = `community:board:${period}:${mode}:${metric}:${region}:${rank ?? 'all'}`;
      const cached = getCached(cacheKey);
      if (cached) {
        res.json(cached);
        return;
      }

      const data = await getCommunityBoard({ period, metric, mode, region, rank });
      setCached(cacheKey, data, 45_000);
      res.json(data);
    } catch (err) {
      console.error('GET /api/community/leaderboard failed:', err);
      sendError(res, 500, 'server_error', 'Unable to load community leaderboard.');
    }
  });

  // Opt-in registration of a Critical Ops IGN / User ID
  app.post('/api/community/register', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const uid = req.user!.uid;
      const body = (req.body ?? {}) as Record<string, unknown>;
      const query = typeof body.query === 'string' ? body.query.trim() : '';
      const regionRaw = typeof body.regionTag === 'string' ? body.regionTag.trim().toUpperCase() : 'IN';
      const regionTag = VALID_REGIONS.has(regionRaw) ? regionRaw : 'IN';
      const consentGiven = body.consentGiven !== false;
      const isStreamer = Boolean(body.isStreamer);

      if (!query || query.length > 40) {
        sendError(res, 400, 'bad_request', 'Enter a valid Critical Ops username or numeric User ID.');
        return;
      }
      if (!consentGiven) {
        sendError(res, 400, 'bad_request', 'Opt-in consent is required to archive your stats.');
        return;
      }

      const params = /^\d+$/.test(query)
        ? new URLSearchParams({ ids: query })
        : new URLSearchParams({ usernames: query });

      const raw = await fetchCopsApiJson<
        Array<{ basic_info?: { user_id: number; name: string } }> | { basic_info?: { user_id: number; name: string } }
      >('/profile', params);
      const profile = Array.isArray(raw) ? raw[0] : raw;

      if (!profile?.basic_info?.user_id) {
        sendError(res, 404, 'not_found', `No Critical Ops player found for "${query}".`);
        return;
      }

      const copsUserId = profile.basic_info.user_id;
      const username = profile.basic_info.name;

      // Ensure another user cannot hijack an already claimed account
      const existingRows = await db
        .select()
        .from(registeredPlayers)
        .where(eq(registeredPlayers.copsUserId, copsUserId))
        .limit(1);

      if (existingRows[0] && existingRows[0].ownerUid && existingRows[0].ownerUid !== uid) {
        sendError(res, 409, 'already_claimed', 'This Critical Ops profile is already registered by another account.');
        return;
      }

      if (existingRows[0]) {
        await db
          .update(registeredPlayers)
          .set({
            ownerUid: uid,
            username,
            regionTag,
            isStreamer,
            consentGiven: true,
          })
          .where(eq(registeredPlayers.copsUserId, copsUserId));
      } else {
        await db.insert(registeredPlayers).values({
          copsUserId,
          ownerUid: uid,
          username,
          regionTag,
          isStreamer,
          consentGiven: true,
          syncPriority: 'active',
        });
      }

      const syncSummary = await syncRegisteredPlayer(copsUserId);
      await emitAlertEvent({
        dedupeKey: `new_registration:${copsUserId}`,
        eventType: 'new_registration',
        copsUserId,
        title: `NEW COMMUNITY PLAYER · ${username}`,
        message: `${username} registered their Critical Ops profile on CopsHub!`,
        payload: { copsUserId, username },
      });
      res.status(201).json({ registered: true, sync: syncSummary });
    } catch (err) {
      console.error('POST /api/community/register failed:', err);
      const message = err instanceof Error ? err.message : 'Unable to register player.';
      sendError(res, 400, 'registration_failed', message);
    }
  });

  // Trigger on-demand sync for a registered player (with 45s per-player cooldown)
  app.post('/api/community/sync/:copsUserId', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const copsUserId = parsePositiveInt(req.params.copsUserId);
      if (!copsUserId) {
        sendError(res, 400, 'bad_request', 'Invalid player ID.');
        return;
      }

      const lastRun = manualSyncCooldown.get(copsUserId) ?? 0;
      const elapsed = Date.now() - lastRun;
      if (elapsed < 45_000) {
        const waitSec = Math.ceil((45_000 - elapsed) / 1000);
        sendError(res, 429, 'sync_cooldown', `Player was just synced. Try again in ${waitSec}s.`);
        return;
      }

      manualSyncCooldown.set(copsUserId, Date.now());
      const syncSummary = await syncRegisteredPlayer(copsUserId);
      res.json({ synced: true, sync: syncSummary });
    } catch (err) {
      console.error('POST /api/community/sync failed:', err);
      const message = err instanceof Error ? err.message : 'Unable to sync player.';
      sendError(res, 400, 'sync_failed', message);
    }
  });

  // Toggle public leaderboard visibility (ownership enforced)
  app.patch('/api/community/visibility/:copsUserId', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const uid = req.user!.uid;
      const copsUserId = parsePositiveInt(req.params.copsUserId);
      if (!copsUserId) {
        sendError(res, 400, 'bad_request', 'Invalid player ID.');
        return;
      }

      const rows = await db
        .select()
        .from(registeredPlayers)
        .where(eq(registeredPlayers.copsUserId, copsUserId))
        .limit(1);
      const existing = rows[0];
      if (!existing || existing.ownerUid !== uid) {
        sendError(res, 403, 'forbidden', 'You can only manage visibility for your own registered profile.');
        return;
      }

      const nextHidden = Boolean((req.body as Record<string, unknown>)?.isHidden);
      await db
        .update(registeredPlayers)
        .set({ isHidden: nextHidden })
        .where(eq(registeredPlayers.copsUserId, copsUserId));

      invalidateCachePrefix('community:');
      res.json({ copsUserId, isHidden: nextHidden });
    } catch (err) {
      console.error('PATCH /api/community/visibility failed:', err);
      sendError(res, 500, 'server_error', 'Unable to update privacy setting.');
    }
  });

  // Privacy "Delete My Data" endpoint (ownership enforced)
  app.delete('/api/community/player/:copsUserId', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const uid = req.user!.uid;
      const copsUserId = parsePositiveInt(req.params.copsUserId);
      if (!copsUserId) {
        sendError(res, 400, 'bad_request', 'Invalid player ID.');
        return;
      }

      const rows = await db
        .select()
        .from(registeredPlayers)
        .where(eq(registeredPlayers.copsUserId, copsUserId))
        .limit(1);
      const existing = rows[0];
      if (!existing || existing.ownerUid !== uid) {
        sendError(res, 403, 'forbidden', 'You can only delete data for your own registered profile.');
        return;
      }

      await db.delete(profileSnapshots).where(eq(profileSnapshots.copsUserId, copsUserId));
      await db.delete(weaponSnapshots).where(eq(weaponSnapshots.copsUserId, copsUserId));
      await db.delete(streamSessions).where(eq(streamSessions.copsUserId, copsUserId));
      await db.delete(lfgPosts).where(eq(lfgPosts.copsUserId, copsUserId));
      await db.delete(registeredPlayers).where(eq(registeredPlayers.copsUserId, copsUserId));

      invalidateCachePrefix('community:');
      invalidateCachePrefix(`insights:${copsUserId}`);
      invalidateCachePrefix(`overlay:${copsUserId}`);
      invalidateCachePrefix(`badge:${copsUserId}`);

      res.json({ deleted: true, copsUserId });
    } catch (err) {
      console.error('DELETE /api/community/player failed:', err);
      sendError(res, 500, 'server_error', 'Unable to delete archived player data.');
    }
  });

  // Deep Player Insights (cached 30s)
  app.get('/api/insights/:copsUserId', async (req: Request, res: Response) => {
    try {
      const copsUserId = parsePositiveInt(req.params.copsUserId);
      if (!copsUserId) {
        sendError(res, 400, 'bad_request', 'Invalid player ID.');
        return;
      }

      const rawSection = typeof req.query.section === 'string' ? req.query.section.trim() : '';
      const section =
        rawSection === 'overview' || rawSection === 'arsenal' || rawSection === 'goals'
          ? rawSection
          : undefined;

      const cacheKey = `insights:${copsUserId}:${section ?? 'full'}`;
      const cached = getCached(cacheKey);
      if (cached) {
        res.json(cached);
        return;
      }

      const insights = await getPlayerInsights(copsUserId, section);
      setCached(cacheKey, insights, 30_000);
      res.json(insights);
    } catch (err) {
      console.error('GET /api/insights failed:', err);
      sendError(res, 500, 'server_error', 'Unable to load player insights.');
    }
  });

  // Public approved streamer profile & live state by C-Ops player ID (cached 30s)
  app.get('/api/streamer/by-player/:copsUserId', async (req: Request, res: Response) => {
    try {
      const copsUserId = parsePositiveInt(req.params.copsUserId);
      if (!copsUserId) {
        sendError(res, 400, 'bad_request', 'Invalid player ID.');
        return;
      }

      const cacheKey = `streamer-by-player:${copsUserId}`;
      const cached = getCached(cacheKey);
      if (cached !== undefined) {
        res.json({ streamer: cached });
        return;
      }

      const streamer = await getPublicStreamerByPlayerId(copsUserId);
      setCached(cacheKey, streamer, 30_000);
      res.json({ streamer });
    } catch (err) {
      console.error('GET /api/streamer/by-player failed:', err);
      sendError(res, 500, 'server_error', 'Unable to load streamer profile.');
    }
  });

  // Hall of Fame records (cached 60s)
  app.get('/api/hall-of-fame', async (_req: Request, res: Response) => {
    try {
      const cacheKey = 'community:hall_of_fame';
      const cached = getCached(cacheKey);
      if (cached) {
        res.json(cached);
        return;
      }

      const data = await getHallOfFame();
      setCached(cacheKey, data, 60_000);
      res.json(data);
    } catch (err) {
      console.error('GET /api/hall-of-fame failed:', err);
      sendError(res, 500, 'server_error', 'Unable to load Hall of Fame records.');
    }
  });

  // Public OBS Overlay & YouTube Chapters Payload (cached 15s)
  app.get('/api/overlay/:copsUserId', async (req: Request, res: Response) => {
    try {
      const copsUserId = parsePositiveInt(req.params.copsUserId);
      if (!copsUserId) {
        sendError(res, 400, 'bad_request', 'Invalid player ID.');
        return;
      }

      const cacheKey = `overlay:${copsUserId}`;
      const cached = getCached(cacheKey);
      if (cached) {
        res.json(cached);
        return;
      }

      const payload = await getStreamOverlayPayload(copsUserId);
      setCached(cacheKey, payload, 15_000);
      res.json(payload);
    } catch (err) {
      console.error('GET /api/overlay failed:', err);
      sendError(res, 500, 'server_error', 'Unable to load stream overlay.');
    }
  });

  // Save Stats & Rank OBS overlay config (authenticated streamer owner only)
  app.patch('/api/streamer/overlay-config', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const uid = req.user!.uid;
      const body = (req.body ?? {}) as Record<string, unknown>;

      const rows = await db
        .select({ id: streamerProfiles.id, copsUserId: streamerProfiles.copsUserId })
        .from(streamerProfiles)
        .where(eq(streamerProfiles.userUid, uid))
        .limit(1);
      const streamer = rows[0];
      if (!streamer) {
        sendError(res, 404, 'not_found', 'Streamer profile not found.');
        return;
      }

      const allowedAccents = new Set(['#ff5733', '#22c55e', '#38bdf8', '#eab308', '#f4f4f5']);

      if (body.type === 'hype' || (body.hypeConfig && typeof body.hypeConfig === 'object')) {
        const src = (
          body.hypeConfig && typeof body.hypeConfig === 'object' ? body.hypeConfig : body
        ) as Record<string, unknown>;
        const layout =
          src.layout === 'pill' || src.layout === 'vertical' ? src.layout : 'bar';
        const label =
          typeof src.label === 'string' && src.label.trim().length > 0
            ? src.label.trim().slice(0, 24)
            : 'STREAM HYPE';
        const goalLabel =
          typeof src.goalLabel === 'string' ? src.goalLabel.trim().slice(0, 36) : '';
        const autoMomentum = src.autoMomentum !== false;
        const decayPerMin =
          src.decayPerMin === 2 || src.decayPerMin === 5 ? src.decayPerMin : 0;
        const autoHideWhenIdle = Boolean(src.autoHideWhenIdle);
        const opacity = Math.min(100, Math.max(0, Math.round(Number(src.opacity ?? 85) || 0)));
        const scale = Math.min(150, Math.max(75, Math.round(Number(src.scale ?? 100) || 100)));
        const accent =
          typeof src.accent === 'string' && allowedAccents.has(src.accent.toLowerCase())
            ? src.accent.toLowerCase()
            : '#ff5733';

        const sanitizedHype = {
          layout,
          label,
          goalLabel,
          autoMomentum,
          decayPerMin,
          autoHideWhenIdle,
          opacity,
          scale,
          accent,
        };

        await db
          .update(streamerProfiles)
          .set({ hypeOverlayConfig: JSON.stringify(sanitizedHype) })
          .where(eq(streamerProfiles.id, streamer.id));

        res.json({ ok: true, config: sanitizedHype });
        return;
      }

      if (body.type === 'queue' || (body.queueConfig && typeof body.queueConfig === 'object')) {
        const src = (
          body.queueConfig && typeof body.queueConfig === 'object' ? body.queueConfig : body
        ) as Record<string, unknown>;
        const layout =
          src.layout === 'pill' || src.layout === 'minimal' ? src.layout : 'card';
        const autoHideWhenClosed = src.autoHideWhenClosed !== false;
        const maxVisible =
          src.maxVisible === 3 || src.maxVisible === 8 ? src.maxVisible : 5;
        const showPicked = src.showPicked !== false;
        const showJoinHint = src.showJoinHint !== false;
        const joinHintMode = src.joinHintMode === 'command' ? 'command' : 'url';
        const label =
          typeof src.label === 'string' && src.label.trim().length > 0
            ? src.label.trim().slice(0, 28)
            : 'VIEWER GAMES';
        const opacity = Math.min(100, Math.max(0, Math.round(Number(src.opacity ?? 85) || 0)));
        const scale = Math.min(150, Math.max(75, Math.round(Number(src.scale ?? 100) || 100)));
        const accent =
          typeof src.accent === 'string' && allowedAccents.has(src.accent.toLowerCase())
            ? src.accent.toLowerCase()
            : '#ff5733';

        const sanitizedQueue = {
          layout,
          autoHideWhenClosed,
          maxVisible,
          showPicked,
          showJoinHint,
          joinHintMode,
          label,
          opacity,
          scale,
          accent,
        };

        await db
          .update(streamerProfiles)
          .set({ queueOverlayConfig: JSON.stringify(sanitizedQueue) })
          .where(eq(streamerProfiles.id, streamer.id));

        res.json({ ok: true, config: sanitizedQueue });
        return;
      }

      if (body.type === 'alerts' || (body.alertsConfig && typeof body.alertsConfig === 'object')) {
        const src = (
          body.alertsConfig && typeof body.alertsConfig === 'object' ? body.alertsConfig : body
        ) as Record<string, unknown>;
        const position =
          src.position === 'top-right' || src.position === 'bottom-center'
            ? src.position
            : 'top-center';
        const animation =
          src.animation === 'expand' || src.animation === 'pop' ? src.animation : 'drop';
        const durationSec = src.durationSec === 4 || src.durationSec === 8 ? src.durationSec : 6;
        const opacity = Math.min(100, Math.max(0, Math.round(Number(src.opacity ?? 88) || 0)));
        const scale = Math.min(150, Math.max(75, Math.round(Number(src.scale ?? 100) || 100)));
        const accent =
          typeof src.accent === 'string' && allowedAccents.has(src.accent.toLowerCase())
            ? src.accent.toLowerCase()
            : '#ff5733';
        const sound = Boolean(src.sound);
        const volume = Math.min(100, Math.max(0, Math.round(Number(src.volume ?? 50) || 0)));
        const rawEvents = (
          src.enabledEvents && typeof src.enabledEvents === 'object' ? src.enabledEvents : {}
        ) as Record<string, unknown>;
        const enabledEvents = {
          match_recap: rawEvents.match_recap !== false,
          rank_up: rawEvents.rank_up !== false,
          rank_down: rawEvents.rank_down === true,
          win_streak: rawEvents.win_streak !== false,
          peak_mmr: rawEvents.peak_mmr !== false,
          viewer_picked: rawEvents.viewer_picked !== false,
        };

        const sanitizedAlerts = {
          position,
          animation,
          durationSec,
          opacity,
          scale,
          accent,
          sound,
          volume,
          enabledEvents,
        };

        await db
          .update(streamerProfiles)
          .set({ alertsOverlayConfig: JSON.stringify(sanitizedAlerts) })
          .where(eq(streamerProfiles.id, streamer.id));

        res.json({ ok: true, config: sanitizedAlerts });
        return;
      }

      const layout =
        body.layout === 'card' || body.layout === 'bar' || body.layout === 'pill'
          ? body.layout
          : 'pill';
      const scope = body.scope === 'overall' ? 'overall' : 'stream';
      const form =
        body.form === 'dots' || body.form === 'off' || body.form === 'letters'
          ? body.form
          : 'letters';
      const formCount = body.formCount === 10 || body.formCount === '10' ? 10 : 5;
      const opacity = Math.min(100, Math.max(0, Math.round(Number(body.opacity ?? 85) || 0)));
      const scale = Math.min(150, Math.max(75, Math.round(Number(body.scale ?? 100) || 100)));
      const accent =
        typeof body.accent === 'string' && allowedAccents.has(body.accent.toLowerCase())
          ? body.accent.toLowerCase()
          : '#ff5733';
      const kd = body.kd !== false;
      const delta = body.delta !== false;
      const streak = body.streak !== false;
      const label =
        typeof body.label === 'string' ? body.label.trim().slice(0, 28) : '';

      const sanitized = {
        layout,
        scope,
        form,
        formCount,
        opacity,
        scale,
        accent,
        kd,
        delta,
        streak,
        label,
      };

      await db
        .update(streamerProfiles)
        .set({ statsOverlayConfig: JSON.stringify(sanitized) })
        .where(eq(streamerProfiles.id, streamer.id));

      // Invalidate cached overlay payload so OBS picks up changes on next poll
      setCached(`overlay:${streamer.copsUserId}`, null, 1);

      res.json({ ok: true, config: sanitized });
    } catch (err) {
      console.error('PATCH /api/streamer/overlay-config failed:', err);
      sendError(res, 500, 'server_error', 'Unable to save overlay config.');
    }
  });

  // Adjust live Hype Meter percentage (authenticated owner only)
  app.post('/api/streamer/hype/adjust', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const uid = req.user!.uid;
      const body = (req.body ?? {}) as Record<string, unknown>;
      const rows = await db
        .select({ id: streamerProfiles.id })
        .from(streamerProfiles)
        .where(eq(streamerProfiles.userUid, uid))
        .limit(1);
      const streamer = rows[0];
      if (!streamer) {
        sendError(res, 404, 'not_found', 'Streamer profile not found.');
        return;
      }
      const delta = typeof body.delta === 'number' ? body.delta : undefined;
      const setPercent = typeof body.setPercent === 'number' ? body.setPercent : undefined;
      const state = adjustHypePercent(streamer.id, { delta, setPercent });
      res.json({ ok: true, ...state });
    } catch (err) {
      console.error('POST /api/streamer/hype/adjust failed:', err);
      sendError(res, 500, 'server_error', 'Unable to adjust hype meter.');
    }
  });

  // Rate-limited test alert trigger (max 10/min per streamer)
  const testAlertHits = new Map<number, number[]>();
  app.post('/api/streamer/overlays/test-alert', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const uid = req.user!.uid;
      const body = (req.body ?? {}) as Record<string, unknown>;
      const rows = await db
        .select({ id: streamerProfiles.id, copsUserId: streamerProfiles.copsUserId, displayName: streamerProfiles.displayName })
        .from(streamerProfiles)
        .where(eq(streamerProfiles.userUid, uid))
        .limit(1);
      const streamer = rows[0];
      if (!streamer) {
        sendError(res, 404, 'not_found', 'Streamer profile not found.');
        return;
      }

      const now = Date.now();
      const recent = (testAlertHits.get(streamer.id) ?? []).filter((t) => now - t < 60_000);
      if (recent.length >= 10) {
        sendError(res, 429, 'rate_limited', 'Too many test alerts. Wait a moment.');
        return;
      }
      recent.push(now);
      testAlertHits.set(streamer.id, recent);

      const typeMap: Record<string, { eventType: string; title: string; message: string; payload: Record<string, unknown> }> = {
        match_recap: {
          eventType: 'post_match_recap',
          title: 'VICTORY 13–9',
          message: 'Bureau · 24/11/4 (+19 MMR)',
          payload: { isTest: true, won: true, score: '13–9', mapName: 'Bureau', kills: 24, deaths: 11, assists: 4, mmrDelta: 19 },
        },
        rank_up: {
          eventType: 'rank_up',
          title: 'RANK UP → ELITE OPS',
          message: '2,140 MMR (+24)',
          payload: { isTest: true, newRankLabel: 'ELITE OPS', newMmr: 2140, mmrDelta: 24 },
        },
        rank_down: {
          eventType: 'rank_down',
          title: 'DEMOTED → MASTER IV',
          message: '1,980 MMR (-18)',
          payload: { isTest: true, newRankLabel: 'MASTER IV', newMmr: 1980, mmrDelta: -18 },
        },
        win_streak: {
          eventType: 'win_streak',
          title: '5 WIN STREAK',
          message: 'UNSTOPPABLE',
          payload: { isTest: true, streak: 5 },
        },
        peak_mmr: {
          eventType: 'new_peak_mmr',
          title: 'NEW SEASON PEAK',
          message: '2,164 MMR',
          payload: { isTest: true, peakMmr: 2164 },
        },
        viewer_picked: {
          eventType: 'viewer_picked',
          title: '@ViewerIGN PICKED FOR NEXT MATCH',
          message: 'Check Discord/Queue for lobby invite',
          payload: { isTest: true, viewerIgn: 'ViewerIGN' },
        },
      };

      const requested = typeof body.type === 'string' ? body.type : 'match_recap';
      const spec = typeMap[requested] ?? typeMap.match_recap;

      const [inserted] = await db
        .insert(alertEvents)
        .values({
          eventType: spec.eventType,
          copsUserId: streamer.copsUserId,
          streamerId: streamer.id,
          title: spec.title,
          message: spec.message,
          payloadJson: JSON.stringify(spec.payload),
          dedupeKey: `test_${streamer.id}_${now}_${Math.random().toString(36).slice(2, 8)}`,
        })
        .returning({ id: alertEvents.id });

      res.json({ ok: true, id: inserted?.id ?? null, eventType: spec.eventType });
    } catch (err) {
      console.error('POST /api/streamer/overlays/test-alert failed:', err);
      sendError(res, 500, 'server_error', 'Unable to trigger test alert.');
    }
  });

  // Start or update a Live Stream Session for OBS overlay & VOD chapters
  app.post('/api/streamer/session', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const uid = req.user!.uid;
      const body = (req.body ?? {}) as Record<string, unknown>;
      const copsUserId = parsePositiveInt(body.copsUserId);
      const brandHandle =
        typeof body.brandHandle === 'string' && body.brandHandle.trim().length > 0
          ? body.brandHandle.trim().slice(0, 40)
          : '@COpsTracker';
      const themeAccent =
        typeof body.themeAccent === 'string' && VALID_HEX_COLOR.test(body.themeAccent.trim())
          ? body.themeAccent.trim()
          : '#F59E0B';
      const goalTitle =
        typeof body.goalTitle === 'string' && body.goalTitle.trim().length > 0
          ? body.goalTitle.trim().slice(0, 60)
          : '100 Kills This Stream';
      const goalTarget = Math.min(10000, Math.max(5, parsePositiveInt(body.goalTarget) ?? 100));

      if (!copsUserId) {
        sendError(res, 400, 'bad_request', 'Select a registered player first.');
        return;
      }

      const regRows = await db
        .select()
        .from(registeredPlayers)
        .where(eq(registeredPlayers.copsUserId, copsUserId))
        .limit(1);
      const player = regRows[0];
      if (!player) {
        sendError(res, 404, 'not_found', 'Register this player in the Community Hub first.');
        return;
      }

      // Close previous live sessions for this user + player
      await db
        .update(streamSessions)
        .set({ isLive: false })
        .where(and(eq(streamSessions.ownerUid, uid), eq(streamSessions.copsUserId, copsUserId)));

      await db
        .update(registeredPlayers)
        .set({ isStreamer: true, syncPriority: 'active' })
        .where(eq(registeredPlayers.copsUserId, copsUserId));

      const inserted = await db
        .insert(streamSessions)
        .values({
          ownerUid: uid,
          copsUserId,
          streamerName: player.username,
          brandHandle,
          themeAccent,
          goalTitle,
          goalTarget,
          isLive: true,
          startedAt: Math.floor(Date.now() / 1000),
          baselineMmr: player.currentMmr,
          baselineRank: player.currentRank,
          baselineWins: player.rankedWins,
          baselineLosses: player.rankedLosses,
          baselineKills: player.rankedKills,
          baselineDeaths: player.rankedDeaths,
        })
        .returning();

      invalidateCachePrefix(`overlay:${copsUserId}`);
      res.status(201).json({ session: inserted[0] });
    } catch (err) {
      console.error('POST /api/streamer/session failed:', err);
      sendError(res, 500, 'server_error', 'Unable to start stream session.');
    }
  });

  app.post('/api/streamer/session/:id/end', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const uid = req.user!.uid;
      const sessionId = parsePositiveInt(req.params.id);
      if (!sessionId) {
        sendError(res, 400, 'bad_request', 'Invalid session ID.');
        return;
      }

      const rows = await db
        .select()
        .from(streamSessions)
        .where(eq(streamSessions.id, sessionId))
        .limit(1);
      if (!rows[0] || rows[0].ownerUid !== uid) {
        sendError(res, 403, 'forbidden', 'You can only end your own stream session.');
        return;
      }

      await db
        .update(streamSessions)
        .set({ isLive: false })
        .where(eq(streamSessions.id, sessionId));

      invalidateCachePrefix(`overlay:${rows[0].copsUserId}`);
      res.json({ ended: true, sessionId });
    } catch (err) {
      console.error('POST /api/streamer/session/:id/end failed:', err);
      sendError(res, 500, 'server_error', 'Unable to end stream session.');
    }
  });

  // Viewer Predictions
  app.get('/api/predictions', async (_req: Request, res: Response) => {
    try {
      const data = await getPredictionsFeed();
      res.json(data);
    } catch (err) {
      console.error('GET /api/predictions failed:', err);
      sendError(res, 500, 'server_error', 'Unable to load predictions.');
    }
  });

  app.post('/api/predictions', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const uid = req.user!.uid;
      const body = (req.body ?? {}) as Record<string, unknown>;
      const copsUserId = parsePositiveInt(body.copsUserId);
      const title = typeof body.title === 'string' ? body.title.trim() : '';

      if (!copsUserId || title.length < 4 || title.length > 120) {
        sendError(res, 400, 'bad_request', 'Provide a registered player and a title (4-120 chars).');
        return;
      }

      const inserted = await db
        .insert(predictions)
        .values({
          ownerUid: uid,
          copsUserId,
          title,
          status: 'open',
        })
        .returning();

      res.status(201).json({ prediction: inserted[0] });
    } catch (err) {
      console.error('POST /api/predictions failed:', err);
      sendError(res, 500, 'server_error', 'Unable to create viewer prediction.');
    }
  });

  app.post('/api/predictions/:id/bet', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const uid = req.user!.uid;
      const predictionId = parsePositiveInt(req.params.id);
      const body = (req.body ?? {}) as Record<string, unknown>;
      const choice = body.choice === 'win' || body.choice === 'loss' ? body.choice : null;
      const amount = parsePositiveInt(body.amount);

      if (!predictionId || !choice || !amount || amount < 10 || amount > 50000) {
        sendError(res, 400, 'bad_request', 'Choose win/loss and wager between 10 and 50,000 points.');
        return;
      }

      const predRows = await db
        .select()
        .from(predictions)
        .where(eq(predictions.id, predictionId))
        .limit(1);
      if (!predRows[0] || predRows[0].status !== 'open') {
        sendError(res, 400, 'prediction_closed', 'This prediction is no longer open for bets.');
        return;
      }

      const existingBet = await db
        .select()
        .from(predictionBets)
        .where(and(eq(predictionBets.predictionId, predictionId), eq(predictionBets.userUid, uid)))
        .limit(1);
      if (existingBet[0]) {
        sendError(res, 409, 'already_bet', 'You already placed a bet on this match prediction.');
        return;
      }

      const user = await getUserByUid(uid);
      if (!user || user.points < amount) {
        sendError(res, 400, 'insufficient_points', 'Not enough community points for this wager.');
        return;
      }

      await db
        .update(users)
        .set({ points: user.points - amount })
        .where(eq(users.uid, uid));

      await db.insert(predictionBets).values({
        predictionId,
        userUid: uid,
        userName: user.displayName,
        choice,
        amount,
      });

      // Feed streamer's Hype Meter if this prediction belongs to a streamer
      try {
        const sp = await db
          .select({ id: streamerProfiles.id })
          .from(streamerProfiles)
          .where(eq(streamerProfiles.copsUserId, predRows[0].copsUserId))
          .limit(1);
        if (sp[0]) {
          await recordHypeBoost({
            streamerId: sp[0].id,
            userKey: uid,
            displayName: user.displayName,
            points: 18,
            source: 'prediction_bet',
          });
        }
      } catch {
        // Non-blocking hype boost
      }

      res.status(201).json({ placed: true, remainingPoints: user.points - amount });
    } catch (err) {
      console.error('POST /api/predictions/:id/bet failed:', err);
      sendError(res, 500, 'server_error', 'Unable to place prediction bet.');
    }
  });

  app.post('/api/predictions/:id/resolve', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const uid = req.user!.uid;
      const predictionId = parsePositiveInt(req.params.id);
      const outcome = (req.body as Record<string, unknown>)?.outcome;
      if (!predictionId || (outcome !== 'win' && outcome !== 'loss')) {
        sendError(res, 400, 'bad_request', 'Provide outcome "win" or "loss".');
        return;
      }

      const predRows = await db
        .select()
        .from(predictions)
        .where(eq(predictions.id, predictionId))
        .limit(1);
      if (!predRows[0] || predRows[0].ownerUid !== uid) {
        sendError(res, 403, 'forbidden', 'Only the prediction host can manually resolve it.');
        return;
      }
      if (predRows[0].status !== 'open') {
        sendError(res, 400, 'already_resolved', 'Prediction is already resolved.');
        return;
      }

      await resolvePredictionWithPayouts(predictionId, outcome);
      res.json({ resolved: true, outcome });
    } catch (err) {
      console.error('POST /api/predictions/:id/resolve failed:', err);
      sendError(res, 500, 'server_error', 'Unable to resolve prediction.');
    }
  });

  // Scrim Finder / LFG Directory
  app.get('/api/lfg', async (req: Request, res: Response) => {
    try {
      const onlyOpen = req.query.open_only === 'true';
      const posts = await getLfgDirectory(onlyOpen);
      res.json({ posts });
    } catch (err) {
      console.error('GET /api/lfg failed:', err);
      sendError(res, 500, 'server_error', 'Unable to load LFG listings.');
    }
  });

  app.post('/api/lfg', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const uid = req.user!.uid;
      const body = (req.body ?? {}) as Record<string, unknown>;
      const copsUserId = parsePositiveInt(body.copsUserId);
      const role = typeof body.role === 'string' ? body.role.trim().slice(0, 24) : 'Flex';
      const regionRaw = typeof body.region === 'string' ? body.region.trim().toUpperCase() : 'IN';
      const region = VALID_REGIONS.has(regionRaw) ? regionRaw : 'IN';
      const inputDevice =
        typeof body.inputDevice === 'string' ? body.inputDevice.trim().slice(0, 24) : 'Touch';
      const note = typeof body.note === 'string' ? body.note.trim().slice(0, 180) : '';
      const openToInvites = body.openToInvites !== false;

      if (!copsUserId || note.length < 3) {
        sendError(res, 400, 'bad_request', 'Select a registered player and enter a short LFG note.');
        return;
      }

      const regRows = await db
        .select()
        .from(registeredPlayers)
        .where(eq(registeredPlayers.copsUserId, copsUserId))
        .limit(1);
      const player = regRows[0];
      if (!player || player.ownerUid !== uid) {
        sendError(res, 403, 'forbidden', 'Post LFG listings using your own registered profile.');
        return;
      }

      const inserted = await db
        .insert(lfgPosts)
        .values({
          ownerUid: uid,
          copsUserId,
          username: player.username,
          rank: player.currentRank,
          mmr: player.currentMmr,
          role: role || 'Flex',
          region,
          inputDevice,
          openToInvites,
          note,
        })
        .returning();

      res.status(201).json({ post: inserted[0] });
    } catch (err) {
      console.error('POST /api/lfg failed:', err);
      sendError(res, 500, 'server_error', 'Unable to publish LFG post.');
    }
  });

  app.delete('/api/lfg/:id', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const uid = req.user!.uid;
      const id = parsePositiveInt(req.params.id);
      if (!id) {
        sendError(res, 400, 'bad_request', 'Invalid post ID.');
        return;
      }

      const rows = await db.select().from(lfgPosts).where(eq(lfgPosts.id, id)).limit(1);
      if (!rows[0] || rows[0].ownerUid !== uid) {
        sendError(res, 403, 'forbidden', 'You can only remove your own LFG listing.');
        return;
      }

      await db.delete(lfgPosts).where(eq(lfgPosts.id, id));
      res.json({ deleted: true, id });
    } catch (err) {
      console.error('DELETE /api/lfg failed:', err);
      sendError(res, 500, 'server_error', 'Unable to delete LFG listing.');
    }
  });

  // Cached Chat Bot & Discord Command Responder (never burns Critical Ops API quota)
  app.post('/api/bot/command', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const command = typeof body.command === 'string'
        ? body.command.trim().slice(0, 120)
        : '';
      const scope: 'ranked' | 'all' = body.scope === 'all' ? 'all' : 'ranked';
      if (!command) {
        sendError(res, 400, 'bad_request', 'Enter a command such as !top or !rank <name>.');
        return;
      }

      const lowerCmd = command.toLowerCase().split(/\s+/)[0];
      const isReadOnlyCacheable =
        lowerCmd === '!top' ||
        lowerCmd === '!rank' ||
        lowerCmd === '!kd' ||
        lowerCmd === '!stats' ||
        lowerCmd === '!weapon' ||
        lowerCmd === '!lastmatch' ||
        lowerCmd === '!session';

      let channelContext: BotChannelContext | null = null;
      if (req.user?.uid) {
        const sRows = await db
          .select()
          .from(streamerProfiles)
          .where(eq(streamerProfiles.userUid, req.user.uid))
          .limit(1);
        if (sRows[0]) {
          const platformRaw = typeof body.platform === 'string' ? body.platform.trim().toLowerCase() : undefined;
          const platform =
            platformRaw === 'youtube' || platformRaw === 'kick' || platformRaw === 'twitch'
              ? platformRaw
              : undefined;
          const chatUser = typeof body.chatUser === 'string' ? body.chatUser.trim().slice(0, 64) : undefined;
          channelContext = {
            streamerId: sRows[0].id,
            copsUserId: sRows[0].copsUserId,
            streamerName: sRows[0].displayName,
            streamerOwnerUid: sRows[0].userUid,
            ...(platform ? { platform } : {}),
            ...(chatUser ? { chatUser } : {}),
            strictChatUserAuth: false,
          };
        }
      }

      const cacheKey = `bot:${channelContext?.streamerId ?? 'pub'}:${scope}:${command.toLowerCase()}`;
      if (isReadOnlyCacheable) {
        const cached = getCached(cacheKey);
        if (cached) {
          res.json(cached);
          return;
        }
      }

      const result = await executeChatBotCommand(
        command,
        scope,
        req.user?.uid ?? null,
        channelContext
      );
      if (isReadOnlyCacheable) {
        setCached(cacheKey, result, 30_000);
      }
      res.json(result);
    } catch (err) {
      console.error('POST /api/bot/command failed:', err);
      sendError(res, 500, 'server_error', 'Unable to evaluate chat bot command.');
    }
  });

  // Plain-text Chat Bot Endpoint for Nightbot / StreamElements / BotRix / Streamlabs $(urlfetch)
  // Strictly PostgreSQL & in-memory cache (zero C-Ops API calls).
  // Auth: streamer=<streamer_profiles.id> & token=<streamer_profiles.overlay_token> (timingSafeEqual).
  // HTTP 401 ONLY for invalid/missing streamer+token; HTTP 200 text/plain for all normal responses & lookup errors.
  const safeBotTokenEqual = (a: string, b: string): boolean => {
    const bufA = Buffer.from(a);
    const bufB = Buffer.from(b);
    if (bufA.length !== bufB.length) return false;
    return crypto.timingSafeEqual(bufA, bufB);
  };

  const cleanBotQueryParam = (raw: unknown, maxLen: number): string => {
    if (typeof raw !== 'string') return '';
    const trimmed = raw.trim().slice(0, maxLen);
    if (!trimmed) return '';
    const lower = trimmed.toLowerCase();
    // Ignore unexpanded chat-bot template variables or literal null/undefined placeholders
    if (
      lower === 'null' ||
      lower === 'undefined' ||
      /^\$\([^)]+\)$/.test(trimmed) ||
      /^\$\{[^}]+\}$/.test(trimmed) ||
      /^\{[^}]+\}$/.test(trimmed) ||
      /^\$[a-zA-Z0-9_.]+$/.test(trimmed)
    ) {
      return '';
    }
    return trimmed;
  };

  const hypeBotCooldown = new Map<number, number>();
  app.get('/api/bot/text', async (req: Request, res: Response) => {
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');

    const platformRaw = typeof req.query.platform === 'string' ? req.query.platform.trim().toLowerCase() : 'twitch';
    const platform =
      platformRaw === 'youtube' || platformRaw === 'kick' || platformRaw === 'twitch'
        ? platformRaw
        : 'twitch';

    try {
      const streamerId = parsePositiveInt(req.query.streamer);
      const token = typeof req.query.token === 'string' ? req.query.token.trim() : '';

      if (!streamerId || !token) {
        res.status(401).send(sanitizeBotTextReply('Invalid streamer ID or bot token.', platform));
        return;
      }

      const streamerRows = await db
        .select()
        .from(streamerProfiles)
        .where(eq(streamerProfiles.id, streamerId))
        .limit(1);
      const streamer = streamerRows[0];
      if (!streamer || !streamer.overlayToken || !safeBotTokenEqual(token, streamer.overlayToken)) {
        res.status(401).send(sanitizeBotTextReply('Invalid streamer ID or bot token.', platform));
        return;
      }

      const rawCmd = typeof req.query.cmd === 'string' ? req.query.cmd.trim().slice(0, 32) : '';
      const cmdClean = rawCmd.replace(/^!/, '').toLowerCase();
      if (cmdClean === 'hype') {
        const now = Date.now();
        const lastHype = hypeBotCooldown.get(streamer.id) ?? 0;
        let state = adjustHypePercent(streamer.id, {});
        if (now - lastHype >= 5_000) {
          hypeBotCooldown.set(streamer.id, now);
          state = adjustHypePercent(streamer.id, { delta: 5 });
        }
        let goalLabel = 'CUSTOM ROOM AT 100%';
        if (streamer.hypeOverlayConfig) {
          try {
            const parsed = JSON.parse(streamer.hypeOverlayConfig) as Record<string, unknown>;
            if (typeof parsed.goalLabel === 'string' && parsed.goalLabel.trim()) {
              goalLabel = parsed.goalLabel.trim();
            }
          } catch {
            // ignore
          }
        }
        res
          .status(200)
          .send(
            sanitizeBotTextReply(
              `Stream Hype: ${state.percent}% — ${goalLabel}!`,
              platform
            )
          );
        return;
      }
      if (!rawCmd) {
        res
          .status(200)
          .send(
            sanitizeBotTextReply(
              'Commands: !rank, !kd, !stats, !weapon, !lastmatch, !session, !join, !pos, !queue, !shop, !challenge, !marathon, !duel, !deathcount, !hype',
              platform
            )
          );
        return;
      }

      const normalizedCmd = rawCmd.startsWith('!') ? rawCmd.toLowerCase() : `!${rawCmd.toLowerCase()}`;
      const queryArg = cleanBotQueryParam(req.query.q, 64);
      const chatUser = cleanBotQueryParam(req.query.user, 64);
      const scope: 'ranked' | 'all' = req.query.scope === 'all' ? 'all' : 'ranked';
      const fullCommand = queryArg ? `${normalizedCmd} ${queryArg}` : normalizedCmd;

      const isReadOnlyCacheable =
        normalizedCmd === '!top' ||
        normalizedCmd === '!rank' ||
        normalizedCmd === '!kd' ||
        normalizedCmd === '!stats' ||
        normalizedCmd === '!weapon' ||
        normalizedCmd === '!lastmatch' ||
        normalizedCmd === '!session';

      const cacheKey = `bottext:${streamer.id}:${platform}:${scope}:${fullCommand.toLowerCase()}`;
      if (isReadOnlyCacheable) {
        const cached = getCached<string>(cacheKey);
        if (cached) {
          res.status(200).send(cached);
          return;
        }
      }

      const channelContext: BotChannelContext = {
        streamerId: streamer.id,
        copsUserId: streamer.copsUserId,
        streamerName: streamer.displayName,
        streamerOwnerUid: streamer.userUid,
        platform,
        chatUser: chatUser || null,
        strictChatUserAuth: true,
      };

      const result = await executeChatBotCommand(fullCommand, scope, null, channelContext);
      const safeLine = sanitizeBotTextReply(result.reply, platform);

      if (isReadOnlyCacheable) {
        setCached(cacheKey, safeLine, 10_000);
      }

      res.status(200).send(safeLine);
    } catch (err) {
      console.error('GET /api/bot/text failed:', err);
      // Always return HTTP 200 plain text on non-auth lookup errors so chat bots print a clean message
      res
        .status(200)
        .send(sanitizeBotTextReply('Command temporarily unavailable. Try again in a moment.', platform));
    }
  });

  // Dynamic Embeddable SVG Profile Badge (cached 60s)
  const escapeOgXml = (raw: string): string =>
    raw
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');

  app.get('/api/og/player/:copsUserId', async (req: Request, res: Response) => {
    const rawId = String(req.params.copsUserId ?? '').trim();
    const parsedId = Number(rawId);
    let ign = `Player #${rawId || 'Unknown'}`;
    let rankText = 'Unranked';
    let mmrText = '— MMR';
    let kdText = '— K/D';

    if (Number.isInteger(parsedId) && parsedId > 0) {
      try {
        const rows = await db
          .select({
            username: registeredPlayers.username,
            currentMmr: registeredPlayers.currentMmr,
            currentRank: registeredPlayers.currentRank,
          })
          .from(registeredPlayers)
          .where(eq(registeredPlayers.copsUserId, parsedId))
          .limit(1);
        if (rows[0]) {
          ign = rows[0].username || ign;
          mmrText = `${rows[0].currentMmr.toLocaleString('en-US')} MMR`;
          rankText = `Rank ${rows[0].currentRank}`;
        }
      } catch {
        // Fallback card on DB miss/error
      }
    }

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <rect width="1200" height="630" fill="#111113"/>
  <rect x="48" y="48" width="1104" height="534" rx="28" fill="#1a1a1e"/>
  <text x="96" y="128" fill="#ff5733" font-family="system-ui, sans-serif" font-size="22" font-weight="600">COPSHUB · CRITICAL OPS</text>
  <text x="96" y="210" fill="#f4f4f5" font-family="system-ui, sans-serif" font-size="64" font-weight="700">${escapeOgXml(ign)}</text>
  <rect x="96" y="280" width="300" height="120" rx="18" fill="#222227"/>
  <text x="124" y="325" fill="#9b9ba3" font-family="system-ui, sans-serif" font-size="20">DIVISION</text>
  <text x="124" y="372" fill="#f4f4f5" font-family="system-ui, sans-serif" font-size="34" font-weight="700">${escapeOgXml(rankText)}</text>
  <rect x="424" y="280" width="300" height="120" rx="18" fill="#222227"/>
  <text x="452" y="325" fill="#9b9ba3" font-family="system-ui, sans-serif" font-size="20">SEASON MMR</text>
  <text x="452" y="372" fill="#ff5733" font-family="system-ui, sans-serif" font-size="34" font-weight="700">${escapeOgXml(mmrText)}</text>
  <rect x="752" y="280" width="300" height="120" rx="18" fill="#222227"/>
  <text x="780" y="325" fill="#9b9ba3" font-family="system-ui, sans-serif" font-size="20">RATING</text>
  <text x="780" y="372" fill="#f4f4f5" font-family="system-ui, sans-serif" font-size="34" font-weight="700">${escapeOgXml(kdText)}</text>
  <text x="96" y="530" fill="#9b9ba3" font-family="system-ui, sans-serif" font-size="22">copshub.in/p/${escapeOgXml(rawId)}</text>
</svg>`;

    res
      .status(200)
      .setHeader('Content-Type', 'image/svg+xml; charset=utf-8')
      .setHeader('Cache-Control', 'public, max-age=300, stale-while-revalidate=600')
      .send(svg);
  });

  app.get('/api/og/compare', async (req: Request, res: Response) => {
    const aRaw = String(req.query.a ?? 'Player A').trim() || 'Player A';
    const bRaw = String(req.query.b ?? 'Player B').trim() || 'Player B';

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <rect width="1200" height="630" fill="#111113"/>
  <rect x="48" y="48" width="1104" height="534" rx="28" fill="#1a1a1e"/>
  <text x="96" y="128" fill="#ff5733" font-family="system-ui, sans-serif" font-size="22" font-weight="600">COPSHUB · HEAD-TO-HEAD COMPARE</text>
  <rect x="96" y="190" width="460" height="240" rx="20" fill="#222227"/>
  <text x="132" y="260" fill="#9b9ba3" font-family="system-ui, sans-serif" font-size="20">PLAYER A</text>
  <text x="132" y="330" fill="#f4f4f5" font-family="system-ui, sans-serif" font-size="44" font-weight="700">${escapeOgXml(aRaw)}</text>
  <text x="585" y="325" fill="#ff5733" font-family="system-ui, sans-serif" font-size="32" font-weight="700">VS</text>
  <rect x="644" y="190" width="460" height="240" rx="20" fill="#222227"/>
  <text x="680" y="260" fill="#9b9ba3" font-family="system-ui, sans-serif" font-size="20">PLAYER B</text>
  <text x="680" y="330" fill="#f4f4f5" font-family="system-ui, sans-serif" font-size="44" font-weight="700">${escapeOgXml(bRaw)}</text>
  <text x="96" y="530" fill="#9b9ba3" font-family="system-ui, sans-serif" font-size="22">copshub.in/compare</text>
</svg>`;

    res
      .status(200)
      .setHeader('Content-Type', 'image/svg+xml; charset=utf-8')
      .setHeader('Cache-Control', 'public, max-age=300, stale-while-revalidate=600')
      .send(svg);
  });

  app.get('/api/badge/:copsUserId.svg', async (req: Request, res: Response) => {
    try {
      const copsUserId = parsePositiveInt(req.params.copsUserId);
      if (!copsUserId) {
        res.status(400).type('text/plain').send('Invalid player ID');
        return;
      }

      const cacheKey = `badge:${copsUserId}`;
      const cachedSvg = getCached<string>(cacheKey);
      if (cachedSvg) {
        res.setHeader('Cache-Control', 'public, max-age=60');
        res.type('image/svg+xml; charset=utf-8').send(cachedSvg);
        return;
      }

      const rows = await db
        .select()
        .from(registeredPlayers)
        .where(eq(registeredPlayers.copsUserId, copsUserId))
        .limit(1);
      const player = rows[0];
      if (!player) {
        res.status(404).type('text/plain').send('Player not registered');
        return;
      }

      const svg = renderDynamicBadgeSvg(player);
      setCached(cacheKey, svg, 60_000);
      res.setHeader('Cache-Control', 'public, max-age=60');
      res.type('image/svg+xml; charset=utf-8').send(svg);
    } catch (err) {
      console.error('GET /api/badge failed:', err);
      res.status(500).type('text/plain').send('Unable to render badge');
    }
  });

  // Phase 0: Update linked YouTube / Discord handles on signed-in account
  appInstance.patch('/api/me/socials', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const uid = req.user!.uid;
      const body = (req.body ?? {}) as Record<string, unknown>;
      const youtubeHandle = typeof body.youtubeHandle === 'string' ? body.youtubeHandle : null;
      const discordHandle = typeof body.discordHandle === 'string' ? body.discordHandle : null;
      const updated = await updateUserSocialHandles(uid, youtubeHandle, discordHandle);
      invalidateAuthUserCache(uid);
      res.json({ user: updated });
    } catch (err) {
      console.error('PATCH /api/me/socials failed:', err);
      sendError(res, 500, 'server_error', 'Unable to save linked social handles.');
    }
  });

  // Phase 0: List signed-in user's IGN verification claims & filed ownership disputes
  appInstance.get('/api/claims/mine', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const uid = req.user!.uid;
      const [claims, disputes] = await Promise.all([
        db
          .select()
          .from(ignClaims)
          .where(eq(ignClaims.ownerUid, uid))
          .orderBy(desc(ignClaims.id))
          .limit(20),
        db
          .select()
          .from(ownershipDisputes)
          .where(eq(ownershipDisputes.claimantUid, uid))
          .orderBy(desc(ownershipDisputes.id))
          .limit(20),
      ]);
      res.json({ claims, disputes });
    } catch (err) {
      console.error('GET /api/claims/mine failed:', err);
      sendError(res, 500, 'server_error', 'Unable to load verification history.');
    }
  });

  // Phase 0: Start an IGN ownership verification challenge
  appInstance.post('/api/claims/start', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const uid = req.user!.uid;
      const body = (req.body ?? {}) as Record<string, unknown>;
      const query = typeof body.query === 'string' ? body.query.trim() : '';
      const proofMethod =
        body.proofMethod === 'invite_toggle' ? 'invite_toggle' : 'play_1_match';

      if (!query || query.length > 40) {
        sendError(res, 400, 'bad_request', 'Enter a valid Critical Ops IGN or User ID.');
        return;
      }

      const claim = await startIgnClaim(uid, query, proofMethod);
      res.status(201).json({ claim });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to start verification challenge.';
      sendError(res, 400, 'claim_start_failed', message);
    }
  });

  // Phase 0: Verify a pending IGN ownership challenge against live Critical Ops API
  appInstance.post('/api/claims/:id/verify', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const uid = req.user!.uid;
      const claimId = parsePositiveInt(req.params.id);
      if (!claimId) {
        sendError(res, 400, 'bad_request', 'Invalid claim ID.');
        return;
      }
      const body = (req.body ?? {}) as Record<string, unknown>;
      const regionTag = typeof body.regionTag === 'string' ? body.regionTag.trim() : undefined;

      const result = await verifyIgnClaim(uid, claimId, regionTag);
      res.json(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to verify ownership challenge.';
      sendError(res, 400, 'claim_verify_failed', message);
    }
  });

  // Phase 0: File an IGN ownership dispute for admin review
  appInstance.post('/api/disputes', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const uid = req.user!.uid;
      const email = req.user!.email ?? `${uid}@users.local`;
      const body = (req.body ?? {}) as Record<string, unknown>;
      const query = typeof body.query === 'string' ? body.query.trim() : '';
      const reason = typeof body.reason === 'string' ? body.reason.trim() : '';
      const proofNote = typeof body.proofNote === 'string' ? body.proofNote.trim() : '';

      if (!query || query.length > 40) {
        sendError(res, 400, 'bad_request', 'Enter the Critical Ops IGN or User ID in dispute.');
        return;
      }
      if (reason.length < 4 || proofNote.length < 6) {
        sendError(
          res,
          400,
          'bad_request',
          'Provide a short dispute reason and proof note (e.g., match ID, YouTube/Discord link).'
        );
        return;
      }

      const dispute = await fileOwnershipDispute({
        claimantUid: uid,
        claimantEmail: email,
        query,
        reason,
        proofNote,
      });
      res.status(201).json({ dispute });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to submit ownership dispute.';
      sendError(res, 400, 'dispute_failed', message);
    }
  });

  // Phase 0: Admin-only Ops Dashboard Overview (Queue lag, failed syncs, DAU, disputes, OpenAPI audit)
  appInstance.get('/api/admin/overview', requireAdmin, async (_req: AuthRequest, res: Response) => {
    try {
      const data = await getAdminOpsOverview();
      res.json(data);
    } catch (err) {
      console.error('GET /api/admin/overview failed:', err);
      sendError(res, 500, 'server_error', 'Unable to load admin operations overview.');
    }
  });

  // Phase 0: Admin-only Dispute Resolution (Approve & Transfer or Reject)
  appInstance.post('/api/admin/disputes/:id/resolve', requireAdmin, async (req: AuthRequest, res: Response) => {
    try {
      const adminUid = req.user!.uid;
      const disputeId = parsePositiveInt(req.params.id);
      const body = (req.body ?? {}) as Record<string, unknown>;
      const decision =
        body.decision === 'approved' || body.decision === 'rejected' ? body.decision : null;
      const adminNote = typeof body.adminNote === 'string' ? body.adminNote.trim() : '';

      if (!disputeId || !decision) {
        sendError(res, 400, 'bad_request', 'Provide a valid dispute ID and decision (approved or rejected).');
        return;
      }

      const result = await resolveOwnershipDispute({
        adminUid,
        disputeId,
        decision,
        adminNote,
      });
      await logAdminAction({
        adminUid,
        action: `dispute_${decision}`,
        targetType: 'dispute',
        targetId: disputeId,
        note: adminNote,
      });
      res.json(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to resolve ownership dispute.';
      sendError(res, 400, 'dispute_resolve_failed', message);
    }
  });

  // ============================================================================
  // Phase 1.1: C-Ops Match Ratings & Admin Backfill
  // ============================================================================
  appInstance.get('/api/matches/:matchId', async (req: Request, res: Response) => {
    try {
      const matchId = typeof req.params.matchId === 'string' ? req.params.matchId.trim() : '';
      if (!/^[0-9a-fA-F-]{12,128}$/.test(matchId)) {
        sendError(res, 400, 'bad_request', 'Invalid match ID.');
        return;
      }
      const viewerId = req.query.viewer_id ? parsePositiveInt(req.query.viewer_id) : undefined;
      const cacheKey = `match_detail:${matchId}:${viewerId ?? 0}`;
      const cached = getCached(cacheKey);
      if (cached) {
        res.json(cached);
        return;
      }
      const detail = await getFullMatchDetail(matchId, viewerId ?? undefined);
      if (!detail) {
        sendError(res, 404, 'match_not_found', 'Match not found in archive or live Critical Ops API.');
        return;
      }
      setCached(cacheKey, detail, 60_000);
      res.json(detail);
    } catch (err) {
      console.error('GET /api/matches/:matchId failed:', err);
      sendError(res, 500, 'server_error', 'Unable to load match detail.');
    }
  });

  appInstance.get('/api/matches/:matchId/ratings', async (req: Request, res: Response) => {
    try {
      const matchId = typeof req.params.matchId === 'string' ? req.params.matchId.trim() : '';
      if (!/^[0-9a-fA-F]{16,128}$/.test(matchId)) {
        sendError(res, 400, 'bad_request', 'Invalid match ID.');
        return;
      }
      const viewerId = req.query.viewer_id ? parsePositiveInt(req.query.viewer_id) : undefined;
      const detail = await getMatchRatingsDetail(matchId, viewerId ?? undefined);
      if (!detail) {
        res.json({ matchId, archived: false, ratings: [] });
        return;
      }
      res.json({ archived: true, ...detail });
    } catch (err) {
      console.error('GET /api/matches/:matchId/ratings failed:', err);
      sendError(res, 500, 'server_error', 'Unable to load match ratings.');
    }
  });

  appInstance.post('/api/admin/backfill-ratings', requireAdmin, async (_req: AuthRequest, res: Response) => {
    try {
      const result = await backfillAllMatchRatings();
      invalidateCachePrefix('insights:');
      res.json({ backfilled: true, ...result });
    } catch (err) {
      console.error('POST /api/admin/backfill-ratings failed:', err);
      sendError(res, 500, 'server_error', 'Unable to run ratings backfill.');
    }
  });

  // ============================================================================
  // Phase 1.2: Squads / Private Groups
  // ============================================================================
  appInstance.get('/api/squads/mine', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const list = await listUserSquads(req.user!.uid);
      res.json({ squads: list });
    } catch (err) {
      console.error('GET /api/squads/mine failed:', err);
      sendError(res, 500, 'server_error', 'Unable to load your squads.');
    }
  });

  appInstance.post('/api/squads', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const name = typeof body.name === 'string' ? body.name.trim() : '';
      const created = await createSquad({ ownerUid: req.user!.uid, name });
      res.status(201).json({
        squad: {
          ...created,
          role: 'owner',
          memberCount: 1,
        },
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to create squad.';
      sendError(res, 400, 'squad_create_failed', message);
    }
  });

  appInstance.get('/api/squads/:slug', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const slug = typeof req.params.slug === 'string' ? req.params.slug.trim().toLowerCase() : '';
      const periodRaw = typeof req.query.period === 'string' ? req.query.period.trim() : '7d';
      const periodUi: '24h' | '7d' | 'season' =
        periodRaw === '24h' || periodRaw === 'season' ? periodRaw : '7d';
      const periodDb: 'daily' | 'weekly' | 'season' =
        periodUi === '24h' ? 'daily' : periodUi === 'season' ? 'season' : 'weekly';
      if (!slug || slug.length > 64) {
        sendError(res, 400, 'bad_request', 'Invalid squad slug.');
        return;
      }
      const detail = await getSquadDetailBySlug(slug, periodDb);
      if (!detail) {
        sendError(res, 404, 'not_found', 'Squad not found.');
        return;
      }
      res.json({
        ...detail,
        period: periodUi,
        isOwner: Boolean(req.user?.uid && detail.squad.ownerUid === req.user.uid),
        isMember: Boolean(req.user?.uid && detail.members.some((m) => m.userUid === req.user!.uid)),
      });
    } catch (err) {
      console.error('GET /api/squads/:slug failed:', err);
      sendError(res, 500, 'server_error', 'Unable to load squad details.');
    }
  });

  appInstance.post('/api/squads/join/:inviteCode', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const code = typeof req.params.inviteCode === 'string' ? req.params.inviteCode.trim() : '';
      const result = await joinSquadByInviteCode({ userUid: req.user!.uid, inviteCode: code });
      res.json({
        joined: true,
        alreadyMember: result.alreadyMember,
        squadSlug: result.squad.slug,
        squadName: result.squad.name,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to join squad.';
      sendError(res, 400, 'squad_join_failed', message);
    }
  });

  appInstance.delete(
    '/api/squads/:id/members/:userUid',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const squadId = parsePositiveInt(req.params.id);
        const targetUid = typeof req.params.userUid === 'string' ? req.params.userUid.trim() : '';
        if (!squadId || !targetUid) {
          sendError(res, 400, 'bad_request', 'Invalid squad or member identifier.');
          return;
        }
        const result = await removeSquadMember({
          requesterUid: req.user!.uid,
          squadId,
          targetUserUid: targetUid,
        });
        res.json(result);
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unable to remove squad member.';
        sendError(res, 400, 'squad_remove_failed', message);
      }
    }
  );

  appInstance.post(
    '/api/squads/:id/regenerate-invite',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const squadId = parsePositiveInt(req.params.id);
        if (!squadId) {
          sendError(res, 400, 'bad_request', 'Invalid squad ID.');
          return;
        }
        const updated = await regenerateSquadInvite(req.user!.uid, squadId);
        res.json({ inviteCode: updated.inviteCode });
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unable to regenerate invite code.';
        sendError(res, 400, 'squad_invite_failed', message);
      }
    }
  );

  // ============================================================================
  // Phase 1.3: Personal Goals with ETA, Milestones & Streaks
  // ============================================================================
  appInstance.get('/api/goals/:copsUserId', async (req: Request, res: Response) => {
    try {
      const copsUserId = parsePositiveInt(req.params.copsUserId);
      if (!copsUserId) {
        sendError(res, 400, 'bad_request', 'Invalid player ID.');
        return;
      }
      const data = await getPlayerGoalsAndProgress(copsUserId);
      res.json(data);
    } catch (err) {
      console.error('GET /api/goals failed:', err);
      sendError(res, 500, 'server_error', 'Unable to load player goals.');
    }
  });

  appInstance.post('/api/goals', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const copsUserId = parsePositiveInt(body.copsUserId);
      const metric = typeof body.metric === 'string' ? body.metric.trim() : '';
      const targetValue = Number(body.targetValue);
      if (
        !copsUserId ||
        !['mmr', 'kd', 'cops_rating', 'kills'].includes(metric) ||
        !Number.isFinite(targetValue)
      ) {
        sendError(res, 400, 'bad_request', 'Provide a valid verified player, metric, and target value.');
        return;
      }
      const goal = await createPlayerGoal({
        userUid: req.user!.uid,
        copsUserId,
        metric: metric as 'mmr' | 'kd' | 'cops_rating' | 'kills',
        targetValue,
      });
      invalidateCachePrefix(`insights:${copsUserId}`);
      res.status(201).json({ goal });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to create goal.';
      sendError(res, 400, 'goal_create_failed', message);
    }
  });

  appInstance.delete('/api/goals/:id', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const goalId = parsePositiveInt(req.params.id);
      if (!goalId) {
        sendError(res, 400, 'bad_request', 'Invalid goal ID.');
        return;
      }
      await archivePlayerGoal(req.user!.uid, goalId);
      invalidateCachePrefix('insights:');
      res.json({ archived: true, goalId });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to archive goal.';
      sendError(res, 400, 'goal_archive_failed', message);
    }
  });

  // ============================================================================
  // Phase 1.4: Live Streamer Showcase & Admin Moderation
  // ============================================================================
  appInstance.get('/api/live', async (req: Request, res: Response) => {
    try {
      const platform = typeof req.query.platform === 'string' ? req.query.platform.trim() : 'all';
      const language = typeof req.query.language === 'string' ? req.query.language.trim() : 'ALL';
      const queueOpen = req.query.queue_open === 'true';

      const cacheKey = `live:dir:${platform}:${language}:${queueOpen ? '1' : '0'}`;
      const cached = getCached(cacheKey);
      if (cached) {
        res.json(cached);
        return;
      }
      const data = await getLiveShowcaseDirectory({ platform, language, queueOpen });
      setCached(cacheKey, data, 15_000);
      res.json(data);
    } catch (err) {
      console.error('GET /api/live failed:', err);
      sendError(res, 500, 'server_error', 'Unable to load Live Streamer Showcase.');
    }
  });

  appInstance.get('/api/streamer/profile/me', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const profile = await getMyStreamerProfile(req.user!.uid);
      res.json({ profile });
    } catch (err) {
      console.error('GET /api/streamer/profile/me failed:', err);
      sendError(res, 500, 'server_error', 'Unable to load your streamer profile.');
    }
  });

  appInstance.post('/api/streamer/profile', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const profile = await upsertStreamerProfile(req.user!.uid, {
        displayName: typeof body.displayName === 'string' ? body.displayName : '',
        bio: typeof body.bio === 'string' ? body.bio : '',
        languages: Array.isArray(body.languages) ? body.languages.map(String) : ['EN'],
        region: typeof body.region === 'string' ? body.region : undefined,
        primaryPlatform: typeof body.primaryPlatform === 'string' ? body.primaryPlatform : undefined,
        twitchLogin: typeof body.twitchLogin === 'string' ? body.twitchLogin : null,
        youtubeChannelId: typeof body.youtubeChannelId === 'string' ? body.youtubeChannelId : null,
        youtubeHandle: typeof body.youtubeHandle === 'string' ? body.youtubeHandle : null,
        kickSlug: typeof body.kickSlug === 'string' ? body.kickSlug : null,
        customStreamUrl: typeof body.customStreamUrl === 'string' ? body.customStreamUrl : null,
        nextStreamAt: typeof body.nextStreamAt === 'string' ? body.nextStreamAt : null,
      });
      res.status(201).json({ profile });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to save streamer profile.';
      sendError(res, 400, 'streamer_profile_failed', message);
    }
  });

  appInstance.post('/api/streamer/manual-live', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const profile = await setManualLiveState(req.user!.uid, {
        isLive: Boolean(body.isLive),
        platform: typeof body.platform === 'string' ? body.platform : undefined,
        streamTitle: typeof body.streamTitle === 'string' ? body.streamTitle : undefined,
        streamUrl: typeof body.streamUrl === 'string' ? body.streamUrl : null,
      });
      res.json({ profile });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to update live status.';
      sendError(res, 400, 'manual_live_failed', message);
    }
  });

  appInstance.post('/api/live/:streamerId/report', async (req: Request, res: Response) => {
    try {
      const streamerId = parsePositiveInt(req.params.streamerId);
      if (!streamerId) {
        sendError(res, 400, 'bad_request', 'Invalid streamer ID.');
        return;
      }
      const result = await reportStreamerOffGame(streamerId);
      res.json(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to submit report.';
      sendError(res, 400, 'report_failed', message);
    }
  });

  appInstance.get('/api/admin/streamers', requireAdmin, async (_req: AuthRequest, res: Response) => {
    try {
      const streamers = await listAdminStreamers();
      res.json({ streamers });
    } catch (err) {
      console.error('GET /api/admin/streamers failed:', err);
      sendError(res, 500, 'server_error', 'Unable to load streamer moderation list.');
    }
  });

  appInstance.patch('/api/admin/streamers/:id', requireAdmin, async (req: AuthRequest, res: Response) => {
    try {
      const id = parsePositiveInt(req.params.id);
      if (!id) {
        sendError(res, 400, 'bad_request', 'Invalid streamer ID.');
        return;
      }
      const body = (req.body ?? {}) as Record<string, unknown>;
      const result = await moderateStreamer(id, {
        isApproved: body.isApproved !== undefined ? Boolean(body.isApproved) : undefined,
        isFeatured: body.isFeatured !== undefined ? Boolean(body.isFeatured) : undefined,
        resetReports: Boolean(body.resetReports),
      });
      await logAdminAction({
        adminUid: req.user!.uid,
        action: 'streamer_moderate',
        targetType: 'streamer',
        targetId: id,
        note: JSON.stringify({
          isApproved: body.isApproved,
          isFeatured: body.isFeatured,
          resetReports: Boolean(body.resetReports),
        }),
      });
      res.json(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to update streamer.';
      sendError(res, 400, 'admin_streamer_failed', message);
    }
  });

  // ============================================================================
  // Phase 1.5: Viewer Queue (No Autohost Required) + Anti-Snipe Room Code Guard
  // ============================================================================
  appInstance.get('/api/queues/streamer/:streamerId', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const streamerId = parsePositiveInt(req.params.streamerId);
      if (!streamerId) {
        sendError(res, 400, 'bad_request', 'Invalid streamer ID.');
        return;
      }
      const state = await getPublicQueueState(streamerId, req.user?.uid ?? null);
      res.json(state);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to load viewer queue.';
      sendError(res, 404, 'queue_not_found', message);
    }
  });

  appInstance.get('/api/queues/overlay/:streamerId', async (req: Request, res: Response) => {
    try {
      const streamerId = parsePositiveInt(req.params.streamerId);
      const token = typeof req.query.token === 'string' ? req.query.token.trim() : '';
      if (!streamerId) {
        sendError(res, 400, 'bad_request', 'Invalid streamer ID.');
        return;
      }
      const payload = await getQueueOverlayState(streamerId, token);
      res.json(payload);
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode ?? 400;
      const message = err instanceof Error ? err.message : 'Unable to load queue overlay.';
      sendError(res, status, 'overlay_error', message);
    }
  });

  appInstance.get('/api/queues/:id/room-code', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const queueId = parsePositiveInt(req.params.id);
      if (!queueId) {
        sendError(res, 400, 'bad_request', 'Invalid queue ID.');
        return;
      }
      const data = await getQueueRoomCodeAuthorized(queueId, req.user!.uid);
      res.json(data);
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode ?? 403;
      const message = err instanceof Error ? err.message : 'Forbidden.';
      sendError(res, status, 'room_code_forbidden', message);
    }
  });

  appInstance.patch('/api/queues/:id/settings', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const queueId = parsePositiveInt(req.params.id);
      if (!queueId) {
        sendError(res, 400, 'bad_request', 'Invalid queue ID.');
        return;
      }
      const body = (req.body ?? {}) as Record<string, unknown>;
      const state = await updateQueueSettings(queueId, req.user!.uid, {
        status: typeof body.status === 'string' ? body.status : undefined,
        maxSlotsPerLobby: body.maxSlotsPerLobby !== undefined ? Number(body.maxSlotsPerLobby) : undefined,
        cooldownGames: body.cooldownGames !== undefined ? Number(body.cooldownGames) : undefined,
        readyTimeoutSeconds: body.readyTimeoutSeconds !== undefined ? Number(body.readyTimeoutSeconds) : undefined,
        allowGuestChatJoin: body.allowGuestChatJoin !== undefined ? Boolean(body.allowGuestChatJoin) : undefined,
        roomCode: body.roomCode !== undefined ? String(body.roomCode ?? '') : undefined,
        roomNotes: body.roomNotes !== undefined ? String(body.roomNotes ?? '') : undefined,
      });
      res.json(state);
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode ?? 400;
      const message = err instanceof Error ? err.message : 'Unable to update queue settings.';
      sendError(res, status, 'queue_settings_failed', message);
    }
  });

  appInstance.post('/api/queues/:id/join', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const queueId = parsePositiveInt(req.params.id);
      if (!queueId) {
        sendError(res, 400, 'bad_request', 'Invalid queue ID.');
        return;
      }
      const state = await joinViewerQueue(queueId, req.user!.uid);
      res.json(state);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to join viewer queue.';
      sendError(res, 400, 'queue_join_failed', message);
    }
  });

  appInstance.post('/api/queues/:id/leave', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const queueId = parsePositiveInt(req.params.id);
      if (!queueId) {
        sendError(res, 400, 'bad_request', 'Invalid queue ID.');
        return;
      }
      const state = await leaveViewerQueue(queueId, req.user!.uid);
      res.json(state);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to leave viewer queue.';
      sendError(res, 400, 'queue_leave_failed', message);
    }
  });

  appInstance.post('/api/queues/:id/pull-next', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const queueId = parsePositiveInt(req.params.id);
      if (!queueId) {
        sendError(res, 400, 'bad_request', 'Invalid queue ID.');
        return;
      }
      const body = (req.body ?? {}) as Record<string, unknown>;
      const count = body.count !== undefined ? parsePositiveInt(body.count) ?? undefined : undefined;
      const result = await pullNextQueuePlayers(queueId, req.user!.uid, count);
      res.json(result);
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode ?? 400;
      const message = err instanceof Error ? err.message : 'Unable to pull next players.';
      sendError(res, status, 'queue_pull_failed', message);
    }
  });

  appInstance.post('/api/queue/:queueId/rotate', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const queueId = parsePositiveInt(req.params.queueId);
      if (!queueId) {
        sendError(res, 400, 'bad_request', 'Invalid queue ID.');
        return;
      }
      const body = (req.body ?? {}) as Record<string, unknown>;
      const autoPickCount =
        typeof body.autoPickCount === 'number'
          ? body.autoPickCount
          : Number(body.autoPickCount ?? 0);
      const result = await rotateQueueMatch(queueId, req.user!.uid, autoPickCount);
      res.json(result);
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode ?? 400;
      const message = err instanceof Error ? err.message : 'Unable to rotate queue match.';
      sendError(res, status, 'queue_rotate_failed', message);
    }
  });

  appInstance.post('/api/queues/:id/mark-done', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const queueId = parsePositiveInt(req.params.id);
      if (!queueId) {
        sendError(res, 400, 'bad_request', 'Invalid queue ID.');
        return;
      }
      const state = await markQueueMatchDone(queueId, req.user!.uid);
      res.json(state);
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode ?? 400;
      const message = err instanceof Error ? err.message : 'Unable to complete queue round.';
      sendError(res, status, 'queue_done_failed', message);
    }
  });

  appInstance.post('/api/queues/:id/entries/:entryId', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const queueId = parsePositiveInt(req.params.id);
      const entryId = parsePositiveInt(req.params.entryId);
      const action = (req.body as Record<string, unknown>)?.action;
      if (
        !queueId ||
        !entryId ||
        !['playing', 'kick', 'skip', 'skip_and_replace', 'priority'].includes(String(action))
      ) {
        sendError(res, 400, 'bad_request', 'Provide a valid queue entry and action.');
        return;
      }
      const state = await updateQueueEntryByOwner(
        queueId,
        req.user!.uid,
        entryId,
        action as 'playing' | 'kick' | 'skip' | 'skip_and_replace' | 'priority'
      );
      res.json(state);
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode ?? 400;
      const message = err instanceof Error ? err.message : 'Unable to update queue entry.';
      sendError(res, status, 'queue_entry_failed', message);
    }
  });

  // ============================================================================
  // Phase 1.6: Match-to-VOD Links & ClipSync JSON Export
  // ============================================================================
  appInstance.get('/api/vod/sessions/:copsUserId', async (req: Request, res: Response) => {
    try {
      const copsUserId = parsePositiveInt(req.params.copsUserId);
      if (!copsUserId) {
        sendError(res, 400, 'bad_request', 'Invalid player ID.');
        return;
      }
      const sessions = await getVodSessionsForPlayer(copsUserId);
      res.json({ sessions });
    } catch (err) {
      console.error('GET /api/vod/sessions failed:', err);
      sendError(res, 500, 'server_error', 'Unable to load VOD sessions.');
    }
  });

  appInstance.post('/api/vod/sessions', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const session = await createOrUpdateVodSession(req.user!.uid, {
        sessionId: body.sessionId ? parsePositiveInt(body.sessionId) ?? undefined : undefined,
        platform: typeof body.platform === 'string' ? body.platform : 'youtube',
        streamTitle: typeof body.streamTitle === 'string' ? body.streamTitle : '',
        vodUrl: typeof body.vodUrl === 'string' ? body.vodUrl : '',
        startedAt: Number(body.startedAt),
        endedAt: body.endedAt !== undefined && body.endedAt !== null ? Number(body.endedAt) : null,
      });
      invalidateCachePrefix('insights:');
      res.status(201).json({ session });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to save VOD session.';
      sendError(res, 400, 'vod_session_failed', message);
    }
  });

  appInstance.get('/api/vod/sessions/:sessionId/clipsync', async (req: Request, res: Response) => {
    try {
      const sessionId = parsePositiveInt(req.params.sessionId);
      if (!sessionId) {
        sendError(res, 400, 'bad_request', 'Invalid session ID.');
        return;
      }
      const payload = await exportClipSyncJsonForSession(sessionId);
      res.json(payload);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to export ClipSync JSON.';
      sendError(res, 404, 'clipsync_export_failed', message);
    }
  });

  // ============================================================================
  // Phase 2: Shared Alerts, Follows, Channels, Notifications, OBS Alerts & Live Banner
  // ============================================================================
  appInstance.get('/api/live/summary', async (_req: Request, res: Response) => {
    try {
      const summary = await getCachedLiveSummary();
      res.json(summary);
    } catch (err) {
      console.error('GET /api/live/summary failed:', err);
      sendError(res, 500, 'server_error', 'Unable to load live summary.');
    }
  });

  appInstance.get('/api/follows/mine', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const follows = await listMyFollows(req.user!.uid);
      res.json({ follows });
    } catch (err) {
      console.error('GET /api/follows/mine failed:', err);
      sendError(res, 500, 'server_error', 'Unable to load followed players.');
    }
  });

  appInstance.post('/api/follows/:copsUserId', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const targetId = parsePositiveInt(req.params.copsUserId);
      if (!targetId) {
        sendError(res, 400, 'bad_request', 'Invalid player ID.');
        return;
      }
      const body = (req.body ?? {}) as Record<string, unknown>;
      const follow = await followPlayer(req.user!.uid, targetId, {
        notifyRankUp: body.notifyRankUp !== undefined ? Boolean(body.notifyRankUp) : undefined,
        notifyPeak: body.notifyPeak !== undefined ? Boolean(body.notifyPeak) : undefined,
        notifyStreak: body.notifyStreak !== undefined ? Boolean(body.notifyStreak) : undefined,
        notifyLive: body.notifyLive !== undefined ? Boolean(body.notifyLive) : undefined,
      });
      res.status(201).json({ follow });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to follow player.';
      sendError(res, 400, 'follow_failed', message);
    }
  });

  appInstance.delete('/api/follows/:copsUserId', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const targetId = parsePositiveInt(req.params.copsUserId);
      if (!targetId) {
        sendError(res, 400, 'bad_request', 'Invalid player ID.');
        return;
      }
      const result = await unfollowPlayer(req.user!.uid, targetId);
      res.json(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to unfollow player.';
      sendError(res, 400, 'unfollow_failed', message);
    }
  });

  appInstance.get('/api/me/alert-channels', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const channels = await getUserAlertChannels(req.user!.uid);
      res.json({ channels });
    } catch (err) {
      console.error('GET /api/me/alert-channels failed:', err);
      sendError(res, 500, 'server_error', 'Unable to load alert channels.');
    }
  });

  appInstance.patch('/api/me/alert-channels', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const channels = await updateUserAlertChannels(req.user!.uid, {
        discordWebhookUrl:
          body.discordWebhookUrl !== undefined ? String(body.discordWebhookUrl ?? '') : undefined,
        telegramChatId:
          body.telegramChatId !== undefined ? String(body.telegramChatId ?? '') : undefined,
        generateTelegramCode: Boolean(body.generateTelegramCode),
        whatsappPhone:
          body.whatsappPhone !== undefined ? String(body.whatsappPhone ?? '') : undefined,
        inAppEnabled: body.inAppEnabled !== undefined ? Boolean(body.inAppEnabled) : undefined,
      });
      res.json({ channels });
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode ?? 400;
      const message = err instanceof Error ? err.message : 'Unable to update alert channels.';
      sendError(res, status, 'alert_channels_failed', message);
    }
  });

  appInstance.post('/api/me/alert-channels/test', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const result = await sendTestAlertChannelPing(req.user!.uid);
      res.json({ result });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to send test ping.';
      sendError(res, 400, 'alert_test_failed', message);
    }
  });

  appInstance.get('/api/notifications', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const data = await getUserNotifications(req.user!.uid, 25);
      res.json(data);
    } catch (err) {
      console.error('GET /api/notifications failed:', err);
      sendError(res, 500, 'server_error', 'Unable to load notifications.');
    }
  });

  appInstance.post('/api/notifications/read', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const ids = Array.isArray(body.ids)
        ? body.ids.map((v) => Number(v)).filter((n) => Number.isInteger(n) && n > 0)
        : undefined;
      const result = await markNotificationsRead(req.user!.uid, ids);
      res.json(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to mark notifications read.';
      sendError(res, 400, 'notifications_read_failed', message);
    }
  });

  appInstance.get('/api/overlay/alerts/:streamerId', async (req: Request, res: Response) => {
    try {
      const streamerId = parsePositiveInt(req.params.streamerId);
      const token = typeof req.query.token === 'string' ? req.query.token.trim() : '';
      const afterIdRaw = Number(req.query.afterId ?? 0);
      const afterId = Number.isFinite(afterIdRaw) && afterIdRaw > 0 ? Math.floor(afterIdRaw) : 0;
      if (!streamerId) {
        sendError(res, 400, 'bad_request', 'Invalid streamer ID.');
        return;
      }
      const payload = await getStreamerOverlayAlerts(streamerId, token, afterId);
      res.json(payload);
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode ?? 403;
      const message = err instanceof Error ? err.message : 'Unable to load overlay alerts.';
      sendError(res, status, 'overlay_alerts_error', message);
    }
  });

  appInstance.patch('/api/studio/alerts/settings', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const partial: Record<string, boolean> = {};
      for (const key of [
        'rank_up',
        'new_peak_mmr',
        'win_streak',
        'big_match',
        'post_match_recap',
        'shop_redemption',
        'queue_join',
        'new_registration',
      ]) {
        if (body[key] !== undefined) partial[key] = Boolean(body[key]);
      }
      const alertSettings = await updateStreamerAlertSettings(req.user!.uid, partial);
      res.json({ alertSettings });
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode ?? 400;
      const message = err instanceof Error ? err.message : 'Unable to update alert settings.';
      sendError(res, status, 'studio_alert_settings_failed', message);
    }
  });

  appInstance.post('/api/studio/alerts/test', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const eventType = (
        typeof body.eventType === 'string' ? body.eventType : 'big_match'
      ) as AlertEventType;
      const alert = await emitTestStudioAlert(req.user!.uid, eventType);
      res.status(201).json({ alert });
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode ?? 400;
      const message = err instanceof Error ? err.message : 'Unable to emit test alert.';
      sendError(res, status, 'studio_alert_test_failed', message);
    }
  });

  // ============================================================================
  // Phase 2: Points Shop & Priority Queue Pass (Atomic Transactional)
  // ============================================================================
  appInstance.get('/api/shop/items', async (req: Request, res: Response) => {
    try {
      const streamerId = req.query.streamerId ? parsePositiveInt(req.query.streamerId) ?? undefined : undefined;
      const items = await listPublicShopItems(streamerId);
      res.json({ items });
    } catch (err) {
      console.error('GET /api/shop/items failed:', err);
      sendError(res, 500, 'server_error', 'Unable to load Points Shop items.');
    }
  });

  appInstance.get('/api/studio/shop', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const data = await listStreamerShopItems(req.user!.uid);
      res.json(data);
    } catch (err) {
      console.error('GET /api/studio/shop failed:', err);
      sendError(res, 500, 'server_error', 'Unable to load streamer shop.');
    }
  });

  appInstance.post('/api/studio/shop/items', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const item = await createShopItem(req.user!.uid, {
        title: typeof body.title === 'string' ? body.title : '',
        description: typeof body.description === 'string' ? body.description : '',
        itemType: typeof body.itemType === 'string' ? body.itemType : 'custom',
        costPoints: Number(body.costPoints ?? 250),
        cooldownMinutes: body.cooldownMinutes !== undefined ? Number(body.cooldownMinutes) : 0,
        maxPerStream: body.maxPerStream != null && body.maxPerStream !== '' ? Number(body.maxPerStream) : null,
      });
      res.status(201).json({ item });
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode ?? 400;
      const message = err instanceof Error ? err.message : 'Unable to create shop item.';
      sendError(res, status, 'shop_item_create_failed', message);
    }
  });

  appInstance.patch('/api/studio/shop/items/:id', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const id = parsePositiveInt(req.params.id);
      if (!id) {
        sendError(res, 400, 'bad_request', 'Invalid item ID.');
        return;
      }
      const body = (req.body ?? {}) as Record<string, unknown>;
      const item = await updateShopItem(req.user!.uid, id, {
        title: typeof body.title === 'string' ? body.title : undefined,
        description: typeof body.description === 'string' ? body.description : undefined,
        costPoints: body.costPoints !== undefined ? Number(body.costPoints) : undefined,
        cooldownMinutes: body.cooldownMinutes !== undefined ? Number(body.cooldownMinutes) : undefined,
        maxPerStream:
          body.maxPerStream !== undefined
            ? body.maxPerStream === null || body.maxPerStream === ''
              ? null
              : Number(body.maxPerStream)
            : undefined,
        isActive: body.isActive !== undefined ? Boolean(body.isActive) : undefined,
      });
      res.json({ item });
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode ?? 400;
      const message = err instanceof Error ? err.message : 'Unable to update shop item.';
      sendError(res, status, 'shop_item_update_failed', message);
    }
  });

  appInstance.delete('/api/studio/shop/items/:id', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const id = parsePositiveInt(req.params.id);
      if (!id) {
        sendError(res, 400, 'bad_request', 'Invalid item ID.');
        return;
      }
      const result = await deleteShopItem(req.user!.uid, id);
      res.json(result);
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode ?? 400;
      const message = err instanceof Error ? err.message : 'Unable to delete shop item.';
      sendError(res, status, 'shop_item_delete_failed', message);
    }
  });

  appInstance.post('/api/shop/redeem/:itemId', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const itemId = parsePositiveInt(req.params.itemId);
      if (!itemId) {
        sendError(res, 400, 'bad_request', 'Invalid shop item ID.');
        return;
      }
      const body = (req.body ?? {}) as Record<string, unknown>;
      const note = typeof body.note === 'string' ? body.note : '';
      const result = await redeemShopItem(req.user!.uid, itemId, note);
      invalidateAuthUserCache(req.user!.uid);
      if (result?.redemption?.streamerId) {
        void recordHypeBoost({
          streamerId: result.redemption.streamerId,
          userKey: req.user!.uid,
          displayName: result.redemption.buyerIgn || 'Viewer',
          points: 25,
          source: 'shop_redemption',
        }).catch(() => {});
      }
      res.status(201).json(result);
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode ?? 400;
      const message = err instanceof Error ? err.message : 'Unable to redeem reward.';
      sendError(res, status, 'shop_redeem_failed', message);
    }
  });

  appInstance.post('/api/shop/redemptions/:id/resolve', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const id = parsePositiveInt(req.params.id);
      const action = (req.body as Record<string, unknown>)?.action;
      if (!id || (action !== 'fulfilled' && action !== 'refunded')) {
        sendError(res, 400, 'bad_request', 'Specify a valid redemption ID and action (fulfilled | refunded).');
        return;
      }
      const redemption = await resolveShopRedemption(req.user!.uid, id, action);
      invalidateAuthUserCache(redemption.buyerUid);
      res.json({ redemption });
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode ?? 400;
      const message = err instanceof Error ? err.message : 'Unable to resolve redemption.';
      sendError(res, status, 'shop_resolve_failed', message);
    }
  });

  appInstance.get('/api/shop/redemptions/mine', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const redemptions = await listMyRedemptions(req.user!.uid);
      res.json({ redemptions });
    } catch (err) {
      console.error('GET /api/shop/redemptions/mine failed:', err);
      sendError(res, 500, 'server_error', 'Unable to load your redemptions.');
    }
  });

  // ============================================================================
  // Phase 2: Beat the Streamer Weekly Challenges (Zero Extra API Calls)
  // ============================================================================
  appInstance.get('/api/challenges', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const challenges = await listChallenges(req.user?.uid ?? null);
      res.json({ challenges });
    } catch (err) {
      console.error('GET /api/challenges failed:', err);
      sendError(res, 500, 'server_error', 'Unable to load challenges.');
    }
  });

  appInstance.get('/api/challenges/:id', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const id = parsePositiveInt(req.params.id);
      if (!id) {
        sendError(res, 400, 'bad_request', 'Invalid challenge ID.');
        return;
      }
      const challenge = await getChallengeDetail(id, req.user?.uid ?? null);
      if (!challenge) {
        sendError(res, 404, 'not_found', 'Challenge not found.');
        return;
      }
      res.json({ challenge });
    } catch (err) {
      console.error('GET /api/challenges/:id failed:', err);
      sendError(res, 500, 'server_error', 'Unable to load challenge.');
    }
  });

  appInstance.post('/api/challenges', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const challenge = await createChallenge(req.user!.uid, {
        title: typeof body.title === 'string' ? body.title : '',
        description: typeof body.description === 'string' ? body.description : '',
        metric: typeof body.metric === 'string' ? body.metric : 'avg_rating',
        minMatches: body.minMatches !== undefined ? Number(body.minMatches) : 5,
        rewardPoints: body.rewardPoints !== undefined ? Number(body.rewardPoints) : 500,
        durationDays: body.durationDays !== undefined ? Number(body.durationDays) : 7,
      });
      res.status(201).json({ challenge });
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode ?? 400;
      const message = err instanceof Error ? err.message : 'Unable to create challenge.';
      sendError(res, status, 'challenge_create_failed', message);
    }
  });

  appInstance.post('/api/challenges/:id/join', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const id = parsePositiveInt(req.params.id);
      if (!id) {
        sendError(res, 400, 'bad_request', 'Invalid challenge ID.');
        return;
      }
      const challenge = await joinChallenge(req.user!.uid, id);
      res.json({ challenge });
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode ?? 400;
      const message = err instanceof Error ? err.message : 'Unable to join challenge.';
      sendError(res, status, 'challenge_join_failed', message);
    }
  });

  appInstance.post('/api/challenges/:id/settle', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const id = parsePositiveInt(req.params.id);
      if (!id) {
        sendError(res, 400, 'bad_request', 'Invalid challenge ID.');
        return;
      }
      const challenge = await settleChallenge(req.user!.uid, id);
      invalidateAuthUserCache(); // Refresh points cache for winning participants
      res.json({ challenge });
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode ?? 400;
      const message = err instanceof Error ? err.message : 'Unable to settle challenge.';
      sendError(res, status, 'challenge_settle_failed', message);
    }
  });

  // ============================================================================
  // Phase 2: Weekly & Monthly Quests (Point Economy Loop)
  // ============================================================================
  appInstance.get('/api/quests/:copsUserId', async (req: Request, res: Response) => {
    try {
      const copsUserId = parsePositiveInt(req.params.copsUserId);
      if (!copsUserId) {
        sendError(res, 400, 'bad_request', 'Invalid player ID.');
        return;
      }
      const data = await getPlayerPeriodicQuests(copsUserId);
      res.json(data);
    } catch (err) {
      console.error('GET /api/quests/:copsUserId failed:', err);
      sendError(res, 500, 'server_error', 'Unable to load periodic quests.');
    }
  });

  appInstance.post('/api/quests/:id/claim', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const id = parsePositiveInt(req.params.id);
      if (!id) {
        sendError(res, 400, 'bad_request', 'Invalid quest progress ID.');
        return;
      }
      const result = await claimPeriodicQuest(req.user!.uid, id);
      invalidateAuthUserCache(req.user!.uid);
      res.json(result);
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode ?? 400;
      const message = err instanceof Error ? err.message : 'Unable to claim quest reward.';
      sendError(res, status, 'quest_claim_failed', message);
    }
  });

  // ============================================================================
  // Phase 3A: Global Queue Heatmap & Map/Weapon Meta Trends (PostgreSQL + 6h Cache)
  // ============================================================================
  appInstance.get('/api/meta/overview', async (req: Request, res: Response) => {
    try {
      const force = req.query.refresh === '1';
      const data = await getMetaOverview(force);
      res.json(data);
    } catch (err) {
      console.error('GET /api/meta/overview failed:', err);
      sendError(res, 500, 'server_error', 'Unable to load meta analytics overview.');
    }
  });

  // ============================================================================
  // Phase 3A: Clip Submissions & Replay Vault
  // ============================================================================
  appInstance.get('/api/vault', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const typeRaw = typeof req.query.type === 'string' ? req.query.type : 'all';
      const type = typeRaw === 'replay' || typeRaw === 'clip' ? typeRaw : 'all';
      const sortRaw = typeof req.query.sort === 'string' ? req.query.sort : 'new';
      const sort = sortRaw === 'top' ? 'top' : 'new';
      const mapId = req.query.mapId ? parsePositiveInt(req.query.mapId) : null;
      const tag = typeof req.query.tag === 'string' ? req.query.tag : undefined;
      const matchId = typeof req.query.matchId === 'string' ? req.query.matchId : undefined;
      const limit = req.query.limit ? parsePositiveInt(req.query.limit) ?? 50 : 50;

      const entries = await listVaultEntries({
        type,
        mapId,
        sort,
        tag,
        matchId,
        viewerUid: req.user?.uid ?? null,
        limit,
      });
      res.json({ entries });
    } catch (err) {
      console.error('GET /api/vault failed:', err);
      sendError(res, 500, 'server_error', 'Unable to load Replay Vault entries.');
    }
  });

  appInstance.post('/api/vault', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const body = req.body as Record<string, unknown>;
      const entry = await createVaultEntry(req.user!.uid, {
        entryType: body.entryType === 'clip' ? 'clip' : 'replay',
        matchId: typeof body.matchId === 'string' ? body.matchId : null,
        replayId: typeof body.replayId === 'string' ? body.replayId : null,
        clipUrl: typeof body.clipUrl === 'string' ? body.clipUrl : null,
        mapId: body.mapId ? parsePositiveInt(body.mapId) : null,
        title: typeof body.title === 'string' ? body.title : '',
        note: typeof body.note === 'string' ? body.note : '',
        tags: typeof body.tags === 'string' ? body.tags : '',
      });
      res.status(201).json({ entry });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to submit vault entry.';
      sendError(res, 400, 'vault_submit_failed', message);
    }
  });

  appInstance.post('/api/vault/:id/upvote', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const id = parsePositiveInt(req.params.id);
      if (!id) {
        sendError(res, 400, 'bad_request', 'Invalid vault entry ID.');
        return;
      }
      const result = await toggleVaultUpvote(id, req.user!.uid);
      res.json(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to toggle upvote.';
      sendError(res, 400, 'vault_upvote_failed', message);
    }
  });

  appInstance.post('/api/vault/:id/report', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const id = parsePositiveInt(req.params.id);
      if (!id) {
        sendError(res, 400, 'bad_request', 'Invalid vault entry ID.');
        return;
      }
      const result = await reportVaultEntry(id);
      res.json(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to report vault entry.';
      sendError(res, 400, 'vault_report_failed', message);
    }
  });

  appInstance.get('/api/admin/vault', requireAdmin, async (_req: AuthRequest, res: Response) => {
    try {
      const entries = await listAdminVaultEntries();
      res.json({ entries });
    } catch (err) {
      console.error('GET /api/admin/vault failed:', err);
      sendError(res, 500, 'server_error', 'Unable to load vault moderation queue.');
    }
  });

  appInstance.patch('/api/admin/vault/:id', requireAdmin, async (req: AuthRequest, res: Response) => {
    try {
      const id = parsePositiveInt(req.params.id);
      if (!id) {
        sendError(res, 400, 'bad_request', 'Invalid vault entry ID.');
        return;
      }
      const body = req.body as Record<string, unknown>;
      const entry = await moderateVaultEntry(id, {
        isHidden: typeof body.isHidden === 'boolean' ? body.isHidden : undefined,
        resetReports: body.resetReports === true,
      });
      await logAdminAction({
        adminUid: req.user!.uid,
        action: body.resetReports ? 'vault_reset_reports' : body.isHidden ? 'vault_hide' : 'vault_restore',
        targetType: 'vault',
        targetId: id,
        note: entry.title,
      });
      res.json({ entry });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to moderate vault entry.';
      sendError(res, 400, 'vault_moderate_failed', message);
    }
  });

  // ============================================================================
  // Phase 3A: Clans, Pre-Scrim Scouting & Clan vs. Clan Leaderboard
  // ============================================================================
  appInstance.get('/api/clans/leaderboard', async (req: Request, res: Response) => {
    try {
      const period = req.query.period === 'season' ? 'season' : 'weekly';
      const cacheKey = `phase3a:clans:lb:${period}`;
      const cached = getCached(cacheKey);
      if (cached) {
        res.json(cached);
        return;
      }
      const clansList = await getClanLeaderboard(period);
      const payload = { period, clans: clansList };
      setCached(cacheKey, payload, 60_000);
      res.json(payload);
    } catch (err) {
      console.error('GET /api/clans/leaderboard failed:', err);
      sendError(res, 500, 'server_error', 'Unable to load clan standings.');
    }
  });

  appInstance.get('/api/clans/:clanId', async (req: Request, res: Response) => {
    try {
      const clanId = String(req.params.clanId ?? '').trim();
      if (!clanId) {
        sendError(res, 400, 'bad_request', 'Clan ID or tag is required.');
        return;
      }
      const report = await getClanScoutingReport(clanId);
      if (!report) {
        sendError(res, 404, 'not_found', 'Clan not found in the indexed roster.');
        return;
      }
      res.json(report);
    } catch (err) {
      console.error('GET /api/clans/:clanId failed:', err);
      sendError(res, 500, 'server_error', 'Unable to load clan scouting report.');
    }
  });

  appInstance.post('/api/admin/clans/backfill', requireAdmin, async (req: AuthRequest, res: Response) => {
    try {
      const result = await backfillClansFromRegisteredPlayers();
      invalidateCachePrefix('phase3a:clans:');
      await logAdminAction({
        adminUid: req.user!.uid,
        action: 'clans_backfill',
        targetType: 'clan',
        targetId: 'all',
        note: `clans=${result.clansIndexed}, members=${result.membersIndexed}`,
      });
      res.json(result);
    } catch (err) {
      console.error('POST /api/admin/clans/backfill failed:', err);
      sendError(res, 500, 'server_error', 'Clan index backfill failed.');
    }
  });

  // ============================================================================
  // Phase 3A: No-Autohost Tournaments & Pick'ems
  // ============================================================================
  appInstance.get('/api/tournaments', async (req: Request, res: Response) => {
    try {
      const status = typeof req.query.status === 'string' ? req.query.status : undefined;
      const list = await listTournaments(status);
      res.json({ tournaments: list });
    } catch (err) {
      console.error('GET /api/tournaments failed:', err);
      sendError(res, 500, 'server_error', 'Unable to load tournaments.');
    }
  });

  appInstance.post('/api/tournaments', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const body = req.body as Record<string, unknown>;
      const tournament = await createTournament(req.user!.uid, req.user!.role === 'admin', {
        title: typeof body.title === 'string' ? body.title : '',
        description: typeof body.description === 'string' ? body.description : '',
        maxTeams: typeof body.maxTeams === 'number' ? body.maxTeams : Number(body.maxTeams ?? 8),
        teamSize: typeof body.teamSize === 'number' ? body.teamSize : Number(body.teamSize ?? 5),
        pickemRewardPoints:
          typeof body.pickemRewardPoints === 'number'
            ? body.pickemRewardPoints
            : Number(body.pickemRewardPoints ?? 300),
        startsAt: typeof body.startsAt === 'string' ? body.startsAt : undefined,
      });
      res.status(201).json({ tournament });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to create tournament.';
      sendError(res, 400, 'tournament_create_failed', message);
    }
  });

  appInstance.get('/api/tournaments/:slug', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const slug = String(req.params.slug ?? '').trim();
      const detail = await getTournamentDetail(slug, req.user?.uid ?? null);
      if (!detail) {
        sendError(res, 404, 'not_found', 'Tournament not found.');
        return;
      }
      res.json(detail);
    } catch (err) {
      console.error('GET /api/tournaments/:slug failed:', err);
      sendError(res, 500, 'server_error', 'Unable to load tournament details.');
    }
  });

  appInstance.post(
    '/api/tournaments/:slug/teams',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const slug = String(req.params.slug ?? '').trim();
        const body = req.body as Record<string, unknown>;
        const rosterRaw = Array.isArray(body.rosterCopsIds) ? body.rosterCopsIds : [];
        const rosterCopsIds = rosterRaw
          .map((x) => Number(x))
          .filter((n) => Number.isInteger(n) && n > 0);

        const team = await registerTournamentTeam(slug, req.user!.uid, {
          name: typeof body.name === 'string' ? body.name : '',
          tag: typeof body.tag === 'string' ? body.tag : '',
          rosterCopsIds,
        });
        res.status(201).json({ team });
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unable to register team.';
        sendError(res, 400, 'tournament_register_failed', message);
      }
    }
  );

  appInstance.post(
    '/api/tournaments/:slug/advance-stage',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const slug = String(req.params.slug ?? '').trim();
        const body = req.body as Record<string, unknown>;
        const nextStatus =
          body.nextStatus === 'in_progress' ? 'in_progress' : 'pickems_open';
        const result = await advanceTournamentStage(
          slug,
          req.user!.uid,
          req.user!.role === 'admin',
          nextStatus
        );
        res.json(result);
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unable to advance tournament stage.';
        sendError(res, 400, 'tournament_stage_failed', message);
      }
    }
  );

  appInstance.post(
    '/api/tournaments/:slug/pickem',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const slug = String(req.params.slug ?? '').trim();
        const body = req.body as Record<string, unknown>;
        const pickedWinnerTeamId = parsePositiveInt(body.pickedWinnerTeamId);
        if (!pickedWinnerTeamId) {
          sendError(res, 400, 'bad_request', 'Select a valid team for your Pick\'em.');
          return;
        }
        const pickem = await submitTournamentPickem(slug, req.user!.uid, pickedWinnerTeamId);
        res.json({ pickem });
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unable to save Pick\'em.';
        sendError(res, 400, 'tournament_pickem_failed', message);
      }
    }
  );

  appInstance.post(
    '/api/tournaments/:slug/matches/:tmId/verify',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const slug = String(req.params.slug ?? '').trim();
        const tmId = parsePositiveInt(req.params.tmId);
        if (!tmId) {
          sendError(res, 400, 'bad_request', 'Invalid bracket match ID.');
          return;
        }
        const body = req.body as Record<string, unknown>;
        const outcome = await verifyTournamentMatch({
          slug,
          tournamentMatchId: tmId,
          actorUid: req.user!.uid,
          isAdmin: req.user!.role === 'admin',
          copsMatchId: typeof body.copsMatchId === 'string' ? body.copsMatchId : null,
          organizerOverrideWinnerTeamId: body.organizerOverrideWinnerTeamId
            ? parsePositiveInt(body.organizerOverrideWinnerTeamId)
            : null,
          scoreAOverride:
            typeof body.scoreAOverride === 'number' ? body.scoreAOverride : null,
          scoreBOverride:
            typeof body.scoreBOverride === 'number' ? body.scoreBOverride : null,
        });

        if (outcome.awardedUids && outcome.awardedUids.length > 0) {
          invalidateAuthUserCache();
        }
        res.json(outcome);
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unable to verify bracket match.';
        sendError(res, 400, 'tournament_verify_failed', message);
      }
    }
  );

  // ============================================================================
  // Phase 3A: Season Finale Recaps
  // ============================================================================
  appInstance.get('/api/seasons', async (_req: Request, res: Response) => {
    try {
      const seasons = await listSeasonRecaps();
      res.json({ seasons });
    } catch (err) {
      console.error('GET /api/seasons failed:', err);
      sendError(res, 500, 'server_error', 'Unable to load season recaps.');
    }
  });

  appInstance.get('/api/seasons/:seasonNumber', async (req: Request, res: Response) => {
    try {
      const seasonNumber = parsePositiveInt(req.params.seasonNumber);
      if (!seasonNumber) {
        sendError(res, 400, 'bad_request', 'Invalid season number.');
        return;
      }
      const recap = await getSeasonRecap(seasonNumber);
      if (!recap) {
        sendError(res, 404, 'not_found', `Season ${seasonNumber} recap has not been generated yet.`);
        return;
      }
      res.json({ recap });
    } catch (err) {
      console.error('GET /api/seasons/:seasonNumber failed:', err);
      sendError(res, 500, 'server_error', 'Unable to load season recap.');
    }
  });

  appInstance.post(
    '/api/admin/seasons/:seasonNumber/generate-recap',
    requireAdmin,
    async (req: AuthRequest, res: Response) => {
      try {
        const seasonNumber = parsePositiveInt(req.params.seasonNumber);
        if (!seasonNumber) {
          sendError(res, 400, 'bad_request', 'Invalid season number.');
          return;
        }
        const body = req.body as Record<string, unknown>;
        const title = typeof body?.title === 'string' ? body.title : undefined;
        const recap = await generateSeasonRecap(seasonNumber, req.user!.uid, title);
        await logAdminAction({
          adminUid: req.user!.uid,
          action: 'season_generate_recap',
          targetType: 'season',
          targetId: seasonNumber,
          note: recap.title,
        });
        res.json({ recap });
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unable to generate season recap.';
        sendError(res, 400, 'season_recap_failed', message);
      }
    }
  );

  // ============================================================================
  // Phase 3B: Web Push Subscription API (Optional VAPID)
  // ============================================================================
  appInstance.get('/api/push/vapid-public-key', (_req: Request, res: Response) => {
    const cfg = getVapidConfig();
    res.json({
      configured: cfg.configured,
      publicKey: cfg.publicKey,
    });
  });

  appInstance.post('/api/push/subscribe', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const cfg = getVapidConfig();
      if (!cfg.configured) {
        sendError(
          res,
          503,
          'push_not_configured',
          'Web Push is currently disabled on this server (VAPID keys are not configured).'
        );
        return;
      }
      const body = (req.body ?? {}) as Record<string, unknown>;
      const keys = (body.keys ?? {}) as Record<string, unknown>;
      const saved = await savePushSubscription(req.user!.uid, {
        endpoint: typeof body.endpoint === 'string' ? body.endpoint : '',
        p256dh: typeof keys.p256dh === 'string' ? keys.p256dh : String(body.p256dh ?? ''),
        auth: typeof keys.auth === 'string' ? keys.auth : String(body.auth ?? ''),
        userAgent: typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : '',
      });
      res.status(201).json({ subscribed: true, id: saved.id });
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode ?? 400;
      const message = err instanceof Error ? err.message : 'Unable to save Web Push subscription.';
      sendError(res, status, 'push_subscribe_failed', message);
    }
  });

  appInstance.delete('/api/push/unsubscribe', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const endpoint = typeof body.endpoint === 'string' ? body.endpoint : undefined;
      const result = await deletePushSubscription(req.user!.uid, endpoint);
      res.json(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to remove Web Push subscription.';
      sendError(res, 400, 'push_unsubscribe_failed', message);
    }
  });

  // ============================================================================
  // Phase 3B: Player History Data Export (CSV / JSON, PostgreSQL-only)
  // ============================================================================
  appInstance.get(
    '/api/export/player/:copsUserId',
    optionalAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const copsUserId = parsePositiveInt(req.params.copsUserId);
        if (!copsUserId) {
          sendError(res, 400, 'bad_request', 'Invalid player ID.');
          return;
        }
        const format = String(req.query.format ?? 'csv').toLowerCase() === 'json' ? 'json' : 'csv';
        const exported = await buildPlayerHistoryExport(
          copsUserId,
          req.user?.uid ?? null,
          req.user?.role === 'admin'
        );

        res.setHeader('X-Content-Type-Options', 'nosniff');
        if (format === 'json') {
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.setHeader(
            'Content-Disposition',
            `attachment; filename="${exported.filenameBase}.json"`
          );
          res.send(JSON.stringify(exported.json, null, 2));
        } else {
          res.setHeader('Content-Type', 'text/csv; charset=utf-8');
          res.setHeader(
            'Content-Disposition',
            `attachment; filename="${exported.filenameBase}.csv"`
          );
          res.send(exported.csv);
        }
      } catch (err) {
        const status = (err as { statusCode?: number }).statusCode ?? 500;
        const message = err instanceof Error ? err.message : 'Unable to export player history.';
        sendError(res, status, 'export_failed', message);
      }
    }
  );

  // ============================================================================
  // Phase 3B: Public Read-Only Cached API v1 (60 req/min per IP, CORS *, zero C-Ops API calls)
  // ============================================================================
  const publicApiLimiter = new IpRateLimiter(60, 60_000);

  appInstance.use('/api/v1/public', (req: Request, res: Response, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }

    const forwarded = req.headers['x-forwarded-for'];
    const clientIp =
      typeof forwarded === 'string'
        ? forwarded.split(',')[0].trim()
        : req.ip || req.socket.remoteAddress || 'unknown';
    const rl = publicApiLimiter.check(clientIp);
    res.setHeader('X-RateLimit-Limit', String(rl.limit));
    res.setHeader('X-RateLimit-Remaining', String(rl.remaining));
    res.setHeader('X-RateLimit-Reset', String(Math.ceil(rl.resetAtMs / 1000)));
    if (!rl.allowed) {
      res.setHeader('Retry-After', String(rl.retryAfterSec));
      sendError(
        res,
        429,
        'rate_limited',
        `Public API rate limit exceeded (${rl.limit} req/min). Retry in ${rl.retryAfterSec}s.`
      );
      return;
    }
    res.setHeader('Cache-Control', 'public, max-age=120');
    next();
  });

  appInstance.get('/api/v1/public/player/:copsUserId', async (req: Request, res: Response) => {
    try {
      const copsUserId = parsePositiveInt(req.params.copsUserId);
      if (!copsUserId) {
        sendError(res, 400, 'bad_request', 'Invalid player ID.');
        return;
      }
      const data = await getPublicPlayerApiPayload(copsUserId);
      if (!data) {
        sendError(res, 404, 'not_found', 'Public player profile not found in archive.');
        return;
      }
      res.json(data);
    } catch (err) {
      console.error('GET /api/v1/public/player/:id failed:', err);
      sendError(res, 500, 'server_error', 'Unable to load public player profile.');
    }
  });

  appInstance.get('/api/v1/public/clan/:clanId', async (req: Request, res: Response) => {
    try {
      const clanId = String(req.params.clanId ?? '').trim();
      if (!clanId) {
        sendError(res, 400, 'bad_request', 'Clan ID or tag is required.');
        return;
      }
      const data = await getPublicClanApiPayload(clanId);
      if (!data) {
        sendError(res, 404, 'not_found', 'Clan not found in indexed archive.');
        return;
      }
      res.json(data);
    } catch (err) {
      console.error('GET /api/v1/public/clan/:id failed:', err);
      sendError(res, 500, 'server_error', 'Unable to load public clan data.');
    }
  });

  appInstance.get('/api/v1/public/leaderboard', async (req: Request, res: Response) => {
    try {
      const region = typeof req.query.region === 'string' ? req.query.region : undefined;
      const limit = req.query.limit ? Number(req.query.limit) : 25;
      const data = await getPublicLeaderboardApiPayload(region, limit);
      res.json(data);
    } catch (err) {
      console.error('GET /api/v1/public/leaderboard failed:', err);
      sendError(res, 500, 'server_error', 'Unable to load public leaderboard.');
    }
  });

  // ============================================================================
  // Embed-Safe Lookup Endpoints (HTTP 200 even when entity is not yet archived)
  // ============================================================================
  appInstance.get('/api/embed/player/:copsUserId', async (req: Request, res: Response) => {
    try {
      const copsUserId = parsePositiveInt(req.params.copsUserId);
      if (!copsUserId) {
        sendError(res, 400, 'bad_request', 'Invalid player ID.');
        return;
      }
      const player = await getPublicPlayerApiPayload(copsUserId);
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Cache-Control', 'public, max-age=120');
      res.status(200).json({
        found: Boolean(player),
        copsUserId,
        player: player ?? null,
      });
    } catch (err) {
      console.error('GET /api/embed/player/:id failed:', err);
      sendError(res, 500, 'server_error', 'Unable to load embed player profile.');
    }
  });

  appInstance.get('/api/embed/clan/:clanId', async (req: Request, res: Response) => {
    try {
      const rawClanId = String(req.params.clanId ?? '').trim();
      if (!rawClanId) {
        sendError(res, 400, 'bad_request', 'Clan ID or tag is required.');
        return;
      }
      const clan = await getPublicClanApiPayload(rawClanId);
      const clanId = /^\d+$/.test(rawClanId) ? Number(rawClanId) : rawClanId;
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Cache-Control', 'public, max-age=120');
      res.status(200).json({
        found: Boolean(clan),
        clanId,
        clan: clan ?? null,
      });
    } catch (err) {
      console.error('GET /api/embed/clan/:id failed:', err);
      sendError(res, 500, 'server_error', 'Unable to load embed clan data.');
    }
  });

  appInstance.get('/api/streamer/by-slug/:slug', async (req: Request, res: Response) => {
    try {
      const slug = String(req.params.slug ?? '').trim();
      if (!slug) {
        sendError(res, 400, 'bad_request', 'Streamer slug is required.');
        return;
      }
      const streamer = await getStreamerProfileBySlug(slug);
      if (!streamer) {
        sendError(res, 404, 'not_found', 'Streamer not found.');
        return;
      }
      res.json({ streamer });
    } catch (err) {
      console.error('GET /api/streamer/by-slug/:slug failed:', err);
      sendError(res, 500, 'server_error', 'Unable to load streamer profile.');
    }
  });

  // ============================================================================
  // Phase 3B: Unified Admin Moderation Queue (Disputed Matches + Audit Logs)
  // ============================================================================
  appInstance.get('/api/admin/audit-logs', requireAdmin, async (req: AuthRequest, res: Response) => {
    try {
      const limit = req.query.limit ? Number(req.query.limit) : 50;
      const logs = await listAdminAuditLogs(limit);
      res.json({ logs });
    } catch (err) {
      console.error('GET /api/admin/audit-logs failed:', err);
      sendError(res, 500, 'server_error', 'Unable to load admin audit logs.');
    }
  });

  appInstance.get(
    '/api/admin/tournaments/disputed',
    requireAdmin,
    async (_req: AuthRequest, res: Response) => {
      try {
        const matchesList = await listDisputedTournamentMatches();
        res.json({ matches: matchesList });
      } catch (err) {
        console.error('GET /api/admin/tournaments/disputed failed:', err);
        sendError(res, 500, 'server_error', 'Unable to load disputed tournament matches.');
      }
    }
  );

  appInstance.post(
    '/api/admin/tournaments/matches/:tmId/resolve',
    requireAdmin,
    async (req: AuthRequest, res: Response) => {
      try {
        const tmId = parsePositiveInt(req.params.tmId);
        if (!tmId) {
          sendError(res, 400, 'bad_request', 'Invalid tournament match ID.');
          return;
        }
        const body = (req.body ?? {}) as Record<string, unknown>;
        const action = body.action === 'reset' ? 'reset' : 'override';
        const note = typeof body.note === 'string' ? body.note.trim() : '';

        if (action === 'reset') {
          const updated = await resetDisputedTournamentMatch(tmId);
          await logAdminAction({
            adminUid: req.user!.uid,
            action: 'tournament_match_reset',
            targetType: 'tournament_match',
            targetId: tmId,
            note,
          });
          res.json({ reset: true, match: updated });
          return;
        }

        const slug = typeof body.slug === 'string' ? body.slug.trim() : '';
        const winnerTeamId = parsePositiveInt(body.winnerTeamId);
        if (!slug || !winnerTeamId) {
          sendError(res, 400, 'bad_request', 'Provide tournament slug and winnerTeamId to override.');
          return;
        }
        const outcome = await verifyTournamentMatch({
          slug,
          tournamentMatchId: tmId,
          actorUid: req.user!.uid,
          isAdmin: true,
          organizerOverrideWinnerTeamId: winnerTeamId,
          scoreAOverride: typeof body.scoreA === 'number' ? body.scoreA : null,
          scoreBOverride: typeof body.scoreB === 'number' ? body.scoreB : null,
        });
        if (outcome.awardedUids && outcome.awardedUids.length > 0) {
          invalidateAuthUserCache();
        }
        await logAdminAction({
          adminUid: req.user!.uid,
          action: 'tournament_match_override',
          targetType: 'tournament_match',
          targetId: tmId,
          note: `slug=${slug} winnerTeamId=${winnerTeamId} ${note}`.trim(),
        });
        res.json(outcome);
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unable to resolve disputed match.';
        sendError(res, 400, 'admin_tournament_resolve_failed', message);
      }
    }
  );

  // ============================================================================
  // Streamer Live Events & OBS Overlay Suite (6 Formats)
  // ============================================================================

  // 1. Weapon Marathon (Solo + 2-Player Race)
  appInstance.get('/api/marathons/my', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const marathons = await listMyMarathons(req.user!.uid);
      res.json({ marathons });
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode ?? 500;
      sendError(res, status, 'marathons_load_failed', err instanceof Error ? err.message : 'Unable to load Weapon Marathons.');
    }
  });

  appInstance.post('/api/marathons', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const marathon = await createWeaponMarathon(req.user!.uid, {
        title: typeof body.title === 'string' ? body.title : '',
        mode: body.mode === 'race' ? 'race' : 'solo',
        gameType: Number(body.gameType) === 2 ? 2 : 1,
        targets: Array.isArray(body.targets) ? body.targets : [],
        opponentQuery: typeof body.opponentQuery === 'string' ? body.opponentQuery : undefined,
      });
      res.status(201).json({ marathon });
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode ?? 400;
      sendError(res, status, 'marathon_create_failed', err instanceof Error ? err.message : 'Unable to create Weapon Marathon.');
    }
  });

  appInstance.post('/api/marathons/:id/start', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const id = parsePositiveInt(req.params.id);
      if (!id) {
        sendError(res, 400, 'bad_request', 'Invalid marathon ID.');
        return;
      }
      const marathon = await startWeaponMarathon(req.user!.uid, id);
      res.json({ marathon });
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode ?? 400;
      sendError(res, status, 'marathon_start_failed', err instanceof Error ? err.message : 'Unable to start Weapon Marathon.');
    }
  });

  appInstance.post('/api/marathons/:id/refresh', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const id = parsePositiveInt(req.params.id);
      if (!id) {
        sendError(res, 400, 'bad_request', 'Invalid marathon ID.');
        return;
      }
      const marathon = await refreshWeaponMarathonProgress(id, { fetchLive: true });
      if (!marathon) {
        sendError(res, 404, 'not_found', 'Active marathon not found.');
        return;
      }
      res.json({ marathon });
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode ?? 400;
      sendError(res, status, 'marathon_refresh_failed', err instanceof Error ? err.message : 'Unable to refresh Weapon Marathon.');
    }
  });

  appInstance.post('/api/marathons/:id/cancel', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const id = parsePositiveInt(req.params.id);
      if (!id) {
        sendError(res, 400, 'bad_request', 'Invalid marathon ID.');
        return;
      }
      const result = await cancelWeaponMarathon(req.user!.uid, id);
      res.json(result);
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode ?? 400;
      sendError(res, status, 'marathon_cancel_failed', err instanceof Error ? err.message : 'Unable to cancel Weapon Marathon.');
    }
  });

  appInstance.get('/api/overlay/marathon/:slug', async (req: Request, res: Response) => {
    try {
      const slug = String(req.params.slug ?? '').trim();
      if (!slug) {
        sendError(res, 400, 'bad_request', 'Missing marathon slug.');
        return;
      }
      const marathon = await getPublicMarathonOverlay(slug);
      res.setHeader('Cache-Control', 'no-store');
      res.json({ marathon });
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode ?? 404;
      sendError(res, status, 'marathon_overlay_failed', err instanceof Error ? err.message : 'Marathon overlay not found.');
    }
  });

  // 2. Live Duels + Viewer Betting
  appInstance.get('/api/duels', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const duels = await listLiveDuels(req.user?.uid ?? null);
      res.json({ duels });
    } catch (err) {
      console.error('GET /api/duels failed:', err);
      sendError(res, 500, 'server_error', 'Unable to load Live Duels.');
    }
  });

  appInstance.post('/api/duels', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const duel = await createLiveDuel(req.user!.uid, {
        title: typeof body.title === 'string' ? body.title : '',
        metric: (typeof body.metric === 'string' ? body.metric : 'kills') as
          | 'kills'
          | 'headshots'
          | 'mmr_gained'
          | 'avg_rating',
        windowType: body.windowType === 'match_count' ? 'match_count' : 'timed',
        durationMinutes: body.durationMinutes !== undefined ? Number(body.durationMinutes) : 60,
        matchLimit: body.matchLimit !== undefined ? Number(body.matchLimit) : 5,
        opponentQuery: typeof body.opponentQuery === 'string' ? body.opponentQuery : '',
      });
      res.status(201).json({ duel });
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode ?? 400;
      sendError(res, status, 'duel_create_failed', err instanceof Error ? err.message : 'Unable to create Live Duel.');
    }
  });

  appInstance.post('/api/duels/:id/start', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const id = parsePositiveInt(req.params.id);
      if (!id) {
        sendError(res, 400, 'bad_request', 'Invalid duel ID.');
        return;
      }
      const duel = await startLiveDuel(req.user!.uid, id);
      res.json({ duel });
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode ?? 400;
      sendError(res, status, 'duel_start_failed', err instanceof Error ? err.message : 'Unable to start Live Duel.');
    }
  });

  appInstance.post('/api/duels/:id/settle', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const id = parsePositiveInt(req.params.id);
      if (!id) {
        sendError(res, 400, 'bad_request', 'Invalid duel ID.');
        return;
      }
      const duel = await settleLiveDuel(id, req.user!.uid);
      invalidateAuthUserCache();
      res.json({ duel });
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode ?? 400;
      sendError(res, status, 'duel_settle_failed', err instanceof Error ? err.message : 'Unable to settle Live Duel.');
    }
  });

  appInstance.post('/api/duels/:id/cancel', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const id = parsePositiveInt(req.params.id);
      if (!id) {
        sendError(res, 400, 'bad_request', 'Invalid duel ID.');
        return;
      }
      const result = await cancelLiveDuel(req.user!.uid, id);
      invalidateAuthUserCache();
      res.json(result);
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode ?? 400;
      sendError(res, status, 'duel_cancel_failed', err instanceof Error ? err.message : 'Unable to cancel Live Duel.');
    }
  });

  appInstance.post('/api/duels/:id/bet', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const id = parsePositiveInt(req.params.id);
      const body = (req.body ?? {}) as Record<string, unknown>;
      const pickedSide = body.pickedSide === 'b' ? 'b' : body.pickedSide === 'a' ? 'a' : null;
      const amount = Number(body.amount ?? 0);
      if (!id || !pickedSide) {
        sendError(res, 400, 'bad_request', 'Provide a valid duel ID and side ("a" or "b").');
        return;
      }
      const result = await placeDuelBet(id, req.user!.uid, pickedSide, amount);
      invalidateAuthUserCache(req.user!.uid);
      res.status(201).json(result);
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode ?? 400;
      sendError(res, status, 'duel_bet_failed', err instanceof Error ? err.message : 'Unable to place duel bet.');
    }
  });

  appInstance.get('/api/overlay/duel/:slug', async (req: Request, res: Response) => {
    try {
      const slug = String(req.params.slug ?? '').trim();
      if (!slug) {
        sendError(res, 400, 'bad_request', 'Missing duel slug.');
        return;
      }
      const duel = await getPublicDuelOverlay(slug);
      res.setHeader('Cache-Control', 'no-store');
      res.json({ duel });
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode ?? 404;
      sendError(res, status, 'duel_overlay_failed', err instanceof Error ? err.message : 'Live Duel overlay not found.');
    }
  });

  // 3. Chat Roulette Loadout Wheel + Auto-Proof
  appInstance.get('/api/roulette/:streamerId', async (req: Request, res: Response) => {
    try {
      const streamerId = parsePositiveInt(req.params.streamerId);
      if (!streamerId) {
        sendError(res, 400, 'bad_request', 'Invalid streamer ID.');
        return;
      }
      const data = await getRouletteConfigAndLatest(streamerId);
      res.json(data);
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode ?? 400;
      sendError(res, status, 'roulette_load_failed', err instanceof Error ? err.message : 'Unable to load Chat Roulette.');
    }
  });

  appInstance.put('/api/studio/roulette/config', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const data = await updateRouletteConfig(req.user!.uid, {
        options: Array.isArray(body.options) ? body.options : [],
        spinCostPoints: body.spinCostPoints !== undefined ? Number(body.spinCostPoints) : 200,
      });
      res.json(data);
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode ?? 400;
      sendError(res, status, 'roulette_config_failed', err instanceof Error ? err.message : 'Unable to save Chat Roulette wheel.');
    }
  });

  appInstance.post('/api/roulette/:streamerId/spin', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const streamerId = parsePositiveInt(req.params.streamerId);
      if (!streamerId) {
        sendError(res, 400, 'bad_request', 'Invalid streamer ID.');
        return;
      }
      const result = await triggerRouletteSpin({
        streamerId,
        callerUid: req.user!.uid,
      });
      invalidateAuthUserCache(req.user!.uid);
      res.status(201).json(result);
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode ?? 400;
      sendError(res, status, 'roulette_spin_failed', err instanceof Error ? err.message : 'Unable to spin Chat Roulette.');
    }
  });

  appInstance.post('/api/studio/roulette/resolve/:spinId', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const spinId = parsePositiveInt(req.params.spinId);
      const statusVal = (req.body as Record<string, unknown>)?.status;
      if (!spinId || (statusVal !== 'passed' && statusVal !== 'failed' && statusVal !== 'dismissed')) {
        sendError(res, 400, 'bad_request', 'Specify spinId and status ("passed" | "failed" | "dismissed").');
        return;
      }
      const result = await resolveRouletteSpinManual(req.user!.uid, spinId, statusVal);
      res.json(result);
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode ?? 400;
      sendError(res, status, 'roulette_resolve_failed', err instanceof Error ? err.message : 'Unable to resolve spin.');
    }
  });

  appInstance.get('/api/overlay/roulette/:streamerId', async (req: Request, res: Response) => {
    try {
      const streamerId = parsePositiveInt(req.params.streamerId);
      const token = typeof req.query.token === 'string' ? req.query.token.trim() : '';
      if (!streamerId) {
        sendError(res, 400, 'bad_request', 'Invalid streamer ID.');
        return;
      }
      const data = await getRouletteOverlayState(streamerId, token);
      res.setHeader('Cache-Control', 'no-store');
      res.json(data);
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode ?? 403;
      sendError(res, status, 'roulette_overlay_failed', err instanceof Error ? err.message : 'Unable to load Roulette overlay.');
    }
  });

  // 4. High-Stakes Gauntlet & Session Death-Tax Counter
  appInstance.get('/api/gauntlets/my', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const gauntlets = await listMyGauntlets(req.user!.uid);
      res.json({ gauntlets });
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode ?? 500;
      sendError(res, status, 'gauntlets_load_failed', err instanceof Error ? err.message : 'Unable to load gauntlets.');
    }
  });

  appInstance.post('/api/gauntlets', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const gauntlet = await createStreamGauntlet(req.user!.uid, {
        gauntletType: (typeof body.gauntletType === 'string' ? body.gauntletType : 'win_streak') as
          | 'win_streak'
          | 'rating_streak'
          | 'death_tax',
        title: typeof body.title === 'string' ? body.title : '',
        targetCount: body.targetCount !== undefined ? Number(body.targetCount) : 5,
        minRating: body.minRating !== undefined ? Number(body.minRating) : 1.15,
        taxLabel: typeof body.taxLabel === 'string' ? body.taxLabel : 'Push-ups',
        taxPerDeath: body.taxPerDeath !== undefined ? Number(body.taxPerDeath) : 2,
      });
      res.status(201).json({ gauntlet });
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode ?? 400;
      sendError(res, status, 'gauntlet_create_failed', err instanceof Error ? err.message : 'Unable to create gauntlet.');
    }
  });

  appInstance.post('/api/gauntlets/:id/end', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const id = parsePositiveInt(req.params.id);
      if (!id) {
        sendError(res, 400, 'bad_request', 'Invalid gauntlet ID.');
        return;
      }
      const result = await endStreamGauntlet(req.user!.uid, id);
      res.json(result);
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode ?? 400;
      sendError(res, status, 'gauntlet_end_failed', err instanceof Error ? err.message : 'Unable to end gauntlet.');
    }
  });

  appInstance.get('/api/overlay/gauntlet/:slug', async (req: Request, res: Response) => {
    try {
      const slug = String(req.params.slug ?? '').trim();
      if (!slug) {
        sendError(res, 400, 'bad_request', 'Missing gauntlet slug.');
        return;
      }
      const gauntlet = await getPublicGauntletOverlay(slug);
      res.setHeader('Cache-Control', 'no-store');
      res.json({ gauntlet });
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode ?? 404;
      sendError(res, status, 'gauntlet_overlay_failed', err instanceof Error ? err.message : 'Gauntlet overlay not found.');
    }
  });

  // 6. Live Chat Hype Meter
  appInstance.get('/api/studio/hype', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const profile = await getMyStreamerProfile(req.user!.uid);
      if (!profile) {
        sendError(res, 404, 'not_found', 'Create a Streamer Profile first.');
        return;
      }
      const config = await getHypeConfig(profile.id);
      const overlay = await getHypeOverlayState(profile.id, profile.overlayToken);
      res.json({ config, state: overlay });
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode ?? 400;
      sendError(res, status, 'hype_load_failed', err instanceof Error ? err.message : 'Unable to load Hype Meter config.');
    }
  });

  appInstance.put('/api/studio/hype', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const config = await updateHypeConfig(req.user!.uid, {
        threshold: body.threshold !== undefined ? Number(body.threshold) : undefined,
        unlockChallengeText:
          typeof body.unlockChallengeText === 'string' ? body.unlockChallengeText : undefined,
      });
      res.json({ config });
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode ?? 400;
      sendError(res, status, 'hype_update_failed', err instanceof Error ? err.message : 'Unable to save Hype Meter settings.');
    }
  });

  appInstance.post('/api/studio/hype/test', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const profile = await getMyStreamerProfile(req.user!.uid);
      if (!profile) {
        sendError(res, 404, 'not_found', 'Create a Streamer Profile first.');
        return;
      }
      const body = (req.body ?? {}) as Record<string, unknown>;
      const boostPoints = Math.max(5, Math.min(200, Math.round(Number(body.points) || 35)));
      const result = await recordHypeBoost({
        streamerId: profile.id,
        userKey: `test:${req.user!.uid}:${Date.now()}`,
        displayName: profile.displayName,
        points: boostPoints,
        source: 'studio_test',
      });
      res.json(result);
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode ?? 400;
      sendError(res, status, 'hype_test_failed', err instanceof Error ? err.message : 'Unable to trigger test hype.');
    }
  });

  appInstance.get('/api/overlay/hype/:streamerId', async (req: Request, res: Response) => {
    try {
      const streamerId = parsePositiveInt(req.params.streamerId);
      const token = typeof req.query.token === 'string' ? req.query.token.trim() : '';
      if (!streamerId) {
        sendError(res, 400, 'bad_request', 'Invalid streamer ID.');
        return;
      }
      const state = await getHypeOverlayState(streamerId, token);
      res.setHeader('Cache-Control', 'no-store');
      res.json(state);
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode ?? 403;
      sendError(res, status, 'hype_overlay_failed', err instanceof Error ? err.message : 'Unable to load Hype Meter overlay.');
    }
  });

  // ============================================================================
  // Dev / Admin Overlay Event Simulator
  // ============================================================================
  appInstance.post('/api/dev/simulate-overlay-event', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      if (process.env.ENABLE_DEV_QA_AUTH !== 'true' && !(await isRequestAdmin(req))) {
        res.status(403).json({ error: 'Forbidden' });
        return;
      }

      const body = (req.body ?? {}) as Record<string, unknown>;
      const eventType = typeof body.eventType === 'string' ? body.eventType.trim() : '';
      if (!eventType) {
        res.status(400).json({ error: 'eventType is required.' });
        return;
      }

      const reqStreamerId = parsePositiveInt(body.streamerId);
      const reqCopsUserId = parsePositiveInt(body.copsUserId);

      let streamer = reqStreamerId
        ? (
            await db
              .select()
              .from(streamerProfiles)
              .where(eq(streamerProfiles.id, reqStreamerId))
              .limit(1)
          )[0] ?? null
        : null;

      if (!streamer && reqCopsUserId) {
        streamer =
          (
            await db
              .select()
              .from(streamerProfiles)
              .where(eq(streamerProfiles.copsUserId, reqCopsUserId))
              .limit(1)
          )[0] ?? null;
      }

      if (!streamer && !reqStreamerId && !reqCopsUserId) {
        streamer =
          (
            await db
              .select()
              .from(streamerProfiles)
              .where(eq(streamerProfiles.userUid, req.user!.uid))
              .limit(1)
          )[0] ?? null;
      }

      let resolvedCopsUserId = reqCopsUserId ?? streamer?.copsUserId ?? null;
      if (!resolvedCopsUserId) {
        const regOwner = (
          await db
            .select({ copsUserId: registeredPlayers.copsUserId })
            .from(registeredPlayers)
            .where(eq(registeredPlayers.ownerUid, req.user!.uid))
            .limit(1)
        )[0];
        resolvedCopsUserId = regOwner?.copsUserId ?? null;
      }

      const resolvedStreamerId = reqStreamerId ?? streamer?.id ?? null;

      if (
        eventType === 'rank_up' ||
        eventType === 'win_streak' ||
        eventType === 'post_match_recap' ||
        eventType === 'big_match'
      ) {
        if (!resolvedStreamerId && !resolvedCopsUserId) {
          res.status(404).json({ error: 'No streamer profile or copsUserId found for simulation.' });
          return;
        }

        const displayName =
          streamer?.displayName ?? (resolvedCopsUserId ? `Player #${resolvedCopsUserId}` : 'QA Streamer');
        const dedupeKey = `sim:${eventType}:${resolvedStreamerId ?? resolvedCopsUserId}:${Date.now()}:${crypto.randomUUID()}`;

        const copyMap: Record<
          'rank_up' | 'win_streak' | 'post_match_recap' | 'big_match',
          { title: string; message: string; payload: Record<string, unknown> }
        > = {
          rank_up: {
            title: `RANK UP · ${displayName}`,
            message: 'Promoted to Master Tier in Ranked Defuse!',
            payload: { simulated: true, eventType },
          },
          win_streak: {
            title: `5 WIN STREAK · ${displayName}`,
            message: 'Unstoppable run — 5 consecutive Ranked victories!',
            payload: { simulated: true, eventType },
          },
          big_match: {
            title: `BIG MATCH POP-OFF · ${displayName}`,
            message: 'Dropped 29 Kills with a 1.72 C-Ops Rating on Plaza!',
            payload: { simulated: true, eventType },
          },
          post_match_recap: {
            title: `POST-MATCH RECAP · ${displayName}`,
            message: 'VICTORY 13–9 on Bureau · 24/14/5 · 1.38 C-Ops Rating',
            payload: {
              simulated: true,
              eventType,
              mapName: 'Bureau',
              score: '13–9',
              won: true,
              kills: 24,
              deaths: 14,
              assists: 5,
              adr: 104.6,
              copsRating: 1.38,
              lobbyAvgMmr: 2180,
              mmrDelta: 24,
            },
          },
        };

        const copy = copyMap[eventType];
        const inserted = await db
          .insert(alertEvents)
          .values({
            dedupeKey: dedupeKey.slice(0, 180),
            eventType,
            copsUserId: resolvedCopsUserId,
            streamerId: resolvedStreamerId,
            title: copy.title.slice(0, 140),
            message: copy.message.slice(0, 400),
            payloadJson: JSON.stringify(copy.payload),
          })
          .returning();

        res.status(200).json({
          ok: true,
          eventType,
          streamerId: resolvedStreamerId,
          copsUserId: resolvedCopsUserId,
          alert: inserted[0] ?? null,
        });
        return;
      }

      if (eventType === 'mmr_delta' || eventType === 'stats_update') {
        if (!resolvedCopsUserId) {
          res.status(404).json({ error: 'No copsUserId found for MMR simulation.' });
          return;
        }

        const pRows = await db
          .select()
          .from(registeredPlayers)
          .where(eq(registeredPlayers.copsUserId, resolvedCopsUserId))
          .limit(1);
        const player = pRows[0];
        if (!player) {
          res.status(404).json({ error: 'Registered player not found.' });
          return;
        }

        const rawDelta = body.mmrDelta ?? body.delta;
        const parsedDelta =
          rawDelta !== undefined && rawDelta !== null && Number.isFinite(Number(rawDelta))
            ? Math.round(Number(rawDelta))
            : 18;

        const prevMmr = player.currentMmr;
        const nextMmr = Math.max(0, prevMmr + parsedDelta);
        const today = new Date().toISOString().slice(0, 10);

        await db
          .update(registeredPlayers)
          .set({ currentMmr: nextMmr })
          .where(eq(registeredPlayers.copsUserId, resolvedCopsUserId));

        await db.insert(profileSnapshots).values({
          copsUserId: resolvedCopsUserId,
          snapshotDate: today,
          rank: player.currentRank,
          mmr: nextMmr,
          level: player.playerLevel,
          wins: player.rankedWins,
          losses: player.rankedLosses,
          kills: player.rankedKills,
          deaths: player.rankedDeaths,
          assists: player.rankedAssists,
          globalPosition: player.globalPosition,
        });

        const liveSessions = await db
          .select()
          .from(streamSessions)
          .where(and(eq(streamSessions.copsUserId, resolvedCopsUserId), eq(streamSessions.isLive, true)))
          .orderBy(desc(streamSessions.id))
          .limit(1);

        let baselineMmr = prevMmr;
        if (liveSessions[0]) {
          if (liveSessions[0].baselineMmr === 0 && prevMmr > 0) {
            await db
              .update(streamSessions)
              .set({ baselineMmr: prevMmr, updatedAt: new Date() })
              .where(eq(streamSessions.id, liveSessions[0].id));
            baselineMmr = prevMmr;
          } else {
            baselineMmr = liveSessions[0].baselineMmr;
          }
        } else {
          await db.insert(streamSessions).values({
            ownerUid: streamer?.userUid ?? player.ownerUid ?? req.user!.uid,
            copsUserId: resolvedCopsUserId,
            streamerId: resolvedStreamerId,
            streamerName: streamer?.displayName ?? player.username,
            brandHandle: streamer?.youtubeHandle ? `@${streamer.youtubeHandle}` : `@${player.username}`,
            isLive: true,
            startedAt: Math.floor(Date.now() / 1000),
            baselineMmr: prevMmr,
            baselineRank: player.currentRank,
            baselineWins: player.rankedWins,
            baselineLosses: player.rankedLosses,
            baselineKills: player.rankedKills,
            baselineDeaths: player.rankedDeaths,
          });
          baselineMmr = prevMmr;
        }

        invalidateCachePrefix(`overlay:${resolvedCopsUserId}`);
        invalidateCachePrefix(`insights:${resolvedCopsUserId}`);

        res.status(200).json({
          ok: true,
          eventType,
          copsUserId: resolvedCopsUserId,
          previousMmr: prevMmr,
          currentMmr: nextMmr,
          mmrDelta: nextMmr - baselineMmr,
        });
        return;
      }

      if (eventType === 'hype_boost') {
        if (!resolvedStreamerId) {
          res.status(404).json({ error: 'No streamerId found for hype boost simulation.' });
          return;
        }
        const rawPoints = body.delta ?? body.mmrDelta;
        const points =
          rawPoints !== undefined && rawPoints !== null && Number.isFinite(Number(rawPoints))
            ? Math.max(1, Math.min(200, Math.round(Number(rawPoints))))
            : 25;

        const hypeRes = await recordHypeBoost({
          streamerId: resolvedStreamerId,
          userKey: `sim:${req.user!.uid}:${Date.now()}:${crypto.randomUUID()}`,
          displayName: streamer?.displayName ?? req.user!.name ?? 'QA Simulator',
          points,
          source: 'dev_simulator',
        });

        res.status(200).json({
          ok: true,
          eventType,
          streamerId: resolvedStreamerId,
          ...hypeRes,
        });
        return;
      }

      res.status(400).json({
        error:
          'Unsupported eventType. Expected rank_up, win_streak, post_match_recap, big_match, mmr_delta, stats_update, or hype_boost.',
      });
    } catch (err) {
      console.error('POST /api/dev/simulate-overlay-event failed:', err);
      sendError(res, 500, 'server_error', 'Unable to simulate overlay event.');
    }
  });
}

  mountCommunityRoutes(app);

  // Dynamic /robots.txt and /sitemap.xml (PostgreSQL-only, cached)
  app.get('/robots.txt', (req: Request, res: Response) => {
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    if (!isProdHost(req)) {
      res.send('User-agent: *\nAllow: /\n');
      return;
    }
    res.send(
      [
        'User-agent: *',
        'Allow: /',
        'Disallow: /api/',
        'Disallow: /admin',
        'Disallow: /overlay/',
        'Disallow: /embed/',
        '',
        'Sitemap: https://copshub.in/sitemap.xml',
        '',
      ].join('\n')
    );
  });

  app.get('/sitemap.xml', async (req: Request, res: Response) => {
    if (!isProdHost(req)) {
      res.status(404).setHeader('Content-Type', 'text/plain').send('Not found');
      return;
    }
    try {
      const xml = await generateSitemapIndexXml('https://copshub.in');
      res.setHeader('Content-Type', 'application/xml; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.send(xml);
    } catch (err) {
      console.error('GET /sitemap.xml failed:', err);
      res.status(500).setHeader('Content-Type', 'text/plain').send('Sitemap unavailable');
    }
  });

  app.get('/sitemap-core.xml', async (req: Request, res: Response) => {
    if (!isProdHost(req)) {
      res.status(404).setHeader('Content-Type', 'text/plain').send('Not found');
      return;
    }
    try {
      const xml = await generateCoreSitemapXml('https://copshub.in');
      res.setHeader('Content-Type', 'application/xml; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.send(xml);
    } catch (err) {
      console.error('GET /sitemap-core.xml failed:', err);
      res.status(500).setHeader('Content-Type', 'text/plain').send('Sitemap unavailable');
    }
  });

  app.get('/sitemap-players-:page.xml', async (req: Request, res: Response) => {
    if (!isProdHost(req)) {
      res.status(404).setHeader('Content-Type', 'text/plain').send('Not found');
      return;
    }
    const page = Math.max(1, Number(req.params.page) || 1);
    try {
      const xml = await generatePlayersSitemapXml('https://copshub.in', page);
      res.setHeader('Content-Type', 'application/xml; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.send(xml);
    } catch (err) {
      console.error('GET /sitemap-players failed:', err);
      res.status(500).setHeader('Content-Type', 'text/plain').send('Sitemap unavailable');
    }
  });

  app.get('/sitemap-matches-:page.xml', async (req: Request, res: Response) => {
    if (!isProdHost(req)) {
      res.status(404).setHeader('Content-Type', 'text/plain').send('Not found');
      return;
    }
    const page = Math.max(1, Number(req.params.page) || 1);
    try {
      const xml = await generateMatchesSitemapXml('https://copshub.in', page);
      res.setHeader('Content-Type', 'application/xml; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.send(xml);
    } catch (err) {
      console.error('GET /sitemap-matches failed:', err);
      res.status(500).setHeader('Content-Type', 'text/plain').send('Sitemap unavailable');
    }
  });

  // Return JSON 404 for any unmatched /api/* route before SPA fallback
  app.all('/api/*', (_req: Request, res: Response) => {
    sendError(res, 404, 'not_found', 'API endpoint not found.');
  });

  // Route-scoped security & iframe embedding headers
  app.use((req: Request, res: Response, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    if (req.path.startsWith('/embed') || req.path.startsWith('/overlay')) {
      res.setHeader('Content-Security-Policy', 'frame-ancestors *');
    } else if (
      req.path.startsWith('/account') ||
      req.path.startsWith('/studio') ||
      req.path.startsWith('/admin')
    ) {
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    }
    next();
  });

  const isProd =
    process.env.NODE_ENV === 'production' ||
    (process.env.NODE_ENV !== 'development' &&
      process.env.npm_lifecycle_event !== 'dev' &&
      !process.execArgv.some((arg) => arg.includes('tsx')));
  const injectFirebaseRuntimeConfig = (html: string) => {
    const cfg = {
      apiKey: process.env.FIREBASE_API_KEY || process.env.VITE_FIREBASE_API_KEY || '',
      authDomain: process.env.FIREBASE_AUTH_DOMAIN || process.env.VITE_FIREBASE_AUTH_DOMAIN || '',
      projectId: process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID || '',
      storageBucket:
        process.env.FIREBASE_STORAGE_BUCKET || process.env.VITE_FIREBASE_STORAGE_BUCKET || '',
      messagingSenderId:
        process.env.FIREBASE_MESSAGING_SENDER_ID ||
        process.env.VITE_FIREBASE_MESSAGING_SENDER_ID ||
        '',
      appId: process.env.FIREBASE_APP_ID || process.env.VITE_FIREBASE_APP_ID || '',
      measurementId:
        process.env.VITE_GA_MEASUREMENT_ID || process.env.FIREBASE_MEASUREMENT_ID || '',
    };
    const analyticsCfg = {
      clarityId: process.env.VITE_CLARITY_ID || '',
      gaMeasurementId: process.env.VITE_GA_MEASUREMENT_ID || '',
    };
    const devQaScript =
      process.env.ENABLE_DEV_QA_AUTH === 'true' ? 'window.__DEV_QA_AUTH__=true;' : '';
    const script = `<script>window.__FIREBASE_CONFIG__=${JSON.stringify(cfg).replace(/</g, '\\u003c')};window.__ANALYTICS_CONFIG__=${JSON.stringify(analyticsCfg).replace(/</g, '\\u003c')};${devQaScript}</script>`;
    return html.includes('</head>') ? html.replace('</head>', `${script}</head>`) : `${script}${html}`;
  };

  // Server-side 301 redirects for legacy IA routes (excluding /api/*, /overlay/*, /embed/*)
  const LEGACY_301_REDIRECTS: Record<string, string> = {
    '/leaderboards/global': '/leaderboards?scope=official',
    '/leaderboards/india': '/leaderboards?scope=community&region=india',
    '/leaderboards/sea': '/leaderboards?scope=community&region=sea',
    '/leaderboards/eu': '/leaderboards?scope=community&region=eu',
    '/leaderboards/na': '/leaderboards?scope=community&region=na',
    '/leaderboards/community': '/leaderboards?scope=community',
    '/leaderboards/clans': '/clans',
    '/leaderboards/hall-of-fame': '/leaderboards?tab=hall-of-fame',
    '/community': '/squads',
    '/community/squads': '/squads',
    '/community/vault': '/squads',
    '/community/lfg': '/lfg',
    '/community/predictions': '/arena/predictions',
    '/community/shop': '/arena/shop',
    '/community/challenges': '/arena/challenges',
    '/rooms': '/servers',
  };

  app.use((req: Request, res: Response, next) => {
    if (
      (req.method !== 'GET' && req.method !== 'HEAD') ||
      req.path.startsWith('/api/') ||
      req.path.startsWith('/overlay/') ||
      req.path.startsWith('/embed/')
    ) {
      return next();
    }
    const target = LEGACY_301_REDIRECTS[req.path];
    if (!target) return next();
    const [targetPath, targetSearch = ''] = target.split('?');
    const qIdx = req.originalUrl.indexOf('?');
    const incomingSearch = qIdx >= 0 ? req.originalUrl.slice(qIdx + 1) : '';
    const merged = new URLSearchParams(incomingSearch);
    const targetParams = new URLSearchParams(targetSearch);
    for (const [k, v] of targetParams.entries()) {
      merged.set(k, v);
    }
    const qs = merged.toString();
    res.redirect(301, `${targetPath}${qs ? `?${qs}` : ''}`);
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'custom',
    });
    app.use(vite.middlewares);

    app.get('*', async (req: Request, res: Response, next) => {
      try {
        const indexPath = path.resolve(__dirname, 'index.html');
        const rawHtml = fs.readFileSync(indexPath, 'utf-8');
        const transformed = await vite.transformIndexHtml(req.originalUrl, rawHtml);
        const prod = isProdHost(req);
        const baseUrl = prod ? 'https://copshub.in' : getCanonicalBaseUrl(req.get('host'), req.protocol);
        const seoHtml = injectFirebaseRuntimeConfig(await renderHtmlWithSeoMeta(transformed, req.path, baseUrl));
        const finalHtml = prod
          ? seoHtml
          : seoHtml.replace('<head>', '<head>\n    <meta name="robots" content="noindex, nofollow" />');
        res.status(200).setHeader('Content-Type', 'text/html; charset=utf-8').end(finalHtml);
      } catch (err) {
        vite.ssrFixStacktrace(err as Error);
        next(err);
      }
    });
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir, { index: false }));
    app.get('*', async (req: Request, res: Response) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        const rawHtml = fs.readFileSync(indexHtml, 'utf-8');
        const prod = isProdHost(req);
        const baseUrl = prod ? 'https://copshub.in' : getCanonicalBaseUrl(req.get('host'), req.protocol);
        const seoHtml = injectFirebaseRuntimeConfig(await renderHtmlWithSeoMeta(rawHtml, req.path, baseUrl));
        const finalHtml = prod
          ? seoHtml
          : seoHtml.replace('<head>', '<head>\n    <meta name="robots" content="noindex, nofollow" />');
        res.status(200).setHeader('Content-Type', 'text/html; charset=utf-8').send(finalHtml);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`CopsHub running on http://0.0.0.0:${PORT}`);
    startAdaptiveSyncWorker();
    startLivePollerWorker();
    void backfillClansFromRegisteredPlayers().catch(() => {});
  });
}

startServer();

