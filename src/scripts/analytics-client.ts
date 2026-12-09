export type FunnelEventType =
  | 'product_view'
  | 'add_to_basket'
  | 'checkout_start'
  | 'routine_build'
  | 'search_query';

export interface TrackEventOptions {
  readonly productId?: string;
  readonly path?: string;
  readonly meta?: Readonly<Record<string, string | number | boolean>>;
  readonly fbqEvent?: 'ViewContent' | 'AddToCart' | 'InitiateCheckout' | 'Search';
  readonly fbqPayload?: Readonly<Record<string, unknown>>;
}

declare global {
  interface Window {
    fbq?: (...args: unknown[]) => void;
  }
}

export function trackEvent(type: FunnelEventType, opts: TrackEventOptions = {}): void {
  if (typeof window === 'undefined') return;

  try {
    if (opts.fbqEvent && typeof window.fbq === 'function') {
      window.fbq('track', opts.fbqEvent, opts.fbqPayload ?? {});
    }
  } catch {
    // Ignore pixel errors if blocked by browser extensions.
  }

  const body = JSON.stringify({
    type,
    productId: opts.productId ?? null,
    path: opts.path ?? window.location.pathname,
    meta: opts.meta ?? {},
  });

  try {
    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      const blob = new Blob([body], { type: 'application/json' });
      if (navigator.sendBeacon('/api/events', blob)) return;
    }
  } catch {
    // Fall back to fetch below.
  }

  fetch('/api/events', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body,
    keepalive: true,
  }).catch(() => {});
}
