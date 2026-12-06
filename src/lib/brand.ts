/** Choosing the photograph that represents a brand or category, and drawing its price bar. */

/** The catalogue's AZN price span; the brand price bar is drawn against it. */
export const PRICE_FLOOR = 35;
export const PRICE_CEIL = 365;
const BAR_MIN_WIDTH = 4;

export interface Bar {
  readonly left: number;
  readonly width: number;
}

/** Where a brand's [min, max] range sits within the catalogue span, as left/width percentages. */
export function priceBar(min: number, max: number): Bar {
  const span = PRICE_CEIL - PRICE_FLOOR;
  const lo = Math.min(Math.max(min, PRICE_FLOOR), PRICE_CEIL);
  const hi = Math.min(Math.max(max, lo), PRICE_CEIL);
  const left = Math.round(((lo - PRICE_FLOOR) / span) * 1000) / 10;
  const raw = Math.round(((hi - lo) / span) * 1000) / 10;
  const width = Math.max(raw, BAR_MIN_WIDTH);
  return { left: Math.min(left, 100 - width), width };
}

export interface CleanCandidate {
  /** From a product with a verified price: a real sellable item, not a showcase collage. */
  readonly priced: boolean;
  /** How text-heavy the photograph is, 0..1; lower is a cleaner product shot. */
  readonly busy: number;
  /** Pixel area, to prefer a larger version when two are equally clean. */
  readonly area: number;
  /** Position in the catalogue, newest first (lower is newer). */
  readonly index: number;
}

/**
 * The cleanest photograph to represent a group: from a priced product first, then the least
 * text-heavy (infographic covers lose to product shots), then the largest, then the newest.
 */
export function pickCleanest<T extends CleanCandidate>(items: readonly T[]): T | null {
  if (items.length === 0) return null;
  return items.reduce((best, item) => {
    if (item.priced !== best.priced) return item.priced ? item : best;
    if (item.busy !== best.busy) return item.busy < best.busy ? item : best;
    if (item.area !== best.area) return item.area > best.area ? item : best;
    return item.index < best.index ? item : best;
  });
}
