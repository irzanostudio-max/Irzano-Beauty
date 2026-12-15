import type { APIRoute, APIContext } from 'astro';
import { z } from 'zod';
import { generateToken } from '../../../lib/auth';
import { startCustomerSession } from '../../../lib/customer';
import {
  authorization,
  config,
  oauthState,
  profile,
  socialCustomer,
  safeEqual,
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
const session = z.tuple([z.string().min(40), z.enum(['az', 'en', 'ru']), z.string().max(512), z.number()]);

async function finish(ctx: APIContext, cfg: Config, params: URLSearchParams | FormData) {
  const key = 'irzano_oauth_' + cfg.provider;
  const cookie = ctx.cookies.get(key)?.value;
  const state = String(params.get('state') || '');
  if (!cookie || !safeEqual(oauthState(cfg, cookie), state)) return redirect('/account?error=social');
  ctx.cookies.delete(key, { path: ctx.url.pathname });
  const parsed = session.safeParse(JSON.parse(Buffer.from(cookie, 'base64url').toString()));
  if (!parsed.success) return redirect('/account?error=social');
  const [verifier, lang, next, time] = parsed.data;
  const fail = (error: string) => redirect(localePath(lang, '/account') + '?' + new URLSearchParams({ error, next }));
  const code = String(params.get('code') || '');
  if (!code || Date.now() - time > 600000) return fail('social');
  try {
    const identity = await profile(cfg, code, verifier);
    const user = await socialCustomer(
      cfg.provider,
      identity.subject,
      identity.email,
      identity.verified,
      identity.name,
    );
    if (!user) {
      pendingIdentity(ctx.cookies, cfg, identity.subject, identity.email);
      return fail('verify');
    }
    const started = await startCustomerSession(ctx.cookies, user.id, user.email);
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
  const next = String(fields.get('next') || '');
  const target =
    /^\/(?:ru\/|en\/)?(?:checkout|account|catalog|product\/[\w%-]+)?(?:\?[^#\s\\]*)?(?:#reviews)?$/.test(next) &&
    next.length <= 512
      ? new URL(next, url.origin)
      : new URL(account, url.origin);
  const verifier = generateToken();
  const cookie = Buffer.from(
    JSON.stringify([verifier, lang, target.pathname + target.search + target.hash, Date.now()]),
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
