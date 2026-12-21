import { guestTracking } from './tracking-input';
import type { AstroCookies } from 'astro';
import { createHash } from 'node:crypto';
import { client, ensureReady } from '../db';
import { generateToken, hashPassword, verifyPassword, SESSION_TTL_MS, LOCK_MS } from './auth';

const key = 'irzano_customer';
const digest = (text: string) => createHash('sha256').update(text).digest('hex');

/** The customer session cookie name, shared with session-management code. */
export const CUSTOMER_COOKIE = key;
/** The stored digest for a raw session token (never store the token itself). */
export function hashSessionToken(token: string): string {
  return digest(token);
}

export interface CustomerProfile {
  id: string;
  email: string;
  verified: boolean;
  name: string;
  firstName: string;
  lastName: string;
  phone: string;
  avatarKey: string;
  locale: string;
  notifyOrder: boolean;
  notifyMarketing: boolean;
  pendingEmail: string;
  pendingEmailExpiresAt: number;
  hasPassword: boolean;
}

export async function customer(cookies: AstroCookies): Promise<CustomerProfile | null> {
  const token = cookies.get(key)?.value;
  if (!token) return null;
  await ensureReady();
  const [row] = (
    await client.execute({
      sql: `SELECT id,email,email_verified,display_name,first_name,last_name,phone,avatar_key,locale,
              notify_order,notify_marketing,pending_email,pending_email_expires_at,password_hash,last_seen_at
            FROM customers c JOIN customer_sessions s ON c.id=s.customer_id WHERE s.digest=? AND expires>?`,
      args: [digest(token), Date.now()],
    })
  ).rows;
  if (row && Number(row.last_seen_at) < Date.now() - 300_000) {
    await client.execute({sql:'UPDATE customer_sessions SET last_seen_at=? WHERE digest=?',args:[Date.now(),digest(token)]});
  }
  if (row?.pending_email && Number(row.pending_email_expires_at) <= Date.now()) {
    await client.execute({sql:"UPDATE customers SET pending_email='', pending_email_expires_at=0 WHERE id=? AND pending_email_expires_at<=?",args:[row.id,Date.now()]});
    row.pending_email = '';
  }
  return row
    ? {
        id: String(row.id),
        email: String(row.email),
        verified: row.email_verified === 1,
        name: String(row.display_name),
        firstName: String(row.first_name ?? ''),
        lastName: String(row.last_name ?? ''),
        phone: String(row.phone ?? ''),
        avatarKey: String(row.avatar_key ?? ''),
        locale: String(row.locale ?? ''),
        notifyOrder: row.notify_order !== 0,
        notifyMarketing: row.notify_marketing === 1,
        pendingEmail: String(row.pending_email ?? ''),
        pendingEmailExpiresAt: Number(row.pending_email_expires_at ?? 0),
        hasPassword: String(row.password_hash ?? '').startsWith('scrypt$'),
      }
    : null;
}

export async function logout(cookies: AstroCookies) {
  const token = cookies.get(key)?.value;
  if (token) {
    await ensureReady();
    await client.execute({ sql: 'DELETE FROM customer_sessions WHERE digest=?', args: [digest(token)] });
  }
  cookies.delete(key, { path: '/' });
}

/** Fixed windows, persisted across instances. Keys contain only opaque digests. */
export async function allowCustomerAttempts(scope: string, entries: [string, number][], windowMs = LOCK_MS) {
  await ensureReady();
  const now = Date.now();
  const [, ...limits] = await client.batch(
    [
      { sql: 'DELETE FROM customer_limits WHERE expires<=?', args: [now] },
      ...entries.map(([value], i) => ({
        sql: `INSERT INTO customer_limits(digest,attempts,expires) VALUES (?,1,?)
            ON CONFLICT(digest) DO UPDATE SET attempts=attempts+1 RETURNING attempts`,
        args: [digest(scope + ':' + i + ':' + value), now + windowMs],
      })),
    ],
    'write',
  );
  return limits.every((r, i) => Number(r.rows[0]?.attempts) <= entries[i][1]);
}

/** Legacy passwords are supported for sign-in only. New registrations prove mailbox control. */
export async function authenticate(cookies: AstroCookies, email: string, password: string, ip: string, agent = '') {
  if (
    !(await allowCustomerAttempts('password', [
      [email, 6],
      [ip, 60],
    ]))
  )
    return 'limit';
  const [row] = (await client.execute({ sql: 'SELECT id,password_hash FROM customers WHERE email=?', args: [email] }))
    .rows;
  const stored = String(row?.password_hash ?? '');
  if (!stored.startsWith('scrypt$')) {
    await hashPassword(password);
    return 'invalid';
  }
  if (!(await verifyPassword(password, stored))) return 'invalid';
  // The legacy password may have been retired while the scrypt operation ran.
  const active = await startCustomerSession(cookies, String(row.id), email, stored, agent);
  return active ? 'success' : 'invalid';
}

export async function startCustomerSession(
  cookies: AstroCookies,
  id: string,
  email: string,
  passwordHash?: string,
  agent = '',
) {
  const now = Date.now();
  const token = generateToken();
  const old = cookies.get(key)?.value;
  const results = await client.batch(
    [
      { sql: 'DELETE FROM customer_sessions WHERE expires<=? OR digest=?', args: [now, old ? digest(old) : ''] },
      { sql: 'DELETE FROM customer_limits WHERE digest=?', args: [digest('password:0:' + email)] },
      {
        sql: `INSERT INTO customer_sessions(digest,customer_id,expires,created_at,agent)
            SELECT ?,id,?,?,? FROM customers WHERE id=? AND email=? AND (? IS NULL OR password_hash=?)`,
        args: [digest(token), now + SESSION_TTL_MS, now, agent.slice(0, 200), id, email, passwordHash ?? null, passwordHash ?? null],
      },
      {
        sql: `UPDATE orders SET customer_id=? WHERE claimable=1 AND customer_id IS NULL
            AND (
              (lower(trim(contact))=? AND substr(?,1,3)<>'wa:')
              OR (substr(?,1,4)='wa:+' AND phone=substr(?,4))
            )
            AND EXISTS (SELECT 1 FROM customer_sessions s JOIN customers c ON c.id=s.customer_id
                        WHERE s.digest=? AND c.email_verified=1 AND c.email=?)`,
        args: [id, email, email, email, email, digest(token), email],
      },
    ],
    'write',
  );
  if (!results[2].rowsAffected) return null;
  cookies.set(key, token, {
    httpOnly: true,
    secure: import.meta.env.PROD,
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_TTL_MS / 1000,
  });
  return { claimed: results[3].rowsAffected };
}

/** Conditional update prevents a second claimant from taking an already-owned order. */
export async function claimOrder(customerId: string, code: string, phone4: string, productId?: string) {
  const input = guestTracking.safeParse({ code, phone4 });
  if (!input.success) return false;
  if (
    !(await allowCustomerAttempts('claim', [
      [customerId, 8],
      [input.data.code, 5],
    ]))
  )
    return false;
  const result = await client.execute({
    sql: `UPDATE orders SET customer_id=? WHERE claimable=1 AND customer_id IS NULL AND code=? AND substr(phone,-4)=?
          AND (? IS NULL OR (status='delivered' AND EXISTS (
            SELECT 1 FROM order_items i WHERE i.order_id=orders.id AND i.product_id=?
          )))`,
    args: [customerId, input.data.code, input.data.phone4, productId ?? null, productId ?? null],
  });
  return result.rowsAffected === 1;
}

export async function favorites(id: string) {
  return (
    await client.execute({
      sql: "SELECT product_id FROM favorites JOIN products ON products.id=favorites.product_id WHERE customer_id=? AND products.status='published' ORDER BY favorites.created_at DESC",
      args: [id],
    })
  ).rows.map((row) => String(row.product_id));
}

export const SKIN_PROFILES = ['', 'dry', 'oily', 'combination', 'sensitive', 'hair'] as const;
export type SkinProfile = (typeof SKIN_PROFILES)[number];

export function normalizeSkinProfile(raw: string): SkinProfile {
  return (SKIN_PROFILES as readonly string[]).includes(raw) ? (raw as SkinProfile) : '';
}

export async function canReviewProduct(customerId: string, productId: string): Promise<boolean> {
  await ensureReady();
  const res = await client.execute({
    sql: `SELECT 1 FROM orders o JOIN order_items i ON o.id=i.order_id
          WHERE o.customer_id=? AND i.product_id=? AND o.status='delivered' LIMIT 1`,
    args: [customerId, productId],
  });
  return res.rows.length > 0;
}

export async function review(
  id: string,
  product: string,
  rating: number,
  body: string,
  skinProfile: SkinProfile = '',
  photoKey = '',
) {
  const safeProfile = normalizeSkinProfile(skinProfile);
  const safePhoto = photoKey.startsWith('u/reviews/') ? photoKey : '';
  const result = await client.execute({
    sql: `INSERT INTO reviews (customer_id,product_id,rating,body,skin_profile,photo_key,created_at)
      SELECT ?,?,?,?,?,?,? WHERE EXISTS (
        SELECT 1 FROM orders o JOIN order_items i ON o.id=i.order_id
        WHERE o.customer_id=? AND i.product_id=? AND o.status='delivered'
      ) ON CONFLICT(customer_id,product_id) DO UPDATE SET
        rating=excluded.rating,
        body=excluded.body,
        skin_profile=excluded.skin_profile,
        photo_key=CASE WHEN excluded.photo_key <> '' THEN excluded.photo_key ELSE reviews.photo_key END,
        created_at=excluded.created_at`,
    args: [id, product, rating, body, safeProfile, safePhoto, Date.now(), id, product],
  });
  return result.rowsAffected > 0;
}
