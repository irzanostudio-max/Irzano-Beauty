import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { client, ensureReady } from '../db';

/**
 * Where uploaded media bytes are persisted. Keys are media-relative paths like `u/<product>/<id>-640.webp`
 * or `u/reviews/<uuid>-640.webp`; the served URL is always `/media/<key>` (see src/lib/media.ts `mediaUrl`).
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

/** Validates uploaded media keys to prevent path traversal or unexpected extensions. */
export function isSafeMediaKey(key: string): boolean {
  if (!key || key.length > 260) return false;
  if (key.startsWith('/') || key.includes('..') || key.includes('\\')) return false;
  return /^u\/[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*\.(?:webp|png|jpe?g)$/.test(key);
}

function toBuffer(value: unknown): Buffer | null {
  if (!value) return null;
  if (Buffer.isBuffer(value)) return value;
  if (value instanceof Uint8Array) return Buffer.from(value.buffer, value.byteOffset, value.byteLength);
  if (value instanceof ArrayBuffer) return Buffer.from(value);
  if (ArrayBuffer.isView(value)) return Buffer.from(value.buffer, value.byteOffset, value.byteLength);
  return null;
}

/**
 * Primary backend: stores all uploaded product and review media bytes directly in Turso / libSQL
 * (`media_blobs` table). Zero external object storage, works identically locally and on Vercel.
 */
export class TursoStorageProvider implements StorageProvider {
  async put(key: string, data: Buffer, contentType: string): Promise<void> {
    if (!isSafeMediaKey(key)) throw new Error('storage key is invalid');
    await ensureReady();
    const bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
    const now = Date.now();
    await client.execute({
      sql: `INSERT INTO media_blobs (key, content_type, bytes, size, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?)
            ON CONFLICT(key) DO UPDATE SET
              content_type = excluded.content_type,
              bytes = excluded.bytes,
              size = excluded.size,
              updated_at = excluded.updated_at`,
      args: [key, contentType || 'image/webp', bytes, bytes.byteLength, now, now],
    });
  }

  async del(key: string): Promise<void> {
    if (!isSafeMediaKey(key)) return;
    await ensureReady();
    await client.execute({ sql: 'DELETE FROM media_blobs WHERE key=?', args: [key] });
  }

  async getBytes(key: string): Promise<{ data: Buffer; contentType: string } | null> {
    if (!isSafeMediaKey(key)) return null;
    await ensureReady();
    const [row] = (
      await client.execute({
        sql: 'SELECT content_type, bytes FROM media_blobs WHERE key=?',
        args: [key],
      })
    ).rows;
    if (!row) return null;
    const data = toBuffer(row.bytes);
    if (!data || data.byteLength === 0) return null;
    return {
      data,
      contentType: String(row.content_type || (key.endsWith('.webp') ? 'image/webp' : 'application/octet-stream')),
    };
  }
}

/**
 * Explicit local-disk backend (only selected when `STORAGE_DRIVER=local` outside Vercel, or directly in tests).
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

let cached: StorageProvider | null = null;

/**
 * Picks the backend from STORAGE_DRIVER (default "turso").
 * All uploaded media lives in Turso / libSQL by default on both local dev and Vercel Production.
 */
export function getStorage(): StorageProvider {
  if (cached) return cached;
  const driver = (process.env.STORAGE_DRIVER ?? 'turso').toLowerCase().trim() || 'turso';
  if (driver === 'turso' || driver === 'db' || driver === 'libsql') {
    cached = new TursoStorageProvider();
    return cached;
  }
  if (driver === 'local') {
    if (process.env.VERCEL) {
      throw new Error(
        'Local media storage is unavailable on Vercel (read-only filesystem). ' +
          'Leave STORAGE_DRIVER unset (defaults to Turso database storage).',
      );
    }
    cached = new LocalStorageProvider();
    return cached;
  }
  throw new Error(
    `STORAGE_DRIVER="${driver}" is not supported. Use "turso" (default) for database storage or "local" for local disk.`,
  );
}

/** Test seam: inject a provider (e.g. an in-memory fake) or clear the cache. */
export function setStorage(provider: StorageProvider | null): void {
  cached = provider;
}
