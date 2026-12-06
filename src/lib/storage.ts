import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

/**
 * Where uploaded media bytes are persisted. Keys are media-relative paths like `u/<product>/<id>-640.webp`;
 * the served URL is always `/media/<key>` (see src/lib/media.ts `mediaUrl`), whatever the backend.
 */
export interface StorageProvider {
  put(key: string, data: Buffer, contentType: string): Promise<void>;
  del(key: string): Promise<void>;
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
    const target = path.resolve(this.root, key);
    if (!target.startsWith(path.resolve(this.root))) throw new Error('storage key escapes the media root');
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
}

let cached: StorageProvider | null = null;

/**
 * Picks the backend from STORAGE_DRIVER (default "local"). Cloud drivers (s3, r2, blob) are selected
 * here but require their SDK and bucket env to be wired before use; until then they fail loudly rather
 * than silently dropping uploads.
 */
export function getStorage(): StorageProvider {
  if (cached) return cached;
  const driver = (process.env.STORAGE_DRIVER ?? 'local').toLowerCase();
  if (driver === 'local') {
    // Vercel functions run on a read-only filesystem, so writing uploads to disk would crash mid-request.
    if (process.env.VERCEL) {
      throw new Error(
        'Local media storage is unavailable on Vercel (read-only filesystem). ' +
          'Wire an object-storage driver (e.g. @vercel/blob) and set STORAGE_DRIVER before uploading.',
      );
    }
    cached = new LocalStorageProvider();
    return cached;
  }
  throw new Error(
    `STORAGE_DRIVER="${driver}" is not wired yet. Use "local" for dev, or add the matching provider ` +
      `(e.g. @aws-sdk/client-s3 for s3/r2, @vercel/blob for blob) before deploying.`,
  );
}

/** Test seam: inject a provider (e.g. an in-memory fake) or clear the cache. */
export function setStorage(provider: StorageProvider | null): void {
  cached = provider;
}
