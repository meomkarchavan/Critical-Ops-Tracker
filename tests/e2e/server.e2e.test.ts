import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import dotenv from 'dotenv';

function resolveDatabaseUrl(): string {
  const fromEnv = process.env.DATABASE_URL?.trim();
  if (fromEnv) return fromEnv;
  const envPath = path.resolve(process.cwd(), '.env');
  if (fs.existsSync(envPath)) {
    const parsed = dotenv.parse(fs.readFileSync(envPath, 'utf8'));
    if (parsed.DATABASE_URL?.trim()) return parsed.DATABASE_URL.trim();
  }
  return '';
}

function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      if (!addr || typeof addr === 'string') {
        srv.close();
        reject(new Error('Failed to acquire ephemeral port'));
        return;
      }
      const { port } = addr;
      srv.close((err) => (err ? reject(err) : resolve(port)));
    });
  });
}

async function waitForHealthy(
  baseUrl: string,
  getLogs: () => string,
  timeoutMs = 20_000
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  let lastError: unknown = null;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${baseUrl}/api/cops/health`);
      if (res.ok) return;
    } catch (err) {
      lastError = err;
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(
    `Server did not become healthy within ${timeoutMs}ms: ${String(lastError)}\nLogs:\n${getLogs()}`
  );
}

describe('E2E: Production Server Smoke, API Contracts, Security Headers & SPA', () => {
  let serverProc: ChildProcess | null = null;
  let baseUrl = '';
  let serverLogs = '';

  before(async () => {
    const distIndex = path.resolve(process.cwd(), 'dist', 'index.html');
    assert.ok(
      fs.existsSync(distIndex),
      'dist/index.html is missing. Run "npm run build" before running E2E tests.'
    );

    const port = await getFreePort();
    baseUrl = `http://127.0.0.1:${port}`;

    // Spawn server.ts in production mode directly via Node + tsx CLI (no shell wrapper)
    const tsxCli = path.resolve(process.cwd(), 'node_modules', 'tsx', 'dist', 'cli.mjs');

    serverProc = spawn(process.execPath, [tsxCli, 'server.ts'], {
      cwd: process.cwd(),
      env: {
        ...process.env,
        NODE_ENV: 'production',
        PORT: String(port),
        COPS_API_KEY: '',
        DATABASE_URL: '',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    serverProc.stdout?.on('data', (chunk) => {
      serverLogs += chunk.toString();
    });
    serverProc.stderr?.on('data', (chunk) => {
      serverLogs += chunk.toString();
    });

    await waitForHealthy(baseUrl, () => serverLogs);
  });

  after(async () => {
    if (!serverProc) return;
    if (serverProc.exitCode === null && !serverProc.killed) {
      serverProc.kill('SIGTERM');
      await new Promise<void>((resolve) => {
        const timer = setTimeout(() => {
          try {
            serverProc?.kill('SIGKILL');
          } catch {
            // ignore
          }
          resolve();
        }, 2_000);
        serverProc?.once('exit', () => {
          clearTimeout(timer);
          resolve();
        });
      });
    }
  });

  it('GET /api/cops/health returns 200 JSON and omits X-Powered-By', async () => {
    const res = await fetch(`${baseUrl}/api/cops/health`);
    assert.equal(res.status, 200, `Unexpected status. Logs:\n${serverLogs}`);
    assert.equal(res.headers.get('x-powered-by'), null);
    assert.match(res.headers.get('content-type') ?? '', /application\/json/);

    const body = (await res.json()) as { configured?: boolean };
    assert.equal(typeof body.configured, 'boolean');
  });

  it('GET /api/* unknown routes return JSON 404 instead of SPA HTML fallback', async () => {
    const res = await fetch(`${baseUrl}/api/this-route-does-not-exist`);
    assert.equal(res.status, 404);
    assert.match(res.headers.get('content-type') ?? '', /application\/json/);

    const body = (await res.json()) as { error?: { code?: string } };
    assert.equal(body.error?.code, 'not_found');
  });

  it('GET /api/cops/profile validates required query parameters', async () => {
    const res = await fetch(`${baseUrl}/api/cops/profile`);
    assert.equal(res.status, 400);
    const body = (await res.json()) as { error?: { code?: string } };
    assert.equal(body.error?.code, 'bad_request');
  });

  it('protected endpoints reject unauthenticated requests with 401', async () => {
    const protectedRequests: Array<{ method: string; path: string; body?: unknown }> = [
      { method: 'POST', path: '/api/community/register', body: { copsUserId: 123 } },
      { method: 'POST', path: '/api/lfg', body: { title: 'Test' } },
      { method: 'DELETE', path: '/api/lfg/1' },
      { method: 'POST', path: '/api/predictions', body: { title: 'Test' } },
      { method: 'POST', path: '/api/streamer/session', body: {} },
      { method: 'POST', path: '/api/dev/simulate-overlay-event', body: { eventType: 'rank_up' } },
    ];

    for (const req of protectedRequests) {
      const res = await fetch(`${baseUrl}${req.path}`, {
        method: req.method,
        headers: req.body ? { 'Content-Type': 'application/json' } : undefined,
        body: req.body ? JSON.stringify(req.body) : undefined,
      });
      assert.equal(res.status, 401, `Expected 401 for ${req.method} ${req.path}`);
      const json = (await res.json()) as { error?: { code?: string } };
      assert.equal(json.error?.code, 'unauthorized');
    }
  });

  it('GET /robots.txt returns valid robots directives', async () => {
    const res = await fetch(`${baseUrl}/robots.txt`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type') ?? '', /text\/plain/);
    const text = await res.text();
    assert.ok(text.includes('User-agent: *'));
    assert.ok(text.includes('Allow: /'));
  });

  it('GET / serves built SPA with runtime config, SEO meta, and working static assets', async () => {
    const res = await fetch(`${baseUrl}/`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type') ?? '', /text\/html/);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(res.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');

    const html = await res.text();
    assert.ok(html.includes('<div id="root">'));
    assert.ok(html.includes('window.__FIREBASE_CONFIG__='));
    assert.ok(html.includes('window.__ANALYTICS_CONFIG__='));
    assert.ok(html.includes('<title>'));

    // Verify at least one built JS asset referenced in index.html actually loads
    const assetMatch = html.match(/src="(\/assets\/[^"]+\.js)"/);
    assert.ok(assetMatch, 'Expected built /assets/*.js script tag in index.html');
    const assetRes = await fetch(`${baseUrl}${assetMatch[1]}`);
    assert.equal(assetRes.status, 200);
    const jsBody = await assetRes.text();
    assert.ok(jsBody.length > 100);
  });

  it('SPA client-side routes serve HTML and apply route-scoped security headers', async () => {
    for (const route of ['/leaderboards', '/tournaments', '/community']) {
      const res = await fetch(`${baseUrl}${route}`);
      assert.equal(res.status, 200, `Expected 200 for ${route}`);
      const html = await res.text();
      assert.ok(html.includes('<div id="root">'));
    }

    const embedRes = await fetch(`${baseUrl}/embed/123`);
    assert.equal(embedRes.status, 200);
    assert.equal(embedRes.headers.get('content-security-policy'), 'frame-ancestors *');

    const overlayRes = await fetch(`${baseUrl}/overlay/123`);
    assert.equal(overlayRes.status, 200);
    assert.equal(overlayRes.headers.get('content-security-policy'), 'frame-ancestors *');

    for (const privateRoute of ['/account', '/studio', '/admin']) {
      const res = await fetch(`${baseUrl}${privateRoute}`);
      assert.equal(res.status, 200);
      assert.equal(res.headers.get('cache-control'), 'no-store');
      assert.ok(res.headers.get('permissions-policy'));
    }
  });

  it('sets X-Robots-Tag noindex, nofollow, noarchive on 127.0.0.1 responses', async () => {
    for (const route of ['/', '/api/cops/health', '/embed/player/189865836', '/overlay/189865836']) {
      const res = await fetch(`${baseUrl}${route}`);
      assert.equal(res.status, 200, `Expected 200 for ${route}`);
      assert.equal(
        res.headers.get('x-robots-tag'),
        'noindex, nofollow, noarchive',
        `Expected X-Robots-Tag noindex header on ${route}`
      );
    }
  });

  it('GET /api/embed/* returns 200 { found: false } while /api/v1/public/player/:id preserves 404', async (t) => {
    const dbUrl = resolveDatabaseUrl();
    if (!dbUrl) {
      t.skip('DATABASE_URL not configured in environment');
      return;
    }

    const dbPort = await getFreePort();
    const dbBaseUrl = `http://127.0.0.1:${dbPort}`;
    const tsxCli = path.resolve(process.cwd(), 'node_modules', 'tsx', 'dist', 'cli.mjs');
    let dbLogs = '';

    const dbServer = spawn(process.execPath, [tsxCli, 'server.ts'], {
      cwd: process.cwd(),
      env: {
        ...process.env,
        NODE_ENV: 'production',
        PORT: String(dbPort),
        COPS_API_KEY: '',
        DATABASE_URL: dbUrl,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    dbServer.stdout?.on('data', (chunk) => {
      dbLogs += chunk.toString();
    });
    dbServer.stderr?.on('data', (chunk) => {
      dbLogs += chunk.toString();
    });

    try {
      await waitForHealthy(dbBaseUrl, () => dbLogs);

      const embedPlayerRes = await fetch(`${dbBaseUrl}/api/embed/player/189865836`);
      assert.equal(embedPlayerRes.status, 200);
      assert.equal(embedPlayerRes.headers.get('x-robots-tag'), 'noindex, nofollow, noarchive');
      const embedPlayerJson = (await embedPlayerRes.json()) as {
        found?: boolean;
        copsUserId?: number;
        player?: unknown;
      };
      assert.equal(embedPlayerJson.found, false);
      assert.equal(embedPlayerJson.copsUserId, 189865836);
      assert.equal(embedPlayerJson.player, null);

      const embedClanRes = await fetch(`${dbBaseUrl}/api/embed/clan/999999999`);
      assert.equal(embedClanRes.status, 200);
      const embedClanJson = (await embedClanRes.json()) as {
        found?: boolean;
        clanId?: number;
        clan?: unknown;
      };
      assert.equal(embedClanJson.found, false);
      assert.equal(embedClanJson.clanId, 999999999);
      assert.equal(embedClanJson.clan, null);

      const publicPlayerRes = await fetch(`${dbBaseUrl}/api/v1/public/player/189865836`);
      assert.equal(publicPlayerRes.status, 404);
    } finally {
      if (dbServer.exitCode === null && !dbServer.killed) {
        dbServer.kill('SIGTERM');
        await new Promise<void>((resolve) => {
          const timer = setTimeout(() => {
            try {
              dbServer.kill('SIGKILL');
            } catch {
              // ignore
            }
            resolve();
          }, 2_000);
          dbServer.once('exit', () => {
            clearTimeout(timer);
            resolve();
          });
        });
      }
    }
  });
});
