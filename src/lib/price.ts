export interface PriceRange {
  readonly min: number;
  readonly max: number;
}

export interface PriceSource {
  readonly priceMin: number | null;
  readonly priceMax: number | null;
}

/** The verified AZN price of a product as a range, or null when the vault has no price for it. */
export function priceRange(source: PriceSource): PriceRange | null {
  if (source.priceMin == null) return null;
  const other = source.priceMax ?? source.priceMin;
  return { min: Math.min(source.priceMin, other), max: Math.max(source.priceMin, other) };
}

const NARROW_NBSP = ' ';

/** 1250 -> "1 250 AZN" (narrow no-break space between thousands). */
export function formatAzn(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  const [whole, fraction] = String(rounded).split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, NARROW_NBSP);
  return `${fraction ? `${grouped}.${fraction}` : grouped} AZN`;
}

/** "165 AZN", "77–112 AZN", or null when unpriced. */
export function formatRange(range: PriceRange | null): string | null {
  if (!range) return null;
  if (range.min === range.max) return formatAzn(range.min);
  return `${formatAzn(range.min).replace(' AZN', '')}–${formatAzn(range.max)}`;
}
