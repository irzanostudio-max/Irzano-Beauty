import type { APIRoute } from 'astro';
import { z } from 'zod';
import { inquiryInputSchema } from '../../lib/checkout';
import { getLiveCatalog } from '../../lib/live-catalog';
import { createPriceInquiry } from '../../lib/orders-repo';

export const prerender = false;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });
}

export const POST: APIRoute = async ({ request }) => {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return json({ success: false, error: 'invalid_json' }, 400);
  }

  const parsed = inquiryInputSchema.safeParse(raw);
  if (!parsed.success) {
    return json({ success: false, error: 'validation_failed', issues: z.flattenError(parsed.error).fieldErrors }, 400);
  }

  try {
    const catalog = await getLiveCatalog();
    const product = catalog.productById(parsed.data.productId);
    if (!product) return json({ success: false, error: 'unknown_product' }, 400);

    const inquiry = await createPriceInquiry({
      productId: product.id,
      productName: `${product.brand} ${product.name}`,
      customerName: parsed.data.customerName,
      phone: parsed.data.phone,
      note: parsed.data.note,
    });
    return json({ success: true, data: inquiry }, 201);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'inquiry_failed';
    return json({ success: false, error: msg === 'invalid_phone' ? msg : 'inquiry_failed' }, msg === 'invalid_phone' ? 400 : 500);
  }
};
