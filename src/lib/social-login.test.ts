import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { generateKeyPairSync, sign } from 'node:crypto';
import type { AstroCookies } from 'astro';
import { client } from '../db';
import { GET, POST } from '../pages/api/social/[provider]';
import { POST as auth } from '../pages/api/customer';
import { clearJwksCache, config, profile, safeAuthNext, socialCustomer, verifiedCustomer } from './social-login';
import { buildWhatsappCloudPayload, getAuthReadiness } from './whatsapp-provider';
import { unlinkGoogle, hasGoogleIdentity } from './customer-security';
import { claimOrder, customer, startCustomerSession } from './customer';
import { normalizeWhatsappPhone, sendOtp, verifyOtp } from './customer-otp';

vi.mock('../db', async () => {
  const { createClient } = await import('@libsql/client');
  const { migrate } = await import('../db/migrate');
  const client = createClient({ url: ':memory:' });
  await migrate(client);
  return { client, ensureReady: async () => {} };
});

const origin = 'https://example.test';
const loopback = 'http://127.0.0.1:4325';
const localEmail = 'test@example.test';
const ip = '127.0.0.1';
const signing = generateKeyPairSync('rsa', { modulusLength: 2048 });
const apple = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const key = { kid: 'test', alg: 'RS256', use: 'sig', ...signing.publicKey.export({ format: 'jwk' }) };
const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
const token = (nonce: string, email: string, apple = false) => {
  const now = Math.floor(Date.now() / 1000);
  const data =
    encode({ alg: 'RS256', kid: 'test' }) +
    '.' +
    encode({
      iss: apple ? 'https://appleid.apple.com' : 'https://accounts.google.com',
      aud: 'test-id',
      iat: now,
      exp: now + 120,
      sub: 'sub123',
      email,
      nonce,
      email_verified: apple ? 'true' : true,
      name: 'Test Customer',
      given_name: 'Leyla',
      family_name: 'Huseynova',
    });
  return data + '.' + sign('sha256', Buffer.from(data), signing.privateKey).toString('base64url');
};

function jar() {
  const values = new Map<string, string>();
  return {
    get: (k: string) => ({ value: values.get(k) }),
    has: (k: string) => values.has(k),
    set: (k: string, v: string) => values.set(k, v),
    delete: (k: string) => values.delete(k),
  } as unknown as AstroCookies;
}

beforeEach(async () => {
  clearJwksCache();
  vi.stubEnv('SITE_URL', origin);
  vi.stubEnv('AUTH_DEV_OTP_PREVIEW', '1');
  vi.stubEnv('TURSO_DATABASE_URL', 'file:local.db');
  vi.stubEnv('RESEND_API_KEY', '');
  vi.stubEnv('AUTH_EMAIL_WEBHOOK_URL', '');
  for (const provider of ['GOOGLE', 'FACEBOOK', 'APPLE']) {
    vi.stubEnv(provider + '_CLIENT_ID', 'test-id');
    vi.stubEnv(provider + '_CLIENT_SECRET', 'test-secret');
  }
  vi.stubEnv('APPLE_PRIVATE_KEY', apple.privateKey.export({ format: 'pem', type: 'pkcs8' }).toString());
  vi.stubEnv('APPLE_TEAM_ID', 'team');
  vi.stubEnv('APPLE_KEY_ID', 'key');
  await client.executeMultiple(
    'DELETE FROM customer_otps; DELETE FROM customer_sessions; DELETE FROM customer_limits; DELETE FROM customer_identities; DELETE FROM order_items; DELETE FROM orders; DELETE FROM customers;',
  );
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const post = async (cookies: AstroCookies, data: Record<string, string>, url = loopback) => {
  const endpoint = new URL('/api/customer', url);
  const request = new Request(endpoint, {
    method: 'POST',
    headers: { accept: 'application/json' },
    body: new URLSearchParams(data),
  });
  return (await auth({ url: endpoint, request, cookies, clientAddress: ip } as never)).json();
};

describe('social sign-in', () => {
  it('uses a registered origin or the loopback development origin', () => {
    expect(config('google', loopback)?.callback).toBe(loopback + '/api/social/google');
    expect(config('google', origin + '.test')).toBeNull();
    expect(config('instagram', origin)).toBeNull();
    vi.stubEnv('GOOGLE_CLIENT_SECRET', '');
    vi.stubEnv('APPLE_PRIVATE_KEY', '');
    expect(config('google', origin)).toBeNull();
    expect(config('apple', origin)).toBeNull();
  });
  it('disables removed social providers (apple and facebook)', () => {
    expect(config('apple', origin)).toBeNull();
    expect(config('facebook', origin)).toBeNull();
  });
  it.each(['google'] as const)('completes %s, preserves checkout and rejects replay', async (provider) => {
    const cookies = jar();
    const loginOrigin = origin;
    const url = new URL(loginOrigin + '/api/social/' + provider);
    const request = new Request(url, {
      method: 'POST',
      body: new URLSearchParams({ lang: 'en', next: '/en/checkout' }),
    });
    const ctx = { url, params: { provider }, cookies, request };
    const initial = await POST(ctx as never);
    const authorize = new URL(initial.headers.get('location')!);
    expect(authorize.searchParams.get('redirect_uri')).toEqual(url.href);
    expect(authorize.searchParams.get('code_challenge_method')).toBe('S256');
    expect(authorize.searchParams.get('prompt')).toBe('select_account');
    const email = provider + '@example.test';
    const mock = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({
          access_token: 'fake',
          id_token: token(authorize.searchParams.get('nonce')!, email, false),
        }),
      )
      .mockResolvedValueOnce(Response.json({ keys: [key], id: 'sub123', email }));
    vi.stubGlobal('fetch', mock);
    expect((await GET(ctx as never)).headers.get('location')).toContain('error=social');
    expect(mock).not.toHaveBeenCalled();
    const params = new URLSearchParams({ code: 'fake', state: authorize.searchParams.get('state')! });
    url.search = params.toString();
    const location = (await GET(ctx as never)).headers.get('location')!;
    expect(location).toEqual('/en/checkout?registered=1');
    const user = await customer(cookies);
    expect(user?.email).toBe(email);
    expect(user?.verified).toBe(true);
    expect(user?.firstName).toBe('Leyla');
    expect(user?.lastName).toBe('Huseynova');
    expect((await socialCustomer(provider, 'sub123', null))?.id).toBe(user?.id);
    expect((await GET(ctx as never)).headers.get('location')).toContain('error=social');
    expect(mock).toHaveBeenCalledTimes(2);
  });
  it('handles Google consent cancellation cleanly and allows Accounts CSP form-action', async () => {
    const cfg = JSON.parse(readFileSync(resolve(process.cwd(), 'vercel.json'), 'utf8'));
    const allHeaders = cfg.headers.find((h: { source: string }) => h.source === '/(.*)')?.headers ?? [];
    const csp = allHeaders.find((h: { key: string }) => h.key === 'Content-Security-Policy')?.value ?? '';
    expect(csp).toContain("form-action 'self' https://accounts.google.com");

    const cookies = jar();
    const url = new URL(origin + '/api/social/google');
    const request = new Request(url, { method: 'POST', body: new URLSearchParams({ lang: 'az', next: '/checkout/' }) });
    const ctx = { url, params: { provider: 'google' }, cookies, request };
    const authUrl = new URL((await POST(ctx as never)).headers.get('location')!);
    url.search = new URLSearchParams({ error: 'access_denied', state: authUrl.searchParams.get('state')! }).toString();
    const cancelled = (await GET(ctx as never)).headers.get('location')!;
    expect(cancelled).toContain('error=cancelled');
    expect(safeAuthNext('/en/checkout/', '/en/account')).toBe('/en/checkout/');
    expect(safeAuthNext('//evil.example/steal', '/account')).toBe('/account');
    expect(safeAuthNext('https://evil.example', '/account')).toBe('/account');
  });
  it('caches Google JWKS keys across repeated token verifications', async () => {
    const mock = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ id_token: token('n1', localEmail) }))
      .mockResolvedValueOnce(Response.json({ keys: [key] }))
      .mockResolvedValueOnce(Response.json({ id_token: token('n2', localEmail) }));
    vi.stubGlobal('fetch', mock);
    const cfg = config('google', origin)!;
    // Both fail nonce check AFTER signature verification; JWKS should only be fetched once!
    await expect(profile(cfg, 'c1', 'v1')).rejects.toThrow('claims');
    await expect(profile(cfg, 'c2', 'v2')).rejects.toThrow('claims');
    expect(mock).toHaveBeenCalledTimes(3);
  });
  it('links the verified session owner and protects the last sign-in method', async () => {
    const cookies = jar();
    const member = await verifiedCustomer(localEmail);
    await startCustomerSession(cookies, member.id, localEmail);
    const url = new URL('/api/social/google', origin);
    const request = new Request(url, { method: 'POST', body: new URLSearchParams({ intent: 'link', lang: 'en' }) });
    const ctx = { url, request, cookies, params: { provider: 'google' } };
    const authURL = new URL((await POST(ctx as never)).headers.get('location')!);
    const mock = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ id_token: token(authURL.searchParams.get('nonce')!, localEmail) }))
      .mockResolvedValueOnce(Response.json({ keys: [key] }));
    vi.stubGlobal('fetch', mock);
    url.search = new URLSearchParams({ code: 'mock', state: authURL.searchParams.get('state')! }).toString();
    expect((await GET(ctx as never)).headers.get('location')).toContain('ok=linked');
    expect(await hasGoogleIdentity(member.id)).toBe(true);
    await client.execute({ sql: 'UPDATE customers SET email_verified=0 WHERE id=?', args: [member.id] });
    expect(await unlinkGoogle(member.id)).toBe(false);
    await client.execute({ sql: 'UPDATE customers SET email_verified=1 WHERE id=?', args: [member.id] });
    expect(await unlinkGoogle(member.id)).toBe(true);
    expect(await hasGoogleIdentity(member.id)).toBe(false);
  });
  it('allows passwordless accounts with older sessions to link matching verified Google email', async () => {
    const cookies = jar();
    const member = await verifiedCustomer(localEmail);
    await startCustomerSession(cookies, member.id, localEmail);
    // Simulate a session older than the 5-minute reauth window.
    await client.execute({
      sql: 'UPDATE customer_sessions SET created_at=? WHERE customer_id=?',
      args: [Date.now() - 600_000, member.id],
    });
    const url = new URL('/api/social/google', origin);
    const request = new Request(url, { method: 'POST', body: new URLSearchParams({ intent: 'link', lang: 'az' }) });
    const ctx = { url, request, cookies, params: { provider: 'google' } };
    const authURL = new URL((await POST(ctx as never)).headers.get('location')!);
    expect(authURL.hostname).toBe('accounts.google.com');
    const mock = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ id_token: token(authURL.searchParams.get('nonce')!, localEmail) }))
      .mockResolvedValueOnce(Response.json({ keys: [key] }));
    vi.stubGlobal('fetch', mock);
    url.search = new URLSearchParams({ code: 'mock', state: authURL.searchParams.get('state')! }).toString();
    expect((await GET(ctx as never)).headers.get('location')).toContain('ok=linked');
    expect(await hasGoogleIdentity(member.id)).toBe(true);
  });

  it('rejects an invalid nonce even if the issuer signed the token', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(Response.json({ id_token: token('bad', localEmail) }))
        .mockResolvedValueOnce(Response.json({ keys: [key] })),
    );
    await expect(profile(config('google', origin)!, 'code', 'unrelated')).rejects.toThrow('claims');
  });
  it('rejects forged OIDC signatures before using any user data', async () => {
    const [head, body] = token('nonce', localEmail, false).split('.');
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(Response.json({ id_token: head + '.' + body + '.invalid' }))
        .mockResolvedValueOnce(Response.json({ keys: [key] })),
    );
    await expect(profile(config('google', origin)!, 'code', 'unrelated')).rejects.toThrow('signature');
  });
  it('keeps returning legacy provider identities separate from changed email addresses', async () => {
    await client.execute(
      "INSERT INTO customers(id,email,password_hash,created_at) VALUES ('old','known@example.test','social-only',1)",
    );
    await client.execute(
      "INSERT INTO customer_identities(provider,subject,customer_id) VALUES ('google','legacy','old')",
    );
    expect(await socialCustomer('google', 'legacy', 'changed@example.test', true)).toMatchObject({
      id: 'old',
      email: 'known@example.test',
    });
    expect((await client.execute("SELECT email_verified FROM customers WHERE id='old'")).rows[0].email_verified).toBe(
      0,
    );
  });
  it('requires a verified identity and retires unverified credentials and old sessions', async () => {
    await client.execute(
      "INSERT INTO customers(id,email,password_hash,created_at) VALUES ('known','known@example.test','unused',1)",
    );
    const old = jar();
    await startCustomerSession(old, 'known', 'known@example.test');
    expect(await socialCustomer('google', 'new', 'known@example.test')).toBeNull();
    expect((await socialCustomer('google', 'new', 'known@example.test', true))?.id).toBe('known');
    expect(await customer(old)).toBeNull();
    expect((await client.execute('SELECT password_hash FROM customers')).rows[0].password_hash).toBe('passwordless');
    expect((await socialCustomer('google', 'new', 'changed@example.test', true))?.id).toBe('known');
  });
});

describe('one-time codes and guest orders', () => {
  it('normalizes and verifies a 6-digit WhatsApp OTP login, populates phone and claims guest orders', async () => {
    expect(normalizeWhatsappPhone('050 123-45-67')).toBe('+994501234567');
    expect(normalizeWhatsappPhone('+994 55 987 65 43')).toBe('+994559876543');
    expect(normalizeWhatsappPhone('123')).toBeNull();
    await client.execute(
      "INSERT INTO orders(id,code,customer_name,phone,contact,created_at,updated_at) VALUES ('wa_o','IRZ-555111','Guest','+994501234567','',1,1)",
    );
    const cookies = jar();
    const sent = await post(cookies, { action: 'otp-send', channel: 'whatsapp', phone: '050 123 45 67' });
    expect(sent.success).toBe(true);
    expect(sent.devCode).toMatch(/^\d{6}$/);
    const verified = await post(cookies, {
      action: 'otp-verify',
      channel: 'whatsapp',
      phone: '+994501234567',
      code: sent.devCode,
    });
    expect(verified).toMatchObject({ success: true, registered: true, claimed: 1 });
    const user = await customer(cookies);
    expect(user?.email).toBe('wa:+994501234567');
    expect(user?.phone).toBe('+994501234567');
    expect(user?.verified).toBe(true);
  });
  it('builds Meta Authentication COPY_CODE template payloads and reports safe readiness', () => {
    vi.stubEnv('WHATSAPP_OTP_TEMPLATE', 'irzano_otp');
    vi.stubEnv('WHATSAPP_OTP_TEMPLATE_BUTTON', '1');
    vi.stubEnv('WHATSAPP_OTP_TEMPLATE_LANG', 'en_US');
    const payload = buildWhatsappCloudPayload('+994501234567', '123456', 'Code 123456', 'az') as {
      type: string;
      template: { name: string; language: { code: string }; components: Array<{ type: string; sub_type?: string }> };
    };
    expect(payload.type).toBe('template');
    expect(payload.template.name).toBe('irzano_otp');
    expect(payload.template.language.code).toBe('en_US');
    expect(payload.template.components.map((c) => c.type)).toEqual(['body', 'button']);
    expect(payload.template.components[1].sub_type).toBe('url');

    vi.stubEnv('WHATSAPP_CLOUD_TOKEN', '');
    vi.stubEnv('WHATSAPP_PHONE_NUMBER_ID', '');
    vi.stubEnv('WHATSAPP_OTP_WEBHOOK_URL', '');
    const readiness = getAuthReadiness(origin);
    expect(readiness.google.configured).toBe(true);
    expect(readiness.whatsapp.configured).toBe(false);
    expect(readiness.whatsapp.missingEnv).toContain('WHATSAPP_CLOUD_TOKEN');
    expect(JSON.stringify(readiness)).not.toContain('test-secret');
  });
  it('accepts a code once in the issuing browser, enforces cooldown and restores guest orders by exact email', async () => {
    await client.execute(
      "INSERT INTO orders(id,code,customer_name,phone,contact,created_at,updated_at) VALUES ('o','IRZ-123456','Test','0000','TEST@example.test',1,1)",
    );
    const cookies = jar();
    const sent = await post(cookies, { action: 'otp-send', email: localEmail });
    expect(sent.devCode).toMatch(/^\d{6}$/);
    expect((await post(cookies, { action: 'otp-send', email: localEmail })).error).toBe('limit');
    expect(await verifyOtp(jar(), localEmail, ip, sent.devCode)).toBe('invalid');
    expect(await post(cookies, { action: 'otp-verify', email: localEmail, code: sent.devCode })).toMatchObject({
      success: true,
      registered: true,
      claimed: 1,
    });
    expect(await verifyOtp(cookies, localEmail, ip, sent.devCode)).toBe('invalid');
    expect((await customer(cookies))?.verified).toBe(true);
  });
  it('rejects expired codes and any code after five mistakes', async () => {
    const cookies = jar();
    const sent = await post(cookies, { action: 'otp-send', email: localEmail });
    const wrong = sent.devCode === '000000' ? '000001' : '000000';
    for (let i = 0; i < 5; i++) expect(await verifyOtp(cookies, localEmail, ip, wrong)).toBe('invalid');
    expect(await verifyOtp(cookies, localEmail, ip, sent.devCode)).toBe('invalid');
    await client.execute('UPDATE customer_otps SET attempts=0,expires_at=1');
    expect(await verifyOtp(cookies, localEmail, ip, sent.devCode)).toBe('invalid');
  });
  it('never allows a dev code on external origins or production', async () => {
    vi.stubEnv('AUTH_EMAIL_FROM', '');
    expect((await sendOtp(jar(), localEmail, ip, 'en', origin)).success).toBe(false);
    vi.stubEnv('NODE_ENV', 'production');
    expect((await sendOtp(jar(), localEmail, ip, 'en', loopback)).success).toBe(false);
  });
  it('dispatches a mocked Resend message without exposing a code to the API client', async () => {
    vi.stubEnv('AUTH_EMAIL_FROM', 'sender@example.test');
    vi.stubEnv('RESEND_API_KEY', 'test-key');
    const mock = vi.fn().mockResolvedValueOnce(Response.json({ id: 'test' }));
    vi.stubGlobal('fetch', mock);
    const cookies = jar();
    const result = await sendOtp(cookies, localEmail, ip, 'ru', origin);
    expect(result).toEqual({ success: true });
    const [url, options] = mock.mock.calls[0];
    expect(url).toBe('https://api.resend.com/emails');
    const msg = JSON.parse(options.body);
    expect(msg.to).toBe(localEmail);
    expect(await verifyOtp(cookies, localEmail, ip, msg.text.match(/\d{6}/)[0])).toBe('success');
  });
  it('rejects malformed posts without parsing authentication credentials', async () => {
    const url = new URL(origin + '/api/customer');
    const request = new Request(url, { method: 'POST', body: 'test' });
    expect((await auth({ url, request } as never)).status).toBe(400);
  });
  it('requires both guest credentials, and delivery of the exact product for inline reviews', async () => {
    const user = await verifiedCustomer(localEmail);
    const other = await verifiedCustomer('second@example.test');
    await client.execute(
      "INSERT INTO orders(id,code,customer_name,phone,created_at,updated_at) VALUES ('o','IRZ-123456','Test','1234',1,1)",
    );
    await client.execute("INSERT INTO order_items(id,order_id,product_id) VALUES ('i','o','serum')");
    expect(await claimOrder(user.id, 'IRZ-123456', '1234', 'serum')).toBe(false);
    await client.execute("UPDATE orders SET status='delivered'");
    expect(await claimOrder(user.id, 'IRZ-123456', '9999', 'serum')).toBe(false);
    expect(await claimOrder(user.id, 'IRZ-123456', '1234', 'other')).toBe(false);
    expect(await claimOrder(user.id, 'IRZ-123456', '1234', 'serum')).toBe(true);
    expect(await claimOrder(other.id, 'IRZ-123456', '1234')).toBe(false);
  });
});
