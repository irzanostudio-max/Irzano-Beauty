import { describe, expect, test } from 'vitest';
import {
  LOCK_MS,
  MAX_FAILED_ATTEMPTS,
  canAccess,
  generateToken,
  hashPassword,
  lockState,
  registerFailure,
  resolveAdminDisplayName,
  verifyPassword,
  ADMIN_PERSONAS,
} from './auth';

describe('password hashing', () => {
  test('accepts the right password and rejects a wrong one', async () => {
    const hash = await hashPassword('Irzano-Studio-2026!');
    expect(await verifyPassword('Irzano-Studio-2026!', hash)).toBe(true);
    expect(await verifyPassword('wrong', hash)).toBe(false);
  });

  test('salts each hash, so the same password hashes differently', async () => {
    expect(await hashPassword('same')).not.toBe(await hashPassword('same'));
  });

  test('rejects a malformed stored hash instead of throwing', async () => {
    expect(await verifyPassword('x', '')).toBe(false);
    expect(await verifyPassword('x', 'plaintext')).toBe(false);
    expect(await verifyPassword('x', 'scrypt$zz$zz')).toBe(false);
  });
});

describe('tokens', () => {
  test('are unique and URL-safe', () => {
    const a = generateToken();
    const b = generateToken();
    expect(a).not.toBe(b);
    expect(a).toMatch(/^[A-Za-z0-9_-]+$/);
  });
});

describe('login lockout', () => {
  test('locks after the maximum failed attempts', () => {
    let attempts = 0;
    let lockedUntil: number | null = null;
    for (let i = 0; i < MAX_FAILED_ATTEMPTS; i++) ({ failedAttempts: attempts, lockedUntil } = registerFailure(attempts, 1000));
    expect(attempts).toBe(MAX_FAILED_ATTEMPTS);
    expect(lockState(lockedUntil, 1000)).toEqual({ locked: true, remainingMs: LOCK_MS });
  });

  test('is not locked before the threshold', () => {
    const { lockedUntil } = registerFailure(1, 1000);
    expect(lockState(lockedUntil, 1000).locked).toBe(false);
  });

  test('unlocks once the lock window passes', () => {
    const { lockedUntil } = registerFailure(MAX_FAILED_ATTEMPTS - 1, 1000);
    expect(lockState(lockedUntil, 1000 + LOCK_MS + 1).locked).toBe(false);
  });
});

describe('role access', () => {
  test('the partner reaches sourcing work and business logic blueprint but not money or settings', () => {
    expect(canAccess('denmark_partner', 'products')).toBe(true);
    expect(canAccess('denmark_partner', 'orders')).toBe(true);
    expect(canAccess('denmark_partner', 'media')).toBe(true);
    expect(canAccess('denmark_partner', 'business_logic')).toBe(true);
    expect(canAccess('denmark_partner', 'analytics')).toBe(false);
    expect(canAccess('denmark_partner', 'costs')).toBe(false);
    expect(canAccess('denmark_partner', 'settings')).toBe(false);
  });

  test('the owner reaches everything', () => {
    for (const s of ['products', 'orders', 'business_logic', 'analytics', 'costs', 'settings', 'users', 'export']) {
      expect(canAccess('owner', s)).toBe(true);
    }
  });

  test('an unknown section is denied for everyone', () => {
    expect(canAccess('owner', 'nope')).toBe(false);
    expect(canAccess('denmark_partner', 'nope')).toBe(false);
  });

  test('resolves Cavid and Samira display names from legacy defaults', () => {
    expect(ADMIN_PERSONAS.owner.selectLabel).toBe('Cavid — Bakı');
    expect(ADMIN_PERSONAS.denmark_partner.selectLabel).toBe('Samira — Danimarka');
    expect(resolveAdminDisplayName('owner', 'Irzano (Bakı)')).toBe('Cavid');
    expect(resolveAdminDisplayName('denmark_partner', 'Partnyor (Danimarka)')).toBe('Samira');
    expect(resolveAdminDisplayName('owner', '')).toBe('Cavid');
    expect(resolveAdminDisplayName('denmark_partner', 'Samira')).toBe('Samira');
  });
});
