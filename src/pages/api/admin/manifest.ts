import type { APIRoute } from 'astro';
import { canAccess } from '../../../lib/auth';
import { cargoManifestChunks } from '../../../lib/orders-repo';

export const prerender = false;

export const GET: APIRoute = async ({ locals }) => {
  const user = locals.user;
  if (!user) return new Response('Unauthorized', { status: 401 });
  if (!canAccess(user.role, 'orders')) return new Response('Forbidden', { status: 403 });

  const chunks = cargoManifestChunks({ includeValue: user.role === 'owner' });
  const encoder = new TextEncoder();
  const csv = new ReadableStream<Uint8Array>({
    async pull(controller) {
      const next = await chunks.next();
      if (next.done) controller.close();
      else controller.enqueue(encoder.encode(next.value));
    },
    async cancel() { await chunks.return(undefined); },
  });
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
