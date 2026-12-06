import type { APIRoute } from 'astro';
import { generateDescriptions, isAiConfigured, safetyFor } from '../../../lib/ai';
import { canAccess } from '../../../lib/auth';
import { getProductRow } from '../../../lib/product-repo';
import { updateProductCopy } from '../../../lib/product-write';

export const prerender = false;

interface Result {
  success: boolean;
  data?: unknown;
  error?: string;
}

function json(body: Result, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });
}

export const POST: APIRoute = async ({ request, locals }) => {
  const user = locals.user;
  if (!user || !canAccess(user.role, 'ai')) return json({ success: false, error: 'unauthorized' }, 403);

  if (!isAiConfigured()) {
    return json(
      { success: false, error: 'ai_not_configured' },
      503,
    );
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return json({ success: false, error: 'expected multipart/form-data' }, 400);
  }

  const productId = String(form.get('productId') ?? '');
  if (!productId) return json({ success: false, error: 'productId is required' }, 400);
  const product = await getProductRow(productId);
  if (!product) return json({ success: false, error: 'product not found' }, 404);

  const sourceText = String(form.get('sourceText') ?? '');

  try {
    const copy = await generateDescriptions({
      name: product.officialName,
      brand: product.brandKey,
      category: product.category,
      subcategory: product.subcategory,
      sourceText,
      priceKnown: product.priceMin !== null,
    });
    await updateProductCopy(productId, copy, safetyFor(product.category));
    return json({ success: true, data: { copy } });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'ai_failed';
    const status = message === 'ai_refused' ? 422 : 502;
    return json({ success: false, error: message }, status);
  }
};
