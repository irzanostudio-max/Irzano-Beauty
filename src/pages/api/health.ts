import type { APIRoute } from 'astro';
import { sql } from 'drizzle-orm';
import { db, ensureReady } from '../../db';
import { products } from '../../db/schema';

export const prerender = false;

const headers = { 'content-type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };

/** Lightweight readiness probe checking DB connectivity and published catalog count without PII. */
export const GET: APIRoute = async () => {
  const ts = Date.now();
  try {
    await ensureReady();
    const [row] = await db
      .select({ count: sql<number>`count(*)` })
      .from(products)
      .where(sql`${products.status} = 'published'`);
    return new Response(
      JSON.stringify({ ok: true, db: 'ok', products: Number(row?.count ?? 0), ts }),
      { status: 200, headers },
    );
  } catch {
    return new Response(
      JSON.stringify({ ok: false, db: 'degraded', ts }),
      { status: 503, headers },
    );
  }
};
