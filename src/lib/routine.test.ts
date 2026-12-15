import { describe, expect, it } from 'vitest';
import { buildClinicalRoutine, buildComplementaryPairings } from './routine';
import type { Product } from './types';

function makeProduct(overrides: Partial<Product>): Product {
  return {
    id: 'p_default',
    type: 'product',
    index: 0,
    brandKey: 'Medik8',
    title: 'Product',
    officialName: 'Medik8 Product',
    category: '01_Skincare_Deri_Baximi',
    subcategory: 'Serums_and_Treatments',
    priceText: '100 azn',
    priceMin: 100,
    priceMax: 100,
    inStockBaku: false,
    isLimited: false,
    isDiscount: false,
    summary: { az: 'Test', ru: '', en: '' },
    keyActives: ['Hyaluronic acid'],
    benefits: [],
    howToUse: '',
    target: '',
    safety: '',
    volume: '',
    hook: '',
    caption: '',
    instagramUrl: '',
    postedAt: '2026-12-01',
    media: [{ kind: 'image', base: 'p/test/1', w: 600, h: 800, widths: [600], color: '#eee', dark: '#222', busy: 0.1 }],
    slug: 'medik8-product',
    name: 'Product',
    brand: 'Medik8',
    brandSlug: 'medik8',
    ...overrides,
  };
}

describe('buildClinicalRoutine', () => {
  const catalog: Product[] = [
    makeProduct({ id: 'c1', brand: 'Kiehl’s', subcategory: 'Cleansers_Toners_Peels', name: 'Ultra Facial Cleanser', priceMin: 60, priceMax: 60, keyActives: ['Squalane', 'Hyaluronic'] }),
    makeProduct({ id: 's1', brand: 'Medik8', subcategory: 'Serums_and_Treatments', name: 'Hydr8 B5 Intense', priceMin: 120, priceMax: 120, keyActives: ['Hyaluronic Acid', 'Panthenol B5'] }),
    makeProduct({ id: 'm1', brand: 'Clinique', subcategory: 'Moisturizers_and_Creams', name: 'Moisture Surge 100H Cream', priceMin: 95, priceMax: 95, keyActives: ['Aloe', 'Hyaluronic'] }),
    makeProduct({ id: 'exp', brand: 'Sisley', subcategory: 'Moisturizers_and_Creams', name: 'Expensive Hyaluronic Cream', priceMin: 600, priceMax: 600 }),
    makeProduct({ id: 'ask', brand: 'Dior', subcategory: 'Serums_and_Treatments', name: 'Unpriced Hyaluronic', priceMin: null, priceMax: null }),
    makeProduct({ id: 'baku', brand: 'CeraVe', subcategory: 'Moisturizers_and_Creams', name: 'Barrier Cream', priceMin: 45, priceMax: 45, inStockBaku: true, keyActives: ['Ceramide'] }),
  ];

  it('picks 3 distinct priced steps and stays below 300 USD when requested', () => {
    const res = buildClinicalRoutine(catalog, { goal: 'hydration', usdAzn: 1.7, customsLimitUsd: 300, under300: true, bakuFirst: false });
    expect(res.steps).toHaveLength(3);
    expect(res.steps.map((s) => s.product.id)).not.toContain('ask');
    expect(res.steps.map((s) => s.product.id)).not.toContain('exp');
    expect(res.underCustomsLimit).toBe(true);
    expect(res.totalUsd).toBeLessThanOrEqual(300);
  });

  it('prioritizes Baku in-stock products when bakuFirst is true', () => {
    const res = buildClinicalRoutine(catalog, { goal: 'hydration', usdAzn: 1.7, customsLimitUsd: 300, under300: true, bakuFirst: true });
    expect(res.steps.some((s) => s.product.id === 'baku')).toBe(true);
  });
});

describe('buildComplementaryPairings', () => {
  it('pairs retinoid with SPF and barrier cream while excluding another retinoid and unpriced items', () => {
    const target = makeProduct({ id: 'ret1', name: 'Crystal Retinal 3', keyActives: ['Retinaldehyde'] });
    const catalog: Product[] = [
      target,
      makeProduct({ id: 'ret2', name: 'Retinol 6TR', keyActives: ['Retinol'], priceMin: 90, priceMax: 90 }),
      makeProduct({ id: 'spf1', subcategory: 'Sun_Care_SPF', name: 'SPF 50 Fluid', keyActives: ['UV filters'], priceMin: 55, priceMax: 55 }),
      makeProduct({ id: 'bar1', subcategory: 'Moisturizers_and_Creams', name: 'Ceramide Barrier Cream', keyActives: ['Ceramides'], priceMin: 70, priceMax: 70 }),
      makeProduct({ id: 'ask1', subcategory: 'Sun_Care_SPF', name: 'Unpriced SPF', priceMin: null, priceMax: null }),
    ];
    const pairings = buildComplementaryPairings(target, catalog, 3);
    const ids = pairings.map((p) => p.product.id);
    expect(ids).toContain('spf1');
    expect(ids).toContain('bar1');
    expect(ids).not.toContain('ret2');
    expect(ids).not.toContain('ask1');
  });
});
