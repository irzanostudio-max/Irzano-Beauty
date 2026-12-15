import { createHash, randomUUID } from 'node:crypto';
import type { Client } from '@libsql/client';
import sharp from 'sharp';
import { processImageBuffer, ALLOWED_IMAGE_TYPES } from './image-pipeline';
import { verifiedReview } from './verified-rating';
import { normalizeSkinProfile, type SkinProfile } from './customer';

const safeKey = (v: unknown): v is string => typeof v === 'string' && /^u\/reviews\/[\w-]+\.webp$/.test(v);
export function photoKeys(row: Record<string,unknown>) {
  let keys: unknown;
  try { keys = JSON.parse(String(row.photos_json)); } catch { keys = []; }
  const valid = Array.isArray(keys) ? keys.filter(safeKey) : [];
  return valid.length ? [...new Set(valid)].slice(0, 4) : safeKey(row.photo_key) ? [row.photo_key] : [];
}

export function maskAuthor(value: string) {
  const words = value.trim().normalize().split(/\s+/u);
  if (!words.every(word => /^[\p{L}\p{M}’'-]{1,30}\.?$/u.test(word))) return '';
  const first = words[0].replace(/\.$/, '');
  return words.length > 1 ? first + ' ' + Array.from(words[words.length - 1])[0].toUpperCase() + '.' : first;
}

export async function preparePhoto(file: File) {
  if (!file.size || file.size > 5 * 1024 * 1024 || !ALLOWED_IMAGE_TYPES.some(type => type === file.type)) throw Error('photo');
  const input = Buffer.from(await file.arrayBuffer());
  const meta = await sharp(input, { limitInputPixels: 32000000 }).metadata();
  if ('image/' + meta.format !== file.type || (meta.pages ?? 1) > 1) throw Error('photo');
  const processed = await processImageBuffer(input, { clean: false, widths: [640] });
  return { key: 'u/reviews/' + randomUUID() + '-640.webp', bytes: processed.derivatives[0].data };
}

interface Submission {
  id: string; product: string; rating: number; body: string; profile: SkinProfile;
  name: string; variant: string; photos: string[]; expectedAt?: number;
}

export async function saveReview(client: Client, input: Submission) {
  const { id, product, rating, body, profile, name, variant, photos } = input;
  if (!Number.isInteger(rating) || rating < 1 || rating > 5 || body.trim().length < 3 || body.length > 800 ||
    photos.length > 4 || !photos.every(safeKey) || variant.length > 60) return false;
  // Determine eligibility at write time. A hidden review cannot be republished by editing it.
  const result = await client.execute({
    sql: `WITH eligibility AS (SELECT c.email_verified, EXISTS(
      SELECT 1 FROM orders o JOIN order_items i ON o.id=i.order_id
      WHERE o.customer_id=c.id AND i.product_id=? AND o.status='delivered'
    ) AS purchased FROM customers c WHERE c.id=?)
    INSERT INTO reviews (customer_id,product_id,rating,body,skin_profile,photo_key,photos_json,
                         author_name,variant_label,verified_purchase,created_at)
    SELECT ?,?,?,?,?,?,?,?,?,purchased,? FROM eligibility
    WHERE (purchased OR email_verified=1) AND EXISTS(SELECT 1 FROM products WHERE id=? AND status='published')
    ON CONFLICT(customer_id,product_id) DO UPDATE SET rating=excluded.rating,body=excluded.body,
      skin_profile=excluded.skin_profile,photo_key=excluded.photo_key,photos_json=excluded.photos_json,
      author_name=excluded.author_name,variant_label=excluded.variant_label,
      verified_purchase=excluded.verified_purchase,created_at=excluded.created_at WHERE reviews.hidden=0
        AND (? IS NULL OR reviews.created_at=?)`,
    args: [product, id, id, product, rating, body.trim(), normalizeSkinProfile(profile), photos[0] ?? '',
      JSON.stringify(photos), maskAuthor(name), variant.trim(), Date.now(), product, input.expectedAt ?? null, input.expectedAt ?? null],
  });
  return result.rowsAffected === 1;
}

const voterKey = (id: string) => createHash('sha256').update('review-voter:' + id).digest('hex');

export async function toggleVote(client: Client, voter: string, product: string, reviewId: number) {
  const tx = await client.transaction('write');
  try {
    const [review] = (await tx.execute({
      sql: `SELECT r.customer_id FROM reviews r WHERE r.rowid=? AND r.product_id=? AND ${verifiedReview}`,
      args: [reviewId, product],
    })).rows;
    if (!review) return null;
    const args = [review.customer_id, product, voterKey(voter)];
    const removed = await tx.execute({
      sql: 'DELETE FROM review_votes WHERE review_customer_id=? AND product_id=? AND voter_key=?', args,
    });
    const voted = removed.rowsAffected === 0;
    if (voted) await tx.execute({
      sql: 'INSERT INTO review_votes (review_customer_id,product_id,voter_key,created_at) VALUES (?,?,?,?)',
      args: [...args, Date.now()],
    });
    const [result] = (await tx.execute({
      sql: `UPDATE reviews SET helpful_count=(SELECT count(*) FROM review_votes v
        WHERE v.product_id=reviews.product_id AND v.review_customer_id=reviews.customer_id)
        WHERE rowid=? RETURNING helpful_count`,
      args: [reviewId],
    })).rows;
    await tx.commit();
    return { voted, count: Number(result.helpful_count) };
  } finally { tx.close(); }
}

const sorts = {
  helpful: 'r.helpful_count DESC, r.created_at DESC',
  new: 'r.created_at DESC',
  high: 'r.rating DESC, r.created_at DESC',
  low: 'r.rating ASC, r.created_at DESC',
};
export async function reviewPage(client: Client, product: string, viewer: string, query: URLSearchParams) {
  const stars = /^[1-5]$/.test(query.get('stars') ?? '') ? Number(query.get('stars')) : 0;
  const photo = query.get('photo') === '1';
  const verified = query.get('verified') === '1';
  const skin = normalizeSkinProfile(query.get('skin') ?? '');
  const rawSort = query.get('sort') ?? '';
  const sort = Object.hasOwn(sorts, rawSort) ? rawSort as keyof typeof sorts : 'helpful';
  const page = Math.max(0, Math.min(100000, Math.floor(Number(query.get('page')) || 0)));
  const base = ' FROM reviews r WHERE r.product_id=? AND ' + verifiedReview;
  const hasPhoto = "(r.photo_key <> '' OR r.photos_json <> '[]')";
  const filters = [photo ? hasPhoto : '', verified ? 'r.verified_purchase=1' : '',
    skin ? 'r.skin_profile=?' : '', stars ? 'r.rating=?' : ''].filter(Boolean);
  const where = filters.length ? ' AND ' + filters.join(' AND ') : '';
  const args = [product, ...(skin ? [skin] : []), ...(stars ? [stars] : []), page * 10];
  const [hist, gallery, list, own] = await client.batch([
    { sql: `SELECT r.rating,count(*) AS n,sum(${hasPhoto}) AS photos${base} GROUP BY rating`, args: [product] },
    { sql: `SELECT r.photo_key,r.photos_json,r.rating,r.skin_profile,substr(r.body,1,200) AS body${base}
            AND ${hasPhoto} ORDER BY r.created_at DESC LIMIT 30`, args: [product] },
    { sql: `SELECT r.rowid AS reference,r.rating,r.body,r.author_name,r.variant_label,r.skin_profile,r.photo_key,
        r.photos_json,r.created_at,r.verified_purchase,r.helpful_count,EXISTS(SELECT 1 FROM review_votes v
        WHERE v.review_customer_id=r.customer_id AND v.product_id=r.product_id AND v.voter_key=?) AS voted
        ${base}${where} ORDER BY ${sorts[sort]},r.rowid DESC LIMIT 11 OFFSET ?`,
      args: [viewer ? voterKey(viewer) : '', ...args] },
    { sql: 'SELECT * FROM reviews WHERE product_id=? AND customer_id=?', args: [product, viewer] },
  ], 'read');
  const counts = [0, 0, 0, 0, 0, 0];
  let total = 0, sum = 0, photoCount = 0;
  for (const row of hist.rows) {
    counts[Number(row.rating)] = Number(row.n);
    total += Number(row.n);
    sum += Number(row.n) * Number(row.rating);
    photoCount += Number(row.photos);
  }
  return { stars, photo, verified, skin, sort, page, rows: list.rows.slice(0,10), more: list.rows.length > 10,
    own: own.rows[0], total, mean: total ? sum / total : 0, counts, photoCount,
    gallery: gallery.rows.flatMap(row => photoKeys(row).map(key => ({ key, row }))) };
}
