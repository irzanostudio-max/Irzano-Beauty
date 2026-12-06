import type { APIRoute } from 'astro';
import { canAccess } from '../../../lib/auth';
import { listProductMedia, type MediaRow } from '../../../lib/media-repo';
import { adminListProducts } from '../../../lib/product-repo';
import { buildExport } from '../../../lib/vault-export';

export const prerender = false;

/**
 * Owner-only download of admin-managed (partner) products in the vault's master-catalog shape.
 * Non-destructive — it returns a file; merging it into the vault stays a deliberate step.
 */
export const GET: APIRoute = async ({ locals }) => {
  const user = locals.user;
  if (!user || !canAccess(user.role, 'export')) {
    return new Response(JSON.stringify({ success: false, error: 'unauthorized' }), {
      status: 403,
      headers: { 'content-type': 'application/json; charset=utf-8' },
    });
  }

  const partners = (await adminListProducts()).filter((r) => r.source === 'partner');
  const byProduct = new Map<string, MediaRow[]>();
  for (const row of partners) {
    byProduct.set(row.id, await listProductMedia(row.id));
  }

  const out = buildExport(partners, byProduct);
  const stamp = out.generated_at.slice(0, 10);
  return new Response(JSON.stringify(out, null, 2), {
    status: 200,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'content-disposition': `attachment; filename="partner-catalog-${stamp}.json"`,
    },
  });
};
