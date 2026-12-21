import type { APIRoute } from 'astro';
import { z } from 'zod';
import { initials, avatarUrl } from '../../lib/avatar';
import { recoverPassword } from '../../lib/customer-security';
import { client } from '../../db';
import { authenticate, claimOrder, customer, favorites, logout, startCustomerSession } from '../../lib/customer';
import { normalizeWhatsappPhone, sendOtp, verifyOtp } from '../../lib/customer-otp';
import { safeAuthNext, takeIdentity, verifiedCustomer } from '../../lib/social-login';
import { localePath } from '../../i18n/ui';
import { resolveLang } from '../../lib/routes';

export const prerender = false;
const headers = { 'Cache-Control': 'private, no-store' };

export const GET: APIRoute = async ({ cookies }) => {
  const user = await customer(cookies);
  return Response.json(
    {
      avatar: user ? avatarUrl(user.avatarKey) : '',
      initials: user ? initials(user.firstName, user.lastName, user.name, user.email) : '',
      active: !!user,
      verified: !!user?.verified,
      saved: user ? await favorites(user.id) : [],
    },
    { headers },
  );
};

export const POST: APIRoute = async (ctx) => {
  const { request, cookies, redirect } = ctx;
  const data = await request.formData().catch(() => null);
  if (!data) return Response.json({ success: false, error: 'invalid' }, { status: 400, headers });
  const value = (key: string) => String(data.get(key) ?? '');
  const agent = request.headers.get('user-agent') ?? '';
  const lang = resolveLang(value('lang')) ?? 'az';
  const account = localePath(lang, '/account');
  const action = value('action');
  const next = value('next');
  const target = safeAuthNext(next, account);
  const json = action.startsWith('otp-') || request.headers.get('accept')?.includes('application/json');
  const errorStatus = (error: string) =>
    error === 'limit' || error === 'rate_limit' || error === 'cooldown'
      ? 429
      : error === 'unavailable'
        ? 503
        : error === 'invalid'
          ? 400
          : 422;
  const fail = (error: string) =>
    json
      ? Response.json({ success: false, error }, { status: errorStatus(error), headers })
      : redirect(account + '?' + new URLSearchParams({ error, next: target }), 303);
  const done = (query: string) =>
    json ? Response.json({ success: true }, { headers }) : redirect(account + query, 303);
  try {
    if (action === 'reset-send' || action === 'reset-confirm') {
      const phone = normalizeWhatsappPhone(value('phone'));
      if (value('channel') !== 'whatsapp' && !z.email().max(254).safeParse(value('email').trim()).success) {
        return Response.json({success:false,error:'invalid'},{status:422,headers});
      }
      const address =
        value('channel') === 'whatsapp' ? (phone ? 'wa:' + phone : '') : value('email').trim().toLowerCase();
      const result = await recoverPassword(
        cookies,
        address,
        ctx.clientAddress,
        lang,
        ctx.url.origin,
        action === 'reset-confirm',
        value('code'),
        value('newPassword'),
      );
      return Response.json(result, { headers, status: result.success ? 200 : 422 });
    }
    if (action === 'logout') {
      await logout(cookies);
      return done('?signedOut=1');
    }
    if (action === 'login' || action === 'otp-send' || action === 'otp-verify') {
      const channel = value('channel') === 'whatsapp' ? 'whatsapp' : 'email';
      if (channel === 'whatsapp' && action === 'login') {
        const phone = normalizeWhatsappPhone(value('phone'));
        const pw = value('password');
        if (!phone || pw.length < 10 || pw.length > 128) return fail('invalid');
        const status = await authenticate(cookies, 'wa:' + phone, pw, ctx.clientAddress, agent);
        return status === 'success' ? done('') : fail(status);
      }
      if (channel === 'whatsapp' && (action === 'otp-send' || action === 'otp-verify')) {
        const phone = normalizeWhatsappPhone(value('phone'));
        if (!phone) return fail('invalid');
        const key = 'wa:' + phone;
        if (action === 'otp-send') {
          const sent = await sendOtp(cookies, phone, ctx.clientAddress, lang, ctx.url.origin, 'whatsapp');
          return Response.json(sent, { headers, status: sent.success ? 200 : errorStatus(sent.error) });
        }
        const result = await verifyOtp(cookies, key, ctx.clientAddress, value('code'));
        if (result !== 'success') return fail(result);
        const user = await verifiedCustomer(key);
        const session = await startCustomerSession(cookies, user.id, key, undefined, agent);
        if (!session) return fail('unavailable');
        return Response.json({ success: true, registered: user.registered, claimed: session.claimed }, { headers });
      }
      const email = value('email').trim().toLowerCase();
      if (!z.email().max(254).safeParse(email).success) return fail('invalid');
      if (action === 'otp-send') {
        const sent = await sendOtp(cookies, email, ctx.clientAddress, lang, ctx.url.origin, 'email');
        return Response.json(sent, { headers, status: sent.success ? 200 : errorStatus(sent.error) });
      }
      if (action === 'otp-verify') {
        const result = await verifyOtp(cookies, email, ctx.clientAddress, value('code'));
        if (result !== 'success') return fail(result);
        const identity = takeIdentity(cookies, ctx.url.origin, email);
        const user = await verifiedCustomer(email, identity);
        const session = await startCustomerSession(cookies, user.id, email, undefined, agent);
        if (!session) return fail('unavailable');
        return Response.json({ success: true, registered: user.registered, claimed: session.claimed }, { headers });
      }
      const pw = value('password');
      if (pw.length < 10 || pw.length > 128) return fail('invalid');
      const result = await authenticate(cookies, email, pw, ctx.clientAddress, agent);
      if (result !== 'success') return fail(result);
      return json ? done('') : redirect(target, 303);
    }
    const user = await customer(cookies);
    if (action === 'claim') {
      if (!user) return fail('invalid');
      return (await claimOrder(user.id, value('code'), value('phone4'))) ? done('?claimed=1') : fail('invalid');
    }
    const product = value('product');
    if (action === 'save' || action === 'remove') {
      if (!user) return new Response(null, { status: 401 });
      const result = await client.execute(
        action === 'save'
          ? {
              sql: "INSERT OR IGNORE INTO favorites SELECT ?,id,? FROM products WHERE id=? AND status='published'",
              args: [user.id, Date.now(), product],
            }
          : { sql: 'DELETE FROM favorites WHERE customer_id=? AND product_id=?', args: [user.id, product] },
      );
      return Response.json({ changed: result.rowsAffected, saved: await favorites(user.id) }, { headers });
    }
    return new Response(null, { status: 400 });
  } catch {
    if (action === 'save' || action === 'remove')
      return Response.json({ success: false, error: 'unavailable' }, { status: 503, headers });
    return fail('unavailable');
  }
};
