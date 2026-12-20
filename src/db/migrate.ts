import type { Client } from '@libsql/client';
import {
  addMissingColumns as syncColumns,
  declaredColumns,
  parseStatements,
  syncSchema,
} from '../../scripts/schema-sync.mjs';
import schemaSql from './schema.sql?raw';

/**
 * CREATE statements from src/db/schema.sql (the single source of truth).
 *
 * Parsed by the shared splitter rather than re-implemented here: SQL comments can contain a `;`,
 * so stripping them before the split is load-bearing, and that rule needs exactly one home.
 */
export const STATEMENTS: string[] = parseStatements(schemaSql);

let ftsEnabled = false;

/**
 * True once migrate() has built the full-text index in this process. Callers that can fall back to a
 * scan (src/lib/catalog-query.ts) should check this instead of assuming FTS5 exists.
 */
export function isFtsEnabled(): boolean {
  return ftsEnabled;
}

export { FTS_STATEMENTS, migrateFts } from '../../scripts/schema-sync.mjs';

/** The columns schema.sql declares per table, derived from its `CREATE TABLE` statements. */
export const DECLARED_COLUMNS = declaredColumns(schemaSql);

/** `ALTER TABLE ... ADD COLUMN` for every column an existing table is missing. */
export function addMissingColumns(client: Client): Promise<string[]> {
  return syncColumns(client, schemaSql);
}

/**
 * Idempotent schema creation; run on every seed and once per server process.
 * Raw CREATE TABLE IF NOT EXISTS keeps setup zero-config and works on the exFAT drive without drizzle-kit.
 *
 * The ordering this depends on — tables, then missing columns, then everything that references
 * them — lives in `scripts/schema-sync.mjs` so the seed script runs exactly the same bootstrap.
 * They were separate implementations once, and they drifted: the seed script never built the
 * full-text index, so a freshly seeded database had no `products_fts` at all.
 */
export async function migrate(client: Client): Promise<void> {
  const { fts } = await syncSchema(client, schemaSql);
  ftsEnabled = fts;
}

/** The tables migrate() creates; used by tests to guard against schema drift. */
export const TABLES = [
  'customers', 'customer_avatars', 'media_blobs', 'customer_addresses', 'customer_otps', 'review_votes', 'customer_identities', 'customer_sessions', 'customer_limits', 'favorites', 'reviews',
  'product_questions', 'product_alerts', 'order_notifications',
  'users', 'sessions', 'login_rate_limits', 'products', 'product_media',
  'orders', 'order_items', 'order_shipments', 'order_events', 'price_inquiries',
  'analytics_events', 'analytics_daily', 'settings',
] as const;
