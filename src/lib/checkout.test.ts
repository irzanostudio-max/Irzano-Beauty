import { describe, expect, it } from 'vitest';
import {
  assertValidWarehouseRouting,
  buildOrderPlan,
  checkoutInputSchema,
  classifyParcel,
  estimateCargoFeeAzn,
  estimateDeliveryWindow,
  isValidFinCode,
  normalizeAzPhone,
  normalizeFinCode,
  type OrderableProduct,
} from './checkout';
import { parseProductVariants } from './product-variants';

const bakuItem: OrderableProduct = {
  id: 'baku-1',
  brand: 'Kiko Milano',
  name: 'Lip Gloss',
  priceMin: 35,
  priceMax: 35,
  fulfillmentMode: 'baku_stock',
  sourceCountry: 'DE',
  cargoClass: 'standard_cosmetics_bags',
  weightGrams: 120,
};

const euDryItem: OrderableProduct = {
  id: 'eu-dry-1',
  brand: 'Medik8',
  name: 'C-Tetra',
  priceMin: 120,
  priceMax: 130,
  fulfillmentMode: 'eu_cargo',
  sourceCountry: 'DE',
  cargoClass: 'standard_cosmetics_bags',
  weightGrams: 250,
};

const euLiquidItem: OrderableProduct = {
  id: 'eu-liq-1',
  brand: 'Dior',
  name: 'Sauvage EDP',
  priceMin: 260,
  priceMax: 260,
  fulfillmentMode: 'eu_cargo',
  sourceCountry: 'DE',
  cargoClass: 'perfume_aerosol_liquid',
  weightGrams: 400,
};

const ukDryItem: OrderableProduct = {
  id: 'uk-dry-1',
  brand: 'The Ordinary',
  name: 'Niacinamide Serum',
  priceMin: 30,
  priceMax: 30,
  fulfillmentMode: 'uk_cargo',
  sourceCountry: 'GB',
  cargoClass: 'standard_cosmetics_bags',
  weightGrams: 150,
};

describe('normalizeAzPhone', () => {
  it('accepts local 0XX and +994 formats', () => {
    expect(normalizeAzPhone('050 123 45 67')).toBe('+994501234567');
    expect(normalizeAzPhone('+994 55 987-65-43')).toBe('+994559876543');
    expect(normalizeAzPhone('701112233')).toBe('+994701112233');
    expect(normalizeAzPhone('123')).toBeNull();
  });
});

describe('normalizeFinCode', () => {
  it('uppercases and strips non-alphanumerics', () => {
    expect(normalizeFinCode(' 5a9b-c1d ')).toBe('5A9BC1D');
  });
});

describe('classifyParcel', () => {
  it('routes UK items to UK warehouse and separates EU liquids', () => {
    expect(classifyParcel(bakuItem)).toMatchObject({ parcelType: 'baku_stock', warehouse: 'BAKU' });
    expect(classifyParcel(euDryItem)).toMatchObject({ parcelType: 'eu_dry', warehouse: 'DE' });
    expect(classifyParcel(euLiquidItem)).toMatchObject({ parcelType: 'eu_liquid', warehouse: 'DE' });
    expect(classifyParcel(ukDryItem)).toMatchObject({ parcelType: 'uk_dry', warehouse: 'UK' });
  });

  it('hard-blocks GB and NO items from routing to DE warehouse (Zoll guard)', () => {
    expect(() => assertValidWarehouseRouting('GB', 'DE')).toThrow('zoll_routing_forbidden');
    expect(() => assertValidWarehouseRouting('NO', 'DE')).toThrow('zoll_routing_forbidden');
    expect(() => assertValidWarehouseRouting('GB', 'UK')).not.toThrow();
    expect(() => assertValidWarehouseRouting('NO', 'BAKU')).not.toThrow();
    expect(() => classifyParcel({ ...euDryItem, sourceCountry: 'NO' })).toThrow('zoll_routing_forbidden');
  });
});

describe('buildOrderPlan', () => {
  it('splits mixed basket into separate parcels and excludes Baku stock from $300 customs limit', () => {
    const plan = buildOrderPlan(
      [
        { product: bakuItem, qty: 2 },
        { product: euDryItem, qty: 1 },
        { product: euLiquidItem, qty: 2 },
        { product: ukDryItem, qty: 1 },
      ],
      1.7,
      300,
    );

    expect(plan.shipments.map((s) => s.parcelType).sort()).toEqual([
      'baku_stock',
      'eu_dry',
      'eu_liquid',
      'uk_dry',
    ]);
    expect(plan.requiresFin).toBe(true);
    // Cross-border max AZN = 130 + 2*260 + 30 = 680 AZN -> 400 USD > 300 USD
    expect(plan.crossBorderMaxAzn).toBe(680);
    expect(plan.crossBorderUsd).toBe(400);
    expect(plan.exceedsCustomsLimit).toBe(true);
  });

  it('does not require FIN when basket only contains Baku stock', () => {
    const plan = buildOrderPlan([{ product: bakuItem, qty: 1 }], 1.7, 300);
    expect(plan.requiresFin).toBe(false);
    expect(plan.crossBorderUsd).toBe(0);
    expect(plan.exceedsCustomsLimit).toBe(false);
  });

  it('flags qty >= 3 in highQtyItems for customs rule notice', () => {
    const plan = buildOrderPlan([{ product: euDryItem, qty: 3 }], 1.7, 300);
    expect(plan.highQtyItems).toEqual(['Medik8 C-Tetra (3)']);
  });

  it('keeps two different variants of the same product as separate lines in shipment summary', () => {
    const plan = buildOrderPlan(
      [
        { product: euDryItem, qty: 1, note: '15 ml', unitPriceMin: 69, unitPriceMax: 69 },
        { product: euDryItem, qty: 2, note: '30 ml', unitPriceMin: 100, unitPriceMax: 100 },
      ],
      1.7,
      300,
    );
    expect(plan.shipments).toHaveLength(1);
    expect(plan.shipments[0].lines).toEqual([
      { id: 'eu-dry-1', qty: 1, note: '15 ml', unitPriceMin: 69, unitPriceMax: 69 },
      { id: 'eu-dry-1', qty: 2, note: '30 ml', unitPriceMin: 100, unitPriceMax: 100 },
    ]);
    expect(plan.totalMinAzn).toBe(269);
    expect(plan.totalMaxAzn).toBe(269);
  });
});

describe('parseProductVariants', () => {
  it('parses labelled colon or parenthetical options without fabricating items', () => {
    expect(parseProductVariants('Qab: 56 azn / Boya: 60–65 azn / Dəst: 105–110 azn')).toEqual([
      { label: 'Qab', priceLabel: '56 azn' },
      { label: 'Boya', priceLabel: '60–65 azn' },
      { label: 'Dəst', priceLabel: '105–110 azn' },
    ]);
    expect(parseProductVariants('60 azn (60 kapsul) / 100 azn (120 kapsul)')).toEqual([
      { label: '60 kapsul', priceLabel: '60 azn' },
      { label: '120 kapsul', priceLabel: '100 azn' },
    ]);
    expect(parseProductVariants('120 azn')).toEqual([]);
    expect(parseProductVariants('165 azn', 'Qısa xülasə\nLeave-In / Yağlar: 69–75 azn | 2-li/3-lü Dəstlər: 165–185 azn')).toEqual([
      { label: 'Leave-In / Yağlar', priceLabel: '69–75 azn' },
      { label: '2-li/3-lü Dəstlər', priceLabel: '165–185 azn' },
    ]);
  });
});

describe('estimateCargoFeeAzn & finDeferred schema', () => {
  it('returns zero for Baku hub and weight ranges for EU/UK', () => {
    expect(estimateCargoFeeAzn(300, 'BAKU')).toEqual({ minAzn: 0, maxAzn: 0 });
    expect(estimateCargoFeeAzn(200, 'DE')).toEqual({ minAzn: 5, maxAzn: 8 });
    expect(estimateCargoFeeAzn(450, 'UK')).toEqual({ minAzn: 8, maxAzn: 13 });
  });

  it('accepts finDeferred in checkoutInputSchema', () => {
    const parsed = checkoutInputSchema.safeParse({
      customerName: 'Aysel Aliyeva',
      phone: '0501234567',
      finDeferred: true,
      items: [{ id: 'p1', qty: 1 }],
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.finDeferred).toBe(true);
  });
});

describe('estimateDeliveryWindow', () => {
  // Monday, 14 December 2026 — a deterministic anchor for every case below.
  const monday = new Date(2026, 11, 14);

  it('skips weekends for baku_stock business days and formats a same-month range', () => {
    const win = estimateDeliveryWindow('baku_stock', monday, 'az');
    // +1 business day → Tue 15 Dec, +2 → Wed 16 Dec.
    expect(win.start).toEqual(new Date(2026, 11, 15));
    expect(win.end).toEqual(new Date(2026, 11, 16));
    expect(win.label).toBe('15–16 dekabr');
  });

  it('counts eu_dry business days across a weekend', () => {
    const win = estimateDeliveryWindow('eu_dry', monday, 'az');
    // +5 business days → Mon 21 Dec, +10 → Mon 28 Dec (two weekends skipped).
    expect(win.start).toEqual(new Date(2026, 11, 21));
    expect(win.end).toEqual(new Date(2026, 11, 28));
    expect(win.label).toBe('21–28 dekabr');
  });

  it('uses calendar days for liquid parcels and formats a cross-month range', () => {
    const win = estimateDeliveryWindow('eu_liquid', monday, 'az');
    // +15 calendar days → 29 Dec, +30 → 13 Jan.
    expect(win.start).toEqual(new Date(2026, 11, 29));
    expect(win.end).toEqual(new Date(2027, 0, 13));
    expect(win.label).toBe('29 dekabr – 13 yanvar');
  });

  it('localizes month names for ru and en', () => {
    expect(estimateDeliveryWindow('baku_stock', monday, 'ru').label).toBe('15–16 декабря');
    expect(estimateDeliveryWindow('baku_stock', monday, 'en').label).toBe('Dec 15–16');
  });

  it('formats cross-month ranges for en with both month names', () => {
    expect(estimateDeliveryWindow('eu_liquid', monday, 'en').label).toBe('Dec 29 – Jan 13');
  });
});

describe('isValidFinCode & extended checkout schema fields', () => {
  it('enforces 7-char FİN for citizens and permits 6-char ONLY when foreign resident toggle is active', () => {
    expect(isValidFinCode('7BGCWF0', false)).toBe(true);
    expect(isValidFinCode('3C15N76')).toBe(true);
    expect(isValidFinCode('A1B2C3', false)).toBe(false);
    expect(isValidFinCode('A1B2C3', true)).toBe(true);
    expect(isValidFinCode('AB12', true)).toBe(false);
  });

  it('defaults optional city, rayon, pickupPointId, promoCode and phoneVerified safely', () => {
    const parsed = checkoutInputSchema.parse({
      customerName: 'Javid Huseyn',
      phone: '993442414',
      city: 'ganja',
      rayon: 'kepez',
      pickupPointId: 'ganja_center_branch',
      pickupCity: 'ganja',
      promoCode: 'IRZANO10',
      phoneVerified: true,
      finForeignResident: true,
      items: [{ id: 'p1', qty: 1 }],
    });
    expect(parsed.city).toBe('ganja');
    expect(parsed.pickupPointId).toBe('ganja_center_branch');
    expect(parsed.promoCode).toBe('IRZANO10');
    expect(parsed.phoneVerified).toBe(true);
    expect(parsed.finForeignResident).toBe(true);
  });
});
