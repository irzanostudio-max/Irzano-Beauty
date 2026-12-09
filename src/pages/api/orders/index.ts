import type { APIRoute } from 'astro';
import { z } from 'zod';
import { checkoutInputSchema, type OrderableProduct } from '../../../lib/checkout';
import { getLiveCatalog } from '../../../lib/live-catalog';
import { createOrder } from '../../../lib/orders-repo';
import { getPaymentProvider } from '../../../lib/payment';
import { getSiteSettings } from '../../../lib/settings-repo';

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

  const parsed = checkoutInputSchema.safeParse(raw);
  if (!parsed.success) {
    return json({ success: false, error: 'validation_failed', issues: z.flattenError(parsed.error).fieldErrors }, 400);
  }

  try {
    const [catalog, siteSettings] = await Promise.all([getLiveCatalog(), getSiteSettings()]);
    const lookup = new Map<string, OrderableProduct>();
    for (const p of catalog.products) {
      lookup.set(p.id, {
        id: p.id,
        brand: p.brand,
        name: p.name,
        priceMin: p.priceMin,
        priceMax: p.priceMax,
        fulfillmentMode: p.fulfillmentMode ?? (p.inStockBaku ? 'baku_stock' : 'europe_preorder'),
        sourceCountry: p.sourceCountry ?? 'DK',
        cargoClass: p.cargoClass ?? 'standard_cosmetics_bags',
        weightGrams: p.weightGrams ?? 0,
      });
    }

    const order = await createOrder(parsed.data, lookup, siteSettings);
    const payment = await getPaymentProvider(siteSettings.paymentMode).initiate({
      orderId: order.id,
      orderCode: order.code,
      amountAzn: order.totalMaxAzn,
      lang: parsed.data.lang,
    });

    return json({ success: true, data: { order, payment } }, 201);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'order_failed';
    const isInputErr =
      msg === 'invalid_phone' || msg === 'fin_required' || msg === 'address_required' || msg.startsWith('unknown_product:');
    return json({ success: false, error: msg }, isInputErr ? 400 : 500);
  }
};
