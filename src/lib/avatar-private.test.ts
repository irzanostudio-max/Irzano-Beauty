import { afterEach, expect, test, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { avatarStorage } from './avatar-storage';
import { put, get, del } from '@vercel/blob';
import { POST, GET } from '../pages/api/account/avatar';
import { setAvatarKey } from './customer-profile';
import { customer } from './customer';
import sharp from 'sharp';

vi.mock('@vercel/blob', () => ({ put: vi.fn(), get: vi.fn(), del: vi.fn() }));
vi.mock('./customer', () => ({ customer: vi.fn() }));
vi.mock('./customer-profile', () => ({ setAvatarKey: vi.fn(), clearAvatar: vi.fn() }));
afterEach(() => {
  vi.resetAllMocks();
  vi.unstubAllEnvs();
});

test('private bucket access never requests a public URL or reads an arbitrary key', async () => {
  vi.stubEnv('STORAGE_DRIVER', 'blob');
  vi.stubEnv('AVATAR_BLOB_READ_WRITE_TOKEN', 'test-only');
  const key = 'avatars/' + randomUUID() + '.webp';
  const bytes = Buffer.from('fixture');
  await avatarStorage.put(key, bytes);
  expect(put).toHaveBeenCalledWith(key, bytes, expect.objectContaining({ access: 'private', token: 'test-only' }));
  expect(await avatarStorage.read('../anything')).toBeNull();
  expect(get).not.toHaveBeenCalled();
  await avatarStorage.read(key);
  expect(get).toHaveBeenCalledWith(key, { access: 'private', token: 'test-only', useCache: false });
  await avatarStorage.del(key);
  expect(del).toHaveBeenCalledWith(key, { token: 'test-only' });
});
test('unauthenticated reads never contact storage', async () => {
  const response = await GET({ cookies: {} } as never);
  expect(response.status).toBe(401);
  expect(response.headers.get('cache-control')).toBe('private, no-store');
  expect(get).not.toHaveBeenCalled();
});
test('oversize requests stop before parsing the multipart body', async () => {
  vi.mocked(customer).mockResolvedValue({ id: 'owner' } as never);
  const request = new Request('http://localhost/api/account/avatar', {
    method: 'POST',
    headers: { 'content-length': '8000000' },
  });
  const parse = vi.spyOn(request, 'formData');
  expect((await POST({ request } as never)).status).toBe(413);
  expect(parse).not.toHaveBeenCalled();
});
test('database failure removes only the newly uploaded random key', async () => {
  vi.stubEnv('STORAGE_DRIVER', 'blob');
  vi.stubEnv('AVATAR_BLOB_READ_WRITE_TOKEN', 'test-only');
  vi.mocked(customer).mockResolvedValue({ id: 'owner' } as never);
  vi.mocked(setAvatarKey).mockRejectedValue(new Error('write failed'));
  vi.mocked(del).mockResolvedValue(undefined);
  const body = new FormData();
  const png = await sharp({ create: { width: 100, height: 100, channels: 3, background: 'green' } })
    .png()
    .toBuffer();
  body.set('file', new File([new Uint8Array(png)], 'portrait.png', { type: 'image/png' }));
  const request = new Request('http://localhost/api/account/avatar', {
    method: 'POST',
    body,
    headers: { 'content-length': String(png.length + 300) },
  });
  expect((await POST({ request } as never)).status).toBe(503);
  const key = vi.mocked(put).mock.calls[0][0];
  expect(key).toMatch(/^avatars\/[a-f0-9-]{36}\.webp$/);
  expect(del).toHaveBeenCalledExactlyOnceWith(key, { token: 'test-only' });
});
