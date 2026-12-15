import type { APIRoute } from 'astro';
import { customer } from '../../../lib/customer';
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

export const POST: APIRoute = async ({ request, cookies }) => {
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
    // Never confirm a paid order against the build-time fallback: if the DB is unreachable the live
    // catalog is stale (wrong prices, wrong stock), so checkout pauses until the DB is back.
    if (!catalog.fromDb) {
      return json({ success: false, error: 'catalog_unavailable' }, 503);
    }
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

    const order = await createOrder(parsed.data, lookup, siteSettings, (await customer(cookies))?.id);
    const confirmed = order.gatewayPending && order.unpricedCount === 0 && order.totalMinAzn === order.totalMaxAzn && order.totalMinAzn > 0;
    const payment = await getPaymentProvider(confirmed ? siteSettings.paymentMode : 'manual').initiate({
      orderId: order.id,
      orderCode: order.code,
      amountAzn: order.totalMaxAzn,
      lang: parsed.data.lang,
    });

    return json({ success: true, data: { order, payment } }, 201);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'order_failed';
    const isInputErr =
      msg === 'invalid_phone' ||
      msg === 'fin_required' ||
      msg === 'address_required' ||
      msg === 'zoll_routing_forbidden' ||
      msg.startsWith('unknown_product:') ||
      msg.startsWith('invalid_variant_price:');
    // A line went out of stock or was hidden between page load and submit: a real, retryable conflict.
    const isConflict = msg === 'idempotency_conflict' || msg.startsWith('insufficient_stock:') || msg.startsWith('unavailable_product:');
    if (msg === 'order_busy') return json({ success: false, error: msg }, 503);
    if (!isInputErr && !isConflict) return json({ success: false, error: 'order_failed' }, 500);
    const status = isInputErr ? 400 : 409;
    return json({ success: false, error: msg }, status);
  }
};
