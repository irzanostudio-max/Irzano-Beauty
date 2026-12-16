import { createHash } from 'node:crypto';
import type { AstroCookies } from 'astro';
import { eq, lt, or } from 'drizzle-orm';
import { db, ensureReady } from '../db';
import { loginRateLimits, sessions, users } from '../db/schema';
import {
  LOCK_MS,
  SESSION_TTL_MS,
  generateToken,
  hashPassword,
  lockState,
  registerFailure,
  resolveAdminDisplayName,
  verifyPassword,
  type Role,
} from './auth';

export const SESSION_COOKIE = 'irz_session';
const MAX_IP_ATTEMPTS = 12;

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

function hashIp(ip: string): string {
  const salt = process.env.SESSION_SALT || 'irzano-rate-limit';
  return createHash('sha256').update(`${salt}:${ip}`).digest('hex').slice(0, 32);
}

/** Extracts the client IP from Vercel/proxy headers cleanly without trusting arbitrary chains. */
export function clientIpFromRequest(request: Request, fallbackAddress?: string): string {
  const real = request.headers.get('x-real-ip')?.trim();
  if (real) return real;
  const fwd = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  return fwd || fallbackAddress || 'unknown';
}

function hashSessionToken(token: string): string {
  return createHash('sha256').update(`irz-admin-session:${token}`).digest('hex');
}

/** The signed-in admin for this request, or null. Expired sessions are cleared. */
export async function currentUser(cookies: AstroCookies): Promise<AdminUser | null> {
  const token = cookies.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  await ensureReady();
  const digest = hashSessionToken(token);
  const [session] = await db
    .select()
    .from(sessions)
    .where(or(eq(sessions.id, digest), eq(sessions.id, token)))
    .limit(1);
  if (!session) return null;
  if (session.expiresAt <= Date.now()) {
    await db.delete(sessions).where(eq(sessions.id, session.id));
    return null;
  }
  const [user] = await db.select().from(users).where(eq(users.id, session.userId)).limit(1);
  if (!user) return null;
  const role = user.role as Role;
  return { id: user.id, role, name: resolveAdminDisplayName(role, user.name) };
}

export type LoginResult =
  | { ok: true; user: AdminUser }
  | { ok: false; reason: 'invalid' | 'locked'; remainingMs?: number };

/**
 * Verifies credentials for an account (one per role). Applies per-IP rate limiting first so
 * anonymous attackers cannot remotely lock out the real owner's account from another IP.
 */
export async function login(account: string, password: string, cookies: AstroCookies, clientIp = 'unknown'): Promise<LoginResult> {
  await ensureReady();
  const now = Date.now();
  const ipHash = hashIp(clientIp);
  const [ipLimit] = await db.select().from(loginRateLimits).where(eq(loginRateLimits.ipHash, ipHash)).limit(1);

  if (ipLimit && ipLimit.lockedUntil && ipLimit.lockedUntil > now) {
    return { ok: false, reason: 'locked', remainingMs: ipLimit.lockedUntil - now };
  }

  const [user] = await db.select().from(users).where(eq(users.role, account)).limit(1);
  if (!user) return { ok: false, reason: 'invalid' };

  const lock = lockState(user.lockedUntil, now);
  if (lock.locked && ipLimit && ipLimit.attempts >= 1) {
    return { ok: false, reason: 'locked', remainingMs: lock.remainingMs };
  }

  if (!(await verifyPassword(password, user.passwordHash))) {
    // Record IP failure first; only escalate account lock after repeated attempts when IP is active.
    const withinWindow = ipLimit && now - ipLimit.windowStart < LOCK_MS;
    const nextIpAttempts = withinWindow ? ipLimit.attempts + 1 : 1;
    const nextIpLocked = nextIpAttempts >= MAX_IP_ATTEMPTS ? now + LOCK_MS : null;
    if (ipLimit) {
      await db
        .update(loginRateLimits)
        .set({ attempts: nextIpAttempts, windowStart: withinWindow ? ipLimit.windowStart : now, lockedUntil: nextIpLocked })
        .where(eq(loginRateLimits.ipHash, ipHash));
    } else {
      await db.insert(loginRateLimits).values({ ipHash, attempts: 1, windowStart: now, lockedUntil: null });
    }
    if (nextIpAttempts >= 5) {
      const next = registerFailure(user.failedAttempts, now);
      await db.update(users).set(next).where(eq(users.id, user.id));
    }
    return { ok: false, reason: nextIpLocked ? 'locked' : 'invalid' };
  }

  await db.delete(loginRateLimits).where(eq(loginRateLimits.ipHash, ipHash));
  await db.delete(sessions).where(lt(sessions.expiresAt, now));
  await db.update(users).set({ failedAttempts: 0, lockedUntil: null, lastLoginAt: now }).where(eq(users.id, user.id));
  const token = generateToken();
  await db.insert(sessions).values({
    id: hashSessionToken(token),
    userId: user.id,
    createdAt: now,
    expiresAt: now + SESSION_TTL_MS,
  });
  cookies.set(SESSION_COOKIE, token, cookieOptions(SESSION_TTL_MS));
  const role = user.role as Role;
  return { ok: true, user: { id: user.id, role, name: resolveAdminDisplayName(role, user.name) } };
}

export async function logout(cookies: AstroCookies): Promise<void> {
  const token = cookies.get(SESSION_COOKIE)?.value;
  if (token) {
    await ensureReady();
    await db.delete(sessions).where(or(eq(sessions.id, hashSessionToken(token)), eq(sessions.id, token)));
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
