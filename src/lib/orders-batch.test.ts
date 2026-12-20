import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { OrderableProduct } from './checkout';
import type { SiteSettings } from './settings-repo';

const dir = mkdtempSync(path.join(tmpdir(), 'irzano-batch-'));
const dbFile = path.join(dir, 'batch-test.db');
process.env.TURSO_DATABASE_URL = pathToFileURL(dbFile).href;
delete process.env.TURSO_AUTH_TOKEN;

let ordersRepo: typeof import('./orders-repo');
let dbMod: typeof import('../db');
let defaultSettings: SiteSettings;

const euItem: OrderableProduct = {
  id: 'batch_p_eu',
  brand: 'Medik8',
  name: 'Serum',
  priceMin: 100,
  priceMax: 100,
  fulfillmentMode: 'europe_preorder',
  sourceCountry: 'DK',
  cargoClass: 'standard_cosmetics_bags',
  weightGrams: 150,
};

const noItem: OrderableProduct = {
  ...euItem,
  id: 'batch_p_no',
  sourceCountry: 'NO',
};

const ukItem: OrderableProduct = {
  ...euItem,
  id: 'batch_p_uk',
  name: 'Cleanser UK',
  sourceCountry: 'GB',
};

beforeAll(async () => {
  dbMod = await import('../db');
  await dbMod.ensureReady();
  const now = Date.now();
  for (const p of [euItem, noItem, ukItem]) {
    await dbMod.client.execute({
      sql: `INSERT INTO products (
              id, slug, type, status, source, idx, brand_key, title, official_name, category, subcategory,
              price_text, price_min, price_max, fulfillment_mode, baku_stock_qty, source_country, cargo_class,
              weight_grams, created_at, updated_at
            ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      args: [
        p.id, p.id, 'product', 'published', 'studio', 0, 'Medik8', p.name, p.name,
        '01_Skincare_Deri_Baximi', '', '100 azn', 100, 100, p.fulfillmentMode, 0, p.sourceCountry,
        p.cargoClass, 150, now, now,
      ],
    });
  }
  ordersRepo = await import('./orders-repo');
  defaultSettings = (await import('./settings-repo')).DEFAULT_SETTINGS;
});

afterAll(async () => {
  try {
    dbMod.client.close();
  } catch { /* closed */ }
  try {
    rmSync(dir, { recursive: true, force: true });
  } catch { /* ignore */ }
});

describe('orders-repo batch-wave & Zoll guard', () => {
  it('blocks NO cross-border checkout with zoll_routing_forbidden', async () => {
    const lookup = new Map<string, OrderableProduct>([[noItem.id, noItem]]);
    await expect(
      ordersRepo.createOrder(
        {
          lang: 'az',
          customerName: 'Aynur Test',
          phone: '+994501234567',
          contact: '',
          finCode: '1ABC2DE',
          finDeferred: false,
          deliveryMethod: 'pickup',
          address: '',
          customerNote: '',
          items: [{ id: noItem.id, qty: 1, note: '' }],
        },
        lookup,
        defaultSettings,
      ),
    ).rejects.toThrow('zoll_routing_forbidden');
  });

  it('queues notification on order creation and bulk-advances shipments by batch_code', async () => {
    const lookup = new Map<string, OrderableProduct>([[euItem.id, euItem]]);
    const created = await ordersRepo.createOrder(
      {
        lang: 'az',
        customerName: 'Aysel Test',
        phone: '+994501234567',
        contact: '',
        finCode: '1ABC2DE',
        finDeferred: false,
        deliveryMethod: 'pickup',
        address: '',
        customerNote: '',
        items: [{ id: euItem.id, qty: 1, note: '' }],
      },
      lookup,
      defaultSettings,
    );

    const shpRow = await dbMod.client.execute('SELECT id FROM order_shipments WHERE order_id = ?', [created.id]);
    const shpId = String(shpRow.rows[0].id);

    await ordersRepo.updateOrderShipment({
      shipmentId: shpId,
      cargoCompany: 'Aser',
      cargoTrackingId: 'AS111',
      status: 'at_warehouse',
      cargoFeeAzn: 6,
      batchCode: 'DE-WAVE-1',
      receiptUrl: '',
      note: 'Anbara çatdı',
      actorName: 'Owner',
    });

    const bulk = await ordersRepo.bulkAdvanceShipments({
      batchCodeFilter: 'DE-WAVE-1',
      targetStatus: 'customs_ready',
      note: 'Gömrükdədir',
      actorName: 'Owner',
    });
    expect(bulk.updatedCount).toBe(1);
    expect(bulk.orderCodes).toEqual([created.code]);

    const notifs = await dbMod.client.execute(
      'SELECT event_type, status FROM order_notifications WHERE order_id = ? ORDER BY created_at ASC',
      [created.id],
    );
    expect(notifs.rows.map((r) => r.event_type)).toEqual(['received', 'at_warehouse', 'customs_ready']);
  });

  it('allows updating the DE shipment of a mixed EU + UK order while still blocking UK->DE', async () => {
    const lookup = new Map<string, OrderableProduct>([
      [euItem.id, euItem],
      [ukItem.id, ukItem],
    ]);
    const mixed = await ordersRepo.createOrder(
      {
        lang: 'az',
        customerName: 'Nigar Mixed',
        phone: '+994501234568',
        contact: '',
        finCode: '1ABC2DE',
        finDeferred: false,
        deliveryMethod: 'pickup',
        address: '',
        customerNote: '',
        items: [
          { id: euItem.id, qty: 1, note: '' },
          { id: ukItem.id, qty: 1, note: '' },
        ],
      },
      lookup,
      defaultSettings,
    );
    expect(mixed.shipmentsCount).toBe(2);

    const shpRows = await dbMod.client.execute(
      'SELECT id, parcel_type, warehouse FROM order_shipments WHERE order_id = ?',
      [mixed.id],
    );
    const deShp = shpRows.rows.find((r) => r.warehouse === 'DE');
    const ukShp = shpRows.rows.find((r) => r.warehouse === 'UK');
    expect(deShp).toBeTruthy();
    expect(ukShp).toBeTruthy();

    // Updating the EU/DE shipment of a mixed EU+UK order must succeed without false GB->DE Zoll rejection
    const okDe = await ordersRepo.updateOrderShipment({
      shipmentId: String(deShp!.id),
      cargoCompany: 'Aser',
      cargoTrackingId: 'DE-MIX-1',
      status: 'at_warehouse',
      cargoFeeAzn: 5,
      batchCode: 'DE-MIX-WAVE',
      note: 'DE anbara çatdı',
      actorName: 'Owner',
    });
    expect(okDe).toBe(true);

    const bulkDe = await ordersRepo.bulkAdvanceShipments({
      shipmentIds: [String(deShp!.id)],
      targetStatus: 'in_transit',
      actorName: 'Owner',
    });
    expect(bulkDe.updatedCount).toBe(1);

    // Tampered UK item routed to DE alone must STILL be rejected
    await dbMod.client.execute({
      sql: 'UPDATE order_shipments SET warehouse = ? WHERE id = ?',
      args: ['DE', String(ukShp!.id)],
    });
    await expect(
      ordersRepo.bulkAdvanceShipments({
        shipmentIds: [String(ukShp!.id)],
        targetStatus: 'in_transit',
        actorName: 'Owner',
      }),
    ).rejects.toThrow('zoll_routing_forbidden');

    const map = await ordersRepo.listOrderNotificationsByOrderIds([mixed.id]);
    expect((map.get(mixed.id) ?? []).length).toBeGreaterThanOrEqual(2);
  });
});
