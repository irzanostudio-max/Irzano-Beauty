import type { APIRoute } from 'astro';
import { z } from 'zod';
import { alertInputSchema, subscribeAlert } from '../../lib/alerts-repo';

export const prerender = false;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });
}

export const POST: APIRoute = async ({ request }) => {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return json({ success: false, error: 'invalid_json' }, 400);
  }
  const parsed = alertInputSchema.safeParse(raw);
  if (!parsed.success) {
    return json({ success: false, error: 'validation_failed', issues: z.flattenError(parsed.error).fieldErrors }, 400);
  }
  try {
    const out = await subscribeAlert(parsed.data);
    return json({ success: true, data: out }, out.alreadySubscribed ? 200 : 201);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'failed';
    if (msg === 'invalid_contact') return json({ success: false, error: msg }, 400);
    if (msg === 'unknown_product') return json({ success: false, error: msg }, 404);
    return json({ success: false, error: 'alert_failed' }, 500);
  }
};
