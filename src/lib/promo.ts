import type { Lang } from './types';

export interface PromoRule {
  readonly code: string;
  readonly discountPct: number;
  readonly minOrderAzn: number;
  readonly active: boolean;
  readonly label?: string;
}

export interface AppliedPromoResult {
  readonly valid: boolean;
  readonly code: string;
  readonly discountPct: number;
  readonly discountAzn: number;
  readonly reason: 'empty' | 'not_found' | 'inactive' | 'min_order' | 'applied';
  readonly minOrderAzn?: number;
}

export function normalizePromoCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 32);
}

export function parsePromoRulesJson(raw: string | undefined): PromoRule[] {
  if (!raw?.trim()) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const rules: PromoRule[] = [];
    for (const row of parsed) {
      if (!row || typeof row !== 'object') continue;
      const r = row as Record<string, unknown>;
      const code = typeof r.code === 'string' ? normalizePromoCode(r.code) : '';
      const pct = Number(r.discountPct);
      const min = Number(r.minOrderAzn ?? 0);
      if (!code || !Number.isFinite(pct) || pct <= 0 || pct > 80) continue;
      rules.push({
        code,
        discountPct: Math.round(pct * 100) / 100,
        minOrderAzn: Number.isFinite(min) && min >= 0 ? Math.round(min * 100) / 100 : 0,
        active: r.active !== false,
        ...(typeof r.label === 'string' && r.label.trim() ? { label: r.label.trim().slice(0, 80) } : {}),
      });
    }
    return rules;
  } catch {
    return [];
  }
}

export function evaluatePromoDiscount(
  rawCode: string,
  subtotalAzn: number,
  rules: readonly PromoRule[],
): AppliedPromoResult {
  const code = normalizePromoCode(rawCode);
  if (!code) {
    return { valid: false, code: '', discountPct: 0, discountAzn: 0, reason: 'empty' };
  }
  const match = rules.find((r) => r.code === code);
  if (!match) {
    return { valid: false, code, discountPct: 0, discountAzn: 0, reason: 'not_found' };
  }
  if (!match.active) {
    return { valid: false, code, discountPct: 0, discountAzn: 0, reason: 'inactive' };
  }
  if (subtotalAzn < match.minOrderAzn) {
    return {
      valid: false,
      code,
      discountPct: match.discountPct,
      discountAzn: 0,
      reason: 'min_order',
      minOrderAzn: match.minOrderAzn,
    };
  }
  const discountAzn = Math.round(subtotalAzn * (match.discountPct / 100) * 100) / 100;
  return {
    valid: true,
    code,
    discountPct: match.discountPct,
    discountAzn,
    reason: 'applied',
  };
}

export interface DeliveryFeeSummary {
  readonly baseCourierFeeAzn: number;
  readonly chargedFeeAzn: number;
  readonly deliverySavingsAzn: number;
  readonly isFree: boolean;
  readonly reason: 'pickup' | 'threshold' | 'standard';
}

export function computeLocalDeliveryFee(input: {
  deliveryMethod: 'pickup' | 'courier';
  subtotalAzn: number;
  courierBaseFeeAzn: number;
  freeCourierThresholdAzn: number;
}): DeliveryFeeSummary {
  const base = Math.max(0, input.courierBaseFeeAzn);
  if (input.deliveryMethod === 'pickup') {
    return {
      baseCourierFeeAzn: base,
      chargedFeeAzn: 0,
      deliverySavingsAzn: base,
      isFree: true,
      reason: 'pickup',
    };
  }
  if (input.freeCourierThresholdAzn > 0 && input.subtotalAzn >= input.freeCourierThresholdAzn) {
    return {
      baseCourierFeeAzn: base,
      chargedFeeAzn: 0,
      deliverySavingsAzn: base,
      isFree: true,
      reason: 'threshold',
    };
  }
  return {
    baseCourierFeeAzn: base,
    chargedFeeAzn: base,
    deliverySavingsAzn: 0,
    isFree: base === 0,
    reason: 'standard',
  };
}

export function promoErrorMessage(res: AppliedPromoResult, lang: Lang): string {
  const tr = (az: string, ru: string, en: string) => ({ az, ru, en })[lang];
  if (res.reason === 'empty') return tr('Endirim kodunu daxil edin.', 'Введите промокод.', 'Enter a promo code.');
  if (res.reason === 'inactive') return tr('Bu endirim kodunun müddəti bitib.', 'Срок действия промокода истёк.', 'This promo code is no longer active.');
  if (res.reason === 'min_order') {
    return tr(
      `Bu kod minimum ${res.minOrderAzn ?? 0} ₼ sifarişlər üçün keçərlidir.`,
      `Промокод действует от ${res.minOrderAzn ?? 0} ₼.`,
      `Minimum order of ${res.minOrderAzn ?? 0} ₼ required for this code.`,
    );
  }
  return tr('Endirim kodu tapılmadı.', 'Промокод не найден.', 'Promo code not found.');
}
