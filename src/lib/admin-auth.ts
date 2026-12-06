import type { AstroCookies } from 'astro';
import { eq } from 'drizzle-orm';
import { db, ensureReady } from '../db';
import { sessions, users } from '../db/schema';
import {
  SESSION_TTL_MS,
  generateToken,
  hashPassword,
  lockState,
  registerFailure,
  verifyPassword,
  type Role,
} from './auth';

export const SESSION_COOKIE = 'irz_session';

export interface AdminUser {
  readonly id: string;
  readonly role: Role;
  readonly name: string;
}

const cookieOptions = (maxAgeMs: number) => ({
  httpOnly: true,
  sameSite: 'lax' as const,
  secure: import.meta.env.PROD,
  path: '/',
  maxAge: Math.round(maxAgeMs / 1000),
});

/** The signed-in admin for this request, or null. Expired sessions are cleared. */
export async function currentUser(cookies: AstroCookies): Promise<AdminUser | null> {
  const token = cookies.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  await ensureReady();
  const [session] = await db.select().from(sessions).where(eq(sessions.id, token)).limit(1);
  if (!session) return null;
  if (session.expiresAt <= Date.now()) {
    await db.delete(sessions).where(eq(sessions.id, token));
    return null;
  }
  const [user] = await db.select().from(users).where(eq(users.id, session.userId)).limit(1);
  if (!user) return null;
  return { id: user.id, role: user.role as Role, name: user.name };
}

export type LoginResult =
  | { ok: true; user: AdminUser }
  | { ok: false; reason: 'invalid' | 'locked'; remainingMs?: number };

/** Verifies credentials for an account (one per role), applying the lockout policy, and starts a session. */
export async function login(account: string, password: string, cookies: AstroCookies): Promise<LoginResult> {
  await ensureReady();
  const now = Date.now();
  const [user] = await db.select().from(users).where(eq(users.role, account)).limit(1);
  if (!user) return { ok: false, reason: 'invalid' };

  const lock = lockState(user.lockedUntil, now);
  if (lock.locked) return { ok: false, reason: 'locked', remainingMs: lock.remainingMs };

  if (!(await verifyPassword(password, user.passwordHash))) {
    const next = registerFailure(user.failedAttempts, now);
    await db.update(users).set(next).where(eq(users.id, user.id));
    return { ok: false, reason: 'invalid' };
  }

  await db.update(users).set({ failedAttempts: 0, lockedUntil: null, lastLoginAt: now }).where(eq(users.id, user.id));
  const token = generateToken();
  await db.insert(sessions).values({ id: token, userId: user.id, createdAt: now, expiresAt: now + SESSION_TTL_MS });
  cookies.set(SESSION_COOKIE, token, cookieOptions(SESSION_TTL_MS));
  return { ok: true, user: { id: user.id, role: user.role as Role, name: user.name } };
}

export async function logout(cookies: AstroCookies): Promise<void> {
  const token = cookies.get(SESSION_COOKIE)?.value;
  if (token) {
    await ensureReady();
    await db.delete(sessions).where(eq(sessions.id, token));
  }
  cookies.delete(SESSION_COOKIE, { path: '/' });
}

/** Creates or updates the two accounts. Used by the seed script. */
export async function upsertUser(role: Role, name: string, password: string): Promise<void> {
  await ensureReady();
  const now = Date.now();
  const passwordHash = await hashPassword(password);
  const [existing] = await db.select().from(users).where(eq(users.role, role)).limit(1);
  if (existing) {
    await db.update(users).set({ name, passwordHash }).where(eq(users.id, existing.id));
  } else {
    await db.insert(users).values({ id: `user_${role}`, role, name, passwordHash, createdAt: now, failedAttempts: 0 });
  }
}
