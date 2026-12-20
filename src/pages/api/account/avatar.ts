import type { APIRoute } from 'astro';
import { randomUUID } from 'node:crypto';
import { customer } from '../../../lib/customer';
import { AVATAR_MAX_BYTES, isAvatarType, normalizeAvatarMime, processAvatar } from '../../../lib/avatar-image';
import { avatarStorage } from '../../../lib/avatar-storage';

export const prerender = false;
const headers = { 'Cache-Control': 'private, no-store', 'content-type': 'application/json; charset=utf-8' };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers });

/** Uploads a new avatar directly into Turso (`customer_avatars`) atomically with `customers.avatar_key`. */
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
    await avatarStorage.saveForCustomer(user.id, key, webp);
    const v = key.replace(/^avatars\/|\.webp$/g, '').slice(0, 8);
    return json({ success: true, url: `/api/account/avatar?v=${v}` });
  } catch (err) {
    console.error('[avatar] Turso save failed:', err instanceof Error ? err.message : 'unknown');
    return json({ success: false, error: 'unavailable' }, 503);
  }
};

export const GET: APIRoute = async ({ cookies }) => {
  const user = await customer(cookies);
  if (!user) return json({ success: false }, 401);
  try {
    const hit = await avatarStorage.readForCustomer(user.id, user.avatarKey);
    return hit
      ? new Response(new Uint8Array(hit.bytes), {
          headers: { ...headers, 'content-type': hit.contentType, 'X-Content-Type-Options': 'nosniff' },
        })
      : json({ success: false }, 404);
  } catch {
    return json({ success: false }, 503);
  }
};

/** Removes the avatar atomically from Turso (returns to initials fallback). */
export const DELETE: APIRoute = async ({ cookies }) => {
  const user = await customer(cookies);
  if (!user) return json({ success: false, error: 'unauthorized' }, 401);
  await avatarStorage.delForCustomer(user.id);
  return json({ success: true });
};
