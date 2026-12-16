import type { AstroCookies } from 'astro';
import { createHash, createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import { client, ensureReady } from '../db';
import { generateToken } from './auth';
import { allowCustomerAttempts } from './customer';
import type { Lang } from './types';

const COOKIE = 'irzano_checkout_phone_challenge';
const TTL = 300_000; // 300 seconds (5 min), matching verification modal timer
const COOKIE_PATH = '/api/checkout';

const idFor = (secret: string) => createHash('sha256').update(secret).digest('hex');
const hashCode = (secret: string, key: string, code: string) =>
  createHmac('sha256', secret)
    .update(`co:${key}\0${code}`)
    .digest();

function env(key: string) {
  return String(process.env[key] ?? import.meta.env[key] ?? '').trim();
}

function isLocalDev(origin: string): boolean {
  const db = env('TURSO_DATABASE_URL') || 'file:local.db';
  return (
    import.meta.env.DEV &&
    !import.meta.env.PROD &&
    process.env.NODE_ENV !== 'production' &&
    /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin) &&
    (db.startsWith('file:') || db === ':memory:')
  );
}

interface SmsPayload {
  to: string;
  code: string;
  text: string;
  lang: Lang;
}

function getSmsOrWhatsappSender(): { send(msg: SmsPayload): Promise<void> } | null {
  const smsWebhook = env('SMS_OTP_WEBHOOK_URL');
  const waWebhook = env('WHATSAPP_OTP_WEBHOOK_URL');
  const targetUrl = smsWebhook.startsWith('https://') ? smsWebhook : waWebhook.startsWith('https://') ? waWebhook : '';
  if (targetUrl) {
    const token = smsWebhook ? env('SMS_OTP_WEBHOOK_TOKEN') : env('WHATSAPP_OTP_WEBHOOK_TOKEN');
    return {
      async send(message) {
        const res = await fetch(targetUrl, {
          method: 'POST',
          redirect: 'error',
          signal: AbortSignal.timeout(8000),
          headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
          body: JSON.stringify(message),
        });
        if (!res.ok) throw new Error('delivery_failed');
      },
    };
  }
  const cloudToken = env('WHATSAPP_CLOUD_TOKEN');
  const phoneId = env('WHATSAPP_PHONE_NUMBER_ID');
  if (!cloudToken || !phoneId) return null;
  const template = env('WHATSAPP_OTP_TEMPLATE');
  return {
    async send({ to, code, text, lang }) {
      const digits = to.replace(/^\+/, '');
      const payload = template
        ? {
            messaging_product: 'whatsapp',
            to: digits,
            type: 'template',
            template: {
              name: template,
              language: { code: lang === 'ru' ? 'ru' : lang === 'en' ? 'en_US' : 'az' },
              components: [{ type: 'body', parameters: [{ type: 'text', text: code }] }],
            },
          }
        : {
            messaging_product: 'whatsapp',
            to: digits,
            type: 'text',
            text: { body: text },
          };
      const res = await fetch(`https://graph.facebook.com/v24.0/${encodeURIComponent(phoneId)}/messages`, {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(8000),
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cloudToken}` },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error('delivery_failed');
    },
  };
}

export async function sendCheckoutPhoneOtp(
  cookies: AstroCookies,
  normalizedPhone: string,
  ip: string,
  lang: Lang,
  origin: string,
) {
  await ensureReady();
  const key = `co_phone:${normalizedPhone}`;
  const dev = isLocalDev(origin);
  const preview = dev && (env('AUTH_DEV_OTP_PREVIEW') === '1' || import.meta.env.DEV);
  const sender = !dev ? getSmsOrWhatsappSender() : null;

  if (!sender && !dev) {
    // Honest fallback: no live SMS/WhatsApp provider configured in production yet.
    return { success: true, mode: 'deferred_carrier_check' as const, ttlSeconds: 300 };
  }

  if (
    !(await allowCustomerAttempts('co-otp-send', [
      [key, 6],
      [ip, 30],
    ]))
  ) {
    return { success: false, error: 'limit' as const };
  }

  const secret = generateToken();
  const id = idFor(secret);
  const code = randomInt(100_000, 1_000_000).toString();
  const now = Date.now();
  await client.batch(
    [
      { sql: 'DELETE FROM customer_otps WHERE expires_at<=? OR email=?', args: [now, key] },
      {
        sql: 'INSERT INTO customer_otps(id,email,code_hash,attempts,expires_at,created_at) VALUES (?,?,?,0,?,?)',
        args: [id, key, hashCode(secret, key, code).toString('hex'), now + TTL, now],
      },
    ],
    'write',
  );

  const msgText = ({
    az: `Irzano Beauty · Çatdırılma nömrəsini təsdiq kodu: ${code}. Kod 5 dəqiqə etibarlıdır.`,
    ru: `Irzano Beauty · Код подтверждения номера для доставки: ${code}. Действует 5 минут.`,
    en: `Irzano Beauty · Delivery phone verification code: ${code}. Valid for 5 minutes.`,
  })[lang];

  try {
    if (sender) {
      await sender.send({ to: normalizedPhone, code, text: msgText, lang });
    } else if (dev && !preview) {
      console.info('[Irzano checkout OTP]', normalizedPhone, code);
    }
  } catch {
    await client.execute({ sql: 'DELETE FROM customer_otps WHERE id=?', args: [id] });
    return { success: false, error: 'unavailable' as const };
  }

  cookies.set(COOKIE, secret, {
    path: COOKIE_PATH,
    httpOnly: true,
    sameSite: 'lax',
    secure: import.meta.env.PROD,
    maxAge: TTL / 1000,
  });

  return {
    success: true,
    mode: 'otp' as const,
    ttlSeconds: 300,
    ...(preview ? { devCode: code } : {}),
  };
}

export async function verifyCheckoutPhoneOtp(
  cookies: AstroCookies,
  normalizedPhone: string,
  ip: string,
  code: string,
): Promise<'success' | 'invalid' | 'limit'> {
  await ensureReady();
  const key = `co_phone:${normalizedPhone}`;
  if (
    !(await allowCustomerAttempts('co-otp-check', [
      [key, 20],
      [ip, 60],
    ]))
  ) {
    return 'limit';
  }
  const secret = cookies.get(COOKIE)?.value;
  if (!secret) return 'invalid';
  const id = idFor(secret);
  const [row] = (
    await client.execute({
      sql: `UPDATE customer_otps SET attempts=attempts+1
          WHERE id=? AND email=? AND expires_at>? AND attempts<5 RETURNING code_hash`,
      args: [id, key, Date.now()],
    })
  ).rows;
  const expected = row ? Buffer.from(String(row.code_hash), 'hex') : Buffer.alloc(32);
  if (
    expected.length !== 32 ||
    !/^\d{6}$/.test(code) ||
    !timingSafeEqual(hashCode(secret, key, code), expected) ||
    !row
  ) {
    return 'invalid';
  }
  const result = await client.execute({
    sql: 'DELETE FROM customer_otps WHERE id=? AND email=? AND expires_at>?',
    args: [id, key, Date.now()],
  });
  if (!result.rowsAffected) return 'invalid';
  cookies.delete(COOKIE, { path: COOKIE_PATH });
  return 'success';
}
