import { defineMiddleware } from 'astro:middleware';
import { isAdminPath, withAdminHeaders } from './lib/admin-headers';
import { client, ensureReady } from './db';
import { allowAction } from './lib/public-limit';
import { currentUser } from './lib/admin-auth';
import { isSameOriginMutation } from './lib/csrf';

const PUBLIC_ADMIN_PATHS = new Set(['/admin/login', '/api/admin/auth']);

/** Guards /admin pages and /api/admin endpoints; public routes pass straight through (no DB at build). */
export const onRequest = defineMiddleware(async (context, next) => {
  const path = context.url.pathname.replace(/\/$/, '') || '/';
  const privatePage = /^\/(?:en\/|ru\/)?(?:checkout|basket|account|track)(?:\/|$)/.test(path);
  if (!isSameOriginMutation(context.request, context.url)) {
    const denied = new Response(JSON.stringify({ success: false, error: 'csrf_origin_mismatch' }), {
      status: 403,
      headers: { 'content-type': 'application/json; charset=utf-8' },
    });
    return isAdminPath(path) ? withAdminHeaders(denied) : denied;
  }

  if (!isAdminPath(path)) {
    const tracking = path.endsWith('/track');
    if (
      ['POST','DELETE'].includes(context.request.method) &&
      (tracking || /^\/api\/(?:account|orders|questions|alerts|inquiries|customer|events|reviews|social|checkout|promo)(?:\/|$)/.test(path))
    ) {
      try {
        await ensureReady();
        if (!(await allowAction(client, path, context.clientAddress))) {
          return Response.json(
            { success: false, error: 'rate_limit' },
            { status: 429, headers: { 'Retry-After': '60', 'Cache-Control': 'private, no-store' } },
          );
        }
      } catch {
        return Response.json(
          { success: false, error: 'unavailable' },
          { status: 503, headers: { 'Cache-Control': 'private, no-store' } },
        );
      }
    }
    const response = await next();
    if (context.request.method === 'GET' && path === '/api/questions') {
      response.headers.set('Cache-Control', 'public, max-age=0, s-maxage=60, stale-while-revalidate=300');
    } else if (privatePage || /^\/api\/(?:account|orders|customer|inquiries|questions|alerts|social|reviews|checkout|promo)/.test(path)) {
      response.headers.set('Cache-Control', 'private, no-store');
      if (privatePage) response.headers.set('X-Robots-Tag', 'noindex, nofollow');
      if (tracking) response.headers.set('Referrer-Policy', 'no-referrer');
    }
    return response;
  }
  if (PUBLIC_ADMIN_PATHS.has(path)) return withAdminHeaders(await next());

  const user = await currentUser(context.cookies);
  if (!user || !['owner', 'denmark_partner'].includes(user.role)) {
    const denied = path.startsWith('/api/')
      ? new Response(JSON.stringify({ success: false, error: 'unauthorized' }), {
          status: 401,
          headers: { 'content-type': 'application/json' },
        })
      : context.redirect('/admin/login');
    return withAdminHeaders(denied);
  }
  context.locals.user = user;
  return withAdminHeaders(await next());
});
