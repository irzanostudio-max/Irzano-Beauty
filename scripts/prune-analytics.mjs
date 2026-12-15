// Analytics retention job: rolls raw analytics_events older than the retention window into the
// analytics_daily summary table, then deletes the raw rows it rolled up.
//
//   npm run analytics:prune
//   ANALYTICS_RETENTION_DAYS=30 npm run analytics:prune
//
// Safe to run on a schedule and safe to re-run: each UTC day is rolled up and deleted inside one
// transaction, and the upsert is keyed on (day, type, product_id), so a second run finds nothing left
// to roll and changes no counts. Only counts are carried over — path and meta_json (which can hold a
// customer's search query) are dropped, so the summary table holds no PII.

import { createClient } from '@libsql/client';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { syncSchema } from './schema-sync.mjs';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(DIR, '..');

export const DAY_MS = 86_400_000;

/**
 * How far back the day-by-day rollup will walk, however old the oldest raw event claims to be.
 * A year of catch-up is far more than a job on any sane schedule needs; the cap exists so one
 * corrupt timestamp cannot turn a routine run into tens of thousands of round trips.
 */
export const MAX_ROLLUP_DAYS = 400;
export const DEFAULT_RETENTION_DAYS = 90;
/** Settings key holding the exact UTC-midnight boundary every raw row below has been rolled up. */
export const ROLLED_THROUGH_KEY = 'analytics_rolled_through_ms';

/** libSQL connection, resolved exactly like src/db/index.ts: a local file by default, Turso when set. */
export function makeClient(env = process.env) {
  const url = env.TURSO_DATABASE_URL?.trim() || 'file:local.db';
  const authToken = env.TURSO_AUTH_TOKEN?.trim() || undefined;
  return createClient(authToken ? { url, authToken } : { url });
}

/** Retention window in whole days; env override must be a positive integer. */
export function retentionDays(env = process.env) {
  const raw = Number(env.ANALYTICS_RETENTION_DAYS);
  return Number.isInteger(raw) && raw > 0 ? raw : DEFAULT_RETENTION_DAYS;
}

/** Start of the UTC day containing `ms`. The epoch is UTC-midnight aligned, so this is pure maths. */
export const startOfUtcDay = (ms) => Math.floor(ms / DAY_MS) * DAY_MS;

/** 'YYYY-MM-DD' in UTC, matching SQLite's strftime('%Y-%m-%d', created_at/1000, 'unixepoch'). */
export const dayKey = (ms) => new Date(ms).toISOString().slice(0, 10);

/**
 * The instant raw events stop being kept: UTC midnight `retention` days back. Rolling on whole-day
 * boundaries is what keeps the summary and the raw table disjoint — a day is never half-rolled.
 */
export function rollupBoundary(nowMs, retention) {
  return startOfUtcDay(nowMs) - retention * DAY_MS;
}

/**
 * Applies src/db/schema.sql (the single source of truth) so a standalone run never hits a missing
 * table. Uses the shared bootstrap rather than executing schema.sql in file order. Running the statements
 * straight through fails on any database that predates a column: `CREATE TABLE IF NOT EXISTS` is a
 * no-op on the existing table, and the index declared over the new column then aborts the whole
 * retention run with "no such column".
 */
export async function ensureSchema(client) {
  await syncSchema(client, readFileSync(path.join(ROOT, 'src/db/schema.sql'), 'utf8'));
}

const INSERT_DAY = `
  INSERT INTO analytics_daily (day, type, product_id, count)
  SELECT strftime('%Y-%m-%d', created_at / 1000, 'unixepoch'), type, COALESCE(product_id, ''), COUNT(*)
  FROM analytics_events
  WHERE created_at >= ? AND created_at < ?
  GROUP BY 1, 2, 3
  ON CONFLICT (day, type, product_id)
  DO UPDATE SET count = analytics_daily.count + excluded.count`;

const DELETE_DAY = 'DELETE FROM analytics_events WHERE created_at >= ? AND created_at < ?';

/**
 * Rolls every whole UTC day below the retention boundary into analytics_daily and deletes the raw rows.
 * One transaction per day keeps each batch small and makes an interrupted run resumable.
 *
 * @returns {Promise<{boundaryMs: number, daysScanned: number, rolledRows: number, deletedRows: number}>}
 */
export async function rollupAnalytics(client, options = {}) {
  const nowMs = options.nowMs ?? Date.now();
  const retention = options.retentionDays ?? retentionDays();
  const boundaryMs = rollupBoundary(nowMs, retention);

  const oldest = await client.execute('SELECT MIN(created_at) AS min_at FROM analytics_events');
  const minAt = oldest.rows[0]?.min_at;
  if (minAt === null || minAt === undefined) {
    await recordRolledThrough(client, boundaryMs);
    return { boundaryMs, daysScanned: 0, rolledRows: 0, deletedRows: 0 };
  }

  let daysScanned = 0;
  let rolledRows = 0;
  let deletedRows = 0;
  // Floor the starting day. `minAt` comes from the data, and one malformed row — a `created_at`
  // written in seconds rather than milliseconds, or a literal 0 — would otherwise start the loop in
  // 1970 and walk ~20,000 days, two write statements each, against Turso. Anything older than the
  // window below is swept by the final DELETE regardless of which day it falls in.
  const oldestDay = startOfUtcDay(boundaryMs - MAX_ROLLUP_DAYS * DAY_MS);
  const firstDay = Math.max(startOfUtcDay(Number(minAt)), oldestDay);
  for (let dayStart = firstDay; dayStart < boundaryMs; dayStart += DAY_MS) {
    const dayEnd = Math.min(dayStart + DAY_MS, boundaryMs);
    const [inserted, deleted] = await client.batch(
      [
        { sql: INSERT_DAY, args: [dayStart, dayEnd] },
        { sql: DELETE_DAY, args: [dayStart, dayEnd] },
      ],
      'write',
    );
    daysScanned += 1;
    rolledRows += Number(inserted.rowsAffected ?? 0);
    deletedRows += Number(deleted.rowsAffected ?? 0);
  }
  const stale = await client.execute({
    sql: 'DELETE FROM analytics_events WHERE created_at < ?',
    args: [oldestDay],
  });
  deletedRows += Number(stale.rowsAffected ?? 0);

  await recordRolledThrough(client, boundaryMs);
  return { boundaryMs, daysScanned, rolledRows, deletedRows };
}

/** Publishes the boundary so the admin page knows where the summary ends and the raw rows begin. */
async function recordRolledThrough(client, boundaryMs) {
  await client.execute({
    sql: `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)
          ON CONFLICT (key) DO UPDATE SET value = MAX(CAST(settings.value AS INTEGER), CAST(excluded.value AS INTEGER)),
            updated_at = excluded.updated_at`,
    args: [ROLLED_THROUGH_KEY, String(boundaryMs), Date.now()],
  });
}

async function main() {
  const client = makeClient();
  try {
    await ensureSchema(client);
    const retention = retentionDays();
    const result = await rollupAnalytics(client, { retentionDays: retention });
    process.stdout.write(
      `analytics retention: ${retention} days (keeping events from ${dayKey(result.boundaryMs)} onwards)\n` +
        `rolled up ${result.rolledRows} summary rows across ${result.daysScanned} day(s); deleted ${result.deletedRows} raw events\n`,
    );
  } finally {
    client.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
