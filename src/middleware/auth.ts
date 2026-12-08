import type { NextFunction, Request, Response } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '../lib/firebase-admin.ts';
import { getOrCreateUser, getUserByUid } from '../db/users.ts';

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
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
    const decoded = await adminAuth.verifyIdToken(token);
    req.user = decoded;
    await getOrCreateUser(
      decoded.uid,
      decoded.email ?? `${decoded.uid}@users.local`,
      decoded.name ?? decoded.email?.split('@')[0] ?? 'Player'
    );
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
      const uid = req.user?.uid;
      if (!uid) {
        res.status(403).json({
          error: { code: 'forbidden', message: 'Administrator access required.' },
        });
        return;
      }
      const dbUser = await getUserByUid(uid);
      if (!dbUser?.isAdmin) {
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
      const decoded = await adminAuth.verifyIdToken(token);
      req.user = decoded;
    } catch {
      // Optional auth ignores invalid tokens and treats caller as public viewer
    }
  }
  next();
};
