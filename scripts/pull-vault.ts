/**
 * Pulls Zone-A operational truth (price, Baku stock, fulfillment mode, cargo metadata) from Turso/local.db
 * into `exports/turso-operational-snapshot.json` (never exposing costs or PII).
 *
 * When `--apply` is passed, merges live operational prices and Baku stock booleans into matching
 * `03_Products_Catalog/**\/product.json` files without touching Zone-B knowledge fields.
 * Follow `--apply` with `py -3 ../00_Agent_OS/Scripts/sync_vault.py` to propagate into `.md` and MOCs.
 *
 * Run: `npm run pull-vault` or `npm run pull-vault -- --apply`
 */
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@libsql/client';
import { asc } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/libsql';
import { products } from '../src/db/schema';
import {
  applyOperationalEntryToProductJson,
  buildOperationalSnapshot,
  type OperationalEntry,
} from '../src/lib/vault-export';

async function collectProductJsonFiles(dir: string, out: string[] = []): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== 'media') await collectProductJsonFiles(full, out);
    } else if (entry.name === 'product.json') {
      out.push(full);
    }
  }
  return out;
}

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const STOREFRONT_ROOT = path.resolve(SCRIPT_DIR, '..');
const VAULT_ROOT = path.resolve(STOREFRONT_ROOT, '..');

async function main(): Promise<void> {
  const apply = process.argv.includes('--apply');
  const url = process.env.TURSO_DATABASE_URL || `file:${path.join(STOREFRONT_ROOT, 'local.db')}`;
  const authToken = process.env.TURSO_AUTH_TOKEN || undefined;
  const db = drizzle(createClient({ url, authToken }));

  const rows = await db.select().from(products).orderBy(asc(products.index));
  const snapshot = buildOperationalSnapshot(rows);

  const outDir = path.join(STOREFRONT_ROOT, 'exports');
  await mkdir(outDir, { recursive: true });
  const snapFile = path.join(outDir, 'turso-operational-snapshot.json');
  await writeFile(snapFile, JSON.stringify(snapshot, null, 2) + '\n', 'utf8');
  console.log(`pulled ${snapshot.total_products} operational row(s) -> ${path.relative(STOREFRONT_ROOT, snapFile)}`);

  if (!apply) return;

  const byId = new Map<string, OperationalEntry>(snapshot.entries.map((e) => [e.id, e]));
  const catalogDir = path.join(VAULT_ROOT, '03_Products_Catalog');
  const pjFiles = await collectProductJsonFiles(catalogDir);
  let updated = 0;

  for (const file of pjFiles) {
    const raw = await readFile(file, 'utf8');
    const pj = JSON.parse(raw.replace(/^\uFEFF/, '')) as Record<string, unknown>;
    const id = typeof pj.id === 'string' ? pj.id : '';
    const entry = byId.get(id);
    if (!entry) continue;
    const { changed, next } = applyOperationalEntryToProductJson(pj, entry);
    if (changed) {
      await writeFile(file, JSON.stringify(next, null, 4) + '\n', 'utf8');
      updated += 1;
    }
  }
  console.log(`applied operational updates to ${updated} vault product.json file(s)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
