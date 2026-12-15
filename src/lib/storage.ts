import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

/**
 * Where uploaded media bytes are persisted. Keys are media-relative paths like `u/<product>/<id>-640.webp`;
 * the served URL is always `/media/<key>` (see src/lib/media.ts `mediaUrl`), whatever the backend.
 */
export interface StorageProvider {
  put(key: string, data: Buffer, contentType: string): Promise<void>;
  del(key: string): Promise<void>;
  /** Optional public CDN URL or raw bytes lookup for SSR media routes. */
  resolveUrl?(key: string): Promise<string | null>;
  getBytes?(key: string): Promise<{ data: Buffer; contentType: string } | null>;
}

/** The served URL for a stored media key. */
export function mediaUrlForKey(key: string): string {
  return `/media/${key}`;
}

/** The media key for one responsive derivative. */
export function derivativeKey(base: string, width: number): string {
  return `${base}-${width}.webp`;
}

/**
 * Dev / single-server backend: writes under `public/media`, which Astro serves at `/media/*`.
 * Works out of the box with no cloud credentials.
 */
export class LocalStorageProvider implements StorageProvider {
  constructor(private readonly root: string = path.resolve(process.cwd(), 'public', 'media')) {}

  private safeTarget(key: string): string {
    const base = path.resolve(this.root);
    const target = path.resolve(base, key);
    if (target !== base && !target.startsWith(base + path.sep)) throw new Error('storage key escapes the media root');
    return target;
  }

  async put(key: string, data: Buffer, _contentType?: string): Promise<void> {
    const target = this.safeTarget(key);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, data);
  }

  async del(key: string): Promise<void> {
    await rm(this.safeTarget(key), { force: true });
  }

  async getBytes(key: string): Promise<{ data: Buffer; contentType: string } | null> {
    try {
      const data = await readFile(this.safeTarget(key));
      return { data, contentType: key.endsWith('.webp') ? 'image/webp' : 'application/octet-stream' };
    } catch {
      return null;
    }
  }
}

/**
 * Vercel Blob backend: stores uploaded derivatives at `u/<product>/<id>-<w>.webp` using
 * `BLOB_READ_WRITE_TOKEN` so admin uploads persist across serverless invocations.
 */
export class VercelBlobStorageProvider implements StorageProvider {
  private readonly urlCache = new Map<string, string>();

  constructor(private readonly token: string = process.env.BLOB_READ_WRITE_TOKEN?.trim() || '') {
    if (!this.token) {
      throw new Error('BLOB_READ_WRITE_TOKEN is required when using Vercel Blob storage.');
    }
  }

  async put(key: string, data: Buffer, contentType: string): Promise<void> {
    const { put } = await import('@vercel/blob');
    const blob = await put(key, data, {
      access: 'public',
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType,
      token: this.token,
    });
    this.urlCache.set(key, blob.url);
  }

  async del(key: string): Promise<void> {
    const { del, list } = await import('@vercel/blob');
    const { blobs } = await list({ prefix: key, limit: 5, token: this.token });
    const exact = blobs.filter((b) => b.pathname === key).map((b) => b.url);
    if (exact.length > 0) await del(exact, { token: this.token });
    this.urlCache.delete(key);
  }

  async resolveUrl(key: string): Promise<string | null> {
    const hit = this.urlCache.get(key);
    if (hit) return hit;
    const { list } = await import('@vercel/blob');
    const { blobs } = await list({ prefix: key, limit: 5, token: this.token });
    const match = blobs.find((b) => b.pathname === key);
    if (!match) return null;
    this.urlCache.set(key, match.url);
    return match.url;
  }
}

let cached: StorageProvider | null = null;

/**
 * Picks the backend from STORAGE_DRIVER (default "local"). On Vercel, automatically uses
 * VercelBlobStorageProvider when `BLOB_READ_WRITE_TOKEN` is set; otherwise refuses local disk.
 */
export function getStorage(): StorageProvider {
  if (cached) return cached;
  const driver = (process.env.STORAGE_DRIVER ?? 'local').toLowerCase();
  if (driver === 'blob' || driver === 'vercel-blob') {
    cached = new VercelBlobStorageProvider();
    return cached;
  }
  if (driver === 'local') {
    if (process.env.VERCEL) {
      if (process.env.BLOB_READ_WRITE_TOKEN?.trim()) {
        cached = new VercelBlobStorageProvider();
        return cached;
      }
      throw new Error(
        'Local media storage is unavailable on Vercel (read-only filesystem). ' +
          'Add Vercel Blob (BLOB_READ_WRITE_TOKEN) in Vercel Storage before uploading.',
      );
    }
    cached = new LocalStorageProvider();
    return cached;
  }
  throw new Error(
    `STORAGE_DRIVER="${driver}" is not wired yet. Use "local" for dev, or "blob" with BLOB_READ_WRITE_TOKEN on Vercel.`,
  );
}

/** Test seam: inject a provider (e.g. an in-memory fake) or clear the cache. */
export function setStorage(provider: StorageProvider | null): void {
  cached = provider;
}
