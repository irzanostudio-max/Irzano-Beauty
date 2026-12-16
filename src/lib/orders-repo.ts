import { createHash, randomBytes } from 'node:crypto';
import { and, asc, desc, eq, gte, inArray, ne, sql } from 'drizzle-orm';
import { db, ensureReady } from '../db';
import { analyticsEvents, orderEvents, orderItems, orderNotifications, orderShipments, orders, priceInquiries, products } from '../db/schema';
import {
  assertValidWarehouseRouting,
  buildOrderPlan,
  classifyParcel,
  isValidFinCode,
  normalizeAzPhone,
  normalizeFinCode,
  type CargoCompany,
  type CheckoutInput,
  type OrderableProduct,
  type ShipmentStatus,
} from './checkout';
import { invalidateLiveCatalogCache } from './live-catalog';
import { emitOrderNotification } from './notifications';
import { findPickupPoint } from './pickup-network';
import { parseDetailedVariants } from './product-variants';
import { computeLocalDeliveryFee, evaluatePromoDiscount } from './promo';
import type { SiteSettings } from './settings-repo';
import type { Lang } from './types';

export type OrderRow = typeof orders.$inferSelect;
export type OrderItemRow = typeof orderItems.$inferSelect;
export type OrderShipmentRow = typeof orderShipments.$inferSelect;
export type OrderEventRow = typeof orderEvents.$inferSelect;
export type OrderNotificationRow = typeof orderNotifications.$inferSelect;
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
  readonly gatewayPending: boolean;
}

/** Minor-rounding tolerance when checking a client-chosen variant price against the authoritative range. */
const VARIANT_PRICE_EPSILON = 0.000001;

export interface AuthoritativePriceSource {
  readonly priceMin: number | null;
  readonly priceMax: number | null;
  readonly priceText: string;
  readonly volume: string;
  readonly summaryAz: string;
}

/**
 * Resolves the authoritative price for an order line. The charge is **always** derived from the
 * catalog, never from the client.
 * - Unpriced product (priceMin null): stays an inquiry; a price is never invented.
 * - Chosen variant: when the line's `note` matches a priced option parsed from the authoritative
 *   `priceText`/`volume`/summary (the same `parseDetailedVariants` the product page uses), that
 *   variant's exact catalog price is charged — so basket, order line and payment agree on the real
 *   per-variant price rather than a client-supplied number.
 * - No variant match: the product-level range stands (single price ⇒ exact; range ⇒ conservative max).
 * - A client-supplied price outside the resolved authoritative bounds means a stale or tampered
 *   basket and is rejected.
 */
export function resolveLinePrice(
  source: AuthoritativePriceSource,
  note: string,
  clientMin: number | undefined,
  clientMax: number | undefined,
  id: string,
): { min: number | null; max: number | null } {
  if (source.priceMin === null) {
    if (clientMin !== undefined || clientMax !== undefined) throw new Error(`invalid_variant_price:${id}`);
    return { min: null, max: null };
  }
  let authMin = source.priceMin;
  let authMax = source.priceMax ?? source.priceMin;

  const label = note.trim();
  if (label) {
    const options = parseDetailedVariants(source.priceText, source.volume, source.summaryAz);
    const matched = options.find((v) => v.label === label);
    if (!matched && options.length && (clientMin !== undefined || clientMax !== undefined)) {
      throw new Error(`invalid_variant_price:${id}`);
    }
    if (matched && matched.priceMin !== null) {
      authMin = matched.priceMin;
      authMax = matched.priceMax ?? matched.priceMin;
    }
  }

  if (
    (clientMax !== undefined && clientMin === undefined) ||
    (clientMin !== undefined &&
      (Math.abs(clientMin - authMin) > VARIANT_PRICE_EPSILON ||
       Math.abs((clientMax ?? clientMin) - authMax) > VARIANT_PRICE_EPSILON))
  ) throw new Error(`invalid_variant_price:${id}`);
  return { min: authMin, max: authMax };
}

function transientWriteConflict(err: unknown): boolean {
  const message = [err, err instanceof Error ? err.cause : null].map(String).join(' ');
  return /SQLITE_BUSY|database is locked|write conflict|UNIQUE constraint failed: orders.code/i.test(message);
}

/** Replays the already-stored order for a repeated idempotency key instead of creating a duplicate. */
async function existingOrderResult(key: string, digest: string, customsFreeLimitUsd: number): Promise<CreatedOrderResult | null> {
  const [order] = await db.select().from(orders).where(eq(orders.idempotencyKey, key)).limit(1);
  if (!order) return null;
  if (order.requestHash !== digest) throw new Error('idempotency_conflict');
  const [{ unpriced }] = await db
    .select({ unpriced: sql<number>`count(case when ${orderItems.priceMinSnapshot} is null then 1 end)` })
    .from(orderItems)
    .where(eq(orderItems.orderId, order.id));
  const [{ shipments }] = await db
    .select({ shipments: sql<number>`count(*)` })
    .from(orderShipments)
    .where(eq(orderShipments.orderId, order.id));
  return {
    id: order.id,
    code: order.code,
    totalMinAzn: order.totalMinAzn,
    totalMaxAzn: order.totalMaxAzn,
    crossBorderUsd: order.usdTotal,
    unpricedCount: Number(unpriced) || 0,
    exceedsCustomsLimit: order.usdTotal > customsFreeLimitUsd,
    shipmentsCount: Number(shipments) || 0,
    gatewayPending: order.paymentMode === 'gateway' && order.paymentStatus === 'pending',
  };
}

/**
 * Creates an order as one all-or-nothing transaction.
 *
 * Three integrity guarantees the previous version lacked:
 *  - **Atomicity**: order, items, shipments, events and the stock decrement all commit together or
 *    not at all, so a mid-way failure never leaves a half-written order.
 *  - **No oversell**: Baku stock is reserved with a conditional `qty -= n WHERE qty >= n`; the row
 *    that can no longer satisfy its quantity loses, so two orders for the last unit cannot both win.
 *  - **Idempotency**: a repeated `idempotencyKey` returns the first order rather than a duplicate.
 *
 * Price, status and stock are re-read from the DB inside the transaction (not the 30s-cached catalog),
 * and any client-chosen variant price is re-validated against the authoritative range before it can
 * reach the order line or the payment amount.
 */
// Keep one local writer per process. Database constraints still arbitrate between instances.
type OrderCreateExtras = 'finForeignResident' | 'city' | 'rayon' | 'addressTitle' | 'pickupPointId' | 'pickupCity' | 'promoCode' | 'phoneVerified';
export type CreateOrderInput = Omit<CheckoutInput, OrderCreateExtras> & Partial<Pick<CheckoutInput, OrderCreateExtras>>;

let writer = Promise.resolve();
export function createOrder(
  input: CreateOrderInput,
  catalogLookup: ReadonlyMap<string, OrderableProduct>,
  siteSettings: SiteSettings,
  customerId: string | null = null,
): Promise<CreatedOrderResult> {
  const result = writer.then(() => persistOrder(input, catalogLookup, siteSettings, customerId));
  writer = result.then(() => undefined, () => undefined);
  return result;
}

async function persistOrder(
  input: CreateOrderInput,
  catalogLookup: ReadonlyMap<string, OrderableProduct>,
  siteSettings: SiteSettings,
  customerId: string | null = null,
): Promise<CreatedOrderResult> {
  await ensureReady();
  const normalizedPhone = normalizeAzPhone(input.phone);
  if (!normalizedPhone) throw new Error('invalid_phone');
  if (input.deliveryMethod === 'courier' && input.address.trim().length < 5) {
    throw new Error('address_required');
  }

  // checkoutInputSchema strips unknowns and emits a stable property order.
  const idempotencyKey = input.idempotencyKey?.trim() || null;
  const digest = createHash('sha256').update(JSON.stringify({ ...input, phone: normalizedPhone, customerId: customerId ?? undefined })).digest('hex');
  const replay = () => idempotencyKey
    ? existingOrderResult(idempotencyKey, digest, siteSettings.customsFreeLimitUsd)
    : null;
  const prior = await replay();
  if (prior) return prior;

  // Resolve display metadata (brand/name) up front; price, status and stock are authoritative in the tx.
  const resolvedLines = input.items.map((line) => {
    const product = catalogLookup.get(line.id);
    if (!product) throw new Error(`unknown_product:${line.id}`);
    return { product, line };
  });


  const fin = normalizeFinCode(input.finCode);
  const ids = [...new Set(resolvedLines.map((r) => r.line.id))];
  const now = Date.now();
  const id = uid('ord');
  let code = trackingCode('IRZ');
  let touchedBakuStock = false;

  const run = (): Promise<CreatedOrderResult> =>
    db.transaction(async (tx) => {
      // Authoritative, order-time snapshot of every line's status, price and stock.
      const liveRows = await tx
        .select({
          id: products.id,
          status: products.status,
          priceMin: products.priceMin,
          priceMax: products.priceMax,
          priceText: products.priceText,
          volume: products.volume,
          summaryAz: products.summaryAz,
          fulfillmentMode: products.fulfillmentMode,
          bakuStockQty: products.bakuStockQty,
          sourceCountry: products.sourceCountry,
          cargoClass: products.cargoClass,
          weightGrams: products.weightGrams,
        })
        .from(products)
        .where(inArray(products.id, ids));
      const live = new Map(liveRows.map((r) => [r.id, r]));

      const planLines: Array<{ product: OrderableProduct; qty: number; note: string }> = [];
      const bakuReserve = new Map<string, number>();

      for (const { product, line } of resolvedLines) {
        const row = live.get(line.id);
        if (!row || row.status !== 'published') throw new Error(`unavailable_product:${line.id}`);
        if (line.quotedUnpriced && row.priceMin !== null) throw new Error(`invalid_variant_price:${line.id}`);
        const { min, max } = resolveLinePrice(
          {
            priceMin: row.priceMin,
            priceMax: row.priceMax,
            priceText: row.priceText,
            volume: row.volume,
            summaryAz: row.summaryAz,
          },
          line.note,
          line.unitPriceMin,
          line.unitPriceMax,
          line.id,
        );
        planLines.push({
          product: {
            id: product.id,
            brand: product.brand,
            name: product.name,
            priceMin: min,
            priceMax: max,
            fulfillmentMode: row.fulfillmentMode,
            sourceCountry: row.sourceCountry,
            cargoClass: row.cargoClass,
            weightGrams: row.weightGrams,
          },
          qty: line.qty,
          note: line.note,
        });
        if (row.fulfillmentMode === 'baku_stock') {
          bakuReserve.set(line.id, (bakuReserve.get(line.id) ?? 0) + line.qty);
        }
      }

      const plan = buildOrderPlan(planLines, siteSettings.usdAzn, siteSettings.customsFreeLimitUsd, input.lang);
      const validFin = isValidFinCode(fin, Boolean(input.finForeignResident));
      if (plan.requiresFin && !input.finDeferred && !validFin) throw new Error('fin_required');

      // Conditional reserve: the row that can no longer cover its quantity affects zero rows and loses.
      for (const [pid, qty] of bakuReserve) {
        const res = await tx
          .update(products)
          .set({ bakuStockQty: sql`${products.bakuStockQty} - ${qty}`, updatedAt: now })
          .where(and(eq(products.id, pid), eq(products.fulfillmentMode, 'baku_stock'), gte(products.bakuStockQty, qty)));
        if (res.rowsAffected !== 1) throw new Error(`insufficient_stock:${pid}`);
        touchedBakuStock = true;
      }

      const promoEval = input.promoCode
        ? evaluatePromoDiscount(input.promoCode, plan.totalMaxAzn, siteSettings.promoRules)
        : { valid: false, code: '', discountPct: 0, discountAzn: 0, reason: 'empty' as const };
      const discountRatio = promoEval.valid && promoEval.discountPct > 0 ? 1 - promoEval.discountPct / 100 : 1;
      const netMinAzn = Math.max(0, Math.round(plan.totalMinAzn * discountRatio * 100) / 100);
      const netMaxAzn = Math.max(0, Math.round(plan.totalMaxAzn * discountRatio * 100) / 100);
      const discountAzn = Math.max(0, Math.round((plan.totalMaxAzn - netMaxAzn) * 100) / 100);
      const deliverySummary = computeLocalDeliveryFee({
        deliveryMethod: input.deliveryMethod,
        subtotalAzn: netMaxAzn,
        courierBaseFeeAzn: siteSettings.courierBaseFeeAzn,
        freeCourierThresholdAzn: siteSettings.freeCourierThresholdAzn,
      });
      const savingsAzn = Math.round((discountAzn + deliverySummary.deliverySavingsAzn) * 100) / 100;
      const pickupPoint = input.pickupPointId
        ? findPickupPoint(input.pickupPointId, siteSettings.bakuHubAddress)
        : undefined;

      const dutyAzn = plan.exceedsCustomsLimit
        ? Math.round((plan.crossBorderUsd - siteSettings.customsFreeLimitUsd) * siteSettings.usdAzn * siteSettings.customsDutyRate * 100) / 100
        : 0;

      const gatewayPending = siteSettings.paymentMode === 'gateway' && !plan.unpricedCount &&
        netMinAzn > 0 && netMinAzn === netMaxAzn;
      await tx.insert(orders).values({
        customerId,
        id,
        code,
        status: 'received',
        lang: input.lang,
        customerName: input.customerName.trim(),
        phone: normalizedPhone,
        contact: input.contact.trim(),
        finCode: validFin ? fin : null,
        deliveryMethod: input.deliveryMethod,
        addressJson: JSON.stringify({
          address: input.address.trim(),
          city: input.city?.trim() || '',
          rayon: input.rayon?.trim() || '',
          addressTitle: input.addressTitle?.trim() || '',
          pickupPointId: pickupPoint?.id ?? (input.pickupPointId?.trim() || ''),
          pickupPointLabel: pickupPoint?.name[input.lang] ?? '',
          pickupCity: input.pickupCity?.trim() || pickupPoint?.cityLabel[input.lang] || '',
          phoneVerified: Boolean(input.phoneVerified),
          promoCode: promoEval.valid ? promoEval.code : '',
          discountPct: promoEval.valid ? promoEval.discountPct : 0,
          discountAzn,
          shippingFeeAzn: deliverySummary.chargedFeeAzn,
          savingsAzn,
          customerNote: input.customerNote.trim(),
          bakuHub: siteSettings.bakuHubAddress,
          finDeferred: Boolean(plan.requiresFin && input.finDeferred && !validFin),
          finForeignResident: Boolean(input.finForeignResident),
        }),
        totalMinAzn: netMinAzn,
        totalMaxAzn: netMaxAzn,
        cargoFeeAzn: deliverySummary.chargedFeeAzn,
        usdTotal: plan.crossBorderUsd,
        dutyAzn,
        paymentMode: gatewayPending ? 'gateway' : 'manual',
        paymentStatus: 'pending',
        idempotencyKey,
        requestHash: idempotencyKey ? digest : null,
        createdAt: now,
        updatedAt: now,
      });

      for (const { product, qty, note } of planLines) {
        await tx.insert(orderItems).values({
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
      }

      for (const s of plan.shipments) {
        for (const line of s.lines) {
          const item = planLines.find((pl) => pl.product.id === line.id)?.product;
          if (item) assertValidWarehouseRouting(item.sourceCountry, s.warehouse);
        }
        const isBaku = s.warehouse === 'BAKU';
        await tx.insert(orderShipments).values({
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

      await tx.insert(orderEvents).values({
        id: uid('ev'),
        orderId: id,
        type: 'received',
        note: `Sifariş qəbul edildi (${plan.shipments.length} bağlama qrupu).`,
        trackingId: null,
        cargoCompany: null,
        createdAt: now,
        createdBy: 'customer',
      });

      await tx.insert(analyticsEvents).values({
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
        totalMinAzn: netMinAzn,
        totalMaxAzn: netMaxAzn,
        crossBorderUsd: plan.crossBorderUsd,
        unpricedCount: plan.unpricedCount,
        exceedsCustomsLimit: plan.exceedsCustomsLimit,
        shipmentsCount: plan.shipments.length,
        gatewayPending,
      };
    });

  for (let attempt = 0; ; attempt++) {
    try {
      const result = await run();
      if (touchedBakuStock) invalidateLiveCatalogCache();
      await emitOrderNotification({
        orderId: result.id,
        orderCode: result.code,
        eventType: 'received',
        lang: input.lang,
      });
      return result;
    } catch (err) {
      // A competing retry may have reserved the last unit before our INSERT.
      const completed = await replay();
      if (completed) return completed;
      if (!transientWriteConflict(err)) throw err;
      if (attempt >= 3) throw new Error('order_busy');
      code = trackingCode('IRZ');
      await new Promise(resolve => setTimeout(resolve, (20 + Math.random() * 20) * 2 ** attempt));
    }
  }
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

/** Tracking requires an order code plus either the authenticated owner or the phone suffix. */
export async function trackOrder(codeRaw: string, phoneLast4Raw: string, customerId?: string): Promise<TrackedOrderView | null> {
  await ensureReady();
  const code = codeRaw.trim().toUpperCase();
  const last4 = phoneLast4Raw.replace(/\D/g, '').slice(-4);
  if (!code || (!customerId && last4.length !== 4)) return null;

  const [order] = await db.select().from(orders).where(eq(orders.code, code)).limit(1);
  if (!order) return null;
  const orderDigits = order.phone.replace(/\D/g, '');
  const owner = customerId && customerId === order.customerId;
  if (!owner && (last4.length !== 4 || !orderDigits.endsWith(last4))) return null;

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

type AdminOrder = { order: OrderRow; shipments: OrderShipmentRow[]; items: OrderItemRow[] };

async function withDetails(rows: OrderRow[]): Promise<AdminOrder[]> {
  const ids = rows.map((row) => row.id);
  if (!ids.length) return [];
  const [shipments, items] = await Promise.all([
    db.select().from(orderShipments).where(inArray(orderShipments.orderId, ids)).orderBy(asc(orderShipments.id)),
    db.select().from(orderItems).where(inArray(orderItems.orderId, ids)).orderBy(asc(orderItems.id)),
  ]);
  const byOrder = new Map<string, AdminOrder>(rows.map((order) => [order.id, { order, shipments: [], items: [] }]));
  for (const shipment of shipments) byOrder.get(shipment.orderId)?.shipments.push(shipment);
  for (const item of items) byOrder.get(item.orderId)?.items.push(item);
  return Array.from(byOrder.values());
}

function pageBounds(requested: number, total: number, size: number) {
  const pages = Math.max(1, Math.ceil(total / size));
  const page = Number.isSafeInteger(requested) ? Math.min(Math.max(requested, 1), pages) : 1;
  return { page, pages, offset: (page - 1) * size };
}

export async function listAdminOrders(
  rawFilter = 'all',
  requested = 1,
  batchCodeFilter = '',
  warehouseFilter = '',
) {
  await ensureReady();
  const filter = rawFilter === 'open' || rawFilter === 'delivered' ? rawFilter : 'all';
  const batchClean = batchCodeFilter.trim();
  const whClean = warehouseFilter.trim().toUpperCase();

  const [{ total, delivered }] = await db.select({
    total: sql<number>`count(*)`,
    delivered: sql<number>`count(case when ${orders.status} = 'delivered' then 1 end)`,
  }).from(orders);
  const counts = { all: total, open: total - delivered, delivered };

  const conds: ReturnType<typeof eq>[] = [];
  if (filter === 'open') conds.push(ne(orders.status, 'delivered'));
  else if (filter === 'delivered') conds.push(eq(orders.status, 'delivered'));

  if (batchClean || whClean) {
    const shpConds: ReturnType<typeof eq>[] = [];
    if (batchClean) shpConds.push(eq(orderShipments.batchCode, batchClean));
    if (whClean) shpConds.push(eq(orderShipments.warehouse, whClean));
    const matchedOrderRows = await db
      .select({ orderId: orderShipments.orderId })
      .from(orderShipments)
      .where(and(...shpConds));
    const matchedIds = [...new Set(matchedOrderRows.map((r) => r.orderId))];
    if (matchedIds.length === 0) {
      return { rows: [], page: 1, pages: 1, counts, filter, batchCode: batchClean, warehouse: whClean };
    }
    conds.push(inArray(orders.id, matchedIds));
  }

  const condition = conds.length > 0 ? and(...conds) : undefined;
  const [{ filteredTotal }] = await db.select({ filteredTotal: sql<number>`count(*)` }).from(orders).where(condition);
  const { page, pages, offset } = pageBounds(requested, Number(filteredTotal ?? 0), 20);
  const rows = await db.select().from(orders).where(condition)
    .orderBy(desc(orders.createdAt), desc(orders.id)).limit(20).offset(offset);
  return { rows: await withDetails(rows), page, pages, counts, filter, batchCode: batchClean, warehouse: whClean };
}

export async function orderSummary() {
  await ensureReady();
  const [summary] = await db.select({
    totalOrders: sql<number>`count(*)`,
    paidCount: sql<number>`count(case when ${orders.paymentStatus} = 'paid' then 1 end)`,
    paidRevenue: sql<number>`total(case when ${orders.paymentStatus} = 'paid' then ${orders.totalMinAzn} end)`,
    gmv: sql<number>`total(${orders.totalMinAzn})`,
    usd: sql<number>`total(${orders.usdTotal})`,
  }).from(orders);
  return summary;
}

/** Keyset paging keeps exports bounded even during new order intake. */
export async function* cargoManifestChunks(options: { includeValue?: boolean } = {}) {
  const includeValue = options.includeValue ?? true;
  await ensureReady();
  yield buildCargoManifestCsv([], true, includeValue);
  let cursor: { createdAt: number; id: string } | undefined;
  for (;;) {
    const batch: OrderRow[] = await db.select().from(orders).where(cursor
      ? sql`(${orders.createdAt}, ${orders.id}) < (${cursor.createdAt}, ${cursor.id})`
      : undefined).orderBy(desc(orders.createdAt), desc(orders.id)).limit(80);
    if (!batch.length) return;
    const chunk = buildCargoManifestCsv(await withDetails(batch), false, includeValue);
    if (chunk) yield '\r\n' + chunk;
    if (batch.length < 80) return;
    const last = batch[batch.length - 1];
    cursor = { createdAt: last.createdAt, id: last.id };
  }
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

async function recomputeParentOrder(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  orderId: string,
  now: number,
) {
  const siblings = await tx.select().from(orderShipments).where(eq(orderShipments.orderId, orderId));
  const allDelivered = siblings.every((s) => s.status === 'delivered');
  const anyCustoms = siblings.some((s) => s.status === 'customs_ready');
  const allAtDestination = siblings.every(
    (s) => s.status === 'delivered' || s.status === 'at_baku_hub' || s.status === 'out_for_delivery',
  );
  const orderStatus = allDelivered
    ? 'delivered'
    : anyCustoms
      ? 'customs_ready'
      : allAtDestination
        ? 'ready_in_baku'
        : 'processing';
  const totalCargo = siblings.reduce((sum, s) => sum + (s.cargoFeeAzn || 0), 0);

  await tx
    .update(orders)
    .set({ status: orderStatus, cargoFeeAzn: totalCargo, updatedAt: now })
    .where(eq(orders.id, orderId));
}

/** Validates warehouse Zoll compliance against the items assigned to a specific shipment parcel. */
function assertShipmentItemsRouting(
  items: readonly OrderItemRow[],
  shipment: Pick<OrderShipmentRow, 'parcelType' | 'warehouse'>,
): void {
  if (shipment.warehouse === 'BAKU') return;
  const nonBaku = items.filter((it) => it.fulfillmentMode !== 'baku_stock');
  const parcelItems = nonBaku.filter((it) => classifyParcel(it).parcelType === shipment.parcelType);
  const targets = parcelItems.length > 0 ? parcelItems : nonBaku;
  for (const it of targets) {
    assertValidWarehouseRouting(it.sourceCountry, shipment.warehouse);
  }
}

export async function listOrderNotificationsByOrderIds(
  orderIds: readonly string[],
  limitPerOrder = 5,
): Promise<Map<string, OrderNotificationRow[]>> {
  const map = new Map<string, OrderNotificationRow[]>();
  const cleanIds = [...new Set(orderIds.map((id) => id.trim()).filter(Boolean))];
  if (!cleanIds.length) return map;
  await ensureReady();
  const rows = await db
    .select()
    .from(orderNotifications)
    .where(inArray(orderNotifications.orderId, cleanIds))
    .orderBy(desc(orderNotifications.createdAt), desc(orderNotifications.id));
  for (const row of rows) {
    const list = map.get(row.orderId) ?? [];
    if (list.length < limitPerOrder) {
      list.push(row);
      map.set(row.orderId, list);
    }
  }
  return map;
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
  const outcome = await db.transaction(async (tx) => {
    const [existing] = await tx.select().from(orderShipments).where(eq(orderShipments.id, input.shipmentId)).limit(1);
    if (!existing) return null;
    const [orderRow] = await tx.select().from(orders).where(eq(orders.id, existing.orderId)).limit(1);
    const items = await tx.select().from(orderItems).where(eq(orderItems.orderId, existing.orderId));
    assertShipmentItemsRouting(items, existing);

    const now = Date.now();
    const cleanBatch = input.batchCode !== undefined ? input.batchCode.trim().slice(0, 80) : existing.batchCode;
    const cleanReceipt = input.receiptUrl !== undefined ? safeReceiptUrl(input.receiptUrl) : existing.receiptUrl;
    await tx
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

    await recomputeParentOrder(tx, existing.orderId, now);

    await tx.insert(orderEvents).values({
      id: uid('ev'),
      orderId: existing.orderId,
      type: input.status,
      note: input.note.trim() || `${existing.parcelType}: ${input.status}`,
      trackingId: input.cargoTrackingId.trim() || null,
      cargoCompany: input.cargoCompany || null,
      createdAt: now,
      createdBy: input.actorName,
    });

    return {
      orderId: existing.orderId,
      orderCode: orderRow?.code ?? '',
      lang: (orderRow?.lang === 'ru' || orderRow?.lang === 'en' ? orderRow.lang : 'az') as Lang,
    };
  });
  if (!outcome) return false;
  await emitOrderNotification({
    orderId: outcome.orderId,
    orderCode: outcome.orderCode,
    eventType: input.status,
    trackingId: input.cargoTrackingId.trim() || null,
    cargoCompany: input.cargoCompany || null,
    lang: outcome.lang,
  });
  return true;
}

export async function bulkAdvanceShipments(input: {
  shipmentIds?: readonly string[];
  batchCodeFilter?: string;
  warehouseFilter?: string;
  targetStatus: ShipmentStatus;
  note?: string;
  actorName: string;
}): Promise<{ updatedCount: number; orderCodes: string[] }> {
  await ensureReady();
  const ids = (input.shipmentIds ?? []).map((s) => s.trim()).filter(Boolean);
  const batchCode = (input.batchCodeFilter ?? '').trim();
  const warehouse = (input.warehouseFilter ?? '').trim().toUpperCase();

  if (ids.length === 0 && !batchCode && !warehouse) {
    throw new Error('batch_scope_required');
  }

  const notifyQueue: Array<{
    orderId: string;
    orderCode: string;
    trackingId: string | null;
    cargoCompany: string | null;
    lang: Lang;
  }> = [];

  const result = await db.transaction(async (tx) => {
    const conds: ReturnType<typeof eq>[] = [];
    if (ids.length > 0) conds.push(inArray(orderShipments.id, ids));
    if (batchCode) conds.push(eq(orderShipments.batchCode, batchCode));
    if (warehouse) conds.push(eq(orderShipments.warehouse, warehouse));

    const targets = await tx.select().from(orderShipments).where(and(...conds));
    if (targets.length === 0) return { updatedCount: 0, orderCodes: [] as string[] };

    const affectedOrderIds = [...new Set(targets.map((t) => t.orderId))];
    const [orderRows, itemRows] = await Promise.all([
      tx.select().from(orders).where(inArray(orders.id, affectedOrderIds)),
      tx.select().from(orderItems).where(inArray(orderItems.orderId, affectedOrderIds)),
    ]);
    const orderMap = new Map(orderRows.map((o) => [o.id, o]));
    const itemsByOrder = new Map<string, OrderItemRow[]>();
    for (const it of itemRows) {
      const list = itemsByOrder.get(it.orderId) ?? [];
      list.push(it);
      itemsByOrder.set(it.orderId, list);
    }

    const now = Date.now();
    const cleanNote = (input.note ?? '').trim();

    for (const shp of targets) {
      assertShipmentItemsRouting(itemsByOrder.get(shp.orderId) ?? [], shp);
      await tx
        .update(orderShipments)
        .set({
          status: input.targetStatus,
          ...(cleanNote ? { note: cleanNote } : {}),
          updatedAt: now,
        })
        .where(eq(orderShipments.id, shp.id));
    }

    for (const orderId of affectedOrderIds) {
      await recomputeParentOrder(tx, orderId, now);
      const firstShp = targets.find((t) => t.orderId === orderId);
      const ord = orderMap.get(orderId);
      await tx.insert(orderEvents).values({
        id: uid('ev'),
        orderId,
        type: input.targetStatus,
        note: cleanNote || `Dalğa yeniləməsi: ${input.targetStatus}`,
        trackingId: firstShp?.cargoTrackingId || null,
        cargoCompany: firstShp?.cargoCompany || null,
        createdAt: now,
        createdBy: input.actorName,
      });
      if (ord) {
        notifyQueue.push({
          orderId,
          orderCode: ord.code,
          trackingId: firstShp?.cargoTrackingId || null,
          cargoCompany: firstShp?.cargoCompany || null,
          lang: (ord.lang === 'ru' || ord.lang === 'en' ? ord.lang : 'az') as Lang,
        });
      }
    }

    return {
      updatedCount: targets.length,
      orderCodes: notifyQueue.map((n) => n.orderCode),
    };
  });

  for (const n of notifyQueue) {
    await emitOrderNotification({
      orderId: n.orderId,
      orderCode: n.orderCode,
      eventType: input.targetStatus,
      trackingId: n.trackingId,
      cargoCompany: n.cargoCompany,
      lang: n.lang,
    });
  }

  return result;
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
  includeHeader = true,
  includeValue = true,
): string {
  const headerCols = [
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
    ...(includeValue ? ['OrderValueAZN'] : []),
    'OrderValueUSD',
  ];
  const header = headerCols.join(',');

  const lines = includeHeader ? [header] : [];
  for (const { order, shipments, items } of rows) {
    for (const s of shipments) {
      if (s.warehouse === 'BAKU' || s.status === 'delivered') continue;
      const matchingItems = items.filter((it) => classifyParcel(it).parcelType === s.parcelType);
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
          ...(includeValue ? [csvCell(order.totalMaxAzn)] : []),
          csvCell(order.usdTotal),
        ].join(','),
      );
    }
  }
  return (includeHeader ? '\uFEFF' : '') + lines.join('\r\n');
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

export async function listPriceInquiries(requested = 1, size: 10 | 20 = 20) {
  await ensureReady();
  const [{ total, open }] = await db.select({
    total: sql<number>`count(*)`,
    open: sql<number>`count(case when ${priceInquiries.status} = 'new' then 1 end)`,
  }).from(priceInquiries);
  const { page, pages, offset } = pageBounds(requested, total, size);
  const rows = await db.select().from(priceInquiries)
    .orderBy(desc(priceInquiries.createdAt), desc(priceInquiries.id)).limit(size).offset(offset);
  return { rows, page, pages, total, open };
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
