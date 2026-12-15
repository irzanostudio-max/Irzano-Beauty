import type { Client } from '@libsql/client';

/** EXISTS keeps a customer with multiple deliveries from counting more than once. */
// Only visible ratings enter the card, dashboard, sorting and JSON-LD aggregates.
// Community posts require a verified email and never carry the purchase badge.
export const verifiedReview = `(r.hidden=0 AND (
  (r.verified_purchase=0 AND EXISTS (SELECT 1 FROM customers c WHERE c.id=r.customer_id AND c.email_verified=1))
  OR (r.verified_purchase=1 AND EXISTS (
  SELECT 1 FROM orders o JOIN order_items i ON i.order_id = o.id
  WHERE o.customer_id = r.customer_id AND i.product_id = r.product_id AND o.status = 'delivered'
))))`;

export async function verifiedRating(client: Client, productId: string) {
  const result = await client.execute({
    sql: `SELECT count(*) AS n, avg(r.rating) AS mean FROM reviews r
      WHERE r.product_id = ? AND ${verifiedReview}`,
    args: [productId],
  });
  return { n: Number(result.rows[0].n), mean: Number(result.rows[0].mean) };
}

const RATINGS_TTL_MS = 30_000;
const ratingsCache = new WeakMap<Client, { value: Map<string, { n: number; mean: number }>; expiresAt: number }>();
const ratingsInFlight = new WeakMap<Client, Promise<Map<string, { n: number; mean: number }>>>();

export function invalidateVerifiedRatingsCache(client?: Client): void {
  if (client) ratingsCache.delete(client);
}

export async function verifiedRatingMap(client: Client): Promise<Map<string, { n: number; mean: number }>> {
  const useCache = process.env.VITEST !== 'true';
  const now = Date.now();
  const hit = useCache ? ratingsCache.get(client) : undefined;
  if (hit && hit.expiresAt > now) return hit.value;
  const existing = useCache ? ratingsInFlight.get(client) : undefined;
  if (existing) return existing;
  const pending = (async () => {
    try {
      const result = await client.execute({
        sql: `SELECT r.product_id AS product_id, count(*) AS n, avg(r.rating) AS mean
          FROM reviews r
          WHERE ${verifiedReview}
          GROUP BY r.product_id`,
        args: [],
      });
      const map = new Map<string, { n: number; mean: number }>();
      for (const row of result.rows) {
        const n = Number(row.n);
        const mean = Number(row.mean);
        if (n > 0 && Number.isFinite(mean)) {
          map.set(String(row.product_id), { n, mean });
        }
      }
      if (useCache) ratingsCache.set(client, { value: map, expiresAt: Date.now() + RATINGS_TTL_MS });
      return map;
    } finally {
      if (useCache) ratingsInFlight.delete(client);
    }
  })();
  if (useCache) ratingsInFlight.set(client, pending);
  return pending;
}

// Cards outside the catalog also share a single ratings query for this request.
const byRequest = new WeakMap<Request, ReturnType<typeof verifiedRatingMap>>();
export function requestRatings(request: Request, db: Client, ready: () => Promise<void>) {
  let data = byRequest.get(request);
  if (!data) {
    data = ready().then(() => verifiedRatingMap(db)).catch(() => new Map<string,{n:number;mean:number}>());
    byRequest.set(request, data);
  }
  return data;
}
