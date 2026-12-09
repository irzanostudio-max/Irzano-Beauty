/** Validation and normalisation of a product the Denmark partner enters in the admin. Pure and tested. */

export const CARGO_CLASSES = ['standard_cosmetics_bags', 'supplements_vitamins', 'perfume_aerosol_liquid'] as const;
export const SOURCE_COUNTRIES = ['DK', 'DE', 'GB', 'NO', 'CH'] as const;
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

/** True for non-EU Customs Union origins where routing via Germany triggers Zoll import VAT/duties. */
export function isNonEuCustomsCountry(country: string): boolean {
  return country === 'GB' || country === 'NO' || country === 'CH';
}

/** Picks the right foreign warehouse: UK goes to UK warehouse (never DE); EU goes to Germany. */
export function defaultWarehouseFor(country: string, fulfillmentMode: string): 'BAKU' | 'DE' | 'UK' {
  if (fulfillmentMode === 'baku_stock') return 'BAKU';
  if (country === 'GB') return 'UK';
  return 'DE';
}

/** The supplement notice that must never be dropped (irzano-project-context guardrail). */
export const SUPPLEMENT_SAFETY =
  'Xəstəliklərin müalicəsi məqsədilə istifadə edilə bilməz; istifadə etməzdən əvvəl həkim və ya əczaçı ilə məsləhətləşin.';

export interface PriceInput {
  readonly min: number | null;
  readonly max: number | null;
  /**
   * Whether the text was understood. "Sorğu ilə" and an empty field are understood and mean
   * no price, so they are `true` with null bounds. Only text we could not read is `false`,
   * which is what keeps a mistyped price from going live as a real number.
   */
  readonly ok: boolean;
}

/** "Ask us" in the forms the studio actually writes. A bare dash means "no price yet". */
const ASK_PATTERN = /sor[ğg]u|soru|request|price on request|\bdm\b|^\s*[-–—]\s*$/i;

/**
 * A space used to group thousands, but only between digits and only before a final group of
 * three. "1 250" is one number; "1 25" and "50 ml 120" are not, and must stay unreadable.
 */
const GROUP_SEPARATOR = /(?<=\d)[    ](?=\d{3}(?!\d))/g;

const NUMBER = String.raw`\d+(?:[.,]\d{1,2})?`;

/**
 * The whole field must be a price and nothing else. Anchoring is the point: a leading minus or
 * a stray "50 ml" cannot match, so such text is refused instead of being mined for digits.
 */
const PRICE_SHAPE = new RegExp(`^(${NUMBER})(?:\\s*[-–—]\\s*(${NUMBER}))?\\s*(?:azn|₼|man)?$`, 'i');

const ASK: PriceInput = { min: null, max: null, ok: true };
const UNREADABLE: PriceInput = { min: null, max: null, ok: false };

/**
 * Reads a selling price the partner typed. A price is only recorded when it is really there:
 * empty or "Sorğu ilə" stays null and is never invented, and anything we cannot read is
 * refused rather than guessed. Accepts "165", "12,50", "77-112", "77–112 azn", "1 250".
 */
export function parsePriceInput(raw: string): PriceInput {
  const text = raw.trim().replace(GROUP_SEPARATOR, '');
  if (!text || ASK_PATTERN.test(text)) return ASK;

  const shape = PRICE_SHAPE.exec(text);
  if (!shape) return UNREADABLE;

  const low = Number(shape[1].replace(',', '.'));
  const high = shape[2] === undefined ? low : Number(shape[2].replace(',', '.'));
  // A price of zero is not a price; refusing it is what stops "0-120" collapsing to 120.
  if (!(low > 0) || !(high > 0)) return UNREADABLE;

  return { min: Math.min(low, high), max: Math.max(low, high), ok: true };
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
  /** The price exactly as it was typed, kept so a misreading can always be traced back. */
  priceText: string;
  /**
   * Purchase cost, owner-only. Absent — not null — when the editor may not write it, so the
   * write path can leave the stored column untouched instead of erasing the owner's figure.
   */
  costEur?: number | null;
  costDkk?: number | null;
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

/** What the signed-in editor is allowed to write. Stated by the caller, never by the browser. */
export interface EditorRights {
  /** True only for the owner: the purchase cost is theirs alone to see and change. */
  readonly canEditCost: boolean;
}

/**
 * Validates and normalises partner input. Prices are never invented and an unreadable price is
 * refused; supplement safety is enforced. `rights` is required so that every call site has to
 * decide, at compile time, whether this editor may touch the owner's cost figures.
 */
export function validateProductInput(input: ProductInput, rights: EditorRights): ValidationResult {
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

  // Parsed before the gate below, so unreadable price text is reported as an error the partner
  // can see and correct, instead of being stored as whatever number could be mined out of it.
  const price = parsePriceInput(input.priceInput ?? '');
  if (!price.ok) {
    errors.priceInput = 'Qiyməti "165", "12,50", "1 250", "77-112" və ya "Sorğu ilə" kimi yazın.';
  }

  if (Object.keys(errors).length > 0) return { ok: false, errors };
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
      priceText: (input.priceInput ?? '').trim(),
      // Spread, so that without the right the keys are absent rather than null. A null here
      // would travel into the UPDATE and wipe a cost the editor was never allowed to read.
      ...(rights.canEditCost
        ? { costEur: optionalCost(input.costEur), costDkk: optionalCost(input.costDkk) }
        : {}),
      weightGrams: intOrZero(input.weightGrams),
      sourceCountry,
      cargoClass,
      fulfillmentMode,
      bakuStockQty: fulfillmentMode === 'baku_stock' ? bakuStockQty : 0,
      safety,
    },
  };
}
