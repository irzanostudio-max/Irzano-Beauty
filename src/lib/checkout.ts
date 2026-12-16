import { z } from 'zod';
import { MAX_NOTE, MAX_QTY } from './basket';
import type { Lang } from './types';

export const PARCEL_TYPES = ['baku_stock', 'eu_dry', 'eu_liquid', 'uk_dry', 'uk_liquid'] as const;
export type ParcelType = (typeof PARCEL_TYPES)[number];

export const CARGO_COMPANIES = ['Aser', 'Colibri', 'Expargo', 'Postlink', 'KoliPlus', 'Baku_Local'] as const;
export type CargoCompany = (typeof CARGO_COMPANIES)[number];

export const SHIPMENT_STATUSES = [
  'pending_buy',
  'bought_in_eu',
  'at_warehouse',
  'in_transit',
  'customs_ready',
  'at_baku_hub',
  'out_for_delivery',
  'delivered',
] as const;
export type ShipmentStatus = (typeof SHIPMENT_STATUSES)[number];

export const DELIVERY_METHODS = ['pickup', 'courier'] as const;
export type DeliveryMethod = (typeof DELIVERY_METHODS)[number];

export const FIN_REGEX = /^[A-Z0-9]{7}$/;
export const FIN_FOREIGN_REGEX = /^[A-Z0-9]{6}$/;

export function isValidFinCode(raw: string, allowForeignResident = false): boolean {
  const fin = normalizeFinCode(raw);
  if (FIN_REGEX.test(fin)) return true;
  return allowForeignResident && FIN_FOREIGN_REGEX.test(fin);
}

/** Normalizes Azerbaijani phone inputs like "050 123 45 67" or "+994501234567" into "+994501234567". */
export function normalizeAzPhone(raw: string): string | null {
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('994')) return `+${digits}`;
  if (digits.length === 10 && digits.startsWith('0')) return `+994${digits.slice(1)}`;
  if (digits.length === 9 && /^[1-9]/.test(digits)) return `+994${digits}`;
  return null;
}

export function normalizeFinCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export const checkoutItemSchema = z.object({
  id: z.string().min(1).max(60),
  qty: z.number().int().min(1).max(MAX_QTY),
  note: z.string().max(MAX_NOTE).default(''),
  // Chosen variant price, carried from the basket. Treated as a stale-basket/tamper guard only:
  // the payable amount is always derived from the authoritative catalog, never from this value.
  quotedUnpriced: z.boolean().optional(),
  unitPriceMin: z.number().positive().optional(),
  unitPriceMax: z.number().positive().optional(),
});

export const checkoutInputSchema = z.object({
  lang: z.enum(['az', 'ru', 'en']).default('az'),
  customerName: z.string().trim().min(2).max(120),
  phone: z.string().trim().min(7).max(32),
  contact: z.string().trim().max(120).default(''),
  finCode: z.string().trim().max(16).default(''),
  finDeferred: z.boolean().default(false),
  finForeignResident: z.boolean().default(false),
  deliveryMethod: z.enum(DELIVERY_METHODS).default('pickup'),
  address: z.string().trim().max(260).default(''),
  city: z.string().trim().max(60).default(''),
  rayon: z.string().trim().max(80).default(''),
  addressTitle: z.string().trim().max(80).default(''),
  pickupPointId: z.string().trim().max(80).default(''),
  pickupCity: z.string().trim().max(60).default(''),
  promoCode: z.string().trim().max(32).default(''),
  phoneVerified: z.boolean().default(false),
  customerNote: z.string().trim().max(300).default(''),
  items: z.array(checkoutItemSchema).min(1).max(30),
  // Opaque client-generated retry key: a resubmit of the same basket returns the first order
  // instead of creating a duplicate. Optional so older clients keep working.
  idempotencyKey: z.string().trim().min(8).max(64).optional(),
});

export type CheckoutInput = z.infer<typeof checkoutInputSchema>;

export const inquiryInputSchema = z.object({
  productId: z.string().min(1).max(60),
  customerName: z.string().trim().min(2).max(120),
  phone: z.string().trim().min(7).max(32),
  note: z.string().trim().max(300).default(''),
});

export interface OrderableProduct {
  readonly id: string;
  readonly brand: string;
  readonly name: string;
  readonly priceMin: number | null;
  readonly priceMax: number | null;
  readonly fulfillmentMode: string;
  readonly sourceCountry: string;
  readonly cargoClass: string;
  readonly weightGrams: number;
}

export interface PlannedShipmentLine {
  readonly id: string;
  readonly qty: number;
  readonly note: string;
  readonly unitPriceMin?: number | null;
  readonly unitPriceMax?: number | null;
}

export interface PlannedShipment {
  readonly parcelType: ParcelType;
  readonly warehouse: 'BAKU' | 'DE' | 'UK';
  readonly etaText: string;
  readonly itemIds: string[];
  readonly lines: readonly PlannedShipmentLine[];
  readonly totalWeightGrams: number;
  readonly totalQty: number;
  readonly subtotalMinAzn: number;
  readonly subtotalMaxAzn: number;
}

export interface OrderPlan {
  readonly shipments: readonly PlannedShipment[];
  readonly totalMinAzn: number;
  readonly totalMaxAzn: number;
  readonly pricedLines: number;
  readonly unpricedCount: number;
  readonly crossBorderMaxAzn: number;
  readonly crossBorderUsd: number;
  readonly requiresFin: boolean;
  readonly hasCrossBorder: boolean;
  readonly highQtyItems: readonly string[];
  readonly exceedsCustomsLimit: boolean;
}

const PARCEL_ETA: Readonly<Record<Lang, Readonly<Record<ParcelType, string>>>> = {
  az: {
    baku_stock: '1–2 iş günü',
    eu_dry: '5–10 iş günü',
    eu_liquid: '15–30 gün (aylıq maye reysi)',
    uk_dry: '7–10 iş günü',
    uk_liquid: '15–30 gün (xüsusi yoxlama)',
  },
  ru: {
    baku_stock: '1–2 раб. дня',
    eu_dry: '5–10 раб. дней',
    eu_liquid: '15–30 дней (ежемесячный рейс)',
    uk_dry: '7–10 раб. дней',
    uk_liquid: '15–30 дней (спецрейс)',
  },
  en: {
    baku_stock: '1–2 business days',
    eu_dry: '5–10 business days',
    eu_liquid: '15–30 days (monthly liquid flight)',
    uk_dry: '7–10 business days',
    uk_liquid: '15–30 days (special flight)',
  },
};

export function parcelEtaLabel(parcelType: ParcelType, lang: Lang = 'az'): string {
  return PARCEL_ETA[lang][parcelType];
}

/**
 * Lead-time ranges behind each parcel type, kept in sync with `PARCEL_ETA`.
 * Dry parcels clear faster when counted in business days; liquid flights are scheduled on
 * fixed calendar windows, so they count plain calendar days.
 */
const PARCEL_DAY_RANGE: Readonly<Record<ParcelType, { min: number; max: number; businessDays: boolean }>> = {
  baku_stock: { min: 1, max: 2, businessDays: true },
  eu_dry: { min: 5, max: 10, businessDays: true },
  uk_dry: { min: 7, max: 10, businessDays: true },
  eu_liquid: { min: 15, max: 30, businessDays: false },
  uk_liquid: { min: 15, max: 30, businessDays: false },
};

const DELIVERY_MONTHS: Readonly<Record<Lang, readonly string[]>> = {
  az: ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avqust', 'sentyabr', 'oktyabr', 'noyabr', 'dekabr'],
  ru: ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'],
  en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
};

export interface DeliveryWindow {
  readonly start: Date;
  readonly end: Date;
  readonly label: string;
}

function addDays(from: Date, days: number, businessDays: boolean): Date {
  const d = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  if (!businessDays) {
    d.setDate(d.getDate() + days);
    return d;
  }
  let remaining = days;
  while (remaining > 0) {
    d.setDate(d.getDate() + 1);
    const dow = d.getDay();
    if (dow !== 0 && dow !== 6) remaining -= 1;
  }
  return d;
}

function formatDeliveryWindow(start: Date, end: Date, lang: Lang): string {
  const months = DELIVERY_MONTHS[lang];
  const sameMonth = start.getFullYear() === end.getFullYear() && start.getMonth() === end.getMonth();
  if (lang === 'en') {
    return sameMonth
      ? `${months[start.getMonth()]} ${start.getDate()}–${end.getDate()}`
      : `${months[start.getMonth()]} ${start.getDate()} – ${months[end.getMonth()]} ${end.getDate()}`;
  }
  return sameMonth
    ? `${start.getDate()}–${end.getDate()} ${months[start.getMonth()]}`
    : `${start.getDate()} ${months[start.getMonth()]} – ${end.getDate()} ${months[end.getMonth()]}`;
}

/**
 * Turns a parcel's lead time into a concrete calendar window (e.g. "22–27 dekabr"), the way Temu
 * surfaces a firm arrival range instead of a vague "5–10 days". Pure and deterministic given `from`.
 */
export function estimateDeliveryWindow(
  parcelType: ParcelType,
  from: Date = new Date(),
  lang: Lang = 'az',
): DeliveryWindow {
  const range = PARCEL_DAY_RANGE[parcelType];
  const start = addDays(from, range.min, range.businessDays);
  const end = addDays(from, range.max, range.businessDays);
  return { start, end, label: formatDeliveryWindow(start, end, lang) };
}

/**
 * Hard-enforced cross-border customs guard:
 * Non-EU countries (UK `GB` and Norway `NO`) MUST NEVER route through Germany (`DE`)
 * because German Zoll imposes 19% import VAT + clearance fees at the warehouse door.
 */
export function assertValidWarehouseRouting(sourceCountry: string, warehouse: string): void {
  const country = (sourceCountry || '').trim().toUpperCase();
  const hub = (warehouse || '').trim().toUpperCase();
  if (hub === 'BAKU') return;
  if (country === 'GB' && hub === 'DE') {
    throw new Error('zoll_routing_forbidden');
  }
  if (country === 'NO' || country === 'CH') {
    throw new Error('zoll_routing_forbidden');
  }
}

export function classifyParcel(
  p: Pick<OrderableProduct, 'fulfillmentMode' | 'sourceCountry' | 'cargoClass'>,
  lang: Lang = 'az',
): {
  parcelType: ParcelType;
  warehouse: 'BAKU' | 'DE' | 'UK';
  etaText: string;
} {
  if (p.fulfillmentMode === 'baku_stock') {
    return { parcelType: 'baku_stock', warehouse: 'BAKU', etaText: parcelEtaLabel('baku_stock', lang) };
  }
  const isLiquid = p.cargoClass === 'perfume_aerosol_liquid';
  if (p.sourceCountry === 'GB') {
    assertValidWarehouseRouting(p.sourceCountry, 'UK');
    const parcelType: ParcelType = isLiquid ? 'uk_liquid' : 'uk_dry';
    return { parcelType, warehouse: 'UK', etaText: parcelEtaLabel(parcelType, lang) };
  }
  assertValidWarehouseRouting(p.sourceCountry, 'DE');
  const parcelType: ParcelType = isLiquid ? 'eu_liquid' : 'eu_dry';
  return { parcelType, warehouse: 'DE', etaText: parcelEtaLabel(parcelType, lang) };
}

/**
 * Pure split-shipment & Smart Customs calculator.
 * Separates Baku stock, EU dry, EU monthly liquid, and UK parcels so dry items never wait on liquid flights.
 * Only cross-border items (excluding Baku stock) count toward the monthly 300 USD import customs limit.
 * Preserves distinct variant lines (`note`) in each parcel's `lines` array.
 */
export function buildOrderPlan(
  lines: ReadonlyArray<{
    product: OrderableProduct;
    qty: number;
    note?: string;
    unitPriceMin?: number | null;
    unitPriceMax?: number | null;
  }>,
  usdAzn = 1.7,
  customsFreeLimitUsd = 300,
  lang: Lang = 'az',
): OrderPlan {
  const groups = new Map<
    ParcelType,
    {
      warehouse: 'BAKU' | 'DE' | 'UK';
      etaText: string;
      itemIds: string[];
      lines: PlannedShipmentLine[];
      totalWeightGrams: number;
      totalQty: number;
      subtotalMinAzn: number;
      subtotalMaxAzn: number;
    }
  >();

  let totalMinAzn = 0;
  let totalMaxAzn = 0;
  let pricedLines = 0;
  let unpricedCount = 0;
  let crossBorderMaxAzn = 0;
  let requiresFin = false;
  const highQtyItems: string[] = [];

  for (const { product, qty, note = '', unitPriceMin, unitPriceMax } of lines) {
    const info = classifyParcel(product, lang);
    const pMin = unitPriceMin ?? product.priceMin;
    const pMax = unitPriceMax ?? unitPriceMin ?? product.priceMax ?? product.priceMin;
    const min = (pMin ?? 0) * qty;
    const max = (pMax ?? 0) * qty;
    if (pMin === null) unpricedCount += 1;
    else pricedLines += 1;
    totalMinAzn += min;
    totalMaxAzn += max;
    if (info.warehouse !== 'BAKU') {
      requiresFin = true;
      crossBorderMaxAzn += max;
      if (qty > 2) highQtyItems.push(`${product.brand} ${product.name} (${qty})`);
    }

    const existing = groups.get(info.parcelType) ?? {
      warehouse: info.warehouse,
      etaText: info.etaText,
      itemIds: [],
      lines: [],
      totalWeightGrams: 0,
      totalQty: 0,
      subtotalMinAzn: 0,
      subtotalMaxAzn: 0,
    };
    existing.itemIds.push(product.id);
    existing.lines.push({ id: product.id, qty, note, unitPriceMin: pMin, unitPriceMax: pMax });
    existing.totalWeightGrams += Math.max(0, product.weightGrams) * qty;
    existing.totalQty += qty;
    existing.subtotalMinAzn += min;
    existing.subtotalMaxAzn += max;
    groups.set(info.parcelType, existing);
  }

  const ORDER: readonly ParcelType[] = ['baku_stock', 'eu_dry', 'uk_dry', 'eu_liquid', 'uk_liquid'];
  const shipments: PlannedShipment[] = ORDER.filter((t) => groups.has(t)).map((parcelType) => ({
    parcelType,
    ...groups.get(parcelType)!,
  }));

  const safeRate = usdAzn > 0 ? usdAzn : 1.7;
  const crossBorderUsd = Math.round((crossBorderMaxAzn / safeRate) * 100) / 100;

  return {
    shipments,
    totalMinAzn: Math.round(totalMinAzn * 100) / 100,
    totalMaxAzn: Math.round(totalMaxAzn * 100) / 100,
    pricedLines,
    unpricedCount,
    crossBorderMaxAzn: Math.round(crossBorderMaxAzn * 100) / 100,
    crossBorderUsd,
    requiresFin,
    hasCrossBorder: requiresFin,
    highQtyItems,
    exceedsCustomsLimit: crossBorderUsd > customsFreeLimitUsd,
  };
}

/**
 * Transparent weight-based cargo estimate paid to the carrier on Baku pickup.
 * Returns `{ minAzn: 0, maxAzn: 0 }` for Baku local stock.
 */
export function estimateCargoFeeAzn(
  weightGrams: number,
  warehouse: 'BAKU' | 'DE' | 'UK',
): { minAzn: number; maxAzn: number } {
  if (warehouse === 'BAKU') return { minAzn: 0, maxAzn: 0 };
  const safeGrams = weightGrams > 0 ? weightGrams : 200;
  if (safeGrams <= 250) return { minAzn: 5, maxAzn: 8 };
  if (safeGrams <= 500) return { minAzn: 8, maxAzn: 13 };
  if (safeGrams <= 1000) return { minAzn: 13, maxAzn: 20 };
  const blocks = Math.ceil(safeGrams / 500);
  return { minAzn: blocks * 6, maxAzn: blocks * 9 };
}
