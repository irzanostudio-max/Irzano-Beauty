import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { client } from '../db';
import { cargoManifestChunks, listAdminOrders, listPriceInquiries, orderSummary } from './orders-repo';

vi.mock('../db', async () => {
  const { createClient } = await import('@libsql/client');
  const { drizzle } = await import('drizzle-orm/libsql');
  const schema = await import('../db/schema');
  const { migrate } = await import('../db/migrate');
  const client = createClient({ url: ':memory:' });
  await migrate(client);
  return { client, db: drizzle(client, { schema }), schema, ensureReady: async () => {} };
});

beforeAll(async () => {
  await client.executeMultiple(`
    WITH RECURSIVE seq(n) AS (VALUES(1) UNION ALL SELECT n + 1 FROM seq WHERE n < 81)
    INSERT INTO orders(id,code,customer_name,phone,created_at,updated_at,status,total_min_azn,payment_status)
    SELECT printf('o%03d',n), printf('TEST%03d',n), 'Fixture', '', 1, 1,
           CASE WHEN n <= 22 THEN 'delivered' ELSE 'received' END,
           1, CASE WHEN n <= 3 THEN 'paid' ELSE 'pending' END FROM seq;
    INSERT INTO order_shipments(id,order_id,updated_at) SELECT id,id,1 FROM orders;
    INSERT INTO order_items(id,order_id,product_id) SELECT id,id,'fixture' FROM orders;
    INSERT INTO price_inquiries(id,code,product_id,customer_name,phone,created_at,updated_at)
      SELECT id,code,'fixture','Fixture','',1,1 FROM orders;
  `);
});

afterAll(() => client.close());

describe('bounded order queries', () => {
  it('filters before pagination and resolves timestamp ties deterministically', async () => {
    const first = await listAdminOrders('delivered', 1);
    const last = await listAdminOrders('delivered', 99);
    expect(first.counts).toEqual({ all: 81, open: 59, delivered: 22 });
    expect(first.rows).toHaveLength(20);
    expect(last.page).toBe(2);
    expect(last.rows.map((r) => r.order.id)).toEqual(['o002', 'o001']);
    expect(last.rows[1].shipments[0].orderId).toBe('o001');
    expect(last.rows[1].items[0].orderId).toBe('o001');
    expect((await listAdminOrders('open', 3)).rows).toHaveLength(19);
    expect((await listAdminOrders('invalid', NaN)).page).toBe(1);
  });

  it('preserves full totals with small pages', async () => {
    expect(await orderSummary()).toMatchObject({ totalOrders: 81, paidCount: 3, paidRevenue: 3, gmv: 81 });
    const inquiries = await listPriceInquiries(1, 10);
    expect(inquiries.open).toBe(81);
    expect(inquiries.rows).toHaveLength(10);
  });

  it('exports all orders across the batch boundary with a single header', async () => {
    const chunks = [];
    for await (const chunk of cargoManifestChunks()) chunks.push(chunk);
    const lines = chunks.join('').split('\r\n');
    expect(chunks).toHaveLength(3);
    expect(lines).toHaveLength(82);
    expect(lines[0]).toMatch(/^\uFEFFOrderCode/);
    expect(new Set(lines.slice(1).map((row) => row.split(',')[0])).size).toBe(81);
  });
});
