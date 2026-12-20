import type { AstroCookies } from 'astro';
import { z } from 'zod';
import { client, ensureReady } from '../db';
import { generateToken, SESSION_TTL_MS, hashPassword, verifyPassword } from './auth';
import { hashSessionToken, CUSTOMER_COOKIE, allowCustomerAttempts } from './customer';
import { notifyChange, clearChallenge, sendOtp, verifyOtp } from './customer-otp';
import { photoKeys } from './reviews';
import { getStorage } from './storage';
import { avatarStorage } from './avatar-storage';
import type { Lang } from './types';

/**
 * Account security: active sessions, password set/change, the verified email-change workflow, and
 * account deletion. Every function takes the authenticated customer id (resolved from the session),
 * never a client-supplied id, and writes are conditional on ownership.
 */

export interface SessionView {
  ref: string;
  lastSeen: number;
  current: boolean;
  createdAt: number;
  expires: number;
  agent: string;
}

export async function listSessions(customerId: string, currentToken: string): Promise<SessionView[]> {
  await ensureReady();
  const currentDigest = currentToken ? hashSessionToken(currentToken) : '';
  const rows = (
    await client.execute({
      sql: 'SELECT digest,last_seen_at,created_at,expires,agent FROM customer_sessions WHERE customer_id=? AND expires>? ORDER BY created_at DESC',
      args: [customerId, Date.now()],
    })
  ).rows;
  return rows.map((row) => ({
    ref: hashSessionToken(String(row.digest)),
    lastSeen: Number(row.last_seen_at || row.created_at),
    current: String(row.digest) === currentDigest,
    createdAt: Number(row.created_at ?? 0),
    expires: Number(row.expires ?? 0),
    agent: device(String(row.agent ?? '')),
  }));
}

/** Signs out every other device, keeping the current session. Returns how many were ended. */
export async function revokeOtherSessions(customerId: string, currentToken: string): Promise<number> {
  await ensureReady();
  const currentDigest = currentToken ? hashSessionToken(currentToken) : '';
  const result = await client.execute({
    sql: 'DELETE FROM customer_sessions WHERE customer_id=? AND digest<>?',
    args: [customerId, currentDigest],
  });
  return result.rowsAffected;
}

function device(agent: string) {
  const browser = /Edg/.test(agent)
    ? 'Edge'
    : /Firefox|FxiOS/.test(agent)
      ? 'Firefox'
      : /Chrome|CriOS/.test(agent)
        ? 'Chrome'
        : /Safari/.test(agent)
          ? 'Safari'
          : 'Web';
  return [browser, agent.match(/Android|iPhone|iPad|Windows|Mac OS|Linux/)?.[0]].filter(Boolean).join(' · ');
}

export async function revokeSession(id: string, token: string, ref: string) {
  const rows = await client.execute({
    sql: 'SELECT digest FROM customer_sessions WHERE customer_id=? AND digest<>?',
    args: [id, hashSessionToken(token)],
  });
  const row = rows.rows.find((r) => hashSessionToken(String(r.digest)) === ref);
  if (!row) return false;
  return !!(
    await client.execute({
      sql: 'DELETE FROM customer_sessions WHERE digest=? AND customer_id=?',
      args: [row.digest, id],
    })
  ).rowsAffected;
}

export async function reauthenticate(id: string, token: string, password: string) {
  if (!token || password.length > 128 || !(await allowCustomerAttempts('reauth', [[id, 12]]))) return false;
  const [r] = (
    await client.execute({
      sql: 'SELECT password_hash,s.created_at FROM customers c JOIN customer_sessions s ON s.customer_id=c.id WHERE c.id=? AND s.digest=? AND s.expires>?',
      args: [id, hashSessionToken(token), Date.now()],
    })
  ).rows;
  if (!r) return false;
  const stored = String(r.password_hash);
  return stored.startsWith('scrypt$')
    ? !!password && verifyPassword(password, stored)
    : Number(r.created_at) > Date.now() - 300000;
}

// Commit the credential and the replacement session together. A revoked session cannot win a race.
async function rotate(cookies: AstroCookies, id: string, sql: string, args: (string | number)[]) {
  const old = hashSessionToken(cookies.get(CUSTOMER_COOKIE)?.value || '');
  const token = generateToken(),
    now = Date.now();
  const tx = await client.transaction('write');
  try {
    const session = await tx.execute({
      sql: 'UPDATE customer_sessions SET digest=?,created_at=?,last_seen_at=?,expires=? WHERE digest=? AND customer_id=? AND expires>?',
      args: [hashSessionToken(token), now, now, now + SESSION_TTL_MS, old, id, now],
    });
    if (!session.rowsAffected || !(await tx.execute({ sql, args })).rowsAffected) return false;
    await tx.execute({
      sql: 'DELETE FROM customer_sessions WHERE customer_id=? AND digest<>?',
      args: [id, hashSessionToken(token)],
    });
    await tx.execute({
      sql: 'DELETE FROM customer_otps WHERE instr(email,?)=1 OR instr(email,?)=1',
      args: ['chg:' + id + ':', 'reset:' + id + ':'],
    });
    await tx.commit();
  } finally {
    tx.close();
  }
  cookies.set(CUSTOMER_COOKIE, token, {
    path: '/',
    secure: import.meta.env.PROD,
    httpOnly: true,
    sameSite: 'lax',
    maxAge: SESSION_TTL_MS / 1000,
  });
  clearChallenge(cookies, 'chg');
  return true;
}

export async function changePassword(cookies: AstroCookies, id: string, currentPassword: string, next: string) {
  if (next.length < 10 || next.length > 128) return 'weak';
  if (!(await allowCustomerAttempts('password-change', [[id, 6]]))) return 'limit';
  if (!(await reauthenticate(id, cookies.get(CUSTOMER_COOKIE)?.value || '', currentPassword))) return 'wrong';
  return (await rotate(
    cookies,
    id,
    "UPDATE customers SET password_hash=?,pending_email='',pending_email_expires_at=0 WHERE id=?",
    [await hashPassword(next), id],
  ))
    ? 'ok'
    : 'unavailable';
}

export async function recoverPassword(
  cookies: AstroCookies,
  address: string,
  ip: string,
  lang: Lang,
  origin: string,
  finish: boolean,
  code: string,
  next: string,
) {
  const wa = address.startsWith('wa:');
  if (!wa && !z.email().max(254).safeParse(address).success) return { success: false, error: 'invalid' };
  await ensureReady();
  const [r] = (await client.execute({ sql: 'SELECT id FROM customers WHERE email=?', args: [address] })).rows;
  const id = String(r?.id || 'absent');
  if (!finish) {
    // Identical delivery and response for every valid destination, including new visitors.
    return sendOtp(cookies, wa ? address.slice(3) : address, ip, lang, origin, wa ? 'whatsapp' : 'email', 'reset', id);
  }
  if (next.length < 10 || next.length > 128) return { success: false, error: 'weak' };
  const result = await verifyOtp(cookies, address, ip, code, 'reset', id);
  if (result !== 'success') return { success: false, error: result };
  const hash = await hashPassword(next);
  if (r)
    await client.batch(
      [
        {
          sql: 'DELETE FROM customer_identities WHERE customer_id=? AND EXISTS(SELECT 1 FROM customers WHERE id=? AND email_verified=0)',
          args: [id, id],
        },
        {
          sql: "UPDATE customers SET password_hash=?,email_verified=1,pending_email='',pending_email_expires_at=0 WHERE id=? AND email=?",
          args: [hash, id, address],
        },
        { sql: 'DELETE FROM customer_sessions WHERE customer_id=?', args: [id] },
        { sql: 'DELETE FROM customer_otps WHERE email=? OR instr(email,?)=1', args: [address, 'chg:' + id + ':'] },
      ],
      'write',
    );
  return { success: true };
}

export async function hasGoogleIdentity(id: string) {
  await ensureReady();
  return !!(
    await client.execute({
      sql: "SELECT 1 FROM customer_identities WHERE customer_id=? AND provider='google'",
      args: [id],
    })
  ).rows.length;
}
export async function unlinkGoogle(id: string) {
  return !!(
    await client.execute({
      sql: "DELETE FROM customer_identities WHERE provider='google' AND customer_id=? AND EXISTS (SELECT 1 FROM customers WHERE id=? AND (password_hash LIKE 'scrypt$%' OR (email_verified=1 AND email NOT LIKE 'wa:%')))",
      args: [id, id],
    })
  ).rowsAffected;
}

export async function startEmailChange(
  cookies: AstroCookies,
  id: string,
  current: string,
  raw: string,
  ip: string,
  lang: Lang,
  origin: string,
  password: string,
  resend = false,
  preview?: (code: string) => void,
) {
  const email = raw.trim().toLowerCase();
  if (current.startsWith('wa:') || !z.email().max(254).safeParse(email).success) return 'format';
  if (email === current.toLowerCase()) return 'same';
  if (
    !(await allowCustomerAttempts('chg:start', [
      [id, 8],
      [ip, 30],
    ]))
  )
    return 'limit';
  if (await hasGoogleIdentity(id)) return 'google';
  const token = cookies.get(CUSTOMER_COOKIE)?.value || '';
  if (!resend && !(await reauthenticate(id, token, password))) return 'wrong';
  const owner = id + ':' + hashSessionToken(token);
  if (
    resend &&
    !(
      await client.execute({
        sql: 'SELECT 1 FROM customers WHERE id=? AND pending_email=? AND pending_email_expires_at>? AND EXISTS(SELECT 1 FROM customer_otps WHERE email=? AND expires_at>?)',
        args: [id, email, Date.now(), 'chg:' + owner + ':' + email, Date.now()],
      })
    ).rows.length
  )
    return 'expired';
  const sent = await sendOtp(cookies, email, ip, lang, origin, 'email', 'chg', owner);
  if (!sent.success) return sent.error;
  const result = await client.execute({
    sql: 'UPDATE customers SET pending_email=?,pending_email_expires_at=? WHERE id=? AND email=? AND EXISTS(SELECT 1 FROM customer_sessions WHERE digest=? AND customer_id=?)',
    args: [email, Date.now() + 600000, id, current, hashSessionToken(token), id],
  });
  if (!result.rowsAffected) return 'unavailable';
  if ('devCode' in sent && sent.devCode) preview?.(sent.devCode);
  await notifyChange(current, lang, false, origin);
  return 'ok';
}

export async function confirmEmailChange(
  cookies: AstroCookies,
  id: string,
  ip: string,
  code: string,
  lang: Lang,
  origin: string,
) {
  const [r] = (
    await client.execute({
      sql: 'SELECT email,pending_email FROM customers WHERE id=? AND pending_email_expires_at>?',
      args: [id, Date.now()],
    })
  ).rows;
  if (!r?.pending_email) return 'expired';
  const email = String(r.pending_email);
  const result = await verifyOtp(
    cookies,
    email,
    ip,
    code,
    'chg',
    id + ':' + hashSessionToken(cookies.get(CUSTOMER_COOKIE)?.value || ''),
  );
  if (result !== 'success') return result;
  const changed = await rotate(
    cookies,
    id,
    "UPDATE OR IGNORE customers SET email=?,email_verified=1,pending_email='',pending_email_expires_at=0 WHERE id=? AND pending_email=? AND pending_email_expires_at>? AND NOT EXISTS (SELECT 1 FROM customer_identities WHERE customer_id=? AND provider='google')",
    [email, id, email, Date.now(), id],
  );
  if (!changed) return 'unavailable';
  await notifyChange(String(r.email), lang, true, origin);
  return 'ok';
}

export async function cancelEmailChange(id: string, cookies: AstroCookies) {
  await client.batch(
    [
      { sql: "UPDATE customers SET pending_email='',pending_email_expires_at=0 WHERE id=?", args: [id] },
      { sql: 'DELETE FROM customer_otps WHERE instr(email,?)=1', args: ['chg:' + id + ':'] },
    ],
    'write',
  );
  clearChallenge(cookies, 'chg');
}

export async function deleteAccount(id: string) {
  const tx = await client.transaction('write');
  let avatar = '',
    photos: string[] = [];
  try {
    const [r] = (await tx.execute({ sql: 'SELECT email,avatar_key FROM customers WHERE id=?', args: [id] })).rows;
    if (!r) return;
    avatar = String(r.avatar_key || '');
    photos = (
      await tx.execute({ sql: 'SELECT photos_json,photo_key FROM reviews WHERE customer_id=?', args: [id] })
    ).rows.flatMap(photoKeys);
    for (const table of ['reviews', 'favorites', 'customer_sessions', 'customer_addresses', 'customer_identities']) {
      await tx.execute({ sql: 'DELETE FROM ' + table + ' WHERE customer_id=?', args: [id] });
    }
    await tx.execute({
      sql: 'DELETE FROM customer_otps WHERE email=? OR instr(email,?)=1 OR instr(email,?)=1',
      args: [r.email, 'chg:' + id + ':', 'reset:' + id + ':'],
    });
    const alertContact = String(r.email ?? '').startsWith('wa:')
      ? String(r.email).slice(3)
      : String(r.email ?? '').trim().toLowerCase();
    if (alertContact) {
      await tx.execute({
        sql: 'DELETE FROM product_alerts WHERE lower(trim(contact_value))=?',
        args: [alertContact],
      });
    }
    await tx.execute({ sql: 'UPDATE orders SET customer_id=NULL,claimable=0 WHERE customer_id=?', args: [id] });
    await tx.execute({ sql: 'DELETE FROM customers WHERE id=?', args: [id] });
    await tx.commit();
  } finally {
    tx.close();
  }
  const cleaned = await Promise.allSettled([
    ...photos.map(async (key) => getStorage().del(key)),
    ...(avatar ? [avatarStorage.del(avatar)] : []),
  ]);
  if (cleaned.some((r) => r.status === 'rejected')) console.warn('Customer media cleanup incomplete');
}
