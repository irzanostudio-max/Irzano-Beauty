import { defineMiddleware } from 'astro:middleware';
import { isAdminPath, withAdminHeaders } from './lib/admin-headers';
import { currentUser } from './lib/admin-auth';

const PUBLIC_ADMIN_PATHS = new Set(['/admin/login', '/api/admin/auth']);

/** Guards /admin pages and /api/admin endpoints; public routes pass straight through (no DB at build). */
export const onRequest = defineMiddleware(async (context, next) => {
  const path = context.url.pathname.replace(/\/$/, '') || '/';
  if (!isAdminPath(path)) return next();
  if (PUBLIC_ADMIN_PATHS.has(path)) return withAdminHeaders(await next());

  const user = await currentUser(context.cookies);
  if (!user) {
    const denied = path.startsWith('/api/')
      ? new Response(JSON.stringify({ error: 'unauthorized' }), { status: 401, headers: { 'content-type': 'application/json' } })
      : context.redirect('/admin/login');
    return withAdminHeaders(denied);
  }
  context.locals.user = user;
  return withAdminHeaders(await next());
});
