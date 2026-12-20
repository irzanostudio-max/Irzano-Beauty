import type { AstroCookies } from 'astro';
import { createHash, createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import { client } from '../db';
import { generateToken } from './auth';
import { allowCustomerAttempts } from './customer';
import type { Lang } from './types';

const COOKIE = 'irzano_email_challenge';
const TTL = 600_000;
type Purpose = 'login' | 'reset' | 'chg';
function challenge(purpose: Purpose) {
  return {
    cookie: purpose === 'login' ? COOKIE : 'irzano_' + purpose + '_challenge',
    path: purpose === 'chg' ? '/api/account' : '/api/customer',
  };
}
export function clearChallenge(cookies: AstroCookies, purpose: Purpose) {
  const { cookie, path } = challenge(purpose);
  cookies.delete(cookie, { path });
}
const idFor = (secret: string) => createHash('sha256').update(secret).digest('hex');
// A DB snapshot alone cannot check a six-digit guess. The key never enters the DB.
const hash = (secret: string, email: string, code: string) =>
  createHmac('sha256', secret)
    .update(email + '\0' + code)
    .digest();

interface Message {
  to: string;
  from: string;
  subject: string;
  text: string;
  lang: Lang;
}
export interface AuthEmailProvider {
  send(message: Message): Promise<void>;
}

function env(key: string) {
  return String(process.env[key] ?? (import.meta.env.DEV ? import.meta.env[key] : undefined) ?? '').trim();
}

function delivery(): AuthEmailProvider | null {
  const key = env('RESEND_API_KEY');
  const webhook = env('AUTH_EMAIL_WEBHOOK_URL');
  const bearer = webhook ? env('AUTH_EMAIL_WEBHOOK_TOKEN') : key;
  if (!env('AUTH_EMAIL_FROM') || (webhook ? !webhook.startsWith('https://') : !key)) return null;
  return {
    async send(message) {
      const { to, from, subject, text } = message;
      const result = await fetch(webhook || 'https://api.resend.com/emails', {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(8000),
        headers: { 'Content-Type': 'application/json', ...(bearer ? { Authorization: 'Bearer ' + bearer } : {}) },
        body: JSON.stringify(webhook ? message : { to, from, subject, text }),
      });
      if (!result.ok) throw new Error('delivery_failed');
    },
  };
}

function development(origin: string) {
  const db = env('TURSO_DATABASE_URL') || 'file:local.db';
  return (
    import.meta.env.DEV &&
    !import.meta.env.PROD &&
    process.env.NODE_ENV !== 'production' &&
    /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin) &&
    (db.startsWith('file:') || db === ':memory:')
  );
}

export type OtpChannel = 'email' | 'whatsapp';

export function normalizeWhatsappPhone(raw: string): string | null {
  let clean = raw.trim().replace(/[\s\-()]/g, '');
  if (!clean) return null;
  if (clean.startsWith('00')) clean = '+' + clean.slice(2);
  else if (/^0\d{9}$/.test(clean)) clean = '+994' + clean.slice(1);
  else if (/^\d{9}$/.test(clean)) clean = '+994' + clean;
  else if (/^994\d{9}$/.test(clean)) clean = '+' + clean;
  return /^\+[1-9]\d{7,14}$/.test(clean) ? clean : null;
}

interface WhatsappMessage {
  to: string;
  code: string;
  text: string;
  lang: Lang;
}

function whatsappDelivery(): { send(message: WhatsappMessage): Promise<void> } | null {
  const webhook = env('WHATSAPP_OTP_WEBHOOK_URL');
  if (webhook && webhook.startsWith('https://')) {
    const token = env('WHATSAPP_OTP_WEBHOOK_TOKEN');
    return {
      async send(message) {
        const result = await fetch(webhook, {
          method: 'POST',
          redirect: 'error',
          signal: AbortSignal.timeout(8000),
          headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
          body: JSON.stringify(message),
        });
        if (!result.ok) throw new Error('delivery_failed');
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
      const result = await fetch(`https://graph.facebook.com/v24.0/${encodeURIComponent(phoneId)}/messages`, {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(8000),
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + cloudToken },
        body: JSON.stringify(payload),
      });
      if (!result.ok) throw new Error('delivery_failed');
    },
  };
}

export async function sendOtp(
  cookies: AstroCookies,
  target: string,
  ip: string,
  lang: Lang,
  origin: string,
  channel: OtpChannel = 'email',
  purpose: Purpose = 'login',
  owner = '',
) {
  const { cookie, path } = challenge(purpose);
  const address = channel === 'whatsapp' ? 'wa:' + target : target;
  const key = purpose === 'login' ? address : purpose + ':' + owner + ':' + address;
  const dev = development(origin);
  const preview = dev && env('AUTH_DEV_OTP_PREVIEW') === '1';
  const emailProvider = channel === 'email' && !preview ? delivery() : null;
  const waProvider = channel === 'whatsapp' && !preview ? whatsappDelivery() : null;
  const hasProvider = channel === 'whatsapp' ? Boolean(waProvider) : Boolean(emailProvider);
  if (!hasProvider && !preview) return { success: false, error: 'unavailable' } as const;
  if (
    !(await allowCustomerAttempts(purpose + ':otp-send', [
      [key, 5],
      [ip, 30],
    ])) ||
    !(await allowCustomerAttempts(
      purpose + ':otp-cooldown',
      [[purpose === 'chg' ? owner.split(':')[0] + ':' + address : key, 1]],
      60_000,
    ))
  ) {
    return { success: false, error: 'limit' } as const;
  }
  const secret = generateToken();
  const id = idFor(secret);
  const code = randomInt(1_000_000).toString().padStart(6, '0');
  const now = Date.now();
  await client.batch(
    [
      { sql: 'DELETE FROM customer_otps WHERE expires_at<=? OR email=?', args: [now, key] },
      {
        sql: 'INSERT INTO customer_otps(id,email,code_hash,attempts,expires_at,created_at) VALUES (?,?,?,0,?,?)',
        args: [id, key, hash(secret, key, code).toString('hex'), now + TTL, now],
      },
    ],
    'write',
  );
  const copy = {
    az: ['Giriş kodunuz', 'Kod 10 dəqiqə etibarlıdır. Heç kimlə paylaşmayın.'],
    en: ['Your sign-in code', 'This code expires in 10 minutes. Never share it with anyone.'],
    ru: ['Ваш код для входа', 'Код действует 10 минут. Никому его не сообщайте.'],
  }[lang];
  if (purpose !== 'login')
    copy[0] =
      purpose === 'reset'
        ? { az: 'Şifrəni yeniləmə kodu', ru: 'Код сброса пароля', en: 'Password reset code' }[lang]
        : { az: 'Yeni e-poçtun təsdiqi', ru: 'Подтверждение новой почты', en: 'Verify your new email' }[lang];
  try {
    if (waProvider) {
      await waProvider.send({
        to: target,
        code,
        lang,
        text: 'Irzano Beauty · ' + copy[0] + ': ' + code + '\n' + copy[1],
      });
    } else if (emailProvider) {
      await emailProvider.send({
        to: target,
        from: env('AUTH_EMAIL_FROM'),
        lang,
        subject: 'Irzano Beauty · ' + copy[0],
        text: copy[0] + ' · ' + code + '\n\n' + copy[1],
      });
    }
  } catch {
    await client.execute({ sql: 'DELETE FROM customer_otps WHERE id=?', args: [id] });
    return { success: false, error: 'unavailable' } as const;
  }
  cookies.set(cookie, secret, {
    path,
    httpOnly: true,
    sameSite: 'lax',
    secure: import.meta.env.PROD,
    maxAge: TTL / 1000,
  });
  return { success: true, ...(preview ? { devCode: code } : {}) } as const;
}

export async function verifyOtp(
  cookies: AstroCookies,
  email: string,
  ip: string,
  code: string,
  purpose: Purpose = 'login',
  owner = '',
) {
  const { cookie, path } = challenge(purpose);
  if (purpose !== 'login') email = purpose + ':' + owner + ':' + email;
  if (
    !(await allowCustomerAttempts(purpose + ':otp-check', [
      [email, 20],
      [ip, 60],
    ]))
  )
    return 'limit';
  const secret = cookies.get(cookie)?.value;
  if (!secret) return 'invalid';
  const id = idFor(secret);
  // Reserve an attempt before checking. Concurrent requests cannot exceed the bound.
  const [row] = (
    await client.execute({
      sql: `UPDATE customer_otps SET attempts=attempts+1
          WHERE id=? AND email=? AND expires_at>? AND attempts<5 RETURNING code_hash`,
      args: [id, email, Date.now()],
    })
  ).rows;
  const expected = row ? Buffer.from(String(row.code_hash), 'hex') : Buffer.alloc(32);
  if (expected.length !== 32 || !timingSafeEqual(hash(secret, email, code), expected) || !row || !/^\d{6}$/.test(code))
    return 'invalid';
  const result = await client.execute({
    sql: 'DELETE FROM customer_otps WHERE id=? AND email=? AND expires_at>?',
    args: [id, email, Date.now()],
  });
  if (!result.rowsAffected) return 'invalid';
  cookies.delete(cookie, { path });
  return 'success';
}

export async function notifyChange(to: string, lang: Lang, completed: boolean, origin: string) {
  if (development(origin) && env('AUTH_DEV_OTP_PREVIEW') === '1') return;
  const text = completed
    ? { az: 'E-poçt ünvanınız dəyişdirildi.', ru: 'Адрес вашей почты изменён.', en: 'Your email was changed.' }[lang]
    : {
        az: 'E-poçt ünvanınızın dəyişdirilməsi istənildi.',
        ru: 'Запрошена смена почты.',
        en: 'An email change was requested.',
      }[lang];
  const warning = {
    az: 'Bunu siz etməmisinizsə, dərhal dəstəklə əlaqə saxlayın.',
    ru: 'Если это были не вы, срочно свяжитесь с поддержкой.',
    en: 'Contact support immediately if this was not you.',
  }[lang];
  await delivery()
    ?.send({ to, lang, from: env('AUTH_EMAIL_FROM'), subject: 'Irzano Beauty · ' + text, text: text + ' ' + warning })
    .catch(() => console.warn('Email change notification delivery failed'));
}
