import type { APIRoute } from 'astro';
import { z } from 'zod';
import { evaluatePromoDiscount, promoErrorMessage } from '../../lib/promo';
import { getSiteSettings } from '../../lib/settings-repo';
import type { Lang } from '../../lib/types';

export const prerender = false;

const bodySchema = z.object({
  code: z.string().trim().min(1).max(32),
  subtotalAzn: z.number().nonnegative().max(100000).default(0),
  lang: z.enum(['az', 'ru', 'en']).default('az'),
});

export const POST: APIRoute = async ({ request }) => {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return Response.json({ success: false, error: 'invalid_json' }, { status: 400 });
  }
  const parsed = bodySchema.safeParse(raw);
  if (!parsed.success) {
    return Response.json({ success: false, error: 'validation_failed' }, { status: 400 });
  }
  const settings = await getSiteSettings();
  const result = evaluatePromoDiscount(parsed.data.code, parsed.data.subtotalAzn, settings.promoRules);
  if (!result.valid) {
    return Response.json(
      {
        success: false,
        error: result.reason,
        message: promoErrorMessage(result, parsed.data.lang as Lang),
      },
      { status: 404 },
    );
  }
  return Response.json({
    success: true,
    data: {
      code: result.code,
      discountPct: result.discountPct,
      discountAzn: result.discountAzn,
    },
  });
};
