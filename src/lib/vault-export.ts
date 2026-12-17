import { categoryLabel } from './catalog';
import { derivativeKey, mediaUrlForKey } from './storage';
import type { ProductRow } from './product-repo';
import type { MediaRow } from './media-repo';

/**
 * Exports admin-managed (partner) products into the vault's `website_catalog_master.json` product
 * shape. One-directional (DB -> JSON) and non-destructive: the caller writes a standalone export file;
 * it never overwrites the authoritative master JSON or the vault's `.md` / `product.json` dual storage.
 * Merging a reviewed export into the vault stays a deliberate step (keeps the Dual-Storage Invariant safe).
 */

const ORIGIN_COUNTRY: Record<string, string> = {
  DK: 'Denmark',
  DE: 'Germany',
  GB: 'United Kingdom',
  NO: 'Norway',
  CH: 'Switzerland',
};

const parseList = (s: string | null): string[] => {
  try {
    const v = JSON.parse(s || '[]');
    return Array.isArray(v) ? v.map(String) : [];
  } catch {
    return [];
  }
};

/** The largest served WebP URL for a stored image row, or null. */
function largestImageUrl(m: MediaRow): string | null {
  if (m.kind !== 'image' || !m.base) return null;
  const widths = parseList(m.widthsJson)
    .map(Number)
    .filter((n) => Number.isFinite(n));
  if (widths.length === 0) return null;
  return mediaUrlForKey(derivativeKey(m.base, Math.max(...widths)));
}

export interface MasterEntry {
  id: string;
  type: string;
  source: 'partner';
  title: string;
  brand: string;
  category: string;
  category_label: string;
  subcategory: string;
  price_azn: string;
  price_min_azn: number | null;
  price_max_azn: number | null;
  is_priced: boolean;
  in_stock_baku: boolean;
  origin: string;
  official_name: string;
  enriched_summary_az: string;
  enriched_summary_ru: string;
  enriched_summary_en: string;
  key_actives: string[];
  benefits: string[];
  target_profile: string;
  how_to_use: string;
  volume_or_shades: string;
  safety_notes: string;
  ad_hook_az: string;
  obsidian_note: null;
  media_files: string[];
  cover_image: string | null;
}

/** Maps one product row (plus its ordered media) to a master-catalog entry. */
export function toMasterEntry(row: ProductRow, media: MediaRow[]): MasterEntry {
  const images = media.map(largestImageUrl).filter((u): u is string => u !== null);
  const priceText =
    row.priceMin === null
      ? 'Sorğu ilə'
      : row.priceMin === row.priceMax
        ? `${row.priceMin} azn`
        : `${row.priceMin}–${row.priceMax} azn`;
  return {
    id: row.id,
    type: row.type,
    source: 'partner',
    title: row.title,
    brand: row.brandKey,
    category: row.category,
    category_label: categoryLabel(row.category, 'az'),
    subcategory: row.subcategory,
    price_azn: priceText,
    price_min_azn: row.priceMin,
    price_max_azn: row.priceMax,
    is_priced: row.priceMin !== null,
    in_stock_baku: row.fulfillmentMode === 'baku_stock' && row.bakuStockQty > 0,
    origin: `${ORIGIN_COUNTRY[row.sourceCountry] ?? row.sourceCountry} -> Azerbaijan`,
    official_name: row.officialName,
    enriched_summary_az: row.summaryAz,
    enriched_summary_ru: row.summaryRu,
    enriched_summary_en: row.summaryEn,
    key_actives: parseList(row.keyActivesJson),
    benefits: parseList(row.benefitsJson),
    target_profile: row.target,
    how_to_use: row.howToUse,
    volume_or_shades: row.volume,
    safety_notes: row.safety,
    ad_hook_az: row.hook,
    obsidian_note: null,
    media_files: images,
    cover_image: images[0] ?? null,
  };
}

export interface VaultExport {
  generated_at: string;
  target_brand: string;
  source: 'irzano-admin';
  total_products: number;
  products: MasterEntry[];
}

/** Assembles the full export document from product rows and a per-product media lookup. */
export function buildExport(
  rows: ProductRow[],
  mediaByProduct: Map<string, MediaRow[]>,
  now: Date = new Date(),
): VaultExport {
  const products = rows.map((row) => toMasterEntry(row, mediaByProduct.get(row.id) ?? []));
  return {
    generated_at: now.toISOString(),
    target_brand: 'Irzano Beauty Studio',
    source: 'irzano-admin',
    total_products: products.length,
    products,
  };
}

/**
 * Operational fields owned by Turso/Admin (Zone A SSOT).
 * Never includes private cost fields (`costEur`, `costDkk`) or user PII.
 */
export interface OperationalEntry {
  id: string;
  source: string;
  status: string;
  price_azn: string;
  price_min_azn: number | null;
  price_max_azn: number | null;
  is_priced: boolean;
  in_stock_baku: boolean;
  fulfillment_mode: string;
  baku_stock_qty: number;
  source_country: string;
  cargo_class: string;
  weight_grams: number;
  updated_at: number;
}

export interface OperationalSnapshot {
  generated_at: string;
  source: 'irzano-turso-operational';
  total_products: number;
  entries: OperationalEntry[];
}

function formatOperationalPriceText(row: ProductRow): string {
  if (row.priceMin === null) return '';
  const stored = row.priceText.trim();
  if (stored && !/^(sorğu|dm)/i.test(stored)) return stored;
  const max = row.priceMax ?? row.priceMin;
  return row.priceMin === max ? `${row.priceMin} azn` : `${row.priceMin}–${max} azn`;
}

/** Maps a DB product row into a zero-cost, zero-PII operational snapshot entry. */
export function toOperationalEntry(row: ProductRow): OperationalEntry {
  const isPriced = row.priceMin !== null;
  return {
    id: row.id,
    source: row.source,
    status: row.status,
    price_azn: formatOperationalPriceText(row),
    price_min_azn: row.priceMin,
    price_max_azn: isPriced ? (row.priceMax ?? row.priceMin) : null,
    is_priced: isPriced,
    in_stock_baku: row.fulfillmentMode === 'baku_stock' && row.bakuStockQty > 0,
    fulfillment_mode: row.fulfillmentMode,
    baku_stock_qty: row.bakuStockQty,
    source_country: row.sourceCountry,
    cargo_class: row.cargoClass,
    weight_grams: row.weightGrams,
    updated_at: row.updatedAt,
  };
}

export function buildOperationalSnapshot(rows: ProductRow[], now: Date = new Date()): OperationalSnapshot {
  const entries = rows.map(toOperationalEntry);
  return {
    generated_at: now.toISOString(),
    source: 'irzano-turso-operational',
    total_products: entries.length,
    entries,
  };
}

/**
 * Safely merges Turso Zone-A operational truth (price + Baku stock) into a vault `product.json`
 * object without modifying Zone-B knowledge fields (`enriched_summary_*`, `key_actives`, media, etc.).
 */
export function applyOperationalEntryToProductJson(
  productJson: Record<string, unknown>,
  entry: OperationalEntry,
): { changed: boolean; next: Record<string, unknown> } {
  const next: Record<string, unknown> = { ...productJson };
  let changed = false;

  const updates: Record<string, unknown> = {
    price_azn: entry.price_azn,
    price_min_azn: entry.price_min_azn,
    price_max_azn: entry.price_max_azn,
    is_priced: entry.is_priced,
    in_stock_baku: entry.in_stock_baku,
  };

  for (const [k, v] of Object.entries(updates)) {
    if (next[k] !== v) {
      next[k] = v;
      changed = true;
    }
  }
  return { changed, next };
}
