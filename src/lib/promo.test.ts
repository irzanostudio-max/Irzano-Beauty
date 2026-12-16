import { describe, expect, it } from 'vitest';
import {
  computeLocalDeliveryFee,
  evaluatePromoDiscount,
  normalizePromoCode,
  parsePromoRulesJson,
  promoErrorMessage,
  type PromoRule,
} from './promo';

describe('promo rules & local delivery computation', () => {
  const rules: PromoRule[] = [
    { code: 'IRZANO10', discountPct: 10, minOrderAzn: 50, active: true },
    { code: 'VIP20', discountPct: 20, minOrderAzn: 200, active: true },
    { code: 'EXPIRED', discountPct: 30, minOrderAzn: 0, active: false },
  ];

  it('normalizes promo codes cleanly and parses valid JSON rules safely', () => {
    expect(normalizePromoCode('  irz@no-10! ')).toBe('IRZNO-10');
    const parsed = parsePromoRulesJson(
      JSON.stringify([
        { code: ' hello15 ', discountPct: 15, minOrderAzn: 40 },
        { code: 'BAD', discountPct: 95 },
        { code: 'ZERO', discountPct: 0 },
      ]),
    );
    expect(parsed).toEqual([{ code: 'HELLO15', discountPct: 15, minOrderAzn: 40, active: true }]);
    expect(parsePromoRulesJson('not-json')).toEqual([]);
  });

  it('evaluates percentage discounts and enforces min order & active state', () => {
    expect(evaluatePromoDiscount('irzano10', 120, rules)).toMatchObject({
      valid: true,
      code: 'IRZANO10',
      discountPct: 10,
      discountAzn: 12,
      reason: 'applied',
    });
    const belowMin = evaluatePromoDiscount('VIP20', 100, rules);
    expect(belowMin).toMatchObject({ valid: false, reason: 'min_order', minOrderAzn: 200 });
    expect(promoErrorMessage(belowMin, 'az')).toContain('200');
    expect(evaluatePromoDiscount('EXPIRED', 300, rules).reason).toBe('inactive');
    expect(evaluatePromoDiscount('NOPE', 300, rules).reason).toBe('not_found');
  });

  it('computes pickup free and courier free-shipping threshold vs base fee', () => {
    expect(
      computeLocalDeliveryFee({
        deliveryMethod: 'pickup',
        subtotalAzn: 40,
        courierBaseFeeAzn: 5,
        freeCourierThresholdAzn: 150,
      }),
    ).toMatchObject({ chargedFeeAzn: 0, deliverySavingsAzn: 5, isFree: true, reason: 'pickup' });

    expect(
      computeLocalDeliveryFee({
        deliveryMethod: 'courier',
        subtotalAzn: 80,
        courierBaseFeeAzn: 5,
        freeCourierThresholdAzn: 150,
      }),
    ).toMatchObject({ chargedFeeAzn: 5, deliverySavingsAzn: 0, isFree: false, reason: 'standard' });

    expect(
      computeLocalDeliveryFee({
        deliveryMethod: 'courier',
        subtotalAzn: 160,
        courierBaseFeeAzn: 5,
        freeCourierThresholdAzn: 150,
      }),
    ).toMatchObject({ chargedFeeAzn: 0, deliverySavingsAzn: 5, isFree: true, reason: 'threshold' });
  });
});
