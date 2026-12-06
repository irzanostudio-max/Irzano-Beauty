import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { LocalStorageProvider, derivativeKey, getStorage, mediaUrlForKey, setStorage } from './storage';

const dirs: string[] = [];
afterEach(async () => {
  setStorage(null);
  delete process.env.STORAGE_DRIVER;
  delete process.env.VERCEL;
  await Promise.all(dirs.splice(0).map((d) => rm(d, { recursive: true, force: true })));
});

describe('key + url helpers', () => {
  test('derivativeKey appends the width and extension', () => {
    expect(derivativeKey('u/p_1/m_1', 640)).toBe('u/p_1/m_1-640.webp');
  });

  test('mediaUrlForKey serves under /media', () => {
    expect(mediaUrlForKey('u/p_1/m_1-640.webp')).toBe('/media/u/p_1/m_1-640.webp');
  });
});

describe('LocalStorageProvider', () => {
  test('writes bytes under nested keys', async () => {
    const root = await mkdtemp(path.join(tmpdir(), 'irz-store-'));
    dirs.push(root);
    const store = new LocalStorageProvider(root);
    await store.put('u/p_1/m_1-640.webp', Buffer.from('hello'), 'image/webp');
    const written = await readFile(path.join(root, 'u/p_1/m_1-640.webp'));
    expect(written.toString()).toBe('hello');
  });

  test('refuses keys that escape the media root', async () => {
    const root = await mkdtemp(path.join(tmpdir(), 'irz-store-'));
    dirs.push(root);
    const store = new LocalStorageProvider(root);
    await expect(store.put('../escape.webp', Buffer.from('x'), 'image/webp')).rejects.toThrow(/escapes/);
  });

  test('del removes a stored file and tolerates a missing one', async () => {
    const root = await mkdtemp(path.join(tmpdir(), 'irz-store-'));
    dirs.push(root);
    const store = new LocalStorageProvider(root);
    await store.put('u/p_1/m_1-640.webp', Buffer.from('bytes'), 'image/webp');
    await store.del('u/p_1/m_1-640.webp');
    await expect(readFile(path.join(root, 'u/p_1/m_1-640.webp'))).rejects.toThrow();
    await expect(store.del('u/p_1/does-not-exist.webp')).resolves.toBeUndefined();
  });
});

describe('getStorage', () => {
  test('defaults to the local provider', () => {
    expect(getStorage()).toBeInstanceOf(LocalStorageProvider);
  });

  test('fails loudly for an unwired cloud driver', () => {
    process.env.STORAGE_DRIVER = 's3';
    expect(() => getStorage()).toThrow(/not wired/);
  });

  test('refuses local disk storage on Vercel, whose filesystem is read-only', () => {
    process.env.VERCEL = '1';
    expect(() => getStorage()).toThrow(/read-only/);
  });
});
