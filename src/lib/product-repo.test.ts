import { describe, expect, test } from 'vitest';
import { toPublicProduct, type ProductRow } from './product-repo';

const row = {
  id: 'ABC', slug: 'x', type: 'product', status: 'published', source: 'partner', index: 0,
  brandKey: 'Dior', title: 'T', officialName: 'Dior Serum', category: '01_Skincare_Deri_Baximi', subcategory: '',
  priceText: '', priceMin: 120, priceMax: 120,
  summaryAz: '', summaryRu: '', summaryEn: '', keyActivesJson: '[]', benefitsJson: '[]',
  howToUse: '', target: '', safety: '', volume: '', hook: '', caption: '', instagramUrl: '', postedAt: '',
  fulfillmentMode: 'baku_stock', bakuStockQty: 4, sourceCountry: 'DK', cargoClass: 'standard_cosmetics_bags',
  weightGrams: 100, costEur: 18.5, costDkk: 140, searchBlob: '', createdBy: 'user_owner', createdAt: 1, updatedAt: 1,
} satisfies ProductRow;

describe('toPublicProduct', () => {
  test('removes private cost fields and the exact stock quantity', () => {
    const pub = toPublicProduct(row);
    expect(pub).not.toHaveProperty('costEur');
    expect(pub).not.toHaveProperty('costDkk');
    expect(pub).not.toHaveProperty('bakuStockQty');
    expect(JSON.stringify(pub)).not.toContain('18.5');
    expect(JSON.stringify(pub)).not.toContain('140');
  });

  test('exposes stock only as a boolean', () => {
    expect(toPublicProduct(row).inStockBaku).toBe(true);
    expect(toPublicProduct({ ...row, bakuStockQty: 0 }).inStockBaku).toBe(false);
    expect(toPublicProduct({ ...row, fulfillmentMode: 'europe_preorder', bakuStockQty: 5 }).inStockBaku).toBe(false);
  });

  test('keeps the public commerce fields', () => {
    const pub = toPublicProduct(row);
    expect(pub.priceMin).toBe(120);
    expect(pub.brandKey).toBe('Dior');
    expect(pub.cargoClass).toBe('standard_cosmetics_bags');
  });
});
