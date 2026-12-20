import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, afterEach, describe, expect, test, vi } from 'vitest';
import { client } from '../db';
import {
  LocalStorageProvider,
  TursoStorageProvider,
  derivativeKey,
  getStorage,
  isSafeMediaKey,
  mediaUrlForKey,
  setStorage,
} from './storage';

vi.mock('../db', async () => {
  const { createClient } = await import('@libsql/client');
  const { migrate } = await import('../db/migrate');
  const client = createClient({ url: ':memory:' });
  await migrate(client);
  return { client, ensureReady: async () => {} };
});

const dirs: string[] = [];
afterEach(async () => {
  setStorage(null);
  delete process.env.STORAGE_DRIVER;
  delete process.env.VERCEL;
  await Promise.all(dirs.splice(0).map((d) => rm(d, { recursive: true, force: true })));
});

afterAll(() => {
  client.close();
});

describe('key + url helpers', () => {
  test('derivativeKey appends the width and extension', () => {
    expect(derivativeKey('u/p_1/m_1', 640)).toBe('u/p_1/m_1-640.webp');
  });

  test('mediaUrlForKey serves under /media', () => {
    expect(mediaUrlForKey('u/p_1/m_1-640.webp')).toBe('/media/u/p_1/m_1-640.webp');
  });

  test('isSafeMediaKey blocks traversal and non-media extensions', () => {
    expect(isSafeMediaKey('u/p_1/m_1-640.webp')).toBe(true);
    expect(isSafeMediaKey('u/reviews/abc-640.webp')).toBe(true);
    expect(isSafeMediaKey('../escape.webp')).toBe(false);
    expect(isSafeMediaKey('u/../escape.webp')).toBe(false);
    expect(isSafeMediaKey('u/p_1/shell.svg')).toBe(false);
    expect(isSafeMediaKey('avatars/abc.webp')).toBe(false);
  });
});

describe('TursoStorageProvider', () => {
  test('stores, reads, updates and deletes media bytes inside Turso media_blobs', async () => {
    const store = new TursoStorageProvider();
    await store.put('u/p_1/m_1-640.webp', Buffer.from('hello-turso'), 'image/webp');
    const hit = await store.getBytes('u/p_1/m_1-640.webp');
    expect(hit?.contentType).toBe('image/webp');
    expect(hit?.data.toString()).toBe('hello-turso');

    await store.put('u/p_1/m_1-640.webp', Buffer.from('updated-turso'), 'image/webp');
    expect((await store.getBytes('u/p_1/m_1-640.webp'))?.data.toString()).toBe('updated-turso');

    await expect(store.put('../escape.webp', Buffer.from('x'), 'image/webp')).rejects.toThrow(/invalid/);
    await store.del('u/p_1/m_1-640.webp');
    expect(await store.getBytes('u/p_1/m_1-640.webp')).toBeNull();
    await expect(store.del('u/p_1/missing.webp')).resolves.toBeUndefined();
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
  test('defaults to TursoStorageProvider locally and on Vercel', () => {
    expect(getStorage()).toBeInstanceOf(TursoStorageProvider);
    setStorage(null);
    process.env.VERCEL = '1';
    expect(getStorage()).toBeInstanceOf(TursoStorageProvider);
  });

  test('supports explicit local driver outside Vercel and refuses it on Vercel', () => {
    process.env.STORAGE_DRIVER = 'local';
    expect(getStorage()).toBeInstanceOf(LocalStorageProvider);
    setStorage(null);
    process.env.VERCEL = '1';
    expect(() => getStorage()).toThrow(/read-only/);
  });

  test('fails loudly for an unsupported driver', () => {
    process.env.STORAGE_DRIVER = 's3';
    expect(() => getStorage()).toThrow(/not supported/);
  });
});
