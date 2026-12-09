import { describe, expect, test } from 'vitest';
import { pluralRu } from './plural';

describe('pluralRu', () => {
  const forms = ['товар', 'товара', 'товаров'] as const;

  test('uses the singular for 1, 21, 101', () => {
    expect([1, 21, 101].map((n) => pluralRu(n, ...forms))).toEqual(['товар', 'товар', 'товар']);
  });

  test('uses the few form for 2 to 4 and 22 to 24', () => {
    expect([2, 3, 4, 22, 24].map((n) => pluralRu(n, ...forms))).toEqual(Array(5).fill('товара'));
  });

  test('uses the many form for 0, 5 to 20 and the teens', () => {
    expect([0, 5, 11, 12, 14, 20, 111].map((n) => pluralRu(n, ...forms))).toEqual(Array(7).fill('товаров'));
  });
});
