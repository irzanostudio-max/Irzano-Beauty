import { randomUUID } from 'node:crypto';
import { afterAll, expect, test, vi } from 'vitest';
import sharp from 'sharp';
import { client } from '../db';
import { avatarStorage, isValidAvatarKey } from './avatar-storage';
import { POST, GET, DELETE } from '../pages/api/account/avatar';
import { customer } from './customer';

vi.mock('../db', async () => {
  const { createClient } = await import('@libsql/client');
  const { migrate } = await import('../db/migrate');
  const client = createClient({ url: ':memory:' });
  await migrate(client);
  return { client, ensureReady: async () => {} };
});

vi.mock('./customer', () => ({ customer: vi.fn() }));

afterAll(() => {
  client.close();
  vi.resetAllMocks();
});

async function seedCustomer(id: string) {
  await client.execute({
    sql: `INSERT INTO customers (id, email, password_hash, email_verified, display_name, created_at)
          VALUES (?, ?, 'disabled', 1, 'Test User', ?)`,
    args: [id, `${id}@example.test`, Date.now()],
  });
}

test('stores private avatars directly in Turso with strict per-customer isolation', async () => {
  await seedCustomer('owner-a');
  await seedCustomer('owner-b');
  const key = 'avatars/' + randomUUID() + '.webp';
  const bytes = Buffer.from('fixture-webp-bytes');

  expect(isValidAvatarKey('../anything')).toBe(false);
  expect(isValidAvatarKey('u/avatars/bad.webp')).toBe(false);
  expect(isValidAvatarKey(key)).toBe(true);

  await avatarStorage.saveForCustomer('owner-a', key, bytes);

  // Owner A reads exact bytes
  const hitA = await avatarStorage.readForCustomer('owner-a', key);
  expect(hitA?.contentType).toBe('image/webp');
  expect(Buffer.from(hitA!.bytes)).toEqual(bytes);

  // Owner B can NEVER read Owner A's avatar even if they know the key
  expect(await avatarStorage.readForCustomer('owner-b', key)).toBeNull();
  expect(await avatarStorage.readForCustomer('owner-a', '../anything')).toBeNull();

  // Deleting clears both customers.avatar_key and customer_avatars atomically
  await avatarStorage.delForCustomer('owner-a');
  expect(await avatarStorage.readForCustomer('owner-a', key)).toBeNull();
  const [row] = (await client.execute({ sql: 'SELECT avatar_key FROM customers WHERE id=?', args: ['owner-a'] })).rows;
  expect(String(row.avatar_key)).toBe('');
});

test('unauthenticated reads never touch Turso storage', async () => {
  vi.mocked(customer).mockResolvedValue(null);
  const response = await GET({ cookies: {} } as never);
  expect(response.status).toBe(401);
  expect(response.headers.get('cache-control')).toBe('private, no-store');
});

test('oversize requests stop before parsing the multipart body', async () => {
  vi.mocked(customer).mockResolvedValue({ id: 'owner-c' } as never);
  const request = new Request('http://localhost/api/account/avatar', {
    method: 'POST',
    headers: { 'content-length': '8000000' },
  });
  const parse = vi.spyOn(request, 'formData');
  expect((await POST({ request, cookies: {} } as never)).status).toBe(413);
  expect(parse).not.toHaveBeenCalled();
});

test('POST -> GET -> DELETE roundtrip persists WebP in Turso customer_avatars', async () => {
  await seedCustomer('owner-d');
  vi.mocked(customer).mockResolvedValue({ id: 'owner-d', avatarKey: '' } as never);
  const png = await sharp({ create: { width: 120, height: 120, channels: 3, background: 'green' } })
    .png()
    .toBuffer();
  const body = new FormData();
  body.set('file', new File([new Uint8Array(png)], 'portrait.png', { type: 'image/png' }));
  const request = new Request('http://localhost/api/account/avatar', {
    method: 'POST',
    body,
    headers: { 'content-length': String(png.length + 300) },
  });

  const postRes = await POST({ request, cookies: {} } as never);
  expect(postRes.status).toBe(200);
  const payload = (await postRes.json()) as { success: boolean; url: string };
  expect(payload.success).toBe(true);
  expect(payload.url).toMatch(/^\/api\/account\/avatar\?v=[a-f0-9]{8}$/);

  const [dbRow] = (await client.execute({ sql: 'SELECT avatar_key FROM customers WHERE id=?', args: ['owner-d'] })).rows;
  const savedKey = String(dbRow.avatar_key);
  vi.mocked(customer).mockResolvedValue({ id: 'owner-d', avatarKey: savedKey } as never);

  const getRes = await GET({ cookies: {} } as never);
  expect(getRes.status).toBe(200);
  expect(getRes.headers.get('content-type')).toBe('image/webp');
  expect(getRes.headers.get('cache-control')).toBe('private, no-store');
  expect((await getRes.arrayBuffer()).byteLength).toBeGreaterThan(50);

  const delRes = await DELETE({ cookies: {} } as never);
  expect(delRes.status).toBe(200);
  expect((await client.execute({ sql: 'SELECT * FROM customer_avatars WHERE customer_id=?', args: ['owner-d'] })).rows).toHaveLength(0);
});
