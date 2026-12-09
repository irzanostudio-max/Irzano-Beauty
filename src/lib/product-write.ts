import { randomBytes } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { db, ensureReady } from '../db';
import { products } from '../db/schema';
import { productSlug } from './text';
import { invalidateLiveCatalogCache } from './live-catalog';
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

/**
 * Fields a partner/owner edit writes; summaries and media are managed via separate sections.
 *
 * `title` is deliberately absent: on a vault row it is the post's own headline and differs from
 * the official product name, so writing the form's name into it would destroy vault copy on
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
  invalidateLiveCatalogCache();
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
  // name. A vault row's title belongs to the vault and is left alone.
  const title = existing.source === 'partner' ? { title: v.name } : {};
  await db
    .update(products)
    .set({ ...writableFields(v), ...title, status, updatedAt: Date.now() })
    .where(eq(products.id, id));
  invalidateLiveCatalogCache();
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
  invalidateLiveCatalogCache();
  return true;
}
