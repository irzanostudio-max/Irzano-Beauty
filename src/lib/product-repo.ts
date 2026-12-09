import { asc, eq } from 'drizzle-orm';
import { db, ensureReady } from '../db';
import { products } from '../db/schema';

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

/** All products for the admin table, newest first. The admin may see cost fields; callers gate by role. */
export async function adminListProducts(): Promise<ProductRow[]> {
  await ensureReady();
  return db.select().from(products).orderBy(asc(products.index));
}

export async function getProductRow(id: string): Promise<ProductRow | null> {
  await ensureReady();
  const [row] = await db.select().from(products).where(eq(products.id, id)).limit(1);
  return row ?? null;
}
