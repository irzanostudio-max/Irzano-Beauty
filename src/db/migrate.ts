import type { Client } from '@libsql/client';
import schemaSql from './schema.sql?raw';

/** CREATE statements from src/db/schema.sql (the single source of truth). Comments stripped, then split. */
export const STATEMENTS: string[] = schemaSql
  .replace(/--.*$/gm, '')
  .split(';')
  .map((s) => s.trim())
  .filter(Boolean);

/**
 * Additive ALTER statements for existing databases (like local.db or an already-seeded Turso DB)
 * that were created before newer columns were added. Safe to re-run: duplicate-column errors are ignored.
 */
const ADDITIVE_COLUMNS: readonly string[] = [
  "ALTER TABLE order_items ADD COLUMN note TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE order_items ADD COLUMN source_country TEXT NOT NULL DEFAULT 'DK'",
  "ALTER TABLE order_shipments ADD COLUMN batch_code TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE order_shipments ADD COLUMN receipt_url TEXT NOT NULL DEFAULT ''",
];

/**
 * Idempotent schema creation; run on every seed and once per server process.
 * Raw CREATE TABLE IF NOT EXISTS keeps setup zero-config and works on the exFAT drive without drizzle-kit.
 */
export async function migrate(client: Client): Promise<void> {
  for (const sql of STATEMENTS) await client.execute(sql);
  for (const alter of ADDITIVE_COLUMNS) {
    try {
      await client.execute(alter);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (!/duplicate column/i.test(msg)) throw err;
    }
  }
}

/** The tables migrate() creates; used by tests to guard against schema drift. */
export const TABLES = [
  'users', 'sessions', 'login_rate_limits', 'products', 'product_media',
  'orders', 'order_items', 'order_shipments', 'order_events', 'price_inquiries',
  'analytics_events', 'settings',
] as const;
