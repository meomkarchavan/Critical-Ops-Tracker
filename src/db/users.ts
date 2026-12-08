import { eq } from 'drizzle-orm';
import { db } from './index.ts';
import { users } from './schema.ts';

const BOOTSTRAP_ADMIN_EMAILS = new Set(
  [
    'chavanomkar245@gmail.com',
    ...(process.env.ADMIN_EMAILS ?? '')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
  ]
);

export function isBootstrapAdminEmail(email: string | undefined | null): boolean {
  if (!email) return false;
  return BOOTSTRAP_ADMIN_EMAILS.has(email.trim().toLowerCase());
}

export async function getOrCreateUser(uid: string, email: string, displayName = 'Player') {
  try {
    const shouldBeAdmin = isBootstrapAdminEmail(email);
    const result = await db
      .insert(users)
      .values({
        uid,
        email,
        displayName,
        isAdmin: shouldBeAdmin,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email,
          displayName,
          ...(shouldBeAdmin ? { isAdmin: true } : {}),
        },
      })
      .returning();

    return result[0];
  } catch (error) {
    console.error('Database user upsert failed:', error);
    throw new Error('Unable to synchronize user account.', { cause: error });
  }
}

export async function getUserByUid(uid: string) {
  try {
    const rows = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    return rows[0] ?? null;
  } catch (error) {
    console.error('Database user lookup failed:', error);
    throw new Error('Unable to load user profile.', { cause: error });
  }
}
