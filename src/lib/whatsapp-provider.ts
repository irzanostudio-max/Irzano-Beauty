import type { Lang } from './types';

function readEnv(key: string): string {
  return String(process.env[key] ?? (import.meta.env.DEV ? import.meta.env[key] : undefined) ?? '').trim();
}

export interface WhatsappOtpMessage {
  to: string;
  code: string;
  text: string;
  lang: Lang;
}

export type WhatsappMode = 'webhook' | 'meta_cloud' | 'unconfigured';

export interface WhatsappSender {
  mode: Exclude<WhatsappMode, 'unconfigured'>;
  send(message: WhatsappOtpMessage): Promise<void>;
}

export function getWhatsappMode(): WhatsappMode {
  const webhook = readEnv('WHATSAPP_OTP_WEBHOOK_URL');
  if (webhook && webhook.startsWith('https://')) return 'webhook';
  if (readEnv('WHATSAPP_CLOUD_TOKEN') && readEnv('WHATSAPP_PHONE_NUMBER_ID')) return 'meta_cloud';
  return 'unconfigured';
}

export function getWhatsappLanguageCode(lang: Lang): string {
  const override = readEnv('WHATSAPP_OTP_TEMPLATE_LANG');
  if (override) return override;
  return lang === 'ru' ? 'ru' : lang === 'en' ? 'en_US' : 'az';
}

export function buildWhatsappCloudPayload(to: string, code: string, text: string, lang: Lang) {
  const digits = to.replace(/^\+/, '');
  const template = readEnv('WHATSAPP_OTP_TEMPLATE');
  if (!template) {
    return {
      messaging_product: 'whatsapp',
      to: digits,
      type: 'text',
      text: { body: text },
    };
  }
  const components: Array<{
    type: 'body' | 'button';
    sub_type?: 'url';
    index?: string;
    parameters: Array<{ type: 'text'; text: string }>;
  }> = [{ type: 'body', parameters: [{ type: 'text', text: code }] }];
  // Official Meta Authentication templates with a COPY_CODE / OTP button require the button component.
  if (readEnv('WHATSAPP_OTP_TEMPLATE_BUTTON') === '1') {
    components.push({
      type: 'button',
      sub_type: 'url',
      index: '0',
      parameters: [{ type: 'text', text: code }],
    });
  }
  return {
    messaging_product: 'whatsapp',
    to: digits,
    type: 'template',
    template: {
      name: template,
      language: { code: getWhatsappLanguageCode(lang) },
      components,
    },
  };
}

/**
 * Logs only non-PII diagnostic codes when WhatsApp delivery fails (never phone numbers, OTP codes, or tokens).
 */
async function logSafeMetaFailure(res: Response): Promise<void> {
  try {
    const body = (await res.json()) as { error?: { code?: unknown; error_subcode?: unknown; type?: unknown } };
    const code = body?.error?.code;
    const subcode = body?.error?.error_subcode;
    const type = typeof body?.error?.type === 'string' ? body.error.type.slice(0, 40) : 'unknown';
    console.warn(`[whatsapp-otp] delivery failed status=${res.status} type=${type} code=${String(code ?? '')} subcode=${String(subcode ?? '')}`);
  } catch {
    console.warn(`[whatsapp-otp] delivery failed status=${res.status}`);
  }
}

export function getWhatsappSender(): WhatsappSender | null {
  const webhook = readEnv('WHATSAPP_OTP_WEBHOOK_URL');
  if (webhook && webhook.startsWith('https://')) {
    const token = readEnv('WHATSAPP_OTP_WEBHOOK_TOKEN');
    return {
      mode: 'webhook',
      async send(message) {
        const result = await fetch(webhook, {
          method: 'POST',
          redirect: 'error',
          signal: AbortSignal.timeout(8000),
          headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
          body: JSON.stringify(message),
        });
        if (!result.ok) {
          console.warn(`[whatsapp-otp] webhook delivery failed status=${result.status}`);
          throw new Error('delivery_failed');
        }
      },
    };
  }
  const cloudToken = readEnv('WHATSAPP_CLOUD_TOKEN');
  const phoneId = readEnv('WHATSAPP_PHONE_NUMBER_ID');
  if (!cloudToken || !phoneId) return null;
  return {
    mode: 'meta_cloud',
    async send({ to, code, text, lang }) {
      const payload = buildWhatsappCloudPayload(to, code, text, lang);
      const result = await fetch(`https://graph.facebook.com/v24.0/${encodeURIComponent(phoneId)}/messages`, {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(8000),
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + cloudToken },
        body: JSON.stringify(payload),
      });
      if (!result.ok) {
        await logSafeMetaFailure(result);
        throw new Error('delivery_failed');
      }
    },
  };
}

export interface AuthReadiness {
  google: {
    configured: boolean;
    callbackUrl: string;
    originMatches: boolean;
    missingEnv: string[];
  };
  whatsapp: {
    configured: boolean;
    mode: WhatsappMode;
    hasTemplate: boolean;
    missingEnv: string[];
  };
  email: {
    configured: boolean;
    mode: 'resend' | 'webhook' | 'unconfigured';
    missingEnv: string[];
  };
  siteUrl: string;
}

/**
 * Returns safe boolean readiness & missing variable names (NEVER secret values) for Auth UI & /admin/settings.
 */
export function getAuthReadiness(origin: string): AuthReadiness {
  const siteUrl = readEnv('SITE_URL').replace(/\/$/, '');
  const local = import.meta.env.DEV && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
  const originMatches = local || (origin.startsWith('https://') && origin === siteUrl);

  const googleMissing: string[] = [];
  if (!readEnv('GOOGLE_CLIENT_ID')) googleMissing.push('GOOGLE_CLIENT_ID');
  if (!readEnv('GOOGLE_CLIENT_SECRET')) googleMissing.push('GOOGLE_CLIENT_SECRET');
  if (!local && !siteUrl.startsWith('https://')) googleMissing.push('SITE_URL');

  const waMode = getWhatsappMode();
  const waMissing: string[] = [];
  if (waMode === 'unconfigured') {
    if (!readEnv('WHATSAPP_CLOUD_TOKEN')) waMissing.push('WHATSAPP_CLOUD_TOKEN');
    if (!readEnv('WHATSAPP_PHONE_NUMBER_ID')) waMissing.push('WHATSAPP_PHONE_NUMBER_ID');
  }

  const emailWebhook = readEnv('AUTH_EMAIL_WEBHOOK_URL');
  const emailFrom = readEnv('AUTH_EMAIL_FROM');
  const resendKey = readEnv('RESEND_API_KEY');
  const emailMode: 'resend' | 'webhook' | 'unconfigured' =
    emailFrom && emailWebhook.startsWith('https://')
      ? 'webhook'
      : emailFrom && resendKey
        ? 'resend'
        : 'unconfigured';
  const emailMissing: string[] = [];
  if (!emailFrom) emailMissing.push('AUTH_EMAIL_FROM');
  if (emailMode === 'unconfigured' && !resendKey && !emailWebhook.startsWith('https://')) {
    emailMissing.push('RESEND_API_KEY');
  }

  return {
    google: {
      configured: googleMissing.length === 0 && originMatches,
      callbackUrl: (siteUrl || origin) + '/api/social/google',
      originMatches,
      missingEnv: googleMissing,
    },
    whatsapp: {
      configured: waMode !== 'unconfigured',
      mode: waMode,
      hasTemplate: Boolean(readEnv('WHATSAPP_OTP_TEMPLATE')),
      missingEnv: waMissing,
    },
    email: {
      configured: emailMode !== 'unconfigured',
      mode: emailMode,
      missingEnv: emailMissing,
    },
    siteUrl,
  };
}

/**
 * Returns whether WhatsApp OTP login can currently send a code on this origin (live provider or local dev preview).
 */
export function isWhatsappLoginReady(origin: string): boolean {
  const db = readEnv('TURSO_DATABASE_URL') || 'file:local.db';
  const devPreview =
    import.meta.env.DEV &&
    !import.meta.env.PROD &&
    process.env.NODE_ENV !== 'production' &&
    /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin) &&
    (db.startsWith('file:') || db === ':memory:') &&
    readEnv('AUTH_DEV_OTP_PREVIEW') === '1';
  return devPreview || getWhatsappMode() !== 'unconfigured';
}
