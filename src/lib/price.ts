import { pluralRu } from './plural';
import type { Lang } from './types';

export interface PriceRange {
  readonly min: number;
  readonly max: number;
}

export interface PriceSource {
  readonly priceMin: number | null;
  readonly priceMax: number | null;
}

export interface PricingSummaryInput {
  readonly min: number;
  readonly max: number;
  readonly pricedLines: number;
  readonly unpricedLines: number;
  readonly hasCrossBorder: boolean;
  readonly cargoMinAzn?: number;
  readonly cargoMaxAzn?: number;
}

export interface PricingSummary {
  /** 'all_priced' | 'mixed' | 'all_unpriced' | 'empty' */
  readonly mode: 'all_priced' | 'mixed' | 'all_unpriced' | 'empty';
  /** Never uses "Cəmi" / "Итого" / "Total" when mode is 'mixed' or 'all_unpriced'. */
  readonly primaryLabel: string;
  readonly primaryAmount: string;
  readonly unpricedNote: string;
  readonly cargoNote: string;
}

/** The verified AZN price of a product as a range, or null when the studio has no price for it. */
export function priceRange(source: PriceSource): PriceRange | null {
  if (source.priceMin == null) return null;
  const other = source.priceMax ?? source.priceMin;
  return { min: Math.min(source.priceMin, other), max: Math.max(source.priceMin, other) };
}

const NARROW_NBSP = ' ';

/** 1250 -> "1 250 ₼" (narrow no-break space between thousands). */
export function formatAzn(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  const [whole, fraction] = String(rounded).split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, NARROW_NBSP);
  return `${fraction ? `${grouped}.${fraction}` : grouped} ₼`;
}

/** "165 ₼", "77–112 ₼", or null when unpriced. */
export function formatRange(range: PriceRange | null): string | null {
  if (!range) return null;
  if (range.min === range.max) return formatAzn(range.min);
  return `${formatAzn(range.min).replace(' ₼', '')}–${formatAzn(range.max)}`;
}

/**
 * Produces an honest, unambiguous pricing summary across Basket, Checkout, and Order Tracking:
 * - Never labels a partial sum as "Cəmi" / "Итого" / "Total" when any item is unpriced.
 * - Explicitly discloses when cargo is separate / estimated on pickup.
 */
export function summarizePricing(input: PricingSummaryInput, lang: Lang): PricingSummary {
  const cargoEst =
    input.hasCrossBorder && (input.cargoMaxAzn ?? 0) > 0
      ? formatRange({ min: input.cargoMinAzn ?? 0, max: input.cargoMaxAzn ?? 0 })
      : null;

  const cargoNote = !input.hasCrossBorder
    ? lang === 'ru'
      ? 'Карго: 0 ₼ (склад в Баку)'
      : lang === 'en'
        ? 'Cargo: 0 ₼ (Baku stock)'
        : 'Karqo: 0 ₼ (Bakı anbarı)'
    : cargoEst
      ? lang === 'ru'
        ? `Карго отдельно (при получении по весу: ~${cargoEst})`
        : lang === 'en'
          ? `Cargo paid separately on pickup (~${cargoEst} by weight)`
          : `Karqo ayrıca (təhvildə çəkiyə görə ~${cargoEst})`
      : lang === 'ru'
        ? 'Карго оплачивается отдельно при получении по весу'
        : lang === 'en'
          ? 'Cargo paid separately on pickup by weight'
          : 'Karqo haqqı təhvildə çəkiyə görə ayrıca ödənilir';

  const unpricedNote =
    input.unpricedLines > 0
      ? lang === 'ru'
        ? `Цена ${input.unpricedLines} ${pluralRu(input.unpricedLines, 'товара', 'товаров', 'товаров')} уточняется`
        : lang === 'en'
          ? `Price for ${input.unpricedLines} ${input.unpricedLines === 1 ? 'item' : 'items'} to be confirmed`
          : `${input.unpricedLines} məhsulun qiyməti dəqiqləşdiriləcək`
      : '';

  if (input.pricedLines === 0 && input.unpricedLines === 0) {
    return { mode: 'empty', primaryLabel: '', primaryAmount: '', unpricedNote: '', cargoNote: '' };
  }

  if (input.pricedLines === 0) {
    return {
      mode: 'all_unpriced',
      primaryLabel: unpricedNote,
      primaryAmount: '',
      unpricedNote: '',
      cargoNote,
    };
  }

  const amount = formatRange({ min: input.min, max: input.max }) ?? formatAzn(0);

  if (input.unpricedLines > 0) {
    return {
      mode: 'mixed',
      primaryLabel:
        lang === 'ru'
          ? 'Товары с известной ценой'
          : lang === 'en'
            ? 'Priced items'
            : 'Qiyməti məlum olan məhsullar',
      primaryAmount: amount,
      unpricedNote,
      cargoNote,
    };
  }

  return {
    mode: 'all_priced',
    primaryLabel: input.hasCrossBorder
      ? lang === 'ru'
        ? 'Товары (без карго)'
        : lang === 'en'
          ? 'Items subtotal (excl. cargo)'
          : 'Məhsulların məbləği (karqo ayrıca)'
      : lang === 'ru'
        ? 'Итого'
        : lang === 'en'
          ? 'Total'
          : 'Cəmi',
    primaryAmount: amount,
    unpricedNote: '',
    cargoNote,
  };
}
