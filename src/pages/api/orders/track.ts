import type { APIRoute } from 'astro';
import { trackOrder } from '../../../lib/orders-repo';

export const prerender = false;

export const GET: APIRoute = async ({ url }) => {
  const code = url.searchParams.get('code') ?? '';
  const phone4 = url.searchParams.get('phone4') ?? '';
  if (!code.trim() || phone4.replace(/\D/g, '').length !== 4) {
    return new Response(JSON.stringify({ success: false, error: 'missing_code_or_phone' }), {
      status: 400,
      headers: { 'content-type': 'application/json; charset=utf-8' },
    });
  }

  const order = await trackOrder(code, phone4);
  if (!order) {
    return new Response(JSON.stringify({ success: false, error: 'not_found' }), {
      status: 404,
      headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
    });
  }

  return new Response(JSON.stringify({ success: true, data: order }), {
    status: 200,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
};
