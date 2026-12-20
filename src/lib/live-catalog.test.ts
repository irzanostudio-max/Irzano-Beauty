import { describe, expect, it } from 'vitest';
import { buildLiveCatalog } from './live-catalog';
import { buildCargoManifestCsv, type OrderItemRow, type OrderRow, type OrderShipmentRow } from './orders-repo';
import type { MediaRow } from './media-repo';
import type { ProductRow } from './product-repo';

function makeProductRow(overrides: Partial<ProductRow> = {}): ProductRow {
  return {
    id: 'prod-1',
    slug: 'kiko-lip-gloss',
    type: 'product',
    status: 'published',
    source: 'partner',
    index: 0,
    brandKey: 'Kiko',
    title: 'Lip Gloss',
    officialName: 'Kiko Lip Gloss',
    category: '02_Makeup_Makyaj',
    subcategory: 'Lips',
    priceText: '40–45 azn',
    priceMin: 40,
    priceMax: 45,
    summaryAz: 'Test AZ',
    summaryRu: 'Test RU',
    summaryEn: 'Test EN',
    keyActivesJson: '[]',
    benefitsJson: '[]',
    howToUse: '',
    target: '',
    safety: '',
    volume: '5 ml',
    hook: '',
    caption: '',
    instagramUrl: '',
    postedAt: '2026-12-01',
    fulfillmentMode: 'eu_cargo',
    bakuStockQty: 0,
    sourceCountry: 'DE',
    cargoClass: 'standard_cosmetics_bags',
    weightGrams: 180,
    costEur: 10,
    costDkk: 0,
    searchBlob: '',
    createdBy: 'user_owner',
    createdAt: 1,
    updatedAt: 1,
    ...overrides,
  };
}

describe('buildLiveCatalog', () => {
  it('excludes draft rows and filters blocked travel video clips', () => {
    const published = makeProductRow({
      id: 'p1',
      slug: 'medik8-cream',
      brandKey: 'Medik8',
      officialName: 'Medik8 C-Tetra Cream',
      sourceCountry: 'GB',
    });
    const draft = makeProductRow({ id: 'p2', slug: 'hidden-draft', status: 'draft' });

    const media: MediaRow[] = [
      { id: 'm1', productId: 'p1', position: 0, kind: 'video', src: 'p/Dcd2YnptlHp/2.mp4', base: null, w: null, h: null, widthsJson: '[]', color: null, dark: null, busy: null },
      { id: 'm2', productId: 'p1', position: 1, kind: 'image', src: null, base: 'u/p1/hero', w: 800, h: 1000, widthsJson: '[400,800]', color: '#f1eee7', dark: '#303a27', busy: 0.2 },
    ];

    const cat = buildLiveCatalog([published, draft], media);

    expect(cat.products).toHaveLength(1);
    expect(cat.products[0].sourceCountry).toBe('GB');
    expect(cat.products[0].media).toHaveLength(1);
    expect(cat.products[0].media[0].kind).toBe('image');
  });
});

describe('buildCargoManifestCsv', () => {
  it('skips Baku stock parcels and neutralizes CSV formula prefixes', () => {
    const order: OrderRow = { claimable: 1,
      customerId: null,
      id: 'ord_1',
      code: 'IRZ-123456',
      status: 'received',
      lang: 'az',
      customerName: '=CMD()',
      phone: '+994501234567',
      contact: '',
      finCode: '5A9BC1D',
      deliveryMethod: 'pickup',
      addressJson: '{}',
      totalMinAzn: 100,
      totalMaxAzn: 100,
      cargoFeeAzn: 0,
      usdTotal: 58.82,
      dutyAzn: 0,
      paymentMode: 'manual',
      paymentStatus: 'pending',
      idempotencyKey: null,
      requestHash: null,
      createdAt: 1,
      updatedAt: 1,
    };
    const shipments: OrderShipmentRow[] = [
      { id: 's1', orderId: 'ord_1', parcelType: 'baku_stock', warehouse: 'BAKU', cargoCompany: 'Baku_Local', cargoTrackingId: '', status: 'pending_buy', etaText: '1–2 iş günü', batchCode: '', receiptUrl: '', cargoFeeAzn: 0, note: '', updatedAt: 1 },
      { id: 's2', orderId: 'ord_1', parcelType: 'eu_dry', warehouse: 'DE', cargoCompany: 'Aser', cargoTrackingId: 'AS11', status: 'at_warehouse', etaText: '5–10 iş günü', batchCode: 'B1', receiptUrl: 'https://example.com/r.jpg', cargoFeeAzn: 5, note: '', updatedAt: 1 },
    ];
    const items: OrderItemRow[] = [
      { id: 'i1', orderId: 'ord_1', productId: 'p1', brandSnapshot: 'Medik8', nameSnapshot: 'C-Tetra', qty: 1, priceMinSnapshot: 100, priceMaxSnapshot: 100, fulfillmentMode: 'eu_cargo', sourceCountry: 'DE', cargoClass: 'standard_cosmetics_bags', weightGrams: 180, note: '' },
    ];

    const csv = buildCargoManifestCsv([{ order, shipments, items }]);
    expect(csv).toContain(`"'=CMD()"`);
    expect(csv).toContain(`"eu_dry"`);
    expect(csv).not.toContain(`"baku_stock"`);
  });
});
