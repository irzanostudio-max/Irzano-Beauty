import type { APIRoute } from 'astro';
import { client } from '../../../db';
import { customer } from '../../../lib/customer';
import { toggleVote } from '../../../lib/reviews';
export const prerender = false;

export const POST: APIRoute = async ({ request, cookies }) => {
  try {
    const user = await customer(cookies);
    if (!user) return Response.json({ error: 'login' }, { status: 401 });
    const data = await request.formData().catch(() => null);
    const id = Number(data?.get('id'));
    const product = String(data?.get('product') ?? '');
    if (!Number.isSafeInteger(id) || id < 1 || !product) return Response.json({ error: 'invalid' }, { status: 400 });
    const result = await toggleVote(client, user.id, product, id);
    return result ? Response.json(result) : Response.json({ error: 'missing' }, { status: 404 });
  } catch {
    return Response.json({ error: 'failed' }, { status: 503 });
  }
};
