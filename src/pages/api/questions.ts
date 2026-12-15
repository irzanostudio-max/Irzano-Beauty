import type { APIRoute } from 'astro';
import { z } from 'zod';
import { listPublishedQuestions, questionInputSchema, submitQuestion } from '../../lib/questions-repo';

export const prerender = false;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });
}

export const GET: APIRoute = async ({ url }) => {
  const productId = (url.searchParams.get('productId') ?? '').trim();
  if (!productId) return json({ success: false, error: 'missing_product' }, 400);
  const data = await listPublishedQuestions(productId);
  return json({ success: true, data });
};

export const POST: APIRoute = async ({ request }) => {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return json({ success: false, error: 'invalid_json' }, 400);
  }
  const parsed = questionInputSchema.safeParse(raw);
  if (!parsed.success) {
    return json({ success: false, error: 'validation_failed', issues: z.flattenError(parsed.error).fieldErrors }, 400);
  }
  try {
    const out = await submitQuestion(parsed.data);
    return json({ success: true, data: out }, 201);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'failed';
    if (msg === 'unknown_product') return json({ success: false, error: msg }, 404);
    return json({ success: false, error: 'question_failed' }, 500);
  }
};
