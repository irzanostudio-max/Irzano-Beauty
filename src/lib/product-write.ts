import { randomBytes } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { db, ensureReady } from '../db';
import { products } from '../db/schema';
import { productSlug } from './text';
import type { ProductCopy } from './ai';
import type { NormalizedProduct } from './product-input';

export type ProductStatus = 'draft' | 'published';

function newId(): string {
  return `p_${Date.now().toString(36)}${randomBytes(3).toString('hex')}`;
}

/** Fields a partner/owner edit writes; summaries and media are filled by AI enhance and upload. */
function writableFields(v: NormalizedProduct) {
  return {
    brandKey: v.brandKey,
    title: v.name,
    officialName: v.name,
    category: v.category,
    subcategory: v.subcategory,
    priceMin: v.priceMin,
    priceMax: v.priceMax,
    costEur: v.costEur,
    costDkk: v.costDkk,
    weightGrams: v.weightGrams,
    sourceCountry: v.sourceCountry,
    cargoClass: v.cargoClass,
    fulfillmentMode: v.fulfillmentMode,
    bakuStockQty: v.bakuStockQty,
    safety: v.safety,
  };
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
    priceText: '',
    createdBy: userId,
    createdAt: now,
    updatedAt: now,
    ...writableFields(v),
  });
  return id;
}

/** Updates an existing product's editable fields and status. Returns false if it does not exist. */
export async function updateProduct(id: string, v: NormalizedProduct, status: ProductStatus): Promise<boolean> {
  await ensureReady();
  const [existing] = await db.select({ id: products.id }).from(products).where(eq(products.id, id)).limit(1);
  if (!existing) return false;
  await db.update(products).set({ ...writableFields(v), status, updatedAt: Date.now() }).where(eq(products.id, id));
  return true;
}

/**
 * Writes AI-drafted copy (AZ/RU/EN summaries, actives, benefits, usage, audience) to a product.
 * `safety`, when given, is only applied if the product has no safety note yet — never overwriting an
 * operator's own text. Status is left unchanged (AI enhance never publishes on its own).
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
  return true;
}
