import { randomBytes } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { db, ensureReady } from '../db';
import { products } from '../db/schema';
import { brandName, cleanName, productSlug } from './text';
import { invalidateLiveCatalogCache } from './live-catalog';
import { invalidateCatalogShape } from './catalog-query';
import { buildSearchHaystack } from './search';
import type { NormalizedProduct } from './product-input';

export interface ProductCopy {
  summaryAz: string;
  summaryRu: string;
  summaryEn: string;
  keyActives: string[];
  benefits: string[];
  howToUse: string;
  target: string;
}

export type ProductStatus = 'draft' | 'published';

function newId(): string {
  return `p_${Date.now().toString(36)}${randomBytes(3).toString('hex')}`;
}

function parseList(raw: string | null | undefined): string[] {
  try {
    const parsed = JSON.parse(raw || '[]');
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

/**
 * Recomputes the row's `search_blob` from whatever is now stored, so the SQL catalog search sees
 * exactly what the in-memory matcher would. Re-reading the row instead of patching from the caller's
 * fields keeps every write path correct no matter which subset of fields it touched.
 *
 * Called after every product write. Admin saves are rare, so the extra round trip costs nothing.
 */
async function refreshSearchBlob(id: string): Promise<void> {
  const [row] = await db
    .select({
      brandKey: products.brandKey,
      officialName: products.officialName,
      title: products.title,
      category: products.category,
      subcategory: products.subcategory,
      volume: products.volume,
      keyActivesJson: products.keyActivesJson,
      summaryAz: products.summaryAz,
      summaryRu: products.summaryRu,
      summaryEn: products.summaryEn,
    })
    .from(products)
    .where(eq(products.id, id))
    .limit(1);
  if (!row) return;

  const searchBlob = buildSearchHaystack({
    brand: brandName(row.brandKey),
    brandKey: row.brandKey,
    // `cleanName`, not the raw column: this is the name `live-catalog.ts` builds its haystack from,
    // and the stored blob has to describe the same text the in-memory matcher sees.
    name: cleanName(row.officialName || row.title),
    title: row.title,
    category: row.category,
    subcategory: row.subcategory,
    volume: row.volume,
    keyActives: parseList(row.keyActivesJson),
    summary: { az: row.summaryAz, ru: row.summaryRu, en: row.summaryEn },
  });

  await db.update(products).set({ searchBlob }).where(eq(products.id, id));
}

/**
 * Fields a partner/owner edit writes; summaries and media are managed via separate sections.
 *
 * `title` is deliberately absent: on a studio row it is the post's own headline and differs from
 * the official product name, so writing the form's name into it would destroy studio copy on
 * every save. The cost keys are included only when the editor may write them — omitted, not
 * nulled, so an UPDATE leaves the stored figures untouched.
 */
function writableFields(v: NormalizedProduct) {
  const base = {
    brandKey: v.brandKey,
    officialName: v.name,
    category: v.category,
    subcategory: v.subcategory,
    priceMin: v.priceMin,
    priceMax: v.priceMax,
    priceText: v.priceText,
    weightGrams: v.weightGrams,
    sourceCountry: v.sourceCountry,
    cargoClass: v.cargoClass,
    fulfillmentMode: v.fulfillmentMode,
    bakuStockQty: v.bakuStockQty,
    safety: v.safety,
  };
  return v.costEur === undefined && v.costDkk === undefined
    ? base
    : { ...base, costEur: v.costEur ?? null, costDkk: v.costDkk ?? null };
}

/** Creates a partner product. Returns the new id. */
export async function createProduct(v: NormalizedProduct, status: ProductStatus, userId: string): Promise<string> {
  await ensureReady();
  const id = newId();
  const now = Date.now();
  await db.insert(products).values({
    id,
    slug: productSlug(v.name, id),
    type: 'product',
    status,
    source: 'partner',
    index: 0,
    title: v.name,
    createdBy: userId,
    createdAt: now,
    updatedAt: now,
    ...writableFields(v),
  });
  await refreshSearchBlob(id);
  invalidateLiveCatalogCache();
  invalidateCatalogShape();
  return id;
}

/** Updates an existing product's editable fields and status. Returns false if it does not exist. */
export async function updateProduct(id: string, v: NormalizedProduct, status: ProductStatus): Promise<boolean> {
  await ensureReady();
  const [existing] = await db
    .select({ id: products.id, source: products.source })
    .from(products)
    .where(eq(products.id, id))
    .limit(1);
  if (!existing) return false;
  // A product the studio created itself has no separate post headline, so its title follows the
  // name. A studio row's title belongs to the studio and is left alone.
  const title = existing.source === 'partner' ? { title: v.name } : {};
  await db
    .update(products)
    .set({ ...writableFields(v), ...title, status, updatedAt: Date.now() })
    .where(eq(products.id, id));
  await refreshSearchBlob(id);
  invalidateLiveCatalogCache();
  invalidateCatalogShape();
  return true;
}

/**
 * Writes editorial copy (AZ/RU/EN summaries, actives, benefits, usage, audience) to a product.
 * Status is left unchanged.
 */
export async function updateProductCopy(id: string, copy: ProductCopy, safety?: string): Promise<boolean> {
  await ensureReady();
  const [existing] = await db
    .select({ id: products.id, safety: products.safety })
    .from(products)
    .where(eq(products.id, id))
    .limit(1);
  if (!existing) return false;
  const patch: Record<string, unknown> = {
    summaryAz: copy.summaryAz,
    summaryRu: copy.summaryRu,
    summaryEn: copy.summaryEn,
    keyActivesJson: JSON.stringify(copy.keyActives),
    benefitsJson: JSON.stringify(copy.benefits),
    howToUse: copy.howToUse,
    target: copy.target,
    updatedAt: Date.now(),
  };
  if (safety && !existing.safety) patch.safety = safety;
  await db.update(products).set(patch).where(eq(products.id, id));
  await refreshSearchBlob(id);
  invalidateLiveCatalogCache();
  invalidateCatalogShape();
  return true;
}

/** Reversible removal. Retain order references, studio metadata and media. */
export async function unpublishProduct(id: string) {
  await ensureReady();
  const rows = await db.update(products).set({status:'draft',updatedAt:Date.now()})
    .where(eq(products.id,id)).returning({id:products.id});
  invalidateLiveCatalogCache();
  invalidateCatalogShape();
  return rows.length === 1;
}
