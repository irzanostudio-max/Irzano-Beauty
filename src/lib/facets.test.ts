import { describe, expect, it } from 'vitest';
import {
  CANONICAL_ACTIVES,
  extractProductActives,
  extractProductGoals,
  parsePositivePrice,
  productDeliverySpeed,
} from './facets';
import type { Product } from './types';

function makeProduct(overrides: Partial<Product> = {}): Product {
  return {
    id: 'p1',
    type: 'product',
    index: 0,
    brandKey: 'Medik8',
    title: 'Crystal Retinal',
    officialName: 'Medik8 Crystal Retinal 3',
    category: '01_Skincare_Deri_Baximi',
    subcategory: 'Serums',
    priceText: '120 azn',
    priceMin: 120,
    priceMax: 120,
    inStockBaku: false,
    isLimited: false,
    isDiscount: false,
    summary: { az: 'Gecə retinal serumu', ru: '', en: '' },
    keyActives: ['Retinaldehyde', 'Hyaluronic Acid'],
    benefits: ['Qırış əleyhinə'],
    howToUse: '',
    target: '',
    safety: '',
    volume: '30 ml',
    hook: '',
    caption: '',
    instagramUrl: '',
    postedAt: '2026-12-01',
    media: [],
    fulfillmentMode: 'europe_preorder',
    bakuStockQty: 0,
    sourceCountry: 'DK',
    cargoClass: 'standard_cosmetics_bags',
    weightGrams: 180,
    slug: 'medik8-crystal-retinal',
    name: 'Crystal Retinal 3',
    brand: 'Medik8',
    brandSlug: 'medik8',
    ...overrides,
  } as Product;
}

describe('clinical facets', () => {
  it('normalizes active synonyms to canonical keys without duplicates', () => {
    const p = makeProduct({
      name: 'Niacinamide + Nicotinamide Booster',
      keyActives: ['Nicotinamide 10%', 'Niasinamid', 'Retinal'],
      summary: { az: 'Niacinamide və Hialuron turşusu', ru: '', en: '' },
    });
    const actives = extractProductActives(p);
    expect(actives).toEqual(['retinol', 'niacinamide', 'hyaluronic']);
    expect(new Set(actives).size).toBe(actives.length);
    for (const a of actives) expect(CANONICAL_ACTIVES).toContain(a);
  });

  it('derives accurate goals per category and actives', () => {
    const hair = makeProduct({
      category: '03_Hair_Care_Sac_Baximi',
      name: 'Olaplex No.3',
      keyActives: [],
      benefits: [],
      summary: { az: 'Saç bərpa maskası', ru: '', en: '' },
    });
    expect(extractProductGoals(hair)).toContain('hair_repair');
    expect(extractProductGoals(hair)).not.toContain('supplements');

    const retinol = makeProduct();
    expect(extractProductGoals(retinol)).toEqual(expect.arrayContaining(['hydration', 'anti_aging']));
  });

  it('classifies delivery speed tier accurately', () => {
    expect(productDeliverySpeed(makeProduct({ inStockBaku: true, fulfillmentMode: 'baku_stock' }))).toBe('baku');
    expect(productDeliverySpeed(makeProduct({ inStockBaku: false, fulfillmentMode: 'baku_stock' }))).toBe('eu_standard');
    expect(productDeliverySpeed(makeProduct({ sourceCountry: 'GB' }))).toBe('uk');
    expect(productDeliverySpeed(makeProduct({ cargoClass: 'perfume_aerosol_liquid' }))).toBe('eu_liquid');
    expect(productDeliverySpeed(makeProduct())).toBe('eu_standard');
  });

  it('parses valid price bounds and rejects garbage', () => {
    expect(parsePositivePrice('50')).toBe(50);
    expect(parsePositivePrice('')).toBeUndefined();
    expect(parsePositivePrice('-10')).toBeUndefined();
    expect(parsePositivePrice('abc')).toBeUndefined();
  });
});
