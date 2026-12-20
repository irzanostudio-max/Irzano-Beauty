import { createClient, type Client } from '@libsql/client';
import { describe, expect, test } from 'vitest';
import { DECLARED_COLUMNS, addMissingColumns, migrate } from './migrate';

/**
 * Regression cover for the migration order. On a database that already holds a products table,
 * CREATE TABLE IF NOT EXISTS is a no-op, so anything declared over a newer column (the products_search
 * index, the FTS5 table) fails with "no such column" and ensureReady() takes down every request.
 * migrate() therefore has to create tables, add the missing columns, and only then build the rest.
 */

/** A products table as an older deploy created it: no search_blob, no logistics or cost columns. */
const OLD_PRODUCTS = `CREATE TABLE products (
  id TEXT PRIMARY KEY, slug TEXT NOT NULL UNIQUE,
  type TEXT NOT NULL DEFAULT 'product', status TEXT NOT NULL DEFAULT 'published',
  source TEXT NOT NULL DEFAULT 'studio', idx INTEGER NOT NULL DEFAULT 0,
  brand_key TEXT NOT NULL, title TEXT NOT NULL, official_name TEXT NOT NULL,
  category TEXT NOT NULL, subcategory TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
)`;

/** An order_items table from the same era, missing the columns that drifted on the seed path. */
const OLD_ORDER_ITEMS = `CREATE TABLE order_items (
  id TEXT PRIMARY KEY, order_id TEXT NOT NULL, product_id TEXT NOT NULL,
  qty INTEGER NOT NULL DEFAULT 1
)`;

/** A legacy reviews table without skin_profile or photo_key. */
const OLD_REVIEWS = `CREATE TABLE reviews (
  customer_id TEXT NOT NULL, product_id TEXT NOT NULL,
  rating INTEGER NOT NULL, body TEXT NOT NULL,
  created_at INTEGER NOT NULL, PRIMARY KEY(customer_id, product_id)
)`;

async function legacyDb(): Promise<Client> {
  const client = createClient({ url: ':memory:' });
  await client.executeMultiple(String.raw`
    CREATE TABLE customers(id TEXT PRIMARY KEY,email TEXT UNIQUE NOT NULL,password_hash TEXT NOT NULL,created_at INTEGER NOT NULL);
    CREATE TABLE customer_sessions(digest TEXT PRIMARY KEY,customer_id TEXT NOT NULL REFERENCES customers(id),expires INTEGER NOT NULL);
    CREATE TABLE orders(id TEXT PRIMARY KEY,code TEXT NOT NULL UNIQUE,customer_id TEXT REFERENCES customers(id),customer_name TEXT NOT NULL,phone TEXT NOT NULL,created_at INTEGER NOT NULL,updated_at INTEGER NOT NULL);
    INSERT INTO customers VALUES ('cust_legacy','legacy@example.test','unused',1);
    INSERT INTO customer_sessions VALUES ('digest','cust_legacy',9999);
    INSERT INTO orders VALUES ('old','IRZ-123456','cust_legacy','Ayla','1234',1,1);
  `);
  await client.execute(OLD_PRODUCTS);
  await client.execute(OLD_ORDER_ITEMS);
  await client.execute(OLD_REVIEWS);
  await client.execute({
    sql: `INSERT INTO products (id, slug, type, status, source, idx, brand_key, title, official_name, category, subcategory, created_at, updated_at)
          VALUES (?, ?, 'product', 'published', 'studio', 1, 'Test_Brand', 'Test Serum', 'Test Serum', 'skincare', '', 1, 1)`,
    args: ['test_p_legacy', 'test-serum-legacy'],
  });
  await client.execute({
    sql: `INSERT INTO reviews (customer_id, product_id, rating, body, created_at) VALUES (?, ?, 5, 'Great serum', 1)`,
    args: ['cust_legacy', 'test_p_legacy'],
  });
  return client;
}

const columnsOf = async (client: Client, table: string) =>
  (await client.execute(`PRAGMA table_info(${table})`)).rows.map((r) => String(r.name));

describe('additive migration', () => {
  test('derives the declared columns from schema.sql instead of a hand-kept list', () => {
    expect(DECLARED_COLUMNS.get('products')?.map((c) => c.name)).toContain('search_blob');
    expect(DECLARED_COLUMNS.get('order_items')?.map((c) => c.name)).toEqual(
      expect.arrayContaining(['note', 'source_country']),
    );
    // Table constraints are not columns: analytics_daily's composite PRIMARY KEY must not leak in.
    expect(DECLARED_COLUMNS.get('analytics_daily')?.map((c) => c.name)).toEqual([
      'day', 'type', 'product_id', 'count',
    ]);
  });

  test('migrate() succeeds against a database created from an older schema', async () => {
    const client = await legacyDb();

    await expect(migrate(client)).resolves.toBeUndefined();

    expect(await columnsOf(client, 'products')).toContain('search_blob');
    expect(await columnsOf(client, 'order_items')).toEqual(expect.arrayContaining(['note', 'source_country']));
    expect(await columnsOf(client, 'reviews')).toEqual(expect.arrayContaining(['skin_profile', 'photo_key']));
    const existingReview = await client.execute('SELECT body, skin_profile, photo_key FROM reviews WHERE customer_id = ?', ['cust_legacy']);
    expect(existingReview.rows[0]?.body).toBe('Great serum');
    expect(existingReview.rows[0]?.skin_profile).toBe('');
    client.close();
  });

  test('migrate() stays idempotent on that database: a second run still succeeds', async () => {
    const client = await legacyDb();
    await migrate(client);

    await expect(migrate(client)).resolves.toBeUndefined();

    expect(await addMissingColumns(client)).toEqual([]);
    client.close();
  });

  test('the index and the FTS table over search_blob exist after migrating a legacy database', async () => {
    const client = await legacyDb();
    await migrate(client);

    const objects = (
      await client.execute("SELECT name FROM sqlite_master WHERE type IN ('index', 'table', 'trigger')")
    ).rows.map((r) => String(r.name));
    const row=(await client.execute("SELECT email,pending_email_expires_at,last_seen_at,claimable,code FROM customers c JOIN customer_sessions s ON s.customer_id=c.id JOIN orders o ON o.customer_id=c.id")).rows[0];
    expect(row).toMatchObject({email:'legacy@example.test',pending_email_expires_at:0,last_seen_at:0,claimable:1,code:'IRZ-123456'});
    expect(objects).toContain('customer_sessions_owner');
    expect(await columnsOf(client,'customers')).toContain('pending_email_expires_at');
    expect(await columnsOf(client,'orders')).toContain('claimable');
    expect(await columnsOf(client,'customer_sessions')).toContain('last_seen_at');
    expect(objects).toContain('products_search');
    expect(objects).toContain('products_fts');
    client.close();
  });

  test('reports the columns it added and adds nothing on a fresh database', async () => {
    const legacy = await legacyDb();
    const added = await addMissingColumns(legacy);
    expect(added).toContain('products.search_blob');
    expect(added).toContain('order_items.note');
    legacy.close();

    const fresh = createClient({ url: ':memory:' });
    await migrate(fresh);
    expect(await addMissingColumns(fresh)).toEqual([]);
    fresh.close();
  });
});
