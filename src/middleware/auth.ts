import type { NextFunction, Request, Response } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '../lib/firebase-admin.ts';
import { getOrCreateUser, getUserByUid, isBootstrapAdminEmail } from '../db/users.ts';

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
}

interface CachedAuthUser {
  exists: boolean;
  isAdmin: boolean;
  email: string;
  cachedAt: number;
}

const AUTH_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes
const AUTH_CACHE_MAX_SIZE = 2000;
const authUserCache = new Map<string, CachedAuthUser>();

function getCachedAuthUser(uid: string): CachedAuthUser | null {
  const entry = authUserCache.get(uid);
  if (!entry) return null;
  if (Date.now() - entry.cachedAt > AUTH_CACHE_TTL_MS) {
    authUserCache.delete(uid);
    return null;
  }
  return entry;
}

function setCachedAuthUser(uid: string, entry: Omit<CachedAuthUser, 'cachedAt'>) {
  if (authUserCache.size >= AUTH_CACHE_MAX_SIZE) {
    const oldestKey = authUserCache.keys().next().value;
    if (oldestKey) authUserCache.delete(oldestKey);
  }
  authUserCache.set(uid, { ...entry, cachedAt: Date.now() });
}

export function invalidateAuthUserCache(uid?: string) {
  if (!uid) {
    authUserCache.clear();
    return;
  }
  authUserCache.delete(uid);
}

function resolveDevQaToken(token: string): DecodedIdToken | null {
  if (process.env.ENABLE_DEV_QA_AUTH !== 'true') {
    return null;
  }

  let qaUser: { uid: string; email: string; name: string } | null = null;
  if (token === 'qa-dev-token') {
    qaUser = { uid: 'qa-test-uid', email: 'qa@copshub.in', name: 'QA Streamer' };
  } else if (token === 'qa-viewer-token') {
    qaUser = { uid: 'qa-viewer-uid', email: 'qa-viewer@copshub.in', name: 'QA Viewer' };
  }

  if (!qaUser) {
    return null;
  }

  const nowSec = Math.floor(Date.now() / 1000);
  return {
    uid: qaUser.uid,
    email: qaUser.email,
    name: qaUser.name,
    email_verified: true,
    aud: 'copshub-in',
    auth_time: nowSec,
    exp: nowSec + 3600,
    iat: nowSec,
    iss: 'https://securetoken.google.com/copshub-in',
    sub: qaUser.uid,
    firebase: { identities: {}, sign_in_provider: 'custom' },
  } as DecodedIdToken;
}

export async function isRequestAdmin(req: AuthRequest): Promise<boolean> {
  const uid = req.user?.uid;
  if (!uid) {
    return false;
  }

  const cached = getCachedAuthUser(uid);
  if (cached && cached.isAdmin) {
    return true;
  }

  const dbUser = await getUserByUid(uid);
  const isAdmin = Boolean(dbUser?.isAdmin || isBootstrapAdminEmail(req.user?.email));
  setCachedAuthUser(uid, {
    exists: Boolean(dbUser),
    isAdmin,
    email: dbUser?.email ?? req.user?.email ?? `${uid}@users.local`,
  });
  return isAdmin;
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({
      error: {
        code: 'unauthorized',
        message: 'Sign in with Google to perform this action.',
      },
    });
    return;
  }

  const token = authHeader.split('Bearer ')[1];
  try {
    const decoded = resolveDevQaToken(token) ?? (await adminAuth.verifyIdToken(token));
    req.user = decoded;

    const email = decoded.email ?? `${decoded.uid}@users.local`;
    const cached = getCachedAuthUser(decoded.uid);

    if (!cached || !cached.exists || cached.email !== email) {
      const dbUser = await getOrCreateUser(
        decoded.uid,
        email,
        decoded.name ?? decoded.email?.split('@')[0] ?? 'Player'
      );
      setCachedAuthUser(decoded.uid, {
        exists: true,
        isAdmin: Boolean(dbUser?.isAdmin || isBootstrapAdminEmail(email)),
        email,
      });
    }

    next();
  } catch (error) {
    console.error('Error verifying Firebase ID token:', error);
    res.status(401).json({
      error: {
        code: 'invalid_auth_token',
        message: 'Authentication session expired. Please sign in again.',
      },
    });
  }
};

export const requireAdmin = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  await requireAuth(req, res, async () => {
    try {
      const isAdmin = await isRequestAdmin(req);
      if (!isAdmin) {
        res.status(403).json({
          error: { code: 'forbidden', message: 'Administrator access required.' },
        });
        return;
      }
      next();
    } catch {
      res.status(500).json({
        error: { code: 'server_error', message: 'Unable to verify administrator privileges.' },
      });
    }
  });
};

export const optionalAuth = async (
  req: AuthRequest,
  _res: Response,
  next: NextFunction
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.split('Bearer ')[1];
    try {
      const decoded = resolveDevQaToken(token) ?? (await adminAuth.verifyIdToken(token));
      req.user = decoded;
    } catch {
      // Optional auth ignores invalid tokens and treats caller as public viewer
    }
  }
  next();
};
