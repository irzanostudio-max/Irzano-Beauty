import type { APIRoute, APIContext } from 'astro';
import { z } from 'zod';
import { generateToken } from '../../../lib/auth';
import { client } from '../../../db';
import { reauthenticate } from '../../../lib/customer-security';
import { customer, CUSTOMER_COOKIE, hashSessionToken, startCustomerSession } from '../../../lib/customer';
import {
  authorization,
  config,
  oauthState,
  profile,
  socialCustomer,
  safeEqual,
  safeAuthNext,
  pendingIdentity,
} from '../../../lib/social-login';
import { localePath } from '../../../i18n/ui';
import { resolveLang } from '../../../lib/routes';

export const prerender = false;
type Config = NonNullable<ReturnType<typeof config>>;
const redirect = (location: string) =>
  new Response(null, {
    status: 303,
    headers: { location, 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer' },
  });
const session = z.tuple([z.string().min(40), z.enum(['az', 'en', 'ru']), z.string().max(512), z.number(),z.string()]);

async function finish(ctx: APIContext, cfg: Config, params: URLSearchParams | FormData) {
  const key = 'irzano_oauth_' + cfg.provider;
  const cookie = ctx.cookies.get(key)?.value;
  const state = String(params.get('state') || '');
  if (!cookie || !safeEqual(oauthState(cfg, cookie), state)) return redirect('/account?error=social');
  ctx.cookies.delete(key, { path: ctx.url.pathname });
  let rawCookie: unknown;
  try {
    rawCookie = JSON.parse(Buffer.from(cookie, 'base64url').toString());
  } catch {
    return redirect('/account?error=social');
  }
  const parsed = session.safeParse(rawCookie);
  if (!parsed.success) return redirect('/account?error=social');
  const [verifier, lang, next, time, link] = parsed.data;
  const fail = (error: string) => redirect(localePath(lang, '/account') + '?' + new URLSearchParams({ error, next }));
  if (String(params.get('error') || '') === 'access_denied') return fail('cancelled');
  const code = String(params.get('code') || '');
  if (!code || Date.now() - time > 600000) return fail('social');
  try {
    const identity = await profile(cfg, code, verifier);
    if (link) {
      const active=await customer(ctx.cookies);
      const token=ctx.cookies.get(CUSTOMER_COOKIE)?.value || '';
      const section=localePath(lang,'/account/tehlukesizlik');
      if(!active || !token || !safeEqual(link,hashSessionToken(token)) || !identity.verified || !identity.email || active.email!==identity.email || Date.now()-time>300000) return redirect(section+'?err=google');
      const linked=await client.execute({sql:"INSERT OR IGNORE INTO customer_identities(provider,subject,customer_id) SELECT 'google',?,id FROM customers WHERE id=? AND email=? AND pending_email='' AND EXISTS(SELECT 1 FROM customer_sessions WHERE customer_id=? AND digest=? AND expires>?)",args:[identity.subject,active.id,identity.email,active.id,link,Date.now()]});
      return redirect(section+(linked.rowsAffected?'?ok=linked':'?err=google'));
    }
    const user = await socialCustomer(
      cfg.provider,
      identity.subject,
      identity.email,
      identity.verified,
      identity.name,
      identity.firstName,
      identity.lastName,
    );
    if (!user) {
      pendingIdentity(ctx.cookies, cfg, identity.subject, identity.email);
      return fail('verify');
    }
    const started = await startCustomerSession(ctx.cookies, user.id, user.email, undefined, ctx.request.headers.get('user-agent') ?? '');
    if (!started) return fail('social');
    const target = new URL(next, ctx.url.origin);
    target.searchParams.set(user.registered ? 'registered' : 'signedIn', '1');
    if (started.claimed) target.searchParams.set('claimed', '1');
    return redirect(target.pathname + target.search + target.hash);
  } catch {
    return fail('social');
  }
}

export const POST: APIRoute = async (ctx) => {
  const { cookies, params, url, request } = ctx;
  const fields = await request.formData().catch(() => null);
  if (!fields) return redirect('/account?error=social');
  const lang = resolveLang(String(fields.get('lang'))) || 'az';
  const account = localePath(lang, '/account');
  const cfg = config(params.provider, url.origin);
  if (!cfg) return redirect(account + '?error=social');
  const next = safeAuthNext(String(fields.get('next') || ''), account);
  const target = new URL(next, url.origin);
  let link='';
  if(fields.get('intent')==='link') {
    const user=await customer(cookies);
    const token=cookies.get(CUSTOMER_COOKIE)?.value || '';
    if(!user || user.email.startsWith('wa:')) return redirect(account+'/tehlukesizlik?err=wrong');
    // Accounts with a password must re-authenticate with it before linking.
    // Passwordless accounts prove exact-mailbox ownership via Google's verified OIDC callback
    // (identity.verified === true && identity.email === active.email && matching session digest).
    if(user.hasPassword && !await reauthenticate(user.id,token,String(fields.get('currentPassword')||''))) return redirect(account+'/tehlukesizlik?err=wrong');
    link=hashSessionToken(token);
  }
  const verifier = generateToken();
  const cookie = Buffer.from(
    JSON.stringify([verifier, lang, target.pathname + target.search + target.hash, Date.now(), link]),
  ).toString('base64url');
  const secure = url.protocol === 'https:';
  cookies.set('irzano_oauth_' + cfg.provider, cookie, {
    path: url.pathname,
    httpOnly: true,
    sameSite: 'lax',
    secure: secure || import.meta.env.PROD,
    maxAge: 600,
  });
  return redirect(authorization(cfg, oauthState(cfg, cookie), verifier));
};

export const GET: APIRoute = async (ctx) => {
  const cfg = config(ctx.params.provider, ctx.url.origin);
  if (!cfg) return redirect('/account?error=social');
  return finish(ctx, cfg, ctx.url.searchParams);
};
