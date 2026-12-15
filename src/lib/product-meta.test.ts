import { describe, expect, test } from 'vitest';
import catalogData from '../data/catalog.json';
import { estimateWeightGramsFromVolume, extractShortSpec, getCardAction, hasSingleConfirmedVariant, isMultiProductCollage, isOutOfStock } from './product-meta';
import { parseDetailedVariants } from './product-variants';
import type { RawItem } from './types';

const products = (catalogData as unknown as { products: RawItem[] }).products;
const byId = (id: string) => {
  const found = products.find((p) => p.id === id);
  if (!found) throw new Error(`Missing test fixture ${id} in catalog.json`);
  return found;
};

describe('product-meta against real catalog.json items', () => {
  test('YSL Couture Mini Clutch (1982 Burgundy Millésime) is single confirmed variant with direct Add to Basket', () => {
    const ysl = byId('DfQPN-3jZCm');
    expect(isMultiProductCollage(ysl)).toBe(false);
    expect(hasSingleConfirmedVariant(ysl)).toBe(true);
    expect(extractShortSpec(ysl, 'az')).toBe('1982 Burgundy Millésime · 4 q');
    expect(getCardAction(ysl)).toBe('add_to_basket');
  });

  test('KIKO unpriced Baku bronzer returns ask_price instead of add_to_basket', () => {
    const kiko = byId('Dfe1osEjTc2');
    expect(getCardAction(kiko)).toBe('ask_price');
  });

  test('Dior 8-item collage is detected as collage and requires Variantı seç', () => {
    const collage = byId('DQG6KxOjYcW');
    expect(isMultiProductCollage(collage)).toBe(true);
    expect(hasSingleConfirmedVariant(collage)).toBe(false);
    expect(getCardAction(collage)).toBe('select_variant');
  });

  test("Kiehl's Avocado Eye extracts 14 ml / 28 ml priced variants and uses Variantı seç", () => {
    const eye = byId('DXBZ6CzDW3o');
    const variants = parseDetailedVariants(eye.priceText, eye.volume, eye.summary.az);
    expect(variants).toEqual([
      { label: '14 ml', priceLabel: '69 azn', priceMin: 69, priceMax: 69 },
      { label: '28 ml', priceLabel: '100 azn', priceMin: 100, priceMax: 100 },
    ]);
    expect(hasSingleConfirmedVariant(eye)).toBe(false);
    expect(getCardAction(eye)).toBe('select_variant');
  });

  test('Celimax Retinal / Retinol parses distinct priced options', () => {
    const celimax = byId('DdGKC4Itsg2');
    const variants = parseDetailedVariants(celimax.priceText, celimax.volume, celimax.summary.az);
    expect(variants).toEqual([
      { label: 'Retinal', priceLabel: '35 azn', priceMin: 35, priceMax: 35 },
      { label: 'Retinol', priceLabel: '38 azn', priceMin: 38, priceMax: 38 },
    ]);
    expect(getCardAction(celimax)).toBe('select_variant');
  });

  test('out-of-stock Baku listing yields out_of_stock action', () => {
    const base = byId('Dfe1osEjTc2');
    const depleted = { ...base, fulfillmentMode: 'baku_stock', bakuStockQty: 0, priceMin: 45, priceMax: 45 };
    expect(isOutOfStock(depleted)).toBe(true);
    expect(getCardAction(depleted)).toBe('out_of_stock');
  });

  test('estimateWeightGramsFromVolume derives realistic weight or returns 0 when absent', () => {
    expect(estimateWeightGramsFromVolume('')).toBe(0);
    expect(estimateWeightGramsFromVolume('Müxtəlif variantlar')).toBe(0);
    const smallSerum = estimateWeightGramsFromVolume('30 ml', '01_Skincare_Deri_Baximi');
    expect(smallSerum).toBeGreaterThanOrEqual(60);
    expect(smallSerum).toBeLessThan(150);
    expect(estimateWeightGramsFromVolume('100 ml', '04_Fragrance_and_Body')).toBeGreaterThan(250);
    expect(estimateWeightGramsFromVolume('60 kapsul', '05_Supplements_Qida_Elaveleri')).toBe(135);
  });
});
