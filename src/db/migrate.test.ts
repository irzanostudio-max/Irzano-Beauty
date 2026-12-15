import { createClient } from '@libsql/client';
import { describe, expect, test } from 'vitest';
import { TABLES, migrate } from './migrate';

async function freshDb() {
  const client = createClient({ url: ':memory:' });
  await migrate(client);
  return client;
}

describe('migrate', () => {
  test('creates every expected table', async () => {
    const client = await freshDb();
    const rows = await client.execute("SELECT name FROM sqlite_master WHERE type='table'");
    const names = rows.rows.map((r) => String(r.name));
    for (const table of TABLES) expect(names).toContain(table);
    client.close();
  });

  test('is idempotent: running twice does not throw', async () => {
    const client = await freshDb();
    await expect(migrate(client)).resolves.toBeUndefined();
    client.close();
  });

  test('products table carries the logistics and private cost columns', async () => {
    const client = await freshDb();
    const info = await client.execute('PRAGMA table_info(products)');
    const cols = info.rows.map((r) => String(r.name));
    for (const col of ['fulfillment_mode', 'baku_stock_qty', 'source_country', 'cargo_class', 'weight_grams', 'cost_eur', 'cost_dkk', 'status', 'source']) {
      expect(cols).toContain(col);
    }
    client.close();
  });

  test('orders can hold a FIN code and customs figures', async () => {
    const client = await freshDb();
    const info = await client.execute('PRAGMA table_info(orders)');
    const cols = info.rows.map((r) => String(r.name));
    for (const col of ['fin_code', 'usd_total', 'duty_azn', 'code']) expect(cols).toContain(col);
    client.close();
  });

  test('reviews table carries skin_profile and photo_key columns', async () => {
    const client = await freshDb();
    const info = await client.execute('PRAGMA table_info(reviews)');
    const cols = info.rows.map((r) => String(r.name));
    expect(cols).toEqual(expect.arrayContaining(['skin_profile', 'photo_key']));
    client.close();
  });
});
