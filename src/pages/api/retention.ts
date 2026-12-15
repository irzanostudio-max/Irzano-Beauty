import type { APIRoute } from 'astro';
import { timingSafeEqual } from 'node:crypto';
import { client, ensureReady } from '../../db';
import { rollupAnalytics, retentionDays } from '../../../scripts/prune-analytics.mjs';

export const prerender = false;
export const GET: APIRoute = async ({ request }) => {
  const headers = { 'Cache-Control': 'no-store' };
  const secret = process.env.CRON_SECRET;
  const given = Buffer.from(request.headers.get('authorization') ?? '');
  const expected = Buffer.from('Bearer ' + secret);
  if (!secret || secret.length < 24 || given.length !== expected.length || !timingSafeEqual(given, expected))
    return new Response(null, { status: 401, headers });
  if (process.env.ANALYTICS_RETENTION_ENABLED !== 'true')
    return new Response(null, { status: 204, headers });
  try {
    await ensureReady();
    const result = await rollupAnalytics(client, { retentionDays: retentionDays() });
    return Response.json(result, { headers });
  } catch {
    return new Response('Retention failed', { status: 500, headers });
  }
};
