import { LocalStorageProvider, getStorage } from './storage';
import { tmpdir } from 'node:os';
import path from 'node:path';

// A separate private store may be required when catalog assets use a public store.
const local = new LocalStorageProvider(path.join(tmpdir(), 'irzano-private-avatars'));
const remote = () => !!process.env.VERCEL || ['blob', 'vercel-blob'].includes(process.env.STORAGE_DRIVER || '');
const token = () => process.env.AVATAR_BLOB_READ_WRITE_TOKEN || process.env.BLOB_READ_WRITE_TOKEN;
const valid = (key: string) => /^avatars\/[a-f0-9-]{36}\.webp$/.test(key);
function isAccessMismatch(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return /private.*public|public.*private|access.*mode|not a private store/i.test(msg);
}
export const avatarStorage = {
  async put(key: string, data: Buffer) {
    if (!valid(key)) throw Error('avatar key');
    if (!remote()) return local.put(key, data);
    const t = token();
    if (!t) throw Error('storage_unconfigured');
    const { put } = await import('@vercel/blob');
    try {
      await put(key, data, { access: 'private', token: t, contentType: 'image/webp', addRandomSuffix: false });
    } catch (err) {
      if (isAccessMismatch(err)) throw Error('storage_private_required');
      throw err;
    }
  },
  async read(key: string) {
    if (!valid(key)) return null;
    if (!remote()) {
      const value = await local.getBytes(key);
      return value ? new Uint8Array(value.data) : null;
    }
    const t = token();
    if (!t) throw Error('storage_unconfigured');
    const { get } = await import('@vercel/blob');
    return (await get(key, { access: 'private', token: t, useCache: false }))?.stream ?? null;
  },
  async del(key: string) {
    if (/^u\/avatars\/[\w-]+\.webp$/.test(key)) return getStorage().del(key);
    if (!valid(key)) return;
    if (!remote()) return local.del(key);
    const t = token();
    if (!t) return;
    const { del } = await import('@vercel/blob');
    await del(key, { token: t });
  },
};
