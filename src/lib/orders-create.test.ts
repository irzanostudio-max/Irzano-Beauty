import { beforeEach, describe, expect, it, vi } from 'vitest';
import { client } from '../db';
import { checkoutInputSchema, type OrderableProduct } from './checkout';
import { buildLiveCatalog, getLiveCatalog, invalidateLiveCatalogCache } from './live-catalog';
import { review } from './customer';
import { createOrder, trackOrder, updateOrderShipment } from './orders-repo';
import { DEFAULT_SETTINGS } from './settings-repo';

/**
 * Isolated, in-memory regression cover for the three pre-launch order-integrity risks:
 *   1. oversell / half-written order  2. lost variant price  3. selling against a stale catalog.
 * No real database, no network, synthetic data only.
 */
vi.mock('../db', async () => {
  const { createClient } = await import('@libsql/client');
  const { drizzle } = await import('drizzle-orm/libsql');
  const schema = await import('../db/schema');
  const { migrate } = await import('../db/migrate');
  const client = createClient({ url: ':memory:' });
  await migrate(client);
  return { client, db: drizzle(client, { schema }), schema, ensureReady: async () => {} };
});

interface SeedProduct {
  id: string;
  status?: 'published' | 'draft';
  priceMin?: number | null;
  priceMax?: number | null;
  priceText?: string;
  volume?: string;
  fulfillmentMode?: 'baku_stock' | 'europe_preorder';
  bakuStockQty?: number;
  sourceCountry?: string;
}

async function seedProduct(p: SeedProduct): Promise<void> {
  await client.execute({
    sql: `INSERT INTO products
      (id, slug, type, status, source, idx, brand_key, title, official_name, category, subcategory,
       price_text, volume, price_min, price_max, fulfillment_mode, baku_stock_qty, source_country, cargo_class,
       weight_grams, created_at, updated_at)
      VALUES (?, ?, 'product', ?, 'studio', 1, 'Kiko', 'Test', 'Test Product', 'makeup', '',
       ?, ?, ?, ?, ?, ?, ?, 'standard_cosmetics_bags', 180, 1, 1)`,
    args: [
      p.id,
      `${p.id}-slug`,
      p.status ?? 'published',
      p.priceText ?? '',
      p.volume ?? '',
      p.priceMin ?? null,
      p.priceMax ?? null,
      p.fulfillmentMode ?? 'baku_stock',
      p.bakuStockQty ?? 0,
      p.sourceCountry ?? 'DK',
    ],
  });
}

function lookupOf(ids: string[]): Map<string, OrderableProduct> {
  const map = new Map<string, OrderableProduct>();
  for (const id of ids) {
    map.set(id, {
      id,
      brand: 'Kiko',
      name: 'Test Product',
      priceMin: 0,
      priceMax: 0,
      fulfillmentMode: 'baku_stock',
      sourceCountry: 'DK',
      cargoClass: 'standard_cosmetics_bags',
      weightGrams: 180,
    });
  }
  return map;
}

function checkout(items: Array<Record<string, unknown>>, extra: Record<string, unknown> = {}) {
  return checkoutInputSchema.parse({
    lang: 'az',
    customerName: 'Test Müştəri',
    phone: '+994501234567',
    deliveryMethod: 'pickup',
    items,
    ...extra,
  });
}

async function count(table: string): Promise<number> {
  const r = await client.execute(`SELECT count(*) AS n FROM ${table}`);
  return Number(r.rows[0].n);
}

async function stockOf(id: string): Promise<number> {
  const r = await client.execute({ sql: 'SELECT baku_stock_qty AS q FROM products WHERE id = ?', args: [id] });
  return Number(r.rows[0].q);
}

beforeEach(async () => {
  await client.executeMultiple(
    'DELETE FROM reviews; DELETE FROM products; DELETE FROM orders; DELETE FROM order_items; DELETE FROM order_shipments; DELETE FROM order_events; DELETE FROM analytics_events;',
  );
  invalidateLiveCatalogCache();
});

describe('Customer orders and reviews', () => {
  it('requires ownership for one-click tracking and delivery for a single editable review', async () => {
    await seedProduct({ id: 'serum', priceMin: 10, priceMax: 10, bakuStockQty: 1 });
    await client.execute("INSERT INTO customers (id,email,password_hash,created_at) VALUES ('buyer','buyer@example.test','unused',1)");
    const order = await createOrder(checkout([{ id: 'serum', qty: 1 }]), lookupOf(['serum']), DEFAULT_SETTINGS, 'buyer');
    expect(await trackOrder(order.code, '', 'other')).toBeNull();
    expect((await trackOrder(order.code, '', 'buyer'))?.code).toBe(order.code);
    expect(await review('buyer', 'serum', 4, 'Before delivery')).toBe(false);
    await client.execute("UPDATE orders SET status='delivered'");
    expect(await review('other', 'serum', 4, 'Wrong account')).toBe(false);
    expect(await review('buyer', 'serum', 4, 'First version')).toBe(true);
    expect(await review('buyer', 'serum', 5, 'Updated')).toBe(true);
    expect(await count('reviews')).toBe(1);
    expect((await client.execute('SELECT rating FROM reviews')).rows[0].rating).toBe(5);
  });
});

describe('Risk 1 — no oversell, atomic order, idempotent retry', () => {
  it('blocks the second buyer of the last unit (conditional reserve)', async () => {
    await seedProduct({ id: 'last1', priceMin: 10, priceMax: 10, bakuStockQty: 1 });
    const input = checkout([{ id: 'last1', qty: 1 }]);
    const lookup = lookupOf(['last1']);

    await createOrder(input, lookup, DEFAULT_SETTINGS); // takes the last unit
    await expect(createOrder(input, lookup, DEFAULT_SETTINGS)).rejects.toThrow('insufficient_stock:last1');

    expect(await stockOf('last1')).toBe(0);
    expect(await count('orders')).toBe(1);
  });

  it('never oversells when two orders for the last unit race (invariant holds)', async () => {
    await seedProduct({ id: 'race1', priceMin: 10, priceMax: 10, bakuStockQty: 1 });
    const input = checkout([{ id: 'race1', qty: 1 }]);
    const lookup = lookupOf(['race1']);

    const attempts = await Promise.allSettled([
      createOrder(input, lookup, DEFAULT_SETTINGS),
      createOrder(input, lookup, DEFAULT_SETTINGS),
    ]);

    const orders = await count('orders');
    expect(orders).toBe(1);
    expect(attempts.filter(a => a.status === 'fulfilled')).toHaveLength(1);
    expect(attempts.find(a => a.status === 'rejected')?.reason.message).toContain('insufficient_stock');
    expect(await stockOf('race1')).toBe(1 - orders); // never negative, never oversold
  });

  it('rolls back an already-reserved line when a later line fails', async () => {
    await seedProduct({ id: 'okA', priceMin: 10, priceMax: 10, bakuStockQty: 5 });
    await seedProduct({ id: 'shortB', priceMin: 10, priceMax: 10, bakuStockQty: 0 });
    const input = checkout([
      { id: 'okA', qty: 1 },
      { id: 'shortB', qty: 1 },
    ]);

    await expect(createOrder(input, lookupOf(['okA', 'shortB']), DEFAULT_SETTINGS)).rejects.toThrow('insufficient_stock:shortB');

    // The first line was reserved mid-transaction; the failure must restore it.
    expect(await stockOf('okA')).toBe(5);
    expect(await count('orders')).toBe(0);
    expect(await count('order_items')).toBe(0);
    expect(await count('order_shipments')).toBe(0);
  });

  it('replays the first order for a repeated idempotency key instead of duplicating it', async () => {
    await seedProduct({ id: 'idem1', priceMin: 10, priceMax: 10, bakuStockQty: 5 });
    const input = checkout([{ id: 'idem1', qty: 2 }], { idempotencyKey: 'retry-key-123456' });
    const lookup = lookupOf(['idem1']);

    const first = await createOrder(input, lookup, DEFAULT_SETTINGS);
    const second = await createOrder(input, lookup, DEFAULT_SETTINGS);

    await expect(createOrder({ ...input, customerName: 'Another customer' }, lookup, DEFAULT_SETTINGS))
      .rejects.toThrow('idempotency_conflict');
    expect(second.id).toBe(first.id);
    expect(second.code).toBe(first.code);
    expect(await count('orders')).toBe(1);
    // Stock decremented exactly once (5 - 2), not twice.
    expect(await stockOf('idem1')).toBe(3);
  });
});

describe('Risk 2 — the payable amount is always authoritative, never client-set', () => {
  it('charges the exact catalog price for a single-priced product (basket, line and payment agree)', async () => {
    await seedProduct({ id: 'one1', priceMin: 40, priceMax: 40, bakuStockQty: 5 });
    const input = checkout([{ id: 'one1', qty: 1, note: 'Shade 02', unitPriceMin: 40 }]);

    const result = await createOrder(input, lookupOf(['one1']), DEFAULT_SETTINGS);

    expect(result.totalMinAzn).toBe(40);
    expect(result.totalMaxAzn).toBe(40);
    const row = await client.execute({ sql: 'SELECT price_min_snapshot AS mn, price_max_snapshot AS mx FROM order_items WHERE product_id = ?', args: ['one1'] });
    expect(Number(row.rows[0].mn)).toBe(40);
    expect(Number(row.rows[0].mx)).toBe(40);
  });

  it('rejects a stale exact quote within a range instead of silently changing the amount', async () => {
    await seedProduct({ id: 'var1', priceMin: 40, priceMax: 45, bakuStockQty: 5 });
    const input = checkout([{ id: 'var1', qty: 1, note: 'Shade 02', unitPriceMin: 42 }]);
    await expect(createOrder(input, lookupOf(['var1']), DEFAULT_SETTINGS)).rejects.toThrow('invalid_variant_price');
    expect(await count('orders')).toBe(0);
  });

  it('charges the exact per-variant catalog price when the chosen label matches priceText', async () => {
    // Authoritative per-variant prices are parsed server-side from priceText (same parser as the PDP).
    await seedProduct({ id: 'multi1', priceText: '30 ml: 180 azn / 50 ml: 250 azn', priceMin: 180, priceMax: 250, bakuStockQty: 5 });

    const small = await createOrder(checkout([{ id: 'multi1', qty: 1, note: '30 ml', unitPriceMin: 180 }]), lookupOf(['multi1']), DEFAULT_SETTINGS);
    expect(small.totalMinAzn).toBe(180);
    expect(small.totalMaxAzn).toBe(180);

    await client.execute('DELETE FROM orders; DELETE FROM order_items; DELETE FROM order_shipments; DELETE FROM order_events;');
    const large = await createOrder(checkout([{ id: 'multi1', qty: 1, note: '50 ml', unitPriceMin: 250 }]), lookupOf(['multi1']), DEFAULT_SETTINGS);
    expect(large.totalMinAzn).toBe(250);
    expect(large.totalMaxAzn).toBe(250);
  });

  it('rejects a client price that contradicts the matched variant (stale/tampered basket)', async () => {
    await seedProduct({ id: 'multi2', priceText: '30 ml: 180 azn / 50 ml: 250 azn', priceMin: 180, priceMax: 250, bakuStockQty: 5 });
    // Client claims the 30 ml variant but sends the 50 ml price: out of the matched variant's bounds.
    await expect(
      createOrder(checkout([{ id: 'multi2', qty: 1, note: '30 ml', unitPriceMin: 250 }]), lookupOf(['multi2']), DEFAULT_SETTINGS),
    ).rejects.toThrow('invalid_variant_price:multi2');
    expect(await count('orders')).toBe(0);
  });

  it('rejects a client price outside the authoritative range (stale/tampered basket)', async () => {
    await seedProduct({ id: 'var2', priceMin: 40, priceMax: 45, bakuStockQty: 5 });
    const input = checkout([{ id: 'var2', qty: 1, unitPriceMin: 10 }]);

    await expect(createOrder(input, lookupOf(['var2']), DEFAULT_SETTINGS)).rejects.toThrow('invalid_variant_price:var2');
    expect(await count('orders')).toBe(0);
  });

  it('keeps the full range when no variant price is chosen', async () => {
    await seedProduct({ id: 'var3', priceMin: 40, priceMax: 45, bakuStockQty: 5 });
    const input = checkout([{ id: 'var3', qty: 1 }]);

    const result = await createOrder(input, lookupOf(['var3']), DEFAULT_SETTINGS);
    expect(result.totalMinAzn).toBe(40);
    expect(result.totalMaxAzn).toBe(45);
  });
});

describe('Risk 3 — a hidden or missing line never silently sells', () => {
  it('refuses a line whose product was hidden between page load and submit', async () => {
    await seedProduct({ id: 'hidden1', status: 'draft', priceMin: 10, priceMax: 10, bakuStockQty: 5 });
    const input = checkout([{ id: 'hidden1', qty: 1 }]);

    await expect(createOrder(input, lookupOf(['hidden1']), DEFAULT_SETTINGS)).rejects.toThrow('unavailable_product:hidden1');
    expect(await count('orders')).toBe(0);
  });

  it('buildLiveCatalog of an all-hidden shop is empty and marked live (not the static fallback)', () => {
    const cat = buildLiveCatalog([], []);
    expect(cat.fromDb).toBe(true);
    expect(cat.products).toHaveLength(0);
    expect(cat.inBaku).toHaveLength(0);
  });

  it('getLiveCatalog returns an empty live catalog when the DB has zero published rows', async () => {
    const cat = await getLiveCatalog();
    expect(cat.fromDb).toBe(true);
    expect(cat.products).toHaveLength(0);
  });
});

describe('Multi-parcel status and pricing', () => {
  it('keeps processing until the last parcel reaches Baku', async () => {
    await seedProduct({ id: 'local', priceMin: 5, priceMax: 5, bakuStockQty: 1 });
    await seedProduct({ id: 'remote', priceMin: 10, priceMax: 10, fulfillmentMode: 'europe_preorder' });
    const order = await createOrder(checkout([{ id: 'local', qty: 1 }, { id: 'remote', qty: 1 }], { finDeferred: true }),
      lookupOf(['local', 'remote']), DEFAULT_SETTINGS);
    expect(order.shipmentsCount).toBe(2);
    const rows = await client.execute("SELECT id FROM order_shipments WHERE warehouse <> 'BAKU'");
    const input = { shipmentId: String(rows.rows[0].id), cargoCompany: 'Aser' as const, cargoTrackingId: '',
      cargoFeeAzn: 2, note: '', actorName: 'QA' };
    const status = async () => (await client.execute('SELECT status FROM orders')).rows[0].status;
    await updateOrderShipment({ ...input, status: 'in_transit' });
    expect(await status()).toBe('processing');
    await updateOrderShipment({ ...input, status: 'at_baku_hub' });
    expect(await status()).toBe('ready_in_baku');
  });

  it('never assigns a gateway to unknown prices or estimates', async () => {
    for (const [id, priceMin, priceMax] of [['missing', null, null], ['range', 10, 12]] as const) {
      await seedProduct({ id, priceMin, priceMax, bakuStockQty: 2 });
      await createOrder(checkout([{ id, qty: 1 }]), lookupOf([id]), { ...DEFAULT_SETTINGS, paymentMode: 'gateway' });
    }
    expect((await client.execute("SELECT count(*) AS n FROM orders WHERE payment_mode='manual'")).rows[0].n).toBe(2);
  });
});

it('asks for confirmation after a price appears and never reopens a paid gateway order', async () => {
  await seedProduct({ id: 'quoted', priceMin: 10, priceMax: 10, bakuStockQty: 2 });
  const lookup = lookupOf(['quoted']);
  const settings = { ...DEFAULT_SETTINGS, paymentMode: 'gateway' as const };
  const unpriced = checkout([{ id: 'quoted', qty: 1, quotedUnpriced: true }]);
  await expect(createOrder(unpriced, lookup, settings)).rejects.toThrow('invalid_variant_price');
  const fixed = checkout([{ id: 'quoted', qty: 1, unitPriceMin: 10 }], { idempotencyKey: 'gateway-retry' });
  expect((await createOrder(fixed, lookup, settings)).gatewayPending).toBe(true);
  await client.execute("UPDATE orders SET payment_status = 'paid'");
  expect((await createOrder(fixed, lookup, settings)).gatewayPending).toBe(false);
  expect(await stockOf('quoted')).toBe(1);
});

describe('Promo discounts, 6-char resident FİN, Gəncə Gəl-Al, and courier thresholds', () => {
  it('applies authoritative promo discount, validates 6-char resident FİN, and stores Gəl-Al/courier metadata', async () => {
    await seedProduct({ id: 'eu-promo', priceMin: 100, priceMax: 100, fulfillmentMode: 'europe_preorder' });
    const settings = {
      ...DEFAULT_SETTINGS,
      courierBaseFeeAzn: 5,
      freeCourierThresholdAzn: 150,
      promoRules: [{ code: 'IRZ10', discountPct: 10, minOrderAzn: 50, active: true }],
    };

    // 6-char FİN rejected when finForeignResident=false
    await expect(
      createOrder(
        checkout([{ id: 'eu-promo', qty: 1 }], { finCode: '1A2B3C', finForeignResident: false }),
        lookupOf(['eu-promo']),
        settings,
      ),
    ).rejects.toThrow('fin_required');

    // 6-char FİN accepted when finForeignResident=true + Gəncə Gəl-Al + IRZ10 promo
    const created = await createOrder(
      checkout([{ id: 'eu-promo', qty: 1 }], {
        finCode: '1A2B3C',
        finForeignResident: true,
        deliveryMethod: 'pickup',
        pickupCity: 'ganja',
        pickupPointId: 'ganja_center_branch',
        promoCode: 'irz10',
        phoneVerified: true,
      }),
      lookupOf(['eu-promo']),
      settings,
    );
    expect(created.totalMinAzn).toBe(90);
    expect(created.totalMaxAzn).toBe(90);

    const row = await client.execute({ sql: 'SELECT cargo_fee_azn AS fee, address_json AS aj FROM orders WHERE id = ?', args: [created.id] });
    expect(Number(row.rows[0].fee)).toBe(0);
    const meta = JSON.parse(String(row.rows[0].aj));
    expect(meta.promoCode).toBe('IRZ10');
    expect(meta.discountAzn).toBe(10);
    expect(meta.pickupPointId).toBe('ganja_center_branch');
    expect(meta.phoneVerified).toBe(true);
    expect(meta.finForeignResident).toBe(true);
  });

  it('charges courier base fee below threshold and waives it above free threshold', async () => {
    await seedProduct({ id: 'cour1', priceMin: 60, priceMax: 60, bakuStockQty: 5 });
    const settings = { ...DEFAULT_SETTINGS, courierBaseFeeAzn: 5, freeCourierThresholdAzn: 150 };

    const under = await createOrder(
      checkout([{ id: 'cour1', qty: 1 }], { deliveryMethod: 'courier', address: 'Nizami küç. 10, Bakı', city: 'baku', rayon: 'nesimi' }),
      lookupOf(['cour1']),
      settings,
    );
    const over = await createOrder(
      checkout([{ id: 'cour1', qty: 3 }], { deliveryMethod: 'courier', address: 'Nizami küç. 10, Bakı', city: 'baku', rayon: 'nesimi' }),
      lookupOf(['cour1']),
      settings,
    );

    const rUnder = await client.execute({ sql: 'SELECT cargo_fee_azn AS fee FROM orders WHERE id = ?', args: [under.id] });
    const rOver = await client.execute({ sql: 'SELECT cargo_fee_azn AS fee FROM orders WHERE id = ?', args: [over.id] });
    expect(Number(rUnder.rows[0].fee)).toBe(5);
    expect(Number(rOver.rows[0].fee)).toBe(0);
  });
});
