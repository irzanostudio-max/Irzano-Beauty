/** Validation and normalisation of a product the Denmark partner enters in the admin. Pure and tested. */

export const CARGO_CLASSES = ['standard_cosmetics_bags', 'supplements_vitamins', 'perfume_aerosol_liquid'] as const;
export const SOURCE_COUNTRIES = ['DK', 'DE', 'NO', 'CH'] as const;
export const FULFILLMENT_MODES = ['baku_stock', 'europe_preorder'] as const;
export const PRODUCT_CATEGORIES = [
  '01_Skincare_Deri_Baximi',
  '02_Makeup_Dekorativ_Kosmetika',
  '03_Hair_Care_Sac_Baximi',
  '04_Fragrance_and_Body',
  '05_Supplements_Qida_Elaveleri',
  '06_Kids_LEGO_and_Accessories',
] as const;

export type CargoClass = (typeof CARGO_CLASSES)[number];
export type SourceCountry = (typeof SOURCE_COUNTRIES)[number];
export type FulfillmentMode = (typeof FULFILLMENT_MODES)[number];

/** The supplement notice that must never be dropped (irzano-project-context guardrail). */
export const SUPPLEMENT_SAFETY =
  'Xəstəliklərin müalicəsi məqsədilə istifadə edilə bilməz; istifadə etməzdən əvvəl həkim və ya əczaçı ilə məsləhətləşin.';

export interface PriceInput {
  readonly min: number | null;
  readonly max: number | null;
}

const ASK_PATTERN = /sor[ğg]u|soru|request|price on request|dm|—|^-$/i;

/**
 * Reads a selling price the partner typed. A price is only recorded when it is really there:
 * empty or "Sorğu ilə" stays null (never invented). Accepts "165", "77-112", "77–112 azn", "1 250".
 */
export function parsePriceInput(raw: string): PriceInput {
  const text = raw.trim();
  if (!text || ASK_PATTERN.test(text)) return { min: null, max: null };
  const numbers = (text.replace(/,/g, '.').match(/\d+(?:\.\d+)?/g) ?? [])
    .map(Number)
    .filter((n) => Number.isFinite(n) && n > 0);
  if (numbers.length === 0) return { min: null, max: null };
  const min = Math.min(...numbers);
  const max = Math.max(...numbers);
  return { min, max };
}

function optionalCost(raw: unknown): number | null {
  if (raw === null || raw === undefined || String(raw).trim() === '') return null;
  const n = Number(String(raw).replace(/,/g, '.'));
  return Number.isFinite(n) && n >= 0 ? n : null;
}

const intOrZero = (raw: unknown): number => {
  const n = Math.floor(Number(raw));
  return Number.isFinite(n) && n >= 0 ? n : 0;
};

export interface ProductInput {
  name: string;
  brandKey: string;
  category: string;
  subcategory?: string;
  priceInput?: string;
  costEur?: unknown;
  costDkk?: unknown;
  weightGrams?: unknown;
  sourceCountry?: string;
  cargoClass?: string;
  fulfillmentMode?: string;
  bakuStockQty?: unknown;
  safety?: string;
}

export interface NormalizedProduct {
  name: string;
  brandKey: string;
  category: string;
  subcategory: string;
  priceMin: number | null;
  priceMax: number | null;
  costEur: number | null;
  costDkk: number | null;
  weightGrams: number;
  sourceCountry: SourceCountry;
  cargoClass: CargoClass;
  fulfillmentMode: FulfillmentMode;
  bakuStockQty: number;
  safety: string;
}

export type ValidationResult =
  | { ok: true; value: NormalizedProduct }
  | { ok: false; errors: Record<string, string> };

/** Validates and normalises partner input. Prices are never invented; supplement safety is enforced. */
export function validateProductInput(input: ProductInput): ValidationResult {
  const errors: Record<string, string> = {};

  const name = (input.name ?? '').trim();
  if (!name) errors.name = 'Ad tələb olunur.';

  const brandKey = (input.brandKey ?? '').trim();
  if (!brandKey) errors.brandKey = 'Brend tələb olunur.';

  const category = (input.category ?? '').trim();
  if (!PRODUCT_CATEGORIES.includes(category as (typeof PRODUCT_CATEGORIES)[number])) errors.category = 'Kateqoriya yanlışdır.';

  const sourceCountry = (input.sourceCountry ?? 'DK') as SourceCountry;
  if (!SOURCE_COUNTRIES.includes(sourceCountry)) errors.sourceCountry = 'Mənşə ölkəsi yanlışdır.';

  const cargoClass = (input.cargoClass ?? 'standard_cosmetics_bags') as CargoClass;
  if (!CARGO_CLASSES.includes(cargoClass)) errors.cargoClass = 'Cargo sinfi yanlışdır.';

  const fulfillmentMode = (input.fulfillmentMode ?? 'europe_preorder') as FulfillmentMode;
  if (!FULFILLMENT_MODES.includes(fulfillmentMode)) errors.fulfillmentMode = 'Çatdırılma növü yanlışdır.';

  const bakuStockQty = intOrZero(input.bakuStockQty);
  if (fulfillmentMode === 'baku_stock' && bakuStockQty < 1) errors.bakuStockQty = 'Bakı stoku üçün say ən azı 1 olmalıdır.';

  if (Object.keys(errors).length > 0) return { ok: false, errors };

  const price = parsePriceInput(input.priceInput ?? '');
  // Supplements always carry the safety notice, even if the partner left it blank.
  const safety = (input.safety ?? '').trim() || (category === '05_Supplements_Qida_Elaveleri' ? SUPPLEMENT_SAFETY : '');

  return {
    ok: true,
    value: {
      name,
      brandKey,
      category,
      subcategory: (input.subcategory ?? '').trim(),
      priceMin: price.min,
      priceMax: price.max,
      costEur: optionalCost(input.costEur),
      costDkk: optionalCost(input.costDkk),
      weightGrams: intOrZero(input.weightGrams),
      sourceCountry,
      cargoClass,
      fulfillmentMode,
      bakuStockQty: fulfillmentMode === 'baku_stock' ? bakuStockQty : 0,
      safety,
    },
  };
}
