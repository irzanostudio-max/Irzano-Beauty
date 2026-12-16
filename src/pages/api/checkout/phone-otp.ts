import type { APIRoute } from 'astro';
import { z } from 'zod';
import { normalizeAzPhone } from '../../../lib/checkout';
import { sendCheckoutPhoneOtp, verifyCheckoutPhoneOtp } from '../../../lib/checkout-otp';
import type { Lang } from '../../../lib/types';

export const prerender = false;

const schema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('send'),
    phone: z.string().trim().min(7).max(32),
    lang: z.enum(['az', 'ru', 'en']).default('az'),
  }),
  z.object({
    action: z.literal('verify'),
    phone: z.string().trim().min(7).max(32),
    code: z.string().trim().regex(/^\d{6}$/),
    lang: z.enum(['az', 'ru', 'en']).default('az'),
  }),
]);

export const POST: APIRoute = async ({ request, cookies, clientAddress, url }) => {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return Response.json({ success: false, error: 'invalid_json' }, { status: 400 });
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    return Response.json({ success: false, error: 'validation_failed' }, { status: 400 });
  }
  const normalizedPhone = normalizeAzPhone(parsed.data.phone);
  if (!normalizedPhone) {
    return Response.json({ success: false, error: 'invalid_phone' }, { status: 400 });
  }
  if (parsed.data.action === 'send') {
    const out = await sendCheckoutPhoneOtp(
      cookies,
      normalizedPhone,
      clientAddress,
      parsed.data.lang as Lang,
      url.origin,
    );
    return Response.json(out, { status: out.success ? 200 : out.error === 'limit' ? 429 : 503 });
  }
  const status = await verifyCheckoutPhoneOtp(cookies, normalizedPhone, clientAddress, parsed.data.code);
  if (status !== 'success') {
    return Response.json(
      { success: false, error: status },
      { status: status === 'limit' ? 429 : 400 },
    );
  }
  return Response.json({ success: true, verifiedPhone: normalizedPhone });
};
