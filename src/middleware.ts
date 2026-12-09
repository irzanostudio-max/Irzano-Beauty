import { defineMiddleware } from 'astro:middleware';
import { isAdminPath, withAdminHeaders } from './lib/admin-headers';
import { currentUser } from './lib/admin-auth';

const PUBLIC_ADMIN_PATHS = new Set(['/admin/login', '/api/admin/auth']);
const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/** Same-origin CSRF check for mutating requests across /admin and /api. */
function isSameOriginMutation(request: Request, url: URL): boolean {
  if (!MUTATING_METHODS.has(request.method.toUpperCase())) return true;
  const origin = request.headers.get('origin');
  if (origin) return origin === url.origin;
  const secFetchSite = request.headers.get('sec-fetch-site');
  if (secFetchSite) return secFetchSite === 'same-origin' || secFetchSite === 'none';
  const referer = request.headers.get('referer');
  if (referer) {
    try {
      return new URL(referer).origin === url.origin;
    } catch {
      return false;
    }
  }
  return false;
}

/** Guards /admin pages and /api/admin endpoints; public routes pass straight through (no DB at build). */
export const onRequest = defineMiddleware(async (context, next) => {
  const path = context.url.pathname.replace(/\/$/, '') || '/';
  const isProtectedSurface = isAdminPath(path) || path.startsWith('/api/');

  if (isProtectedSurface && !isSameOriginMutation(context.request, context.url)) {
    const denied = new Response(JSON.stringify({ success: false, error: 'csrf_origin_mismatch' }), {
      status: 403,
      headers: { 'content-type': 'application/json; charset=utf-8' },
    });
    return isAdminPath(path) ? withAdminHeaders(denied) : denied;
  }

  if (!isAdminPath(path)) return next();
  if (PUBLIC_ADMIN_PATHS.has(path)) return withAdminHeaders(await next());

  const user = await currentUser(context.cookies);
  if (!user) {
    const denied = path.startsWith('/api/')
      ? new Response(JSON.stringify({ success: false, error: 'unauthorized' }), { status: 401, headers: { 'content-type': 'application/json' } })
      : context.redirect('/admin/login');
    return withAdminHeaders(denied);
  }
  context.locals.user = user;
  return withAdminHeaders(await next());
});
