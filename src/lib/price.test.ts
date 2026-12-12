import { describe, expect, test } from 'vitest';
import { formatAzn, formatRange, priceRange, summarizePricing } from './price';

describe('priceRange', () => {
  test('returns null when the product has no verified price', () => {
    expect(priceRange({ priceMin: null, priceMax: null })).toBeNull();
  });

  test('returns a single price as a range of one value', () => {
    expect(priceRange({ priceMin: 165, priceMax: 165 })).toEqual({ min: 165, max: 165 });
  });

  test('uses the minimum when the maximum is missing', () => {
    expect(priceRange({ priceMin: 85, priceMax: null })).toEqual({ min: 85, max: 85 });
  });

  test('orders the bounds when the source lists them in reverse', () => {
    expect(priceRange({ priceMin: 110, max: 105 } as unknown as { priceMin: number; priceMax: number })).toEqual({ min: 110, max: 110 });
    expect(priceRange({ priceMin: 110, priceMax: 105 })).toEqual({ min: 105, max: 110 });
  });
});

describe('formatAzn', () => {
  test('formats whole manat with the ₼ currency symbol', () => {
    expect(formatAzn(165)).toBe('165 ₼');
  });

  test('groups thousands with a narrow non-breaking space', () => {
    expect(formatAzn(1250)).toBe('1 250 ₼');
  });

  test('keeps up to two decimals and drops trailing zeros', () => {
    expect(formatAzn(12.5)).toBe('12.5 ₼');
  });
});

describe('formatRange', () => {
  test('returns null for an unpriced product', () => {
    expect(formatRange(null)).toBeNull();
  });

  test('shows one figure when both bounds match', () => {
    expect(formatRange({ min: 165, max: 165 })).toBe('165 ₼');
  });

  test('shows a range with an en dash when bounds differ', () => {
    expect(formatRange({ min: 77, max: 112 })).toBe('77–112 ₼');
  });
});

describe('summarizePricing', () => {
  test('never labels a mixed priced+unpriced basket as Cəmi / Итого / Total', () => {
    const az = summarizePricing(
      { min: 125, max: 125, pricedLines: 1, unpricedLines: 1, hasCrossBorder: true, cargoMinAzn: 5, cargoMaxAzn: 8 },
      'az',
    );
    expect(az.mode).toBe('mixed');
    expect(az.primaryLabel).toBe('Qiyməti məlum olan məhsullar');
    expect(az.primaryLabel.toLowerCase()).not.toContain('cəmi');
    expect(az.primaryAmount).toBe('125 ₼');
    expect(az.unpricedNote).toBe('1 məhsulun qiyməti dəqiqləşdiriləcək');
    expect(az.cargoNote).toContain('Karqo ayrıca');
    expect(az.cargoNote).toContain('5–8 ₼');

    const ru = summarizePricing(
      { min: 125, max: 125, pricedLines: 1, unpricedLines: 2, hasCrossBorder: true, cargoMinAzn: 5, cargoMaxAzn: 8 },
      'ru',
    );
    expect(ru.primaryLabel.toLowerCase()).not.toContain('итого');
    expect(ru.unpricedNote).toBe('Цена 2 товаров уточняется');

    const en = summarizePricing(
      { min: 125, max: 125, pricedLines: 1, unpricedLines: 1, hasCrossBorder: false },
      'en',
    );
    expect(en.primaryLabel.toLowerCase()).not.toContain('total');
    expect(en.cargoNote).toContain('0 ₼');
  });

  test('clarifies separate cargo when all items are priced and cross-border', () => {
    const az = summarizePricing(
      { min: 125, max: 125, pricedLines: 1, unpricedLines: 0, hasCrossBorder: true, cargoMinAzn: 5, cargoMaxAzn: 8 },
      'az',
    );
    expect(az.mode).toBe('all_priced');
    expect(az.primaryLabel).toBe('Məhsulların məbləği (karqo ayrıca)');
    expect(az.primaryAmount).toBe('125 ₼');
  });

  test('shows Cəmi when all items are priced and Baku stock only', () => {
    const az = summarizePricing(
      { min: 85, max: 85, pricedLines: 1, unpricedLines: 0, hasCrossBorder: false },
      'az',
    );
    expect(az.mode).toBe('all_priced');
    expect(az.primaryLabel).toBe('Cəmi');
    expect(az.primaryAmount).toBe('85 ₼');
    expect(az.cargoNote).toBe('Karqo: 0 ₼ (Bakı anbarı)');
  });

  test('handles all-unpriced baskets without showing 0 ₼ or Cəmi', () => {
    const az = summarizePricing(
      { min: 0, max: 0, pricedLines: 0, unpricedLines: 2, hasCrossBorder: false },
      'az',
    );
    expect(az.mode).toBe('all_unpriced');
    expect(az.primaryLabel).toBe('2 məhsulun qiyməti dəqiqləşdiriləcək');
    expect(az.primaryAmount).toBe('');
  });
});
