import type { AstroCookies } from 'astro';
import { createHash, createHmac, createPublicKey, verify, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { client, ensureReady } from '../db';
import { generateToken } from './auth';
import { formatPersonName } from './customer-input';

export const providers = ['google'] as const;
type Provider = (typeof providers)[number];
const digest = (value: string) => createHash('sha256').update(value).digest('base64url');
const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
const decode = (value: string): unknown => JSON.parse(Buffer.from(value, 'base64url').toString());
const env = (key: string) => String(process.env[key] ?? (import.meta.env.DEV ? import.meta.env[key] : undefined) ?? '').trim();
const subjectSchema = z.string().min(1).max(255);
const emailSchema = z.email().max(254).toLowerCase();

const urls = {
  google: {
    authorize: 'https://accounts.google.com/o/oauth2/v2/auth',
    token: 'https://oauth2.googleapis.com/token',
    jwks: 'https://www.googleapis.com/oauth2/v3/certs',
  },
};

export function config(provider: string | undefined, origin: string) {
  if (provider !== 'google') return null;
  const local = import.meta.env.DEV && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
  if (!local && (!origin.startsWith('https://') || origin !== env('SITE_URL').replace(/\/$/, ''))) return null;
  const id = env('GOOGLE_CLIENT_ID');
  const secret = env('GOOGLE_CLIENT_SECRET');
  if (!id || !secret) return null;
  return {
    provider: provider as Provider,
    id,
    secret,
    callback: origin + '/api/social/' + provider,
    ...urls[provider],
  };
}
type Config = NonNullable<ReturnType<typeof config>>;
const mac = (cfg: Config, value: string) =>
  createHmac('sha256', cfg.secret)
    .update(cfg.callback + ':' + value)
    .digest('base64url');
export const oauthState = (cfg: Config, cookie: string) => mac(cfg, 'state:' + cookie);
export const safeEqual = (a: string, b: string) => timingSafeEqual(Buffer.from(digest(a)), Buffer.from(digest(b)));
const nonce = (verifier: string) => digest('nonce:' + verifier);

export function safeAuthNext(raw: string, fallback: string): string {
  const next = raw.trim();
  if (
    next.length <= 512 &&
    /^\/(?:(?:ru|en)(?:\/|$))?(?:checkout|basket|account(?:\/[\w-]+)?|catalog|brands|brand\/[\w%-]+|guide\/[\w%-]+|product\/[\w%-]+|routine|in-baku|about)?\/?(?:\?[^#\s\\]*)?(?:#reviews)?$/.test(
      next,
    ) &&
    !next.startsWith('//') &&
    !next.includes('://')
  ) {
    return next || fallback;
  }
  return fallback;
}

export function authorization(cfg: Config, state: string, verifier: string) {
  const url = new URL(cfg.authorize);
  url.search = new URLSearchParams({
    state,
    client_id: cfg.id,
    redirect_uri: cfg.callback,
    response_type: 'code',
    scope: 'openid email profile',
    prompt: 'select_account',
    nonce: nonce(verifier),
    code_challenge: digest(verifier),
    code_challenge_method: 'S256',
  }).toString();
  return url.href;
}

async function json(url: string, init: RequestInit = {}) {
  const res = await fetch(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error('social_unavailable');
  return res.json() as Promise<unknown>;
}

function profileName(raw: unknown): string {
  if (typeof raw !== 'string' || /[@<>]/.test(raw)) return '';
  return formatPersonName(
    raw
      .replace(/[\p{C}]/gu, '')
      .trim()
      .slice(0, 100),
  );
}

const jwksSchema = z.object({
  keys: z.array(
    z.object({
      kid: z.string(),
      kty: z.string(),
      use: z.string().optional(),
      alg: z.string().optional(),
      n: z.string().optional(),
      e: z.string().optional(),
    }),
  ),
});
type JwkKey = z.infer<typeof jwksSchema>['keys'][number];
const JWKS_TTL_MS = 60 * 60 * 1000;
const jwksCache = new Map<string, { keys: JwkKey[]; expiresAt: number }>();

async function findRsaJwk(jwksUrl: string, kid: string): Promise<JwkKey | undefined> {
  const cached = jwksCache.get(jwksUrl);
  if (cached && cached.expiresAt > Date.now()) {
    const hit = cached.keys.find(
      (k) => k.kid === kid && k.kty === 'RSA' && (!k.use || k.use === 'sig') && (!k.alg || k.alg === 'RS256'),
    );
    if (hit) return hit;
  }
  // Only fetch the issuer's configured JWKS. Never follow a key URL from the JWT.
  const parsed = jwksSchema.parse(await json(jwksUrl));
  jwksCache.set(jwksUrl, { keys: parsed.keys, expiresAt: Date.now() + JWKS_TTL_MS });
  return parsed.keys.find(
    (k) => k.kid === kid && k.kty === 'RSA' && (!k.use || k.use === 'sig') && (!k.alg || k.alg === 'RS256'),
  );
}

/** Clears cached JWKS keys (useful in unit tests with mocked issuers). */
export function clearJwksCache(): void {
  jwksCache.clear();
}

async function oidcProfile(cfg: Config, raw: string, verifier: string) {
  const parts = raw.split('.');
  if (parts.length !== 3) throw new Error('id_token');
  const head = z.object({ alg: z.literal('RS256'), kid: z.string().min(1) }).parse(decode(parts[0]));
  const key = await findRsaJwk(cfg.jwks, head.kid);
  if (
    !key?.n ||
    !key.e ||
    !verify(
      'RSA-SHA256',
      Buffer.from(parts[0] + '.' + parts[1]),
      createPublicKey({ key: { kty: 'RSA', n: key.n, e: key.e }, format: 'jwk' }),
      Buffer.from(parts[2], 'base64url'),
    )
  )
    throw new Error('signature');
  const claims = z
    .object({
      iss: z.string(),
      aud: z.string(),
      azp: z.string().optional(),
      sub: subjectSchema,
      exp: z.number(),
      iat: z.number(),
      nbf: z.number().optional(),
      nonce: z.string(),
      email: z.string().optional(),
      email_verified: z.union([z.boolean(), z.string()]).optional(),
      name: z.string().optional(),
      given_name: z.string().optional(),
      family_name: z.string().optional(),
    })
    .parse(decode(parts[1]));
  const issuers = ['https://accounts.google.com', 'accounts.google.com'];
  const now = Math.floor(Date.now() / 1000);
  if (
    !issuers.includes(claims.iss) ||
    claims.aud !== cfg.id ||
    (claims.azp && claims.azp !== cfg.id) ||
    claims.exp <= now ||
    claims.iat > now + 60 ||
    claims.iat < now - 660 ||
    (claims.nbf ?? 0) > now + 60 ||
    !safeEqual(claims.nonce, nonce(verifier))
  )
    throw new Error('claims');
  const verified = claims.email_verified === true;
  return {
    subject: claims.sub,
    name: profileName(claims.name),
    firstName: profileName(claims.given_name).slice(0, 60),
    lastName: profileName(claims.family_name).slice(0, 60),
    email: emailSchema.safeParse(claims.email).data ?? null,
    verified,
  };
}

export async function profile(cfg: Config, code: string, verifier: string) {
  const token = await json(cfg.token, {
    method: 'POST',
    body: new URLSearchParams({
      client_id: cfg.id,
      client_secret: cfg.secret,
      redirect_uri: cfg.callback,
      grant_type: 'authorization_code',
      code,
      code_verifier: verifier,
    }),
  });
  return oidcProfile(cfg, z.object({ id_token: z.string().min(1) }).parse(token).id_token, verifier);
}

type Identity = { provider: Provider; subject: string; name?: string; firstName?: string; lastName?: string };
/** A verified OIDC assertion or a freshly consumed email/WhatsApp OTP is required for this entry point. */
export async function verifiedCustomer(email: string, identity?: Identity) {
  await ensureReady();
  const tx = await client.transaction('write');
  try {
    const [prior] = (await tx.execute({ sql: 'SELECT id,email_verified FROM customers WHERE email=?', args: [email] }))
      .rows;
    const id = prior ? String(prior.id) : generateToken();
    const firstName = profileName(identity?.firstName).slice(0, 60);
    const lastName = profileName(identity?.lastName).slice(0, 60);
    const name = profileName(identity?.name) || [firstName, lastName].filter(Boolean).join(' ');
    const waPhone = email.startsWith('wa:+') ? email.slice(3) : '';
    if (!prior) {
      await tx.execute({
        sql: `INSERT INTO customers(id,email,password_hash,created_at,email_verified,display_name,first_name,last_name,phone)
        VALUES (?,?,'passwordless',?,1,?,?,?,?)`,
        args: [id, email, Date.now(), name, firstName, lastName, waPhone],
      });
    } else {
      // Pre-verification passwords, identities and sessions could have been created by a different person.
      if (prior.email_verified !== 1) {
        await tx.execute({ sql: 'DELETE FROM customer_sessions WHERE customer_id=?', args: [id] });
        await tx.execute({ sql: 'DELETE FROM customer_identities WHERE customer_id=?', args: [id] });
        await tx.execute({
          sql: "UPDATE customers SET password_hash='passwordless',email_verified=1 WHERE id=?",
          args: [id],
        });
      }
      if (name)
        await tx.execute({
          sql: "UPDATE customers SET display_name=? WHERE id=? AND display_name=''",
          args: [name, id],
        });
      if (firstName)
        await tx.execute({
          sql: "UPDATE customers SET first_name=? WHERE id=? AND first_name=''",
          args: [firstName, id],
        });
      if (lastName)
        await tx.execute({
          sql: "UPDATE customers SET last_name=? WHERE id=? AND last_name=''",
          args: [lastName, id],
        });
      if (waPhone)
        await tx.execute({
          sql: "UPDATE customers SET phone=? WHERE id=? AND phone=''",
          args: [waPhone, id],
        });
    }
    if (identity && (!prior || prior.email_verified !== 1)) {
      await tx.execute({
        sql: 'INSERT INTO customer_identities(provider,subject,customer_id) VALUES (?,?,?) ON CONFLICT(provider,subject) DO NOTHING',
        args: [identity.provider, identity.subject, id],
      });
      const [owner] = (
        await tx.execute({
          sql: 'SELECT customer_id FROM customer_identities WHERE provider=? AND subject=?',
          args: [identity.provider, identity.subject],
        })
      ).rows;
      if (owner?.customer_id !== id) throw new Error('identity_conflict');
    }
    await tx.commit();
    return { id, email, registered: !prior };
  } finally {
    tx.close();
  }
}

export async function socialCustomer(
  provider: Provider,
  subject: string,
  email: string | null,
  verified = false,
  name = '',
  firstName = '',
  lastName = '',
) {
  await ensureReady();
  const [found] = (
    await client.execute({
      sql: `SELECT c.id,c.email,c.email_verified FROM customer_identities i JOIN customers c ON i.customer_id=c.id
         WHERE provider=? AND subject=?`,
      args: [provider, subject],
    })
  ).rows;
  if (found) {
    // A returning subject survives provider email changes. Legacy identities may sign in
    // but do not inherit proof of a mailbox unless the provider attests that exact address.
    if (found.email_verified !== 1 && verified && found.email === email && email) {
      return verifiedCustomer(email, { provider, subject, name, firstName, lastName });
    }
    // Hydrate empty display/first/last names for returning verified Google users without overwriting edits.
    if (found.email_verified === 1 && (name || firstName || lastName)) {
      const cleanFirst = profileName(firstName).slice(0, 60);
      const cleanLast = profileName(lastName).slice(0, 60);
      const cleanName = profileName(name) || [cleanFirst, cleanLast].filter(Boolean).join(' ');
      if (cleanName)
        await client.execute({
          sql: "UPDATE customers SET display_name=? WHERE id=? AND display_name=''",
          args: [cleanName, String(found.id)],
        });
      if (cleanFirst)
        await client.execute({
          sql: "UPDATE customers SET first_name=? WHERE id=? AND first_name=''",
          args: [cleanFirst, String(found.id)],
        });
      if (cleanLast)
        await client.execute({
          sql: "UPDATE customers SET last_name=? WHERE id=? AND last_name=''",
          args: [cleanLast, String(found.id)],
        });
    }
    return { id: String(found.id), email: String(found.email), registered: false };
  }
  if (!verified || !email) return null;
  if (
    (await client.execute({ sql: 'SELECT 1 FROM customers WHERE email=? AND email_verified=1', args: [email] })).rows
      .length
  )
    return null;
  return verifiedCustomer(email, { provider, subject, name, firstName, lastName });
}

const pendingKey = 'irzano_pending_identity';
const pendingPath = '/api/customer';
export function pendingIdentity(cookies: AstroCookies, cfg: Config, subject: string, email: string | null) {
  const payload = encode([cfg.provider, subject, email ? mac(cfg, 'email:' + email) : '', Date.now()]);
  cookies.set(pendingKey, payload + '.' + mac(cfg, 'pending:' + payload), {
    httpOnly: true,
    path: pendingPath,
    sameSite: 'lax',
    secure: import.meta.env.PROD,
    maxAge: 600,
  });
}

export function takeIdentity(cookies: AstroCookies, origin: string, email: string): Identity | undefined {
  const raw = cookies.get(pendingKey)?.value;
  if (!raw) return;
  cookies.delete(pendingKey, { path: pendingPath });
  try {
    const [payload, sig] = raw.split('.');
    const [provider, subject, mail, time] = z
      .tuple([z.enum(providers), subjectSchema, z.string(), z.number()])
      .parse(decode(payload));
    const cfg = config(provider, origin);
    if (
      cfg &&
      sig &&
      safeEqual(sig, mac(cfg, 'pending:' + payload)) &&
      Date.now() - time < 600000 &&
      (!mail || safeEqual(mail, mac(cfg, 'email:' + email)))
    )
      return { provider, subject };
  } catch {
    // Invalid or stale linking metadata cannot prevent independent OTP sign-in.
  }
}
