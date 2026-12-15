import type { APIRoute } from 'astro';
import { client } from '../../db';
import { customer, claimOrder, normalizeSkinProfile, canReviewProduct } from '../../lib/customer';
import { photoKeys, preparePhoto, saveReview } from '../../lib/reviews';
import { getStorage } from '../../lib/storage';

export const prerender = false;
const fail = (error: string, status = 400) => Response.json({ error }, { status });

async function discard(keys: string[]) {
  if (!keys.length) return;
  const results = await Promise.allSettled(keys.map(key => getStorage().del(key)));
  if (results.some(r => r.status === 'rejected')) console.warn('Review media cleanup incomplete');
}

export const POST: APIRoute = async ({ cookies, request }) => {
  const created: string[] = [];
  try {
    const user = await customer(cookies);
    if (!user) return fail('login', 401);
    if (Number(request.headers.get('content-length')) > 21 * 1024 * 1024) return fail('photo', 413);
    const form = await request.formData().catch(() => null);
    if (!form) return fail('invalid');
    const value = (key: string) => String(form.get(key) ?? '').trim();
    const product = value('product');
    const rating = Number(value('rating'));
    const body = value('body');
    const variant = value('variant');
    if (!product || product.length > 180 || !Number.isInteger(rating) || rating < 1 || rating > 5 ||
        body.length < 3 || body.length > 800 || variant.length > 60 || value('author').length > 70) return fail('invalid');
    const [record] = (await client.execute({
      sql: `SELECT r.photo_key,r.photos_json,r.hidden,r.created_at FROM products p LEFT JOIN reviews r
        ON r.product_id=p.id AND r.customer_id=? WHERE p.id=? AND p.status='published'`,
      args: [user.id, product],
    })).rows;
    if (!record || Number(record.hidden)) return fail('denied',403);
    const old = photoKeys(record);
    const keep = [...new Set(form.getAll('keep').map(String))];
    if (keep.some(key => !old.includes(key))) return fail('photo');
    const files = form.getAll('photos').filter((file): file is File => file instanceof File && !!file.size);
    if (files.length + keep.length > 4) return fail('photo');
    const code = value('order');
    const phone = value('phone4');
    if (!user.verified && !code && !await canReviewProduct(user.id, product)) return fail('eligibility', 403);
    const images: Awaited<ReturnType<typeof preparePhoto>>[] = [];
    try { for (const file of files) images.push(await preparePhoto(file)); }
    catch { return fail('photo'); }
    if ((code || phone) && !await claimOrder(user.id, code, phone, product)) return fail('claim');
    for (const image of images) {
      await getStorage().put(image.key, image.bytes, 'image/webp');
      created.push(image.key);
    }
    if (!await saveReview(client, {
      id: user.id, product, rating, body, profile: normalizeSkinProfile(value('skin_profile')),
      name: value('author') || user.name, variant, photos: [...keep, ...created], expectedAt: Number(record.created_at ?? 0),
    })) return fail('denied', 403);
    created.length = 0;
    await discard(old.filter(key => !keep.includes(key)));
    return Response.json({ success: true });
  } catch {
    return fail('failed', 503);
  } finally {
    await discard(created);
  }
};
