import type { Client } from '@libsql/client';
import schemaSql from './schema.sql?raw';

/** CREATE statements from src/db/schema.sql (the single source of truth). Comments stripped, then split. */
export const STATEMENTS: string[] = schemaSql
  .replace(/--.*$/gm, '')
  .split(';')
  .map((s) => s.trim())
  .filter(Boolean);

/**
 * Idempotent schema creation; run on every seed and once per server process.
 * Raw CREATE TABLE IF NOT EXISTS keeps setup zero-config and works on the exFAT drive without drizzle-kit.
 */
export async function migrate(client: Client): Promise<void> {
  for (const sql of STATEMENTS) await client.execute(sql);
}

/** The tables migrate() creates; used by tests to guard against schema drift. */
export const TABLES = [
  'users', 'sessions', 'products', 'product_media',
  'orders', 'order_items', 'order_events', 'analytics_events', 'settings',
] as const;
