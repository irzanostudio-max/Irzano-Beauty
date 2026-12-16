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
    expect(res.hasBakuStock).toBe(true);
    expect(res.bakuExcludedAzn).toBe(45);
  });

  it('does not count Baku in-stock items toward the under300 cross-border budget', () => {
    // Budget is 300 USD * 1.7 = 510 AZN for cross-border items only.
    // A 340 AZN Baku cleanser + 240 AZN EU serum + 240 AZN EU cream = 820 AZN total,
    // but only 480 AZN (~282.35 USD) cross-border — must keep the top-scored EU items!
    const mixedCatalog: Product[] = [
      makeProduct({
        id: 'baku_cleanser',
        brand: 'La Mer',
        subcategory: 'Cleansers_Toners_Peels',
        name: 'Hydrating Baku Cleanser',
        priceMin: 340,
        priceMax: 340,
        inStockBaku: true,
        keyActives: ['Hyaluronic', 'Ceramide', 'Panthenol'],
      }),
      makeProduct({
        id: 'eu_serum_top',
        brand: 'Medik8',
        subcategory: 'Serums_and_Treatments',
        name: 'Hyaluronic Ceramide Barrier Serum',
        priceMin: 240,
        priceMax: 240,
        inStockBaku: false,
        keyActives: ['Hyaluronic', 'Ceramide', 'Panthenol', 'B5'],
      }),
      makeProduct({
        id: 'eu_serum_cheap',
        brand: 'Ordinary',
        subcategory: 'Serums_and_Treatments',
        name: 'Basic Serum',
        priceMin: 40,
        priceMax: 40,
        inStockBaku: false,
        keyActives: ['Hyaluronic'],
      }),
      makeProduct({
        id: 'eu_cream_top',
        brand: 'Kiehl’s',
        subcategory: 'Moisturizers_and_Creams',
        name: 'Barrier Moisture Squalane Cream',
        priceMin: 240,
        priceMax: 240,
        inStockBaku: false,
        keyActives: ['Squalane', 'Ceramide', 'Hyaluronic', 'Moisture'],
      }),
      makeProduct({
        id: 'eu_cream_cheap',
        brand: 'CeraVe',
        subcategory: 'Moisturizers_and_Creams',
        name: 'Simple Cream',
        priceMin: 35,
        priceMax: 35,
        inStockBaku: false,
        keyActives: ['Cream'],
      }),
    ];

    const res = buildClinicalRoutine(mixedCatalog, {
      goal: 'hydration',
      usdAzn: 1.7,
      customsLimitUsd: 300,
      under300: true,
      bakuFirst: true,
    });

    expect(res.steps.map((s) => s.product.id)).toEqual(['baku_cleanser', 'eu_serum_top', 'eu_cream_top']);
    expect(res.totalMinAzn).toBe(820);
    expect(res.totalMaxAzn).toBe(820);
    expect(res.bakuExcludedAzn).toBe(340);
    expect(res.hasBakuStock).toBe(true);
    expect(res.totalUsd).toBe(Math.round((480 / 1.7) * 100) / 100);
    expect(res.underCustomsLimit).toBe(true);
  });

  it('still enforces the 300 USD cap on cross-border items when Baku stock is also present', () => {
    const mixedCatalog: Product[] = [
      makeProduct({
        id: 'baku_c',
        brand: 'CeraVe',
        subcategory: 'Cleansers_Toners_Peels',
        name: 'Baku Cleanser',
        priceMin: 80,
        priceMax: 80,
        inStockBaku: true,
        keyActives: ['Hyaluronic', 'Ceramide'],
      }),
      makeProduct({
        id: 'eu_s_over',
        brand: 'Sisley',
        subcategory: 'Serums_and_Treatments',
        name: 'Ultra Hyaluronic Barrier Serum',
        priceMin: 550,
        priceMax: 550,
        inStockBaku: false,
        keyActives: ['Hyaluronic', 'Ceramide', 'Panthenol', 'B5'],
      }),
      makeProduct({
        id: 'eu_s_ok',
        brand: 'Medik8',
        subcategory: 'Serums_and_Treatments',
        name: 'Hydr8 B5 Serum',
        priceMin: 170,
        priceMax: 170,
        inStockBaku: false,
        keyActives: ['Hyaluronic', 'B5'],
      }),
      makeProduct({
        id: 'eu_m_ok',
        brand: 'Clinique',
        subcategory: 'Moisturizers_and_Creams',
        name: 'Moisture Surge Cream',
        priceMin: 170,
        priceMax: 170,
        inStockBaku: false,
        keyActives: ['Hyaluronic', 'Moisture'],
      }),
    ];

    const res = buildClinicalRoutine(mixedCatalog, {
      goal: 'hydration',
      usdAzn: 1.7,
      customsLimitUsd: 300,
      under300: true,
      bakuFirst: true,
    });

    expect(res.steps.map((s) => s.product.id)).toEqual(['baku_c', 'eu_s_ok', 'eu_m_ok']);
    expect(res.totalUsd).toBe(200);
    expect(res.bakuExcludedAzn).toBe(80);
    expect(res.underCustomsLimit).toBe(true);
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
