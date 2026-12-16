import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

export type Role = 'owner' | 'denmark_partner';

export interface AdminPersona {
  readonly role: Role;
  readonly displayName: string;
  readonly location: string;
  readonly selectLabel: string;
  readonly badgeLabel: string;
  readonly summary: string;
}

export const ADMIN_PERSONAS: Readonly<Record<Role, AdminPersona>> = {
  owner: {
    role: 'owner',
    displayName: 'Cavid',
    location: 'Bakı',
    selectLabel: 'Cavid — Bakı',
    badgeLabel: 'Cavid · Bakı',
    summary: 'Tam idarəetmə, maliyyə, analitika və tənzimləmələr',
  },
  denmark_partner: {
    role: 'denmark_partner',
    displayName: 'Samira',
    location: 'Danimarka',
    selectLabel: 'Samira — Danimarka',
    badgeLabel: 'Samira · Danimarka',
    summary: 'Məhsul əlavəsi, foto studiyası və Avropa sifariş növbəsi',
  },
};

const LEGACY_DEFAULT_NAMES = new Set([
  '',
  'Irzano (Bakı)',
  'Partnyor (Danimarka)',
  'Sahib',
  'Partnyor',
  'Owner',
  'Partner',
]);

/**
 * Resolves the admin display name, seamlessly mapping legacy placeholder DB names
 * (`Irzano (Bakı)` / `Partnyor (Danimarka)`) to `Cavid` and `Samira` without requiring re-seeding.
 */
export function resolveAdminDisplayName(role: Role, storedName?: string | null): string {
  const trimmed = (storedName ?? '').trim();
  if (LEGACY_DEFAULT_NAMES.has(trimmed)) return ADMIN_PERSONAS[role].displayName;
  return trimmed;
}

export const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 30; // 30 days
export const MAX_FAILED_ATTEMPTS = 5;
export const LOCK_MS = 1000 * 60 * 15; // 15 minutes

const SCRYPT_KEYLEN = 64;

const scryptAsync = (password: string, salt: Buffer): Promise<Buffer> =>
  new Promise((resolve, reject) => scrypt(password, salt, SCRYPT_KEYLEN, (err, key) => (err ? reject(err) : resolve(key))));

/** Hashes a password as `scrypt$<saltHex>$<hashHex>`. */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scryptAsync(password, salt);
  return `scrypt$${salt.toString('hex')}$${key.toString('hex')}`;
}

/** Verifies a password against a stored hash, in constant time. Returns false for anything malformed. */
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const salt = Buffer.from(parts[1], 'hex');
  const expected = Buffer.from(parts[2], 'hex');
  if (salt.length === 0 || expected.length !== SCRYPT_KEYLEN) return false;
  const key = await scryptAsync(password, salt);
  return key.length === expected.length && timingSafeEqual(key, expected);
}

/** A high-entropy opaque token for a session id or a CSRF token. */
export function generateToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}

export interface LockState {
  readonly locked: boolean;
  readonly remainingMs: number;
}

/** Whether a login is currently locked out, from the stored counters. */
export function lockState(lockedUntil: number | null, now: number): LockState {
  if (lockedUntil && lockedUntil > now) return { locked: true, remainingMs: lockedUntil - now };
  return { locked: false, remainingMs: 0 };
}

/** The new counters after a failed attempt: lock once the threshold is reached. */
export function registerFailure(failedAttempts: number, now: number): { failedAttempts: number; lockedUntil: number | null } {
  const next = failedAttempts + 1;
  return { failedAttempts: next, lockedUntil: next >= MAX_FAILED_ATTEMPTS ? now + LOCK_MS : null };
}

/** Sections of the admin, and which role may reach each. The partner sources and fulfils; the owner also sees money. */
const OWNER_ONLY = new Set(['reviews', 'analytics', 'settings', 'users', 'costs', 'export']);
const SHARED = new Set(['products', 'orders', 'media', 'questions', 'business_logic']);

export function canAccess(role: Role, section: string): boolean {
  if (role === 'owner') return OWNER_ONLY.has(section) || SHARED.has(section);
  if (role === 'denmark_partner') return SHARED.has(section);
  return false;
}
