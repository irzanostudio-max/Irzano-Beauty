import { randomBytes } from 'node:crypto';
import type { APIRoute } from 'astro';
import { z } from 'zod';
import { db, ensureReady } from '../../db';
import { analyticsEvents } from '../../db/schema';

export const prerender = false;

const eventSchema = z.object({
  type: z.enum(['product_view', 'add_to_basket', 'checkout_start', 'routine_build', 'search_query']),
  productId: z.string().max(60).nullable().optional(),
  path: z.string().max(200).optional(),
  meta: z.record(z.string().max(40), z.union([z.string().max(120), z.number(), z.boolean()])).optional(),
});

export const POST: APIRoute = async ({ request }) => {
  const lenHeader = Number(request.headers.get('content-length') ?? 0);
  if (lenHeader > 4096) return new Response(null, { status: 413 });

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return new Response(null, { status: 400 });
  }

  const parsed = eventSchema.safeParse(raw);
  if (!parsed.success) return new Response(null, { status: 400 });

  try {
    await ensureReady();
    await db.insert(analyticsEvents).values({
      id: `ev_${Date.now().toString(36)}${randomBytes(3).toString('hex')}`,
      type: parsed.data.type,
      productId: parsed.data.productId ?? null,
      path: parsed.data.path?.split(/[?#]/)[0]?.replace(/(\/product\/).*/, '$1') ?? null,
      metaJson: JSON.stringify(Object.fromEntries(Object.entries(parsed.data.meta ?? {}).filter(
        ([key,value]) => ['length','qty','count'].includes(key) && typeof value === 'number'
      ))),
      createdAt: Date.now(),
    });
    return new Response(null, { status: 204 });
  } catch {
    // Analytics ingestion must never surface errors or block customer journeys.
    return new Response(null, { status: 204 });
  }
};
