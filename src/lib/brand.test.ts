import { describe, expect, test } from 'vitest';
import { PRICE_CEIL, PRICE_FLOOR, pickCleanest, priceBar, type CleanCandidate } from './brand';

const c = (id: string, priced: boolean, busy: number, area = 1_000_000, index = 0): CleanCandidate & { id: string } => ({
  id,
  priced,
  busy,
  area,
  index,
});

describe('pickCleanest', () => {
  test('prefers a photograph from a priced product over an unpriced one', () => {
    expect(pickCleanest([c('a', false, 0.02), c('b', true, 0.2)])?.id).toBe('b');
  });

  test('among priced photographs, prefers the least text-heavy one', () => {
    expect(pickCleanest([c('a', true, 0.18), c('b', true, 0.04)])?.id).toBe('b');
  });

  test('breaks a tie on busyness by the larger image', () => {
    expect(pickCleanest([c('a', true, 0.05, 500_000), c('b', true, 0.05, 2_000_000)])?.id).toBe('b');
  });

  test('breaks a further tie by the newer product', () => {
    expect(pickCleanest([c('a', true, 0.05, 1_000_000, 9), c('b', true, 0.05, 1_000_000, 2)])?.id).toBe('b');
  });

  test('falls back to the cleanest unpriced photograph when none is priced', () => {
    expect(pickCleanest([c('a', false, 0.3), c('b', false, 0.06)])?.id).toBe('b');
  });

  test('returns null when there are no candidates', () => {
    expect(pickCleanest([])).toBeNull();
  });
});

describe('priceBar', () => {
  test('places the catalogue floor and ceiling at the two ends', () => {
    expect(priceBar(PRICE_FLOOR, PRICE_CEIL)).toEqual({ left: 0, width: 100 });
  });

  test('positions a mid range by its share of the catalogue span', () => {
    const bar = priceBar(200, 260);
    expect(bar.left).toBeCloseTo(50, 1);
    expect(bar.width).toBeCloseTo(18.2, 1);
  });

  test('gives a single price a small visible segment, kept inside the track', () => {
    const bar = priceBar(365, 365);
    expect(bar.width).toBeGreaterThanOrEqual(4);
    expect(bar.left + bar.width).toBeLessThanOrEqual(100);
  });

  test('clamps prices that fall outside the catalogue bounds', () => {
    expect(priceBar(10, 999).left).toBe(0);
    expect(priceBar(10, 999).width).toBe(100);
  });
});
