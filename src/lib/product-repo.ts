import { asc, eq } from 'drizzle-orm';
import { db, ensureReady } from '../db';
import { productMedia, products } from '../db/schema';
import { GUIDES as STATIC_GUIDES, PRODUCTS as STATIC_PRODUCTS } from './catalog';
import { toImageMedia } from './media-repo';
import type { ImageMedia } from './types';

export type ProductRow = typeof products.$inferSelect;

/** A product as the public site may see it: private cost and exact stock figures removed. */
export interface PublicProduct {
  id: string;
  slug: string;
  type: string;
  brandKey: string;
  title: string;
  officialName: string;
  category: string;
  subcategory: string;
  priceMin: number | null;
  priceMax: number | null;
  inStockBaku: boolean;
  fulfillmentMode: string;
  sourceCountry: string;
  cargoClass: string;
}

/**
 * Strips every field a customer must never see — `costEur`, `costDkk`, and the exact `bakuStockQty`
 * (exposed only as the `inStockBaku` boolean). Use this for any public API or SSR payload.
 */
export function toPublicProduct(row: ProductRow): PublicProduct {
  return {
    id: row.id,
    slug: row.slug,
    type: row.type,
    brandKey: row.brandKey,
    title: row.title,
    officialName: row.officialName,
    category: row.category,
    subcategory: row.subcategory,
    priceMin: row.priceMin,
    priceMax: row.priceMax,
    inStockBaku: row.fulfillmentMode === 'baku_stock' && row.bakuStockQty > 0,
    fulfillmentMode: row.fulfillmentMode,
    sourceCountry: row.sourceCountry,
    cargoClass: row.cargoClass,
  };
}

/** All products for the admin table, indexed cleanly. The admin may see cost fields; callers gate by role. */
export async function adminListProducts(): Promise<ProductRow[]> {
  await ensureReady();
  return db.select().from(products).orderBy(asc(products.index));
}

const STATIC_THUMB_MAP = (() => {
  const map = new Map<string, ImageMedia>();
  for (const item of [...STATIC_PRODUCTS, ...STATIC_GUIDES]) {
    const first = item.media.find((m): m is ImageMedia => m.kind === 'image' && m.widths.length > 0);
    if (first) map.set(item.id, first);
  }
  return map;
})();

/** Single-query cover thumbnail lookup for admin product rows (DB upload first, static catalog fallback). */
export async function adminListProductThumbs(): Promise<Map<string, ImageMedia>> {
  await ensureReady();
  const rows = await db
    .select()
    .from(productMedia)
    .where(eq(productMedia.kind, 'image'))
    .orderBy(asc(productMedia.position));

  const map = new Map<string, ImageMedia>(STATIC_THUMB_MAP);
  const seenDb = new Set<string>();
  for (const row of rows) {
    if (seenDb.has(row.productId)) continue;
    const img = toImageMedia(row);
    if (img && img.widths.length > 0) {
      map.set(row.productId, img);
      seenDb.add(row.productId);
    }
  }
  return map;
}

export async function getProductRow(id: string): Promise<ProductRow | null> {
  await ensureReady();
  const [row] = await db.select().from(products).where(eq(products.id, id)).limit(1);
  return row ?? null;
}
