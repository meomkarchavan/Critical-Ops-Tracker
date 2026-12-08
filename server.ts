import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { and, desc, eq } from 'drizzle-orm';
import { db } from './src/db/index.ts';
import {
  ignClaims,
  lfgPosts,
  ownershipDisputes,
  predictionBets,
  predictions,
  profileSnapshots,
  registeredPlayers,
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
} from './src/db/community.ts';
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
  optionalAuth,
  requireAdmin,
  requireAuth,
  type AuthRequest,
} from './src/middleware/auth.ts';
import {
  backfillAllMatchRatings,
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
  pullNextQueuePlayers,
  updateQueueEntryByOwner,
  updateQueueSettings,
} from './src/db/viewerQueue.ts';
import { copsQueue } from './src/worker/copsQueue.ts';
import { startLivePollerWorker } from './src/worker/livePoller.ts';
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

  res.status(result.status).json(result.data ?? {});
}

async function startServer(): Promise<void> {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '64kb' }));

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
      const regionRaw = typeof req.query.region === 'string' ? req.query.region.trim().toUpperCase() : 'ALL';
      const rankRaw = typeof req.query.rank === 'string' ? req.query.rank.trim() : '';

      const period = VALID_PERIODS.has(periodRaw)
        ? (periodRaw as 'daily' | 'weekly' | 'season')
        : 'weekly';
      const metric = VALID_METRICS.has(metricRaw)
        ? (metricRaw as 'mmr_gained' | 'mmr' | 'kills' | 'wins' | 'headshots' | 'kd')
        : 'mmr_gained';
      const region = regionRaw === 'ALL' || VALID_REGIONS.has(regionRaw) ? regionRaw : 'ALL';
      const rank = /^[0-8]$/.test(rankRaw) ? Number(rankRaw) : null;

      const cacheKey = `community:board:${period}:${metric}:${region}:${rank ?? 'all'}`;
      const cached = getCached(cacheKey);
      if (cached) {
        res.json(cached);
        return;
      }

      const data = await getCommunityBoard({ period, metric, region, rank });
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

      const cacheKey = `insights:${copsUserId}`;
      const cached = getCached(cacheKey);
      if (cached) {
        res.json(cached);
        return;
      }

      const insights = await getPlayerInsights(copsUserId);
      setCached(cacheKey, insights, 30_000);
      res.json(insights);
    } catch (err) {
      console.error('GET /api/insights failed:', err);
      sendError(res, 500, 'server_error', 'Unable to load player insights.');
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
      const isQueueMutation = lowerCmd === '!join' || lowerCmd === '!leave' || lowerCmd === '!queue';

      const cacheKey = `bot:${scope}:${command.toLowerCase()}`;
      if (!isQueueMutation) {
        const cached = getCached(cacheKey);
        if (cached) {
          res.json(cached);
          return;
        }
      }

      const result = await executeChatBotCommand(command, scope, req.user?.uid ?? null);
      if (!isQueueMutation) {
        setCached(cacheKey, result, 30_000);
      }
      res.json(result);
    } catch (err) {
      console.error('POST /api/bot/command failed:', err);
      sendError(res, 500, 'server_error', 'Unable to evaluate chat bot command.');
    }
  });

  // Dynamic Embeddable SVG Profile Badge (cached 60s)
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
      res.json(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to resolve ownership dispute.';
      sendError(res, 400, 'dispute_resolve_failed', message);
    }
  });

  // ============================================================================
  // Phase 1.1: C-Ops Match Ratings & Admin Backfill
  // ============================================================================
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
        !['playing', 'kick', 'skip', 'priority'].includes(String(action))
      ) {
        sendError(res, 400, 'bad_request', 'Provide a valid queue entry and action.');
        return;
      }
      const state = await updateQueueEntryByOwner(
        queueId,
        req.user!.uid,
        entryId,
        action as 'playing' | 'kick' | 'skip' | 'priority'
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
}

  mountCommunityRoutes(app);

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`C-Ops Tracker running on http://0.0.0.0:${PORT}`);
    startAdaptiveSyncWorker();
    startLivePollerWorker();
  });
}

startServer();

