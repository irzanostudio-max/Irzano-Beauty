export type PaymentMode = 'manual' | 'gateway';

export interface PaymentIntentInput {
  readonly orderId: string;
  readonly orderCode: string;
  readonly amountAzn: number;
  readonly lang: 'az' | 'ru' | 'en';
}

export interface PaymentInitResult {
  readonly mode: PaymentMode;
  readonly status: 'pending' | 'redirect_required';
  readonly redirectUrl: string | null;
  readonly instructionsKey: 'manual_confirm' | 'gateway_pending';
}

export interface PaymentProvider {
  readonly mode: PaymentMode;
  initiate(input: PaymentIntentInput): Promise<PaymentInitResult>;
}

/**
 * Manual / WhatsApp & Card-to-Card confirmation provider (Phase 1 launch).
 * Cargo fees are paid by the customer at pickup in Baku.
 */
export class ManualPaymentProvider implements PaymentProvider {
  readonly mode = 'manual' as const;

  async initiate(_input: PaymentIntentInput): Promise<PaymentInitResult> {
    return {
      mode: 'manual',
      status: 'pending',
      redirectUrl: null,
      instructionsKey: 'manual_confirm',
    };
  }
}

/**
 * Future online bank gateway provider (Epoint / Payriff / Kapital Bank).
 * Selected automatically when `settings.payment_mode === 'gateway'` and gateway env keys exist.
 */
export class GatewayPaymentProvider implements PaymentProvider {
  readonly mode = 'gateway' as const;

  constructor(private readonly gatewayUrl: string) {}

  async initiate(input: PaymentIntentInput): Promise<PaymentInitResult> {
    if (!this.gatewayUrl) {
      return {
        mode: 'manual',
        status: 'pending',
        redirectUrl: null,
        instructionsKey: 'manual_confirm',
      };
    }
    const url = new URL(this.gatewayUrl);
    url.searchParams.set('order', input.orderCode);
    url.searchParams.set('amount', input.amountAzn.toFixed(2));
    return {
      mode: 'gateway',
      status: 'redirect_required',
      redirectUrl: url.toString(),
      instructionsKey: 'gateway_pending',
    };
  }
}

export function getPaymentProvider(mode: PaymentMode): PaymentProvider {
  const gatewayUrl = process.env.PAYMENT_GATEWAY_CHECKOUT_URL?.trim() || '';
  if (mode === 'gateway' && gatewayUrl) {
    return new GatewayPaymentProvider(gatewayUrl);
  }
  return new ManualPaymentProvider();
}
