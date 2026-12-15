import { createClient, type Client } from '@libsql/client';
import { describe, expect, test } from 'vitest';
import { migrate } from './migrate';
// The retention job is a standalone .mjs script so it can run without the Astro runtime; the rollup
// itself is exported so it can be tested against an in-memory database.
import {
  DAY_MS,
  ROLLED_THROUGH_KEY,
  dayKey,
  rollupAnalytics,
  rollupBoundary,
  startOfUtcDay,
  retentionDays,
} from '../../scripts/prune-analytics.mjs';

const RETENTION = 90;
/** Fixed synthetic "now": 2026-06-01T12:00:00Z. No real traffic or customer data is used anywhere here. */
const NOW = Date.UTC(2026, 5, 1, 12, 0, 0);

async function freshDb(): Promise<Client> {
  const client = createClient({ url: ':memory:' });
  await migrate(client);
  return client;
}

/** Inserts a synthetic event; ids are sequential test fixtures, never real analytics ids. */
async function addEvent(client: Client, i: number, type: string, createdAt: number, productId: string | null) {
  await client.execute({
    sql: 'INSERT INTO analytics_events (id, type, product_id, path, created_at, meta_json) VALUES (?, ?, ?, ?, ?, ?)',
    args: [`test_ev_${i}`, type, productId, '/test', createdAt, '{}'],
  });
}

/** A spread of synthetic events: some well inside the retention window, most far outside it. */
async function seedEvents(client: Client) {
  const boundary = rollupBoundary(NOW, RETENTION);
  const old = [
    { type: 'product_view', at: boundary - 10 * DAY_MS, product: 'test-product-a' },
    { type: 'product_view', at: boundary - 10 * DAY_MS + 3_600_000, product: 'test-product-a' },
    { type: 'product_view', at: boundary - 10 * DAY_MS + 7_200_000, product: 'test-product-b' },
    { type: 'add_to_basket', at: boundary - 10 * DAY_MS, product: 'test-product-a' },
    { type: 'search_query', at: boundary - 4 * DAY_MS, product: null },
    { type: 'product_view', at: boundary - DAY_MS, product: 'test-product-a' },
    { type: 'checkout_start', at: boundary - DAY_MS, product: null },
  ];
  const recent = [
    { type: 'product_view', at: boundary + DAY_MS, product: 'test-product-a' },
    { type: 'add_to_basket', at: NOW - 3_600_000, product: 'test-product-b' },
  ];
  let i = 0;
  for (const e of [...old, ...recent]) await addEvent(client, i++, e.type, e.at, e.product);
  return { oldCount: old.length, recentCount: recent.length };
}

const totalDaily = async (client: Client) =>
  Number((await client.execute('SELECT COALESCE(SUM(count), 0) AS n FROM analytics_daily')).rows[0].n);
const totalRaw = async (client: Client) =>
  Number((await client.execute('SELECT COUNT(*) AS n FROM analytics_events')).rows[0].n);
const dailyRows = async (client: Client) =>
  (await client.execute('SELECT day, type, product_id, count FROM analytics_daily ORDER BY day, type, product_id')).rows.map(
    (r) => `${r.day}|${r.type}|${r.product_id}|${r.count}`,
  );

describe('rollup boundary', () => {
  test('keeps whole UTC days, so a day is never half rolled up', () => {
    const boundary = rollupBoundary(NOW, RETENTION);
    // Arrange / Act / Assert: the boundary is a UTC midnight exactly `retention` days back.
    expect(boundary).toBe(startOfUtcDay(boundary));
    expect(startOfUtcDay(NOW) - boundary).toBe(RETENTION * DAY_MS);
  });

  test('defaults to a 90 day window and ignores a junk override', () => {
    expect(retentionDays({})).toBe(90);
    expect(retentionDays({ ANALYTICS_RETENTION_DAYS: 'soon' })).toBe(90);
    expect(retentionDays({ ANALYTICS_RETENTION_DAYS: '30' })).toBe(30);
  });
});

describe('rollupAnalytics', () => {
  test('rolled-up totals equal the raw totals they replaced', async () => {
    const client = await freshDb();
    const { oldCount, recentCount } = await seedEvents(client);

    const result = await rollupAnalytics(client, { nowMs: NOW, retentionDays: RETENTION });

    expect(await totalDaily(client)).toBe(oldCount);
    expect(await totalRaw(client)).toBe(recentCount);
    expect(result.deletedRows).toBe(oldCount);
    client.close();
  });

  test('groups by UTC day, type and product without carrying path or meta', async () => {
    const client = await freshDb();
    const boundary = rollupBoundary(NOW, RETENTION);
    await seedEvents(client);

    await rollupAnalytics(client, { nowMs: NOW, retentionDays: RETENTION });

    const rows = await dailyRows(client);
    expect(rows).toContain(`${dayKey(boundary - 10 * DAY_MS)}|product_view|test-product-a|2`);
    expect(rows).toContain(`${dayKey(boundary - 10 * DAY_MS)}|product_view|test-product-b|1`);
    // A product-less event is keyed on '' so the upsert conflict target always matches.
    expect(rows).toContain(`${dayKey(boundary - 4 * DAY_MS)}|search_query||1`);
    const columns = (await client.execute('PRAGMA table_info(analytics_daily)')).rows.map((r) => String(r.name));
    expect(columns).toEqual(['day', 'type', 'product_id', 'count']);
    client.close();
  });

  test('is idempotent: a second run changes no count', async () => {
    const client = await freshDb();
    await seedEvents(client);

    await rollupAnalytics(client, { nowMs: NOW, retentionDays: RETENTION });
    const afterFirst = await dailyRows(client);
    const rawAfterFirst = await totalRaw(client);

    const second = await rollupAnalytics(client, { nowMs: NOW, retentionDays: RETENTION });

    expect(await dailyRows(client)).toEqual(afterFirst);
    expect(await totalRaw(client)).toBe(rawAfterFirst);
    expect(second.deletedRows).toBe(0);
    client.close();
  });

  test('a later run rolls the newly aged days and adds to the existing summary', async () => {
    const client = await freshDb();
    const { oldCount, recentCount } = await seedEvents(client);

    await rollupAnalytics(client, { nowMs: NOW, retentionDays: RETENTION });
    // A hundred days later the previously recent events have all aged past the boundary.
    await rollupAnalytics(client, { nowMs: NOW + 100 * DAY_MS, retentionDays: RETENTION });

    expect(await totalDaily(client)).toBe(oldCount + recentCount);
    expect(await totalRaw(client)).toBe(0);
    client.close();
  });

  test('backfilled events for an already rolled day add to that day instead of replacing it', async () => {
    const client = await freshDb();
    const boundary = rollupBoundary(NOW, RETENTION);
    await seedEvents(client);
    await rollupAnalytics(client, { nowMs: NOW, retentionDays: RETENTION });

    await addEvent(client, 900, 'product_view', boundary - 10 * DAY_MS, 'test-product-a');
    await rollupAnalytics(client, { nowMs: NOW, retentionDays: RETENTION });

    expect(await dailyRows(client)).toContain(`${dayKey(boundary - 10 * DAY_MS)}|product_view|test-product-a|3`);
    client.close();
  });

  test('publishes the boundary so the admin page can split summary from raw', async () => {
    const client = await freshDb();
    await seedEvents(client);

    const result = await rollupAnalytics(client, { nowMs: NOW, retentionDays: RETENTION });

    const [row] = (
      await client.execute({ sql: 'SELECT value FROM settings WHERE key = ?', args: [ROLLED_THROUGH_KEY] })
    ).rows;
    expect(Number(row.value)).toBe(result.boundaryMs);

    // An older run must never move the boundary backwards.
    await rollupAnalytics(client, { nowMs: NOW - 30 * DAY_MS, retentionDays: RETENTION });
    const [after] = (
      await client.execute({ sql: 'SELECT value FROM settings WHERE key = ?', args: [ROLLED_THROUGH_KEY] })
    ).rows;
    expect(Number(after.value)).toBe(result.boundaryMs);
    client.close();
  });

  test('an empty table is a no-op', async () => {
    const client = await freshDb();
    const result = await rollupAnalytics(client, { nowMs: NOW, retentionDays: RETENTION });
    expect(result).toMatchObject({ daysScanned: 0, rolledRows: 0, deletedRows: 0 });
    expect(await totalDaily(client)).toBe(0);
    client.close();
  });
});
