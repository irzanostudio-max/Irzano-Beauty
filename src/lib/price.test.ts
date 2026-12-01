import { describe, expect, test } from 'vitest';
import { formatAzn, formatRange, priceRange } from './price';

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
    expect(priceRange({ priceMin: 110, priceMax: 105 })).toEqual({ min: 105, max: 110 });
  });
});

describe('formatAzn', () => {
  test('formats whole manat with the currency code', () => {
    expect(formatAzn(165)).toBe('165 AZN');
  });

  test('groups thousands with a narrow non-breaking space', () => {
    expect(formatAzn(1250)).toBe('1 250 AZN');
  });

  test('keeps up to two decimals and drops trailing zeros', () => {
    expect(formatAzn(12.5)).toBe('12.5 AZN');
  });
});

describe('formatRange', () => {
  test('returns null for an unpriced product', () => {
    expect(formatRange(null)).toBeNull();
  });

  test('shows one figure when both bounds match', () => {
    expect(formatRange({ min: 165, max: 165 })).toBe('165 AZN');
  });

  test('shows a range with an en dash when bounds differ', () => {
    expect(formatRange({ min: 77, max: 112 })).toBe('77–112 AZN');
  });
});
