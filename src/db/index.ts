import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

const TRANSIENT_POOL_ERROR_CODES = new Set([
  'ECONNRESET',
  'ETIMEDOUT',
  'EPIPE',
  '57P01', // admin_shutdown
  '57P02', // crash_shutdown
  '57P03', // cannot_connect_now
  '08006', // connection_failure
  '08003', // connection_does_not_exist
]);

function isTransientIdleDisconnect(err: Error & { code?: string }): boolean {
  if (err.code && TRANSIENT_POOL_ERROR_CODES.has(err.code)) return true;
  const msg = err.message ?? '';
  return (
    msg.includes('Connection terminated unexpectedly') ||
    msg.includes('Connection terminated') ||
    msg.includes('Client has encountered a connection error')
  );
}

export const createPool = () => {
  if (!global._postgresPool) {
    const basePoolConfig = {
      max: 10,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 20000,
      statement_timeout: 10000,
      keepAlive: true,
      keepAliveInitialDelayMillis: 10000,
    };

    global._postgresPool = new Pool(
      process.env.DATABASE_URL
        ? {
            ...basePoolConfig,
            connectionString: process.env.DATABASE_URL,
            ssl: { rejectUnauthorized: false },
          }
        : {
            ...basePoolConfig,
            host: process.env.SQL_HOST,
            user: process.env.SQL_USER,
            password: process.env.SQL_PASSWORD,
            database: process.env.SQL_DB_NAME,
          }
    );

    global._postgresPool.on('error', (err: Error & { code?: string }) => {
      // pg.Pool automatically evicts the broken idle client and opens a fresh one on the next query.
      if (isTransientIdleDisconnect(err)) {
        return;
      }
      console.warn('SQL pool idle client warning:', err.message);
    });
  }
  return global._postgresPool;
};

const pool = createPool();
export const db = drizzle(pool, { schema });
