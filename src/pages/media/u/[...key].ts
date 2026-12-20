import { createHash } from 'node:crypto';
import type { APIRoute } from 'astro';
import { getStorage, isSafeMediaKey } from '../../../lib/storage';

export const prerender = false;

/** Serves uploaded media under `/media/u/...` directly from Turso (`media_blobs`) with ETag caching. */
export const GET: APIRoute = async ({ params, request }) => {
  const raw = params.key ?? '';
  const key = `u/${raw.replace(/^\/+/, '')}`;
  if (!raw || !isSafeMediaKey(key)) {
    return new Response('Not found', { status: 404 });
  }
  try {
    const storage = getStorage();
    if (storage.getBytes) {
      const hit = await storage.getBytes(key);
      if (!hit) return new Response('Not found', { status: 404 });
      const etag = `"${createHash('sha1').update(hit.data).digest('hex').slice(0, 20)}"`;
      const baseHeaders = {
        etag,
        'cache-control': 'public, max-age=86400, stale-while-revalidate=2592000',
        'X-Content-Type-Options': 'nosniff',
      };
      if (request.headers.get('if-none-match') === etag) {
        return new Response(null, { status: 304, headers: baseHeaders });
      }
      return new Response(new Uint8Array(hit.data), {
        status: 200,
        headers: { ...baseHeaders, 'content-type': hit.contentType },
      });
    }
    if (storage.resolveUrl) {
      const url = await storage.resolveUrl(key);
      if (!url) return new Response('Not found', { status: 404 });
      return new Response(null, {
        status: 302,
        headers: {
          location: url,
          'cache-control': 'public, max-age=3600',
        },
      });
    }
  } catch {
    return new Response('Storage unavailable', { status: 503 });
  }
  return new Response('Not found', { status: 404 });
};
