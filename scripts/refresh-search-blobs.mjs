#!/usr/bin/env node
/**
 * Recomputes `products.search_blob` for every row, from the row itself.
 *
 * `search_blob` is the text the SQL catalog search looks at, and what the full-text index is built
 * from. It is written on insert and on every admin save, so it only goes stale when the *recipe*
 * changes — as it did when the three-language category labels were folded into the haystack. A
 * migration cannot fix that: `migrate()` adds columns and indexes, it never rewrites data.
 *
 * Shared with db:seed. Only the database row is authoritative after initial import.

 * Safe to run repeatedly: a row whose blob is already correct is skipped, so a second run reports
 * zero. Rows it does update fire the `products_fts_update` trigger, which re-indexes them.
 *
 * Run it after any change to how the haystack is built, and before lowering CATALOG_MEMORY_MAX or
 * letting the catalog grow past it — those are the moments the SQL search path starts serving real
 * traffic.
 *
 *   node scripts/refresh-search-blobs.mjs            # against TURSO_DATABASE_URL, or local.db
 *   node scripts/refresh-search-blobs.mjs --dry-run  # report what would change, write nothing
 */

import { createClient } from '@libsql/client';
import { brandName, buildSearchBlob } from './search-blob.mjs';

import { fileURLToPath } from 'node:url';

/**
 * Mirrors `cleanName` in `src/lib/text.ts`, which is how `live-catalog.ts` and the seed script both
 * derive a product's name. It strips the stock marker and nothing else — in particular it leaves the
 * brand prefix in place, because the rendered product name keeps it and the search text has to
 * describe what the page actually says.
 */
function nameFor(row) {
  return String(row.official_name || row.title || '')
    .replace(/\s*\(\s*BAKU IN-STOCK!?\s*\)\s*/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseList(json) {
  try {
    const parsed = JSON.parse(json || '[]');
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

/** Reindex bounded pages. Never replace a newer admin edit with a stale read. */
export async function refreshSearchBlobs(client, dryRun = false) {
  let cursor = null;
  let changed = 0;
  let count = 0;
  for (;;) {
    const { rows } = await client.execute({
      sql: `SELECT id, brand_key, official_name, title, category, subcategory, volume,
                   key_actives_json, summary_az, summary_ru, summary_en, search_blob, updated_at
            FROM products ${cursor == null ? '' : 'WHERE id > ?'} ORDER BY id LIMIT 128`,
      args: cursor == null ? [] : [cursor],
    });
    if (!rows.length) break;
    count += rows.length;
    cursor = rows[rows.length - 1].id;
    for (const row of rows) {
      const blob = buildSearchBlob({
        brand: brandName(String(row.brand_key || '')),
        brandKey: String(row.brand_key || ''),
        category: String(row.category || ''),
        name: nameFor(row),
        title: String(row.title || ''),
        subcategory: String(row.subcategory || ''),
        volume: String(row.volume || ''),
        keyActives: parseList(row.key_actives_json),
        summary: {
          az: String(row.summary_az || ''),
          ru: String(row.summary_ru || ''),
          en: String(row.summary_en || ''),
        },
      });
      if (blob === String(row.search_blob ?? '')) continue;
      if (dryRun) {
        changed++;
        continue;
      }
      const res = await client.execute({
        sql: 'UPDATE products SET search_blob = ? WHERE id = ? AND updated_at IS ? AND search_blob IS ?',
        args: [blob, row.id, row.updated_at, row.search_blob],
      });
      changed += res.rowsAffected;
    }
  }
  return { count, changed };
}

async function main() {
  const url = process.env.TURSO_DATABASE_URL?.trim() || 'file:local.db';
  const authToken = process.env.TURSO_AUTH_TOKEN?.trim();
  const client = createClient(authToken ? { url, authToken } : { url });
  const dryRun = process.argv.includes('--dry-run');
  try {
    const { count, changed } = await refreshSearchBlobs(client, dryRun);
    console.log(`${changed} of ${count} product(s) ${dryRun ? 'would be rewritten' : 'rewritten'}`);
  } finally {
    client.close();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch(() => {
    console.error('Search refresh failed. Check database configuration and schema.');
    process.exitCode = 1;
  });
}
