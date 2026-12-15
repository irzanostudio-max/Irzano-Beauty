import { describe, expect, test } from 'vitest';
import type { MediaRow } from './media-repo';
import type { ProductRow } from './product-repo';
import { buildExport, toMasterEntry } from './vault-export';

const row = {
  id: 'p_1', slug: 'x', type: 'product', status: 'published', source: 'partner', index: 0,
  brandKey: 'La Roche-Posay', title: 'Effaclar Serum', officialName: 'La Roche-Posay Effaclar Serum',
  category: '01_Skincare_Deri_Baximi', subcategory: 'Serum',
  priceText: '', priceMin: 95, priceMax: 95,
  summaryAz: 'Az təsvir', summaryRu: 'Ру', summaryEn: 'En', keyActivesJson: '["Niacinamide"]', benefitsJson: '["Nəmləndirir"]',
  howToUse: 'Axşam', target: 'Yağlı dəri', safety: '', volume: '30 ml', hook: 'Hook', caption: '', instagramUrl: '', postedAt: '',
  fulfillmentMode: 'baku_stock', bakuStockQty: 3, sourceCountry: 'DK', cargoClass: 'standard_cosmetics_bags',
  weightGrams: 100, costEur: 18.5, costDkk: 140, searchBlob: '', createdBy: 'user_owner', createdAt: 1, updatedAt: 1,
} satisfies ProductRow;

const image = {
  id: 'm_1', productId: 'p_1', position: 0, kind: 'image', base: 'u/p_1/m_1', src: null,
  w: 900, h: 1200, widthsJson: '[640,900]', color: '#dec2c5', dark: '#6d533e', busy: 0.03,
} satisfies MediaRow;

describe('toMasterEntry', () => {
  test('maps DB fields to the master catalog shape and never leaks cost', () => {
    const entry = toMasterEntry(row, [image]);
    expect(entry.official_name).toBe('La Roche-Posay Effaclar Serum');
    expect(entry.enriched_summary_az).toBe('Az təsvir');
    expect(entry.key_actives).toEqual(['Niacinamide']);
    expect(entry.price_min_azn).toBe(95);
    expect(entry.is_priced).toBe(true);
    expect(entry.in_stock_baku).toBe(true);
    expect(entry.origin).toBe('Denmark -> Azerbaijan');
    expect(entry.source).toBe('partner');
    expect(entry.obsidian_note).toBeNull();
    // cost fields must never appear in an export
    expect(JSON.stringify(entry)).not.toContain('18.5');
    expect(JSON.stringify(entry)).not.toContain('140');
  });

  test('derives cover image and media URLs from the largest width', () => {
    const entry = toMasterEntry(row, [image]);
    expect(entry.cover_image).toBe('/media/u/p_1/m_1-900.webp');
    expect(entry.media_files).toEqual(['/media/u/p_1/m_1-900.webp']);
  });

  test('handles unpriced, out-of-stock products', () => {
    const entry = toMasterEntry({ ...row, priceMin: null, priceMax: null, fulfillmentMode: 'europe_preorder' }, []);
    expect(entry.is_priced).toBe(false);
    expect(entry.price_azn).toBe('Sorğu ilə');
    expect(entry.in_stock_baku).toBe(false);
    expect(entry.cover_image).toBeNull();
    expect(entry.media_files).toEqual([]);
  });
});

describe('buildExport', () => {
  test('wraps entries with metadata and a stable timestamp', () => {
    const when = new Date('2026-01-02T03:04:05.000Z');
    const out = buildExport([row], new Map([['p_1', [image]]]), when);
    expect(out.total_products).toBe(1);
    expect(out.generated_at).toBe('2026-01-02T03:04:05.000Z');
    expect(out.source).toBe('irzano-admin');
    expect(out.products[0].id).toBe('p_1');
  });
});
