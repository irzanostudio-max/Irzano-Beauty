import { priceRange } from './price';
import { parseDetailedVariants } from './product-variants';
import type { Lang, Product } from './types';

export type CardActionType = 'add_to_basket' | 'select_variant' | 'ask_price' | 'out_of_stock';

const COLLAGE_RE = /(kolaj|multi-product|price showcase|icmalı|kataloqu|müqayisə|showcase|all-in-one)/i;
const MULTI_INDICATOR_RE = /(\/|\||müxtəlif|variantlar|çalarlar|shades|dəstlər|setlər|kolaj|range)/i;
const INTERNAL_TAG_RE =
  /\s*\|\s*(?:Qiymət|Price|Цена|BAKIDA|Almaniya|UK|Holiday)[^|]*$/gi;

/**
 * True ONLY when a Baku-stock listing explicitly reports 0 or negative remaining units.
 * Cross-border European items are sourced per order and do not carry local Baku stock counts.
 */
export function isOutOfStock(product: Pick<Product, 'fulfillmentMode' | 'bakuStockQty'>): boolean {
  return (
    product.fulfillmentMode === 'baku_stock' &&
    typeof product.bakuStockQty === 'number' &&
    product.bakuStockQty <= 0
  );
}

/** True when a listing represents a multi-product collage or unbundled comparison post. */
export function isMultiProductCollage(
  product: Pick<Product, 'brandKey' | 'officialName' | 'priceText' | 'volume'>,
): boolean {
  if (product.brandKey === 'Multi-Brand') return true;
  return COLLAGE_RE.test(`${product.officialName} ${product.priceText} ${product.volume}`);
}

/** Extracts a single concrete parenthetical shade/variant from the title if present (e.g. "1982 Burgundy Millésime"). */
function extractTitleParenSpec(officialName: string): string {
  const matches = [...officialName.matchAll(/\(([^()]{2,48})\)/g)].map((m) => m[1].trim());
  for (let i = matches.length - 1; i >= 0; i--) {
    const candidate = matches[i];
    if (/^(?:BAKU IN-STOCK!?|Limited Edition|Holiday|Gift Set)$/i.test(candidate)) continue;
    if (/^\d+\s*azn$/i.test(candidate)) continue;
    return candidate;
  }
  return '';
}

/** Extracts a concise size/volume/count unit from product.volume, e.g. "4 q" or "50 ml". */
function extractSizeUnit(volumeText: string, lang: Lang): string {
  if (!volumeText) return '';
  const cleaned = volumeText
    .replace(/#\d+[^|]*/g, '')
    .replace(/Qiymət:[^|]*/gi, '')
    .replace(/BAKIDA HAZIR STOK!?/gi, '')
    .trim();
  const unitMatch = cleaned.match(/\b(\d+(?:[.,]\d+)?)\s*(ml|g|q|kapsul|caps|tablet|pcs|əd)\b/i);
  if (!unitMatch) return '';
  const num = unitMatch[1];
  let unit = unitMatch[2].toLowerCase();
  if (unit === 'g' && lang === 'az') unit = 'q';
  if (unit === 'g' && lang === 'ru') unit = 'г';
  return `${num} ${unit}`;
}

/**
 * Builds a clean, non-redundant short volume/shade spec line for Product Cards and PDP headers.
 * Strips internal studio annotations (#681, Qiymət:, BAKIDA HAZIR STOK!) and never fabricates values.
 */
export function extractShortSpec(
  product: Pick<Product, 'officialName' | 'volume' | 'priceText'>,
  lang: Lang = 'az',
): string {
  const titleShade = extractTitleParenSpec(product.officialName);
  const size = extractSizeUnit(product.volume, lang);

  if (titleShade && size && !titleShade.toLowerCase().includes(size.toLowerCase())) {
    return `${titleShade} · ${size}`;
  }
  if (titleShade) return titleShade;

  const cleanVol = (product.volume || '')
    .replace(/#\d+[^|]*/g, '')
    .replace(/\|\s*Qiymət:[^|]*/gi, '')
    .replace(/Qiymət[^|]*/gi, '')
    .replace(/BAKIDA HAZIR STOK!?/gi, '')
    .replace(INTERNAL_TAG_RE, '')
    .replace(/\s*\|\s*$/, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleanVol) return '';
  if (cleanVol.length <= 44) return lang === 'az' ? cleanVol.replace(/\b(\d+)\s*g\b/gi, '$1 q') : cleanVol;
  return size || `${cleanVol.slice(0, 41).trimEnd()}…`;
}

/**
 * True when the product already defines a single confirmed shade/size/pack and has NO multiple
 * variant options to choose from — so PDP must NOT display a redundant free-text shade box.
 */
export function hasSingleConfirmedVariant(
  product: Pick<Product, 'brandKey' | 'officialName' | 'priceText' | 'priceMin' | 'priceMax' | 'volume' | 'summary'>,
): boolean {
  if (isMultiProductCollage(product)) return false;
  const range = priceRange(product);
  if (!range || range.min !== range.max) return false;
  const variants = parseDetailedVariants(product.priceText, product.volume, product.summary.az);
  if (variants.length >= 2) return false;

  const titleShade = extractTitleParenSpec(product.officialName);
  const vol = (product.volume || '').trim();
  const titleAndVol = `${product.officialName} ${vol}`;
  if (MULTI_INDICATOR_RE.test(vol) || /\b\d+\s*(?:shades?|çalar|оттенк)/i.test(titleAndVol)) {
    // Allow "4 g (4 çalar) — 1982 Burgundy Millésime" (1 palette containing 4 pans in one shade)
    if (!titleShade) return false;
  }
  if (titleShade) return true;

  // Single unambiguous size or count in volume (e.g. "30 ml", "50 ml", "60 kapsul")
  return /^\d+(?:[.,]\d+)?\s*(?:ml|g|q|kapsul|caps|tablet|ədəd|pcs)\b/i.test(vol);
}

/**
 * Decides the exact card CTA based strictly on verified product state:
 * - out_of_stock -> "Təklif bitib"
 * - price unknown -> "Qiyməti soruş"
 * - multiple variants / range / collage -> "Variantı seç"
 * - single clear variant with known price -> "Səbətə əlavə et"
 */
export function getCardAction(
  product: Pick<
    Product,
    | 'brandKey'
    | 'officialName'
    | 'priceText'
    | 'priceMin'
    | 'priceMax'
    | 'volume'
    | 'summary'
    | 'fulfillmentMode'
    | 'bakuStockQty'
  >,
): CardActionType {
  if (isOutOfStock(product)) return 'out_of_stock';
  const range = priceRange(product);
  if (!range) return 'ask_price';
  if (isMultiProductCollage(product)) return 'select_variant';
  if (range.min !== range.max) return 'select_variant';
  const variants = parseDetailedVariants(product.priceText, product.volume, product.summary.az);
  if (variants.length >= 2) return 'select_variant';
  return 'add_to_basket';
}

/**
 * Estimates packaging-inclusive parcel weight (in grams) strictly from explicit volume/weight
 * units present in `volumeText` (`ml`, `g`/`q`, `oz`, `kapsul`/`caps`/`tablet`).
 * Returns 0 when no numeric unit exists — never fabricates weight for unspecified listings.
 */
export function estimateWeightGramsFromVolume(volumeText: string, category = ''): number {
  const cleaned = (volumeText || '')
    .replace(/#\d+[^|]*/g, '')
    .replace(/Qiymət:[^|]*/gi, '')
    .trim();
  if (!cleaned) return 0;

  const isFragrance = category === '04_Fragrance_and_Body';
  const match = cleaned.match(/\b(\d+(?:[.,]\d+)?)\s*(ml|g|q|oz|fl\.?\s*oz|kapsul|caps(?:ules)?|tablet(?:s)?)\b/i);
  if (!match) return 0;

  const val = Number(match[1].replace(',', '.'));
  if (!Number.isFinite(val) || val <= 0) return 0;
  const unit = match[2].toLowerCase().replace(/\s+/g, '');

  let raw = 0;
  if (unit === 'ml') {
    raw = val * 1.25 + (isFragrance ? 140 : 40);
  } else if (unit === 'g' || unit === 'q') {
    raw = val + 35;
  } else if (unit === 'oz' || unit === 'fl.oz' || unit === 'floz') {
    raw = val * 28.35 * 1.25 + (isFragrance ? 140 : 40);
  } else {
    raw = Math.max(70, val * 1.5 + 45);
  }
  return Math.max(30, Math.min(1500, Math.round(raw)));
}
