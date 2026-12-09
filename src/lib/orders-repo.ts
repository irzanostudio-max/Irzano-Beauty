import { randomBytes } from 'node:crypto';
import { asc, desc, eq, sql } from 'drizzle-orm';
import { db, ensureReady } from '../db';
import { analyticsEvents, orderEvents, orderItems, orderShipments, orders, priceInquiries, products } from '../db/schema';
import {
  buildOrderPlan,
  normalizeAzPhone,
  normalizeFinCode,
  type CargoCompany,
  type CheckoutInput,
  type OrderableProduct,
  type ShipmentStatus,
} from './checkout';
import { invalidateLiveCatalogCache } from './live-catalog';
import type { SiteSettings } from './settings-repo';

export type OrderRow = typeof orders.$inferSelect;
export type OrderItemRow = typeof orderItems.$inferSelect;
export type OrderShipmentRow = typeof orderShipments.$inferSelect;
export type OrderEventRow = typeof orderEvents.$inferSelect;
export type PriceInquiryRow = typeof priceInquiries.$inferSelect;

function uid(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}${randomBytes(4).toString('hex')}`;
}

function trackingCode(prefix = 'IRZ'): string {
  const num = randomBytes(3).readUIntBE(0, 3) % 900000 + 100000;
  return `${prefix}-${num}`;
}

export interface CreatedOrderResult {
  readonly id: string;
  readonly code: string;
  readonly totalMinAzn: number;
  readonly totalMaxAzn: number;
  readonly crossBorderUsd: number;
  readonly unpricedCount: number;
  readonly exceedsCustomsLimit: boolean;
  readonly shipmentsCount: number;
}

export async function createOrder(
  input: CheckoutInput,
  catalogLookup: ReadonlyMap<string, OrderableProduct>,
  siteSettings: SiteSettings,
): Promise<CreatedOrderResult> {
  await ensureReady();
  const normalizedPhone = normalizeAzPhone(input.phone);
  if (!normalizedPhone) throw new Error('invalid_phone');

  const resolvedLines: Array<{ product: OrderableProduct; qty: number; note: string }> = [];
  for (const line of input.items) {
    const product = catalogLookup.get(line.id);
    if (!product) throw new Error(`unknown_product:${line.id}`);
    resolvedLines.push({ product, qty: line.qty, note: line.note });
  }

  const plan = buildOrderPlan(resolvedLines, siteSettings.usdAzn, siteSettings.customsFreeLimitUsd);
  const fin = normalizeFinCode(input.finCode);
  if (plan.requiresFin && !input.finDeferred && fin.length !== 7) {
    throw new Error('fin_required');
  }
  if (input.deliveryMethod === 'courier' && input.address.trim().length < 5) {
    throw new Error('address_required');
  }

  const now = Date.now();
  const id = uid('ord');
  const code = trackingCode('IRZ');
  const dutyAzn = plan.exceedsCustomsLimit
    ? Math.round((plan.crossBorderUsd - siteSettings.customsFreeLimitUsd) * siteSettings.usdAzn * siteSettings.customsDutyRate * 100) / 100
    : 0;

  await db.insert(orders).values({
    id,
    code,
    status: 'received',
    lang: input.lang,
    customerName: input.customerName.trim(),
    phone: normalizedPhone,
    contact: input.contact.trim(),
    finCode: fin.length === 7 ? fin : null,
    deliveryMethod: input.deliveryMethod,
    addressJson: JSON.stringify({
      address: input.address.trim(),
      customerNote: input.customerNote.trim(),
      bakuHub: siteSettings.bakuHubAddress,
      finDeferred: Boolean(plan.requiresFin && input.finDeferred && fin.length !== 7),
    }),
    totalMinAzn: plan.totalMinAzn,
    totalMaxAzn: plan.totalMaxAzn,
    cargoFeeAzn: 0,
    usdTotal: plan.crossBorderUsd,
    dutyAzn,
    paymentMode: siteSettings.paymentMode,
    paymentStatus: 'pending',
    createdAt: now,
    updatedAt: now,
  });

  let touchedBakuStock = false;
  for (const { product, qty, note } of resolvedLines) {
    await db.insert(orderItems).values({
      id: uid('oi'),
      orderId: id,
      productId: product.id,
      brandSnapshot: product.brand,
      nameSnapshot: product.name,
      qty,
      note,
      priceMinSnapshot: product.priceMin,
      priceMaxSnapshot: product.priceMax,
      sourceCountry: product.sourceCountry,
      cargoClass: product.cargoClass,
      fulfillmentMode: product.fulfillmentMode,
      weightGrams: product.weightGrams,
    });
    if (product.fulfillmentMode === 'baku_stock') {
      touchedBakuStock = true;
      await db
        .update(products)
        .set({ bakuStockQty: sql`MAX(0, ${products.bakuStockQty} - ${qty})`, updatedAt: now })
        .where(eq(products.id, product.id));
    }
  }
  if (touchedBakuStock) invalidateLiveCatalogCache();

  for (const s of plan.shipments) {
    const isBaku = s.warehouse === 'BAKU';
    await db.insert(orderShipments).values({
      id: uid('shp'),
      orderId: id,
      parcelType: s.parcelType,
      warehouse: s.warehouse,
      cargoCompany: isBaku ? 'Baku_Local' : '',
      cargoTrackingId: '',
      status: isBaku ? 'at_baku_hub' : 'pending_buy',
      cargoFeeAzn: 0,
      etaText: s.etaText,
      note: '',
      updatedAt: now,
    });
  }

  await db.insert(orderEvents).values({
    id: uid('ev'),
    orderId: id,
    type: 'received',
    note: `Sifariş qəbul edildi (${plan.shipments.length} bağlama qrupu).`,
    trackingId: null,
    cargoCompany: null,
    createdAt: now,
    createdBy: 'customer',
  });

  await db.insert(analyticsEvents).values({
    id: uid('an'),
    type: 'order_created',
    productId: null,
    path: '/checkout',
    createdAt: now,
    metaJson: JSON.stringify({ code, shipments: plan.shipments.length, usdTotal: plan.crossBorderUsd }),
  });

  return {
    id,
    code,
    totalMinAzn: plan.totalMinAzn,
    totalMaxAzn: plan.totalMaxAzn,
    crossBorderUsd: plan.crossBorderUsd,
    unpricedCount: plan.unpricedCount,
    exceedsCustomsLimit: plan.exceedsCustomsLimit,
    shipmentsCount: plan.shipments.length,
  };
}

export interface TrackedOrderView {
  readonly code: string;
  readonly status: string;
  readonly customerName: string;
  readonly maskedFin: string | null;
  readonly deliveryMethod: string;
  readonly totalMinAzn: number;
  readonly totalMaxAzn: number;
  readonly usdTotal: number;
  readonly paymentStatus: string;
  readonly createdAt: number;
  readonly items: readonly OrderItemRow[];
  readonly shipments: readonly OrderShipmentRow[];
  readonly events: readonly OrderEventRow[];
}

/** Public tracker lookup: requires exact order code + last 4 phone digits to protect customer PII. */
export async function trackOrder(codeRaw: string, phoneLast4Raw: string): Promise<TrackedOrderView | null> {
  await ensureReady();
  const code = codeRaw.trim().toUpperCase();
  const last4 = phoneLast4Raw.replace(/\D/g, '').slice(-4);
  if (!code || last4.length !== 4) return null;

  const [order] = await db.select().from(orders).where(eq(orders.code, code)).limit(1);
  if (!order) return null;
  const orderDigits = order.phone.replace(/\D/g, '');
  if (!orderDigits.endsWith(last4)) return null;

  const [items, shipments, events] = await Promise.all([
    db.select().from(orderItems).where(eq(orderItems.orderId, order.id)),
    db.select().from(orderShipments).where(eq(orderShipments.orderId, order.id)).orderBy(asc(orderShipments.parcelType)),
    db.select().from(orderEvents).where(eq(orderEvents.orderId, order.id)).orderBy(desc(orderEvents.createdAt)),
  ]);

  return {
    code: order.code,
    status: order.status,
    customerName: order.customerName,
    maskedFin: order.finCode ? `***${order.finCode.slice(-4)}` : null,
    deliveryMethod: order.deliveryMethod,
    totalMinAzn: order.totalMinAzn,
    totalMaxAzn: order.totalMaxAzn,
    usdTotal: order.usdTotal,
    paymentStatus: order.paymentStatus,
    createdAt: order.createdAt,
    items,
    shipments,
    events,
  };
}

export async function listAdminOrders(): Promise<
  Array<{ order: OrderRow; shipments: OrderShipmentRow[]; items: OrderItemRow[] }>
> {
  await ensureReady();
  const [allOrders, allShipments, allItems] = await Promise.all([
    db.select().from(orders).orderBy(desc(orders.createdAt)),
    db.select().from(orderShipments),
    db.select().from(orderItems),
  ]);
  const shipMap = new Map<string, OrderShipmentRow[]>();
  for (const s of allShipments) shipMap.set(s.orderId, [...(shipMap.get(s.orderId) ?? []), s]);
  const itemMap = new Map<string, OrderItemRow[]>();
  for (const i of allItems) itemMap.set(i.orderId, [...(itemMap.get(i.orderId) ?? []), i]);
  return allOrders.map((order) => ({
    order,
    shipments: shipMap.get(order.id) ?? [],
    items: itemMap.get(order.id) ?? [],
  }));
}

function safeReceiptUrl(raw: string): string {
  const s = raw.trim();
  if (!s) return '';
  if (s.startsWith('/media/')) return s;
  try {
    const parsed = new URL(s);
    if (parsed.protocol === 'https:') return parsed.href;
  } catch {
    // Reject malformed or non-HTTPS schemes such as javascript: or data:.
  }
  return '';
}

export async function updateOrderShipment(input: {
  shipmentId: string;
  cargoCompany: CargoCompany | '';
  cargoTrackingId: string;
  status: ShipmentStatus;
  cargoFeeAzn: number;
  batchCode?: string;
  receiptUrl?: string;
  note: string;
  actorName: string;
}): Promise<boolean> {
  await ensureReady();
  const [existing] = await db.select().from(orderShipments).where(eq(orderShipments.id, input.shipmentId)).limit(1);
  if (!existing) return false;
  const now = Date.now();
  const cleanBatch = input.batchCode !== undefined ? input.batchCode.trim().slice(0, 80) : existing.batchCode;
  const cleanReceipt = input.receiptUrl !== undefined ? safeReceiptUrl(input.receiptUrl) : existing.receiptUrl;
  await db
    .update(orderShipments)
    .set({
      cargoCompany: input.cargoCompany,
      cargoTrackingId: input.cargoTrackingId.trim(),
      status: input.status,
      cargoFeeAzn: Math.max(0, input.cargoFeeAzn),
      batchCode: cleanBatch,
      receiptUrl: cleanReceipt,
      note: input.note.trim(),
      updatedAt: now,
    })
    .where(eq(orderShipments.id, input.shipmentId));

  // Derive top-level order status cleanly from all shipments under this order.
  const siblings = await db.select().from(orderShipments).where(eq(orderShipments.orderId, existing.orderId));
  const allDelivered = siblings.every((s) => s.status === 'delivered');
  const anyCustoms = siblings.some((s) => s.status === 'customs_ready');
  const anyHub = siblings.some((s) => s.status === 'at_baku_hub' || s.status === 'out_for_delivery');
  const orderStatus = allDelivered
    ? 'delivered'
    : anyCustoms
      ? 'customs_ready'
      : anyHub
        ? 'ready_in_baku'
        : 'processing';
  const totalCargo = siblings.reduce((sum, s) => sum + (s.cargoFeeAzn || 0), 0);

  await db
    .update(orders)
    .set({ status: orderStatus, cargoFeeAzn: totalCargo, updatedAt: now })
    .where(eq(orders.id, existing.orderId));

  await db.insert(orderEvents).values({
    id: uid('ev'),
    orderId: existing.orderId,
    type: input.status,
    note: input.note.trim() || `${existing.parcelType}: ${input.status}`,
    trackingId: input.cargoTrackingId.trim() || null,
    cargoCompany: input.cargoCompany || null,
    createdAt: now,
    createdBy: input.actorName,
  });

  return true;
}

export async function updateOrderPaymentStatus(orderId: string, paymentStatus: 'pending' | 'paid' | 'refunded'): Promise<boolean> {
  await ensureReady();
  const [existing] = await db.select().from(orders).where(eq(orders.id, orderId)).limit(1);
  if (!existing) return false;
  await db.update(orders).set({ paymentStatus, updatedAt: Date.now() }).where(eq(orders.id, orderId));
  return true;
}

function csvCell(val: string | number | null | undefined): string {
  const s = String(val ?? '');
  const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

/** Generates a CSV Cargo Manifest for corporate cargo upload (Aser, Colibri, Expargo, Postlink, KoliPlus). */
export function buildCargoManifestCsv(
  rows: ReadonlyArray<{ order: OrderRow; shipments: OrderShipmentRow[]; items: OrderItemRow[] }>,
): string {
  const header = [
    'OrderCode',
    'CustomerName',
    'FIN',
    'Phone',
    'DeliveryMethod',
    'Warehouse',
    'ParcelType',
    'CargoCompany',
    'TrackingID',
    'ShipmentStatus',
    'ItemsSummary',
    'TotalQty',
    'OrderValueAZN',
    'OrderValueUSD',
  ].join(',');

  const lines = [header];
  for (const { order, shipments, items } of rows) {
    for (const s of shipments) {
      if (s.warehouse === 'BAKU') continue;
      const matchingItems = items.filter((it) => {
        if (s.parcelType === 'uk_dry' || s.parcelType === 'uk_liquid') return it.sourceCountry === 'GB';
        if (s.parcelType === 'eu_liquid') return it.sourceCountry !== 'GB' && it.cargoClass === 'perfume_aerosol_liquid';
        return it.sourceCountry !== 'GB' && it.cargoClass !== 'perfume_aerosol_liquid' && it.fulfillmentMode !== 'baku_stock';
      });
      const summary = matchingItems.map((it) => `${it.brandSnapshot} ${it.nameSnapshot} x${it.qty}`).join('; ');
      const qty = matchingItems.reduce((sum, it) => sum + it.qty, 0);
      lines.push(
        [
          csvCell(order.code),
          csvCell(order.customerName),
          csvCell(order.finCode ?? ''),
          csvCell(order.phone),
          csvCell(order.deliveryMethod),
          csvCell(s.warehouse),
          csvCell(s.parcelType),
          csvCell(s.cargoCompany),
          csvCell(s.cargoTrackingId),
          csvCell(s.status),
          csvCell(summary),
          csvCell(qty),
          csvCell(order.totalMaxAzn),
          csvCell(order.usdTotal),
        ].join(','),
      );
    }
  }
  return `\uFEFF${lines.join('\r\n')}`;
}

export async function createPriceInquiry(input: {
  productId: string;
  productName: string;
  customerName: string;
  phone: string;
  note: string;
}): Promise<{ id: string; code: string }> {
  await ensureReady();
  const phone = normalizeAzPhone(input.phone);
  if (!phone) throw new Error('invalid_phone');
  const now = Date.now();
  const id = uid('inq');
  const code = trackingCode('IRZ-Q');
  await db.insert(priceInquiries).values({
    id,
    code,
    productId: input.productId,
    productName: input.productName,
    customerName: input.customerName.trim(),
    phone,
    note: input.note.trim(),
    status: 'new',
    quotedPriceAzn: null,
    createdAt: now,
    updatedAt: now,
  });
  return { id, code };
}

export async function listPriceInquiries(): Promise<PriceInquiryRow[]> {
  await ensureReady();
  return db.select().from(priceInquiries).orderBy(desc(priceInquiries.createdAt));
}

export async function updatePriceInquiryStatus(input: {
  id: string;
  status: 'new' | 'quoted' | 'closed';
  quotedPriceAzn: number | null;
}): Promise<boolean> {
  await ensureReady();
  const [existing] = await db.select().from(priceInquiries).where(eq(priceInquiries.id, input.id)).limit(1);
  if (!existing) return false;
  await db
    .update(priceInquiries)
    .set({
      status: input.status,
      quotedPriceAzn: input.quotedPriceAzn !== null && input.quotedPriceAzn > 0 ? input.quotedPriceAzn : null,
      updatedAt: Date.now(),
    })
    .where(eq(priceInquiries.id, input.id));
  return true;
}
