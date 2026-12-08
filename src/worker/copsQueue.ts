import { db } from '../db/index.ts';
import { syncLogs } from '../db/schema.ts';

export const COPS_API_BASE = 'https://default.prod.copsapi.criticalforce.fi/api/public/v2';

export type QueuePriority = 'high' | 'normal' | 'low';

export interface CopsQueueResponse {
  status: number;
  ok: boolean;
  data: unknown;
  rawText: string;
  headers: {
    limit: string | null;
    remaining: string | null;
    reset: string | null;
    retryAfter: string | null;
  };
  deduped: boolean;
  queueWaitMs: number;
  durationMs: number;
}

export interface QueueTelemetrySnapshot {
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
}

interface QueuedTask {
  dedupeKey: string | null;
  endpointPath: string;
  method: 'GET' | 'POST';
  query?: URLSearchParams;
  body?: Record<string, unknown>;
  priority: QueuePriority;
  copsUserId?: number | null;
  cacheTtlMs: number;
  enqueuedAt: number;
  resolve: (value: CopsQueueResponse) => void;
  reject: (err: unknown) => void;
}

const PRIORITY_WEIGHT: Record<QueuePriority, number> = {
  high: 0,
  normal: 1,
  low: 2,
};

class RateLimitedCopsQueue {
  private pending: QueuedTask[] = [];
  private inFlight = new Map<string, Promise<CopsQueueResponse>>();
  private responseCache = new Map<string, { value: CopsQueueResponse; expiresAt: number }>();
  private processing = false;
  private lastDispatchedAt = 0;

  // Live rate-limit state updated from Critical Ops API response headers
  public rateLimit = {
    limit: 60,
    remaining: 60,
    resetAt: 0,
    backoffUntil: 0,
  };

  // Rolling telemetry counters for Admin Ops Dashboard
  private stats = {
    totalRequests: 0,
    dedupedHits: 0,
    failedRequests: 0,
    rateLimitedCount: 0,
    recentLagsMs: [] as number[],
    maxQueueLagMs: 0,
  };

  public getTelemetry(): QueueTelemetrySnapshot {
    const lags = this.stats.recentLagsMs;
    const avgQueueLagMs =
      lags.length > 0 ? Math.round(lags.reduce((s, n) => s + n, 0) / lags.length) : 0;
    return {
      queueDepth: this.pending.length,
      inFlightCount: this.inFlight.size,
      totalRequests: this.stats.totalRequests,
      dedupedHits: this.stats.dedupedHits,
      failedRequests: this.stats.failedRequests,
      rateLimitedCount: this.stats.rateLimitedCount,
      avgQueueLagMs,
      maxQueueLagMs: this.stats.maxQueueLagMs,
      rateLimit: { ...this.rateLimit },
    };
  }

  public enqueue(options: {
    endpointPath: string;
    method?: 'GET' | 'POST';
    query?: URLSearchParams;
    body?: Record<string, unknown>;
    priority?: QueuePriority;
    copsUserId?: number | null;
    cacheTtlMs?: number;
  }): Promise<CopsQueueResponse> {
    const method = options.method ?? 'GET';
    const qs = options.query && options.query.toString() ? `?${options.query.toString()}` : '';
    const dedupeKey = method === 'GET' ? `${method}:${options.endpointPath}${qs}` : null;
    const cacheTtlMs = options.cacheTtlMs ?? (method === 'GET' ? 6_000 : 0);

    this.stats.totalRequests += 1;

    // 1. Short-lived GET cache hit
    if (dedupeKey && cacheTtlMs > 0) {
      const cached = this.responseCache.get(dedupeKey);
      if (cached && Date.now() < cached.expiresAt) {
        this.stats.dedupedHits += 1;
        return Promise.resolve({
          ...cached.value,
          deduped: true,
          queueWaitMs: 0,
          durationMs: 0,
        });
      }
      if (cached) this.responseCache.delete(dedupeKey);
    }

    // 2. Concurrent in-flight GET deduplication
    if (dedupeKey && this.inFlight.has(dedupeKey)) {
      this.stats.dedupedHits += 1;
      return this.inFlight.get(dedupeKey)!.then((res) => ({ ...res, deduped: true }));
    }

    const promise = new Promise<CopsQueueResponse>((resolve, reject) => {
      const task: QueuedTask = {
        dedupeKey,
        endpointPath: options.endpointPath,
        method,
        query: options.query,
        body: options.body,
        priority: options.priority ?? 'normal',
        copsUserId: options.copsUserId ?? null,
        cacheTtlMs,
        enqueuedAt: Date.now(),
        resolve,
        reject,
      };
      this.pending.push(task);
      this.pending.sort(
        (a, b) => PRIORITY_WEIGHT[a.priority] - PRIORITY_WEIGHT[b.priority] || a.enqueuedAt - b.enqueuedAt
      );
      void this.drain();
    });

    if (dedupeKey) {
      this.inFlight.set(dedupeKey, promise);
      promise.finally(() => {
        this.inFlight.delete(dedupeKey);
      });
    }

    return promise;
  }

  private async drain(): Promise<void> {
    if (this.processing) return;
    this.processing = true;

    try {
      while (this.pending.length > 0) {
        // Respect active 429 backoff
        const now = Date.now();
        if (now < this.rateLimit.backoffUntil) {
          const waitMs = Math.min(this.rateLimit.backoffUntil - now, 15_000);
          await new Promise((r) => setTimeout(r, waitMs));
        }

        // Adaptive pacing when remaining quota is getting tight
        const minGapMs =
          this.rateLimit.remaining <= 5
            ? 1_500
            : this.rateLimit.remaining <= 15
              ? 450
              : 60;
        const sinceLast = Date.now() - this.lastDispatchedAt;
        if (sinceLast < minGapMs) {
          await new Promise((r) => setTimeout(r, minGapMs - sinceLast));
        }

        const task = this.pending.shift();
        if (!task) break;
        this.lastDispatchedAt = Date.now();
        await this.executeTask(task);
      }
    } finally {
      this.processing = false;
      if (this.pending.length > 0) {
        void this.drain();
      }
    }
  }

  private recordLag(lagMs: number): void {
    this.stats.recentLagsMs.push(lagMs);
    if (this.stats.recentLagsMs.length > 100) {
      this.stats.recentLagsMs.shift();
    }
    if (lagMs > this.stats.maxQueueLagMs) {
      this.stats.maxQueueLagMs = lagMs;
    }
  }

  private persistLog(entry: {
    copsUserId?: number | null;
    endpoint: string;
    status: 'ok' | 'failed' | 'rate_limited';
    httpStatus?: number | null;
    queueWaitMs: number;
    durationMs: number;
    rateRemaining?: number | null;
    deduped?: boolean;
    errorMessage?: string | null;
  }): void {
    // Non-blocking DB telemetry write
    void db
      .insert(syncLogs)
      .values({
        copsUserId: entry.copsUserId ?? null,
        endpoint: entry.endpoint.slice(0, 120),
        status: entry.status,
        httpStatus: entry.httpStatus ?? null,
        queueWaitMs: entry.queueWaitMs,
        durationMs: entry.durationMs,
        rateRemaining: entry.rateRemaining ?? null,
        deduped: Boolean(entry.deduped),
        errorMessage: entry.errorMessage ? entry.errorMessage.slice(0, 300) : null,
      })
      .catch(() => undefined);
  }

  private async executeTask(task: QueuedTask): Promise<void> {
    const queueWaitMs = Math.max(0, Date.now() - task.enqueuedAt);
    this.recordLag(queueWaitMs);

    const apiKey = process.env.COPS_API_KEY?.trim();
    if (!apiKey) {
      const res: CopsQueueResponse = {
        status: 503,
        ok: false,
        data: {
          error: {
            code: 'api_key_not_configured',
            message:
              'COPS_API_KEY is not configured in server secrets. Add your Critical Ops API token in AI Studio Secrets and restart.',
          },
        },
        rawText: '',
        headers: { limit: null, remaining: null, reset: null, retryAfter: null },
        deduped: false,
        queueWaitMs,
        durationMs: 0,
      };
      task.resolve(res);
      return;
    }

    const qs = task.query && task.query.toString() ? `?${task.query.toString()}` : '';
    const targetUrl = `${COPS_API_BASE}${task.endpointPath}${qs}`;
    const started = Date.now();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15_000);

    try {
      const headers: Record<string, string> = {
        Authorization: `Bearer ${apiKey}`,
        Accept: 'application/json',
      };
      if (task.body) {
        headers['Content-Type'] = 'application/json';
      }

      const upstream = await fetch(targetUrl, {
        method: task.method,
        headers,
        body: task.body ? JSON.stringify(task.body) : undefined,
        signal: controller.signal,
      });

      const durationMs = Date.now() - started;
      const limitHeader = upstream.headers.get('x-ratelimit-limit');
      const remainingHeader = upstream.headers.get('x-ratelimit-remaining');
      const resetHeader = upstream.headers.get('x-ratelimit-reset');
      const retryHeader = upstream.headers.get('retry-after');

      if (limitHeader !== null) this.rateLimit.limit = Number(limitHeader) || 60;
      if (remainingHeader !== null) this.rateLimit.remaining = Number(remainingHeader);
      if (resetHeader !== null) this.rateLimit.resetAt = Number(resetHeader) || 0;

      if (upstream.status === 429) {
        const retrySec = Number(retryHeader) || 30;
        this.rateLimit.backoffUntil = Date.now() + retrySec * 1000;
        this.stats.rateLimitedCount += 1;
      }

      const rawText = await upstream.text();
      let parsed: unknown = null;
      if (rawText) {
        try {
          parsed = JSON.parse(rawText);
        } catch {
          parsed = null;
        }
      }

      const responseObj: CopsQueueResponse = {
        status: upstream.status,
        ok: upstream.ok,
        data: parsed,
        rawText,
        headers: {
          limit: limitHeader,
          remaining: remainingHeader,
          reset: resetHeader,
          retryAfter: retryHeader,
        },
        deduped: false,
        queueWaitMs,
        durationMs,
      };

      if (!upstream.ok) {
        this.stats.failedRequests += 1;
        const errMsg =
          (parsed && typeof parsed === 'object' && 'error' in parsed
            ? String((parsed as { error?: { message?: string } }).error?.message ?? '')
            : '') || `HTTP ${upstream.status}`;
        this.persistLog({
          copsUserId: task.copsUserId,
          endpoint: task.endpointPath,
          status: upstream.status === 429 ? 'rate_limited' : 'failed',
          httpStatus: upstream.status,
          queueWaitMs,
          durationMs,
          rateRemaining: this.rateLimit.remaining,
          errorMessage: errMsg,
        });
      } else {
        if (task.dedupeKey && task.cacheTtlMs > 0) {
          this.responseCache.set(task.dedupeKey, {
            value: responseObj,
            expiresAt: Date.now() + task.cacheTtlMs,
          });
          if (this.responseCache.size > 300) {
            const firstKey = this.responseCache.keys().next().value;
            if (firstKey) this.responseCache.delete(firstKey);
          }
        }
        // Log sync/background/slow calls so Ops Dashboard shows live queue health without flooding DB
        if (task.priority !== 'high' || queueWaitMs >= 150 || durationMs >= 1500) {
          this.persistLog({
            copsUserId: task.copsUserId,
            endpoint: task.endpointPath,
            status: 'ok',
            httpStatus: upstream.status,
            queueWaitMs,
            durationMs,
            rateRemaining: this.rateLimit.remaining,
          });
        }
      }

      task.resolve(responseObj);
    } catch (err) {
      const durationMs = Date.now() - started;
      this.stats.failedRequests += 1;
      const isTimeout = err instanceof Error && err.name === 'AbortError';
      const errMsg = isTimeout ? 'Upstream request timed out (15s)' : 'Upstream unreachable';

      this.persistLog({
        copsUserId: task.copsUserId,
        endpoint: task.endpointPath,
        status: 'failed',
        httpStatus: isTimeout ? 504 : 502,
        queueWaitMs,
        durationMs,
        rateRemaining: this.rateLimit.remaining,
        errorMessage: errMsg,
      });

      task.resolve({
        status: isTimeout ? 504 : 502,
        ok: false,
        data: {
          error: {
            code: isTimeout ? 'upstream_timeout' : 'upstream_unreachable',
            message: isTimeout
              ? 'Critical Ops API request timed out.'
              : 'Unable to reach Critical Ops Public API.',
          },
        },
        rawText: '',
        headers: { limit: null, remaining: null, reset: null, retryAfter: null },
        deduped: false,
        queueWaitMs,
        durationMs,
      });
    } finally {
      clearTimeout(timeout);
    }
  }
}

export const copsQueue = new RateLimitedCopsQueue();
