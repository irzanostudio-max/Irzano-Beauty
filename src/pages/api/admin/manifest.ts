import type { APIRoute } from 'astro';
import { canAccess } from '../../../lib/auth';
import { buildCargoManifestCsv, listAdminOrders } from '../../../lib/orders-repo';

export const prerender = false;

export const GET: APIRoute = async ({ locals }) => {
  const user = locals.user;
  if (!user) return new Response('Unauthorized', { status: 401 });
  if (!canAccess(user.role, 'orders')) return new Response('Forbidden', { status: 403 });

  const rows = await listAdminOrders();
  const csv = buildCargoManifestCsv(rows);
  const dateTag = new Date().toISOString().slice(0, 10);

  return new Response(csv, {
    status: 200,
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="irzano-cargo-manifest-${dateTag}.csv"`,
      'Cache-Control': 'no-store',
    },
  });
};
