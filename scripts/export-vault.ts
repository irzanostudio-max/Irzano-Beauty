/**
 * Exports admin-managed (partner) products to a standalone, master-catalog-shaped JSON file under
 * `exports/`. Non-destructive: it never touches `website_catalog_master.json` or the vault's `.md` /
 * `product.json` dual storage — merging a reviewed export into the vault stays a deliberate step.
 *
 * Run: `npm run export-vault`  (reads Turso via TURSO_* env, else local.db)
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createClient } from '@libsql/client';
import { asc } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/libsql';
import { products, productMedia } from '../src/db/schema';
import { buildExport } from '../src/lib/vault-export';
import type { MediaRow } from '../src/lib/media-repo';

async function main(): Promise<void> {
  const url = process.env.TURSO_DATABASE_URL || 'file:local.db';
  const authToken = process.env.TURSO_AUTH_TOKEN || undefined;
  const db = drizzle(createClient({ url, authToken }));

  const rows = (await db.select().from(products).orderBy(asc(products.index))).filter((r) => r.source === 'partner');
  const media = await db.select().from(productMedia).orderBy(asc(productMedia.position));

  const byProduct = new Map<string, MediaRow[]>();
  for (const m of media) {
    const list = byProduct.get(m.productId) ?? [];
    list.push(m);
    byProduct.set(m.productId, list);
  }

  const out = buildExport(rows, byProduct);
  const stamp = out.generated_at.replace(/[:.]/g, '-');
  const outDir = path.resolve(process.cwd(), 'exports');
  await mkdir(outDir, { recursive: true });
  const file = path.join(outDir, `partner-catalog-${stamp}.json`);
  await writeFile(file, JSON.stringify(out, null, 2), 'utf8');
  console.log(`exported ${out.total_products} partner product(s) -> ${path.relative(process.cwd(), file)}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
