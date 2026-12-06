import { defineMiddleware } from 'astro:middleware';
import { currentUser } from './lib/admin-auth';

const PUBLIC_ADMIN_PATHS = new Set(['/admin/login', '/api/admin/auth']);

/** Guards /admin pages and /api/admin endpoints; public routes pass straight through (no DB at build). */
export const onRequest = defineMiddleware(async (context, next) => {
  const path = context.url.pathname.replace(/\/$/, '') || '/';
  const isAdmin = path === '/admin' || path.startsWith('/admin/') || path.startsWith('/api/admin');
  if (!isAdmin || PUBLIC_ADMIN_PATHS.has(path)) return next();

  const user = await currentUser(context.cookies);
  if (!user) {
    if (path.startsWith('/api/')) {
      return new Response(JSON.stringify({ error: 'unauthorized' }), { status: 401, headers: { 'content-type': 'application/json' } });
    }
    return context.redirect('/admin/login');
  }
  context.locals.user = user;
  return next();
});
