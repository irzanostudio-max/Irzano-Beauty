import type { APIRoute } from 'astro';
import { getStorage } from '../../../lib/storage';

export const prerender = false;

/** Serves admin-uploaded media under `/media/u/...` seamlessly from LocalStorageProvider or Vercel Blob. */
export const GET: APIRoute = async ({ params }) => {
  const raw = params.key ?? '';
  if (!raw || raw.includes('..')) {
    return new Response('Not found', { status: 404 });
  }
  const key = `u/${raw.replace(/^\/+/, '')}`;
  try {
    const storage = getStorage();
    if (storage.getBytes) {
      const hit = await storage.getBytes(key);
      if (!hit) return new Response('Not found', { status: 404 });
      return new Response(new Uint8Array(hit.data), {
        status: 200,
        headers: {
          'content-type': hit.contentType,
          'cache-control': 'public, max-age=86400, stale-while-revalidate=2592000',
        },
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
