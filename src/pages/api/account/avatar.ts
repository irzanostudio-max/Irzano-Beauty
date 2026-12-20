import type { APIRoute } from 'astro';
import { randomUUID } from 'node:crypto';
import { customer } from '../../../lib/customer';
import { clearAvatar, setAvatarKey } from '../../../lib/customer-profile';
import { AVATAR_MAX_BYTES, isAvatarType, normalizeAvatarMime, processAvatar } from '../../../lib/avatar-image';
import { avatarStorage } from '../../../lib/avatar-storage';

export const prerender = false;
const headers = { 'Cache-Control': 'private, no-store', 'content-type': 'application/json; charset=utf-8' };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers });

/** Uploads a new avatar. Old file is removed only AFTER the new key is persisted. */
export const POST: APIRoute = async ({ request, cookies }) => {
  const user = await customer(cookies);
  if (!user) return json({ success: false, error: 'unauthorized' }, 401);

  const rawLength = request.headers.get('content-length');
  if (rawLength !== null && rawLength.trim() !== '') {
    const size = Number(rawLength);
    if (!Number.isSafeInteger(size) || size <= 0) return json({ success: false, error: 'size' }, 411);
    if (size > AVATAR_MAX_BYTES + 16384) return json({ success: false, error: 'size' }, 413);
  }
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return json({ success: false, error: 'invalid' }, 400);
  }
  const file = form.get('file');
  if (!(file instanceof File) || file.size === 0) return json({ success: false, error: 'invalid' }, 400);
  if (!isAvatarType(file.type)) return json({ success: false, error: 'type' }, 415);
  if (file.size > AVATAR_MAX_BYTES) return json({ success: false, error: 'size' }, 413);

  let webp: Buffer;
  try {
    webp = await processAvatar(Buffer.from(await file.arrayBuffer()), normalizeAvatarMime(file.type));
  } catch {
    return json({ success: false, error: 'image' }, 422);
  }

  const key = 'avatars/' + randomUUID() + '.webp';
  try {
    await avatarStorage.put(key, webp);
    const previous = await setAvatarKey(user.id, key);
    if (previous) await avatarStorage.del(previous).catch(() => console.warn('Avatar cleanup failed'));
    const v = key.replace(/^avatars\/|\.webp$/g, '').slice(0, 8);
    return json({ success: true, url: `/api/account/avatar?v=${v}` });
  } catch (err) {
    await avatarStorage.del(key).catch(() => {});
    const code = err instanceof Error ? err.message : '';
    if (code === 'storage_private_required') {
      console.error('[avatar] Vercel Blob store must be configured as PRIVATE (AVATAR_BLOB_READ_WRITE_TOKEN).');
      return json({ success: false, error: 'storage_private_required' }, 503);
    }
    if (code === 'storage_unconfigured') {
      console.error('[avatar] Missing AVATAR_BLOB_READ_WRITE_TOKEN / BLOB_READ_WRITE_TOKEN.');
      return json({ success: false, error: 'storage_unconfigured' }, 503);
    }
    return json({ success: false, error: 'unavailable' }, 503);
  }
};

export const GET: APIRoute = async ({ cookies }) => {
  const user = await customer(cookies);
  if (!user) return json({ success: false }, 401);
  try {
    const data = await avatarStorage.read(user.avatarKey);
    return data
      ? new Response(data, {
          headers: { ...headers, 'content-type': 'image/webp', 'X-Content-Type-Options': 'nosniff' },
        })
      : json({ success: false }, 404);
  } catch {
    return json({ success: false }, 503);
  }
};

/** Removes the avatar (returns to initials fallback). */
export const DELETE: APIRoute = async ({ cookies }) => {
  const user = await customer(cookies);
  if (!user) return json({ success: false, error: 'unauthorized' }, 401);
  const removed = await clearAvatar(user.id);
  if (removed) await avatarStorage.del(removed).catch(() => {});
  return json({ success: true });
};
