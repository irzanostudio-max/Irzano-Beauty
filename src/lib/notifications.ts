import { randomBytes } from 'node:crypto';
import { db, ensureReady } from '../db';
import { orderNotifications } from '../db/schema';
import type { Lang } from './types';

export interface NotificationPayload {
  readonly orderId: string;
  readonly orderCode: string;
  readonly eventType: string;
  readonly trackingId?: string | null;
  readonly cargoCompany?: string | null;
  readonly lang?: Lang;
  readonly customsGuideUrl?: string;
}

export interface NotificationResult {
  readonly channel: string;
  readonly status: 'queued' | 'sent' | 'failed';
  readonly errorCode?: string;
}

export interface NotificationProvider {
  readonly channel: string;
  dispatch(payload: NotificationPayload): Promise<NotificationResult>;
}

/** Default safe provider: queues non-PII notification records in DB without external network calls. */
export class DbQueueNotificationProvider implements NotificationProvider {
  readonly channel = 'queue';

  async dispatch(_payload: NotificationPayload): Promise<NotificationResult> {
    return { channel: this.channel, status: 'queued' };
  }
}

/** Optional external webhook adapter activated ONLY when NOTIFICATION_WEBHOOK_URL is explicitly configured. */
export class WebhookNotificationProvider implements NotificationProvider {
  readonly channel = 'webhook';

  constructor(
    private readonly webhookUrl: string,
    private readonly token = '',
  ) {}

  async dispatch(payload: NotificationPayload): Promise<NotificationResult> {
    try {
      const res = await fetch(this.webhookUrl, {
        method: 'POST',
        redirect: 'error',
        headers: {
          'content-type': 'application/json',
          ...(this.token ? { authorization: `Bearer ${this.token}` } : {}),
        },
        body: JSON.stringify({
          orderId: payload.orderId,
          orderCode: payload.orderCode,
          eventType: payload.eventType,
          trackingId: payload.trackingId ?? null,
          cargoCompany: payload.cargoCompany ?? null,
          customsGuideUrl: payload.customsGuideUrl ?? null,
          lang: payload.lang ?? 'az',
        }),
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) return { channel: this.channel, status: 'failed', errorCode: `http_${res.status}` };
      return { channel: this.channel, status: 'sent' };
    } catch {
      return { channel: this.channel, status: 'failed', errorCode: 'network_error' };
    }
  }
}

export function getNotificationProvider(): NotificationProvider {
  const url = (typeof process !== 'undefined' ? process.env.NOTIFICATION_WEBHOOK_URL : '')?.trim() ?? '';
  const token = (typeof process !== 'undefined' ? process.env.NOTIFICATION_WEBHOOK_TOKEN : '')?.trim() ?? '';
  if (url && /^https:\/\//i.test(url)) {
    return new WebhookNotificationProvider(url, token);
  }
  return new DbQueueNotificationProvider();
}

function uid(): string {
  return `ntf_${Date.now().toString(36)}${randomBytes(4).toString('hex')}`;
}

/**
 * Emits an order status notification and logs a non-PII record in `order_notifications`.
 * Never throws so order/shipment state transitions remain reliable even if external delivery fails.
 */
export async function emitOrderNotification(
  input: Omit<NotificationPayload, 'customsGuideUrl'>,
  provider: NotificationProvider = getNotificationProvider(),
): Promise<NotificationResult> {
  const customsGuideUrl =
    input.eventType === 'at_warehouse' || input.eventType === 'customs_ready'
      ? '/policies#smart-customs'
      : undefined;

  const result = await provider.dispatch({ ...input, customsGuideUrl });
  try {
    await ensureReady();
    await db.insert(orderNotifications).values({
      id: uid(),
      orderId: input.orderId,
      eventType: input.eventType,
      channel: result.channel,
      status: result.status,
      createdAt: Date.now(),
      errorCode: result.errorCode ?? '',
    });
  } catch {
    // Non-fatal logging fallback.
  }
  return result;
}
