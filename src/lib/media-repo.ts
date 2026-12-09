import { randomBytes } from 'node:crypto';
import { asc, eq } from 'drizzle-orm';
import { db, ensureReady } from '../db';
import { productMedia } from '../db/schema';
import type { ImageMedia } from './types';
import type { ProcessedImage } from './image-pipeline';

export type MediaRow = typeof productMedia.$inferSelect;

function newMediaId(): string {
  return `m_${Date.now().toString(36)}${randomBytes(3).toString('hex')}`;
}

/** The next free position for a product's media, so new items append to the end. */
async function nextPosition(productId: string): Promise<number> {
  const rows = await db
    .select({ position: productMedia.position })
    .from(productMedia)
    .where(eq(productMedia.productId, productId));
  return rows.reduce((max, r) => Math.max(max, r.position + 1), 0);
}

/**
 * Builds (but does not insert) the media row for a processed image, assigning its id, base and
 * position. The caller persists the image bytes under `row.base` first, then calls {@link insertMedia},
 * so a storage failure never leaves a row pointing at missing files.
 */
export async function prepareImageRow(
  productId: string,
  image: ProcessedImage,
): Promise<MediaRow & { base: string }> {
  await ensureReady();
  const id = newMediaId();
  const position = await nextPosition(productId);
  return {
    id,
    productId,
    position,
    kind: 'image',
    base: `u/${productId}/${id}`,
    src: null,
    w: image.w,
    h: image.h,
    widthsJson: JSON.stringify(image.widths),
    color: image.color,
    dark: image.dark,
    busy: image.busy,
  };
}

/** Persists a prepared media row. */
export async function insertMedia(row: MediaRow): Promise<void> {
  await ensureReady();
  await db.insert(productMedia).values(row);
}

/** Convenience for callers that persist bytes themselves afterwards: builds and inserts in one step. */
export async function addProductImage(productId: string, image: ProcessedImage): Promise<MediaRow> {
  const row = await prepareImageRow(productId, image);
  await insertMedia(row);
  return row;
}

export async function listProductMedia(productId: string): Promise<MediaRow[]> {
  await ensureReady();
  return db.select().from(productMedia).where(eq(productMedia.productId, productId)).orderBy(asc(productMedia.position));
}

export async function getMediaRow(id: string): Promise<MediaRow | null> {
  await ensureReady();
  const [row] = await db.select().from(productMedia).where(eq(productMedia.id, id)).limit(1);
  return row ?? null;
}

export async function deleteProductMedia(id: string): Promise<void> {
  await ensureReady();
  await db.delete(productMedia).where(eq(productMedia.id, id));
}

/** Shapes a stored image row into the `ImageMedia` the public media helpers expect. */
export function toImageMedia(row: MediaRow): ImageMedia | null {
  if (row.kind !== 'image' || !row.base) return null;
  return {
    kind: 'image',
    base: row.base,
    w: row.w ?? 0,
    h: row.h ?? 0,
    widths: JSON.parse(row.widthsJson || '[]') as number[],
    color: row.color ?? '#e1dfd9',
    dark: row.dark ?? '#1f2608',
    busy: row.busy ?? 0,
  };
}
