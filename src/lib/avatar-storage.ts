import { LocalStorageProvider, getStorage } from './storage';
import { tmpdir } from 'node:os';
import path from 'node:path';

// A separate private store may be required when catalog assets use a public store.
const local = new LocalStorageProvider(path.join(tmpdir(), 'irzano-private-avatars'));
const remote = () => !!process.env.VERCEL || ['blob', 'vercel-blob'].includes(process.env.STORAGE_DRIVER || '');
const token = () => process.env.AVATAR_BLOB_READ_WRITE_TOKEN || process.env.BLOB_READ_WRITE_TOKEN;
const valid = (key: string) => /^avatars\/[a-f0-9-]{36}\.webp$/.test(key);
export const avatarStorage = {
  async put(key: string, data: Buffer) {
    if (!valid(key)) throw Error('avatar key');
    if (!remote()) return local.put(key, data);
    const { put } = await import('@vercel/blob');
    await put(key, data, { access: 'private', token: token(), contentType: 'image/webp', addRandomSuffix: false });
  },
  async read(key: string) {
    if (!valid(key)) return null;
    if (!remote()) {
      const value = await local.getBytes(key);
      return value ? new Uint8Array(value.data) : null;
    }
    const { get } = await import('@vercel/blob');
    return (await get(key, { access: 'private', token: token(), useCache: false }))?.stream ?? null;
  },
  async del(key: string) {
    if (/^u\/avatars\/[\w-]+\.webp$/.test(key)) return getStorage().del(key);
    if (!valid(key)) return;
    if (!remote()) return local.del(key);
    const { del } = await import('@vercel/blob');
    await del(key, { token: token() });
  },
};
