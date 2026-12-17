import { describe, expect, test } from 'vitest';
import { buildBusinessBlueprint } from './business-blueprint';
import { CARGO_COMPANIES, PARCEL_TYPES, SHIPMENT_STATUSES } from './checkout';
import { buildLiveCatalog } from './live-catalog';
import { DEFAULT_SETTINGS, type SiteSettings } from './settings-repo';
import type { ProductRow } from './product-repo';

function makeRow(overrides: Partial<ProductRow> & { id: string }): ProductRow {
  const now = Date.now();
  return {
    slug: overrides.id,
    type: 'product',
    status: 'published',
    source: 'vault',
    index: 1,
    brandKey: 'Medik8',
    title: 'Sample Product',
    officialName: 'Sample Product',
    category: '01_Skincare_Deri_Baximi',
    subcategory: 'Serum',
    priceText: '149 azn',
    priceMin: 149,
    priceMax: 149,
    summaryAz: 'Test summary',
    summaryRu: 'Test summary RU',
    summaryEn: 'Test summary EN',
    keyActivesJson: '[]',
    benefitsJson: '[]',
    howToUse: '',
    target: '',
    safety: '',
    volume: '50 ml',
    hook: '',
    caption: '',
    instagramUrl: '',
    postedAt: '2026-12-01',
    fulfillmentMode: 'europe_preorder',
    bakuStockQty: 0,
    sourceCountry: 'DK',
    cargoClass: 'standard_cosmetics_bags',
    weightGrams: 100,
    searchBlob: 'medik8 sample',
    costEur: null,
    costDkk: null,
    createdBy: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

describe('buildBusinessBlueprint', () => {
  test('reflects live catalog stats, settings thresholds, and all checkout enums', () => {
    const rows: ProductRow[] = [
      makeRow({ id: 'p_baku', brandKey: 'Lancome', officialName: 'Renergie Eye', priceMin: 105, priceMax: 105, fulfillmentMode: 'baku_stock', bakuStockQty: 2 }),
      makeRow({ id: 'p_eu', brandKey: 'Medik8', officialName: 'Pro-Collagen', priceMin: 149, priceMax: 149 }),
      makeRow({ id: 'p_supp', brandKey: 'WeightWorld', category: '05_Supplements_Qida_Elaveleri', priceMin: 75, priceMax: 75 }),
      makeRow({ id: 'p_liq', brandKey: 'Dior', category: '04_Fragrance_and_Body', cargoClass: 'perfume_aerosol_liquid', priceMin: 115, priceMax: 115 }),
      makeRow({ id: 'p_set', brandKey: 'Medik8', officialName: 'Anti-Aging Trio', priceMin: 265, priceMax: 265 }),
      makeRow({ id: 'p_unpriced', brandKey: 'Clinique', category: '02_Makeup_Dekorativ_Kosmetika', priceMin: null, priceMax: null, priceText: '' }),
      makeRow({ id: 'g_1', type: 'guide', officialName: 'Retinol Guide', priceMin: null, priceMax: null, priceText: '' }),
    ];

    const catalog = buildLiveCatalog(rows, []);
    const customSettings: SiteSettings = {
      ...DEFAULT_SETTINGS,
      usdAzn: 1.75,
      customsFreeLimitUsd: 500,
      customsDutyRate: 0.36,
      paymentMode: 'gateway',
    };

    const bp = buildBusinessBlueprint(catalog, customSettings);

    expect(bp.stats.totalProducts).toBe(6);
    expect(bp.stats.guidesCount).toBe(1);
    expect(bp.stats.pricedCount).toBe(5);
    expect(bp.stats.unpricedCount).toBe(1);
    expect(bp.stats.bakuStockCount).toBe(1);
    expect(bp.stats.euPreorderCount).toBe(5);
    expect(bp.stats.fromDb).toBe(true);
    expect(bp.syncBridge.pullCommand).toBe('npm run pull-vault');
    expect(bp.syncBridge.pushContentCommand).toBe('npm run db:sync-content');
    expect(bp.settings.customsFreeLimitUsd).toBe(500);
    expect(bp.settings.customsLimitAzn).toBe(875);
    expect(bp.settings.paymentMode).toBe('gateway');
    expect(bp.settings.paymentPhaseText).toContain('Epoint');
    expect(bp.settings.pickupHubCount).toBeGreaterThanOrEqual(7);
    expect(bp.settings.courierBaseFeeAzn).toBe(customSettings.courierBaseFeeAzn);
    expect(bp.settings.freeCourierThresholdAzn).toBe(customSettings.freeCourierThresholdAzn);
    expect(bp.parcelRules.map((r) => r.type)).toEqual([...PARCEL_TYPES]);
    expect(bp.shipmentStages.map((s) => s.status)).toEqual([...SHIPMENT_STATUSES]);
    expect(bp.carriers.map((c) => c.company)).toEqual(CARGO_COMPANIES.filter((c) => c !== 'Baku_Local'));
    expect(bp.simulatorItems.length).toBeGreaterThanOrEqual(4);

    // Ensure empty Baku inventory never fabricates a baku_stock simulator entry
    const noBakuCatalog = buildLiveCatalog(rows.filter((r) => r.fulfillmentMode !== 'baku_stock'), []);
    const bpNoBaku = buildBusinessBlueprint(noBakuCatalog, customSettings);
    expect(bpNoBaku.stats.bakuStockCount).toBe(0);
    expect(bpNoBaku.simulatorItems.some((item) => item.mode === 'baku_stock')).toBe(false);
  });
});
