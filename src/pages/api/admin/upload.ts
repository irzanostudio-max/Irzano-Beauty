import type { APIRoute } from 'astro';
import { canAccess } from '../../../lib/auth';
import {
  ALLOWED_IMAGE_TYPES,
  MAX_UPLOAD_BYTES,
  processImageBuffer,
  type ProcessedImage,
} from '../../../lib/image-pipeline';
import {
  deleteProductMedia,
  getMediaRow,
  insertMedia,
  prepareImageRow,
  toImageMedia,
} from '../../../lib/media-repo';
import { getProductRow } from '../../../lib/product-repo';
import { invalidateLiveCatalogCache } from '../../../lib/live-catalog';
import { derivativeKey, getStorage } from '../../../lib/storage';

export const prerender = false;

interface UploadResult {
  success: boolean;
  data?: unknown;
  error?: string;
}

function json(body: UploadResult, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });
}

const isAllowedType = (type: string): boolean => (ALLOWED_IMAGE_TYPES as readonly string[]).includes(type);

export const POST: APIRoute = async ({ request, locals }) => {
  const user = locals.user;
  if (!user || !canAccess(user.role, 'media')) return json({ success: false, error: 'unauthorized' }, 403);

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return json({ success: false, error: 'expected multipart/form-data' }, 400);
  }

  const productId = String(form.get('productId') ?? '');
  if (!productId) return json({ success: false, error: 'productId is required' }, 400);
  const product = await getProductRow(productId);
  if (!product) return json({ success: false, error: 'product not found' }, 404);

  const files = form.getAll('file').filter((f): f is File => f instanceof File && f.size > 0);
  if (files.length === 0) return json({ success: false, error: 'no files' }, 400);

  let storage: ReturnType<typeof getStorage>;
  try {
    storage = getStorage();
  } catch (err) {
    return json({ success: false, error: err instanceof Error ? err.message : 'storage unavailable' }, 503);
  }
  const saved: unknown[] = [];
  for (const file of files) {
    if (!isAllowedType(file.type)) {
      return json({ success: false, error: `unsupported type: ${file.type || 'unknown'}` }, 415);
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      return json({ success: false, error: `file too large (max ${MAX_UPLOAD_BYTES} bytes)` }, 413);
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    let image: ProcessedImage;
    try {
      image = await processImageBuffer(buffer);
    } catch {
      return json({ success: false, error: 'could not read image' }, 422);
    }

    const row = await prepareImageRow(productId, image);
    // Persist the bytes before the row, so a storage failure never leaves a row with missing files.
    for (const d of image.derivatives) {
      await storage.put(derivativeKey(row.base, d.width), d.data, 'image/webp');
    }
    await insertMedia(row);
    saved.push(toImageMedia(row));
  }

  invalidateLiveCatalogCache();
  return json({ success: true, data: { media: saved } });
};

export const DELETE: APIRoute = async ({ request, locals }) => {
  const user = locals.user;
  if (!user || !canAccess(user.role, 'media')) return json({ success: false, error: 'unauthorized' }, 403);

  const mediaId = new URL(request.url).searchParams.get('mediaId') ?? '';
  if (!mediaId) return json({ success: false, error: 'mediaId is required' }, 400);

  const row = await getMediaRow(mediaId);
  if (!row) return json({ success: false, error: 'media not found' }, 404);

  // Remove the bytes first (best-effort), then the row.
  if (row.base) {
    const widths = JSON.parse(row.widthsJson || '[]') as number[];
    let storage: ReturnType<typeof getStorage>;
    try {
      storage = getStorage();
    } catch (err) {
      return json({ success: false, error: err instanceof Error ? err.message : 'storage unavailable' }, 503);
    }
    await Promise.all(widths.map((w) => storage.del(derivativeKey(row.base as string, w))));
  }
  await deleteProductMedia(mediaId);
  invalidateLiveCatalogCache();
  return json({ success: true, data: { id: mediaId } });
};
