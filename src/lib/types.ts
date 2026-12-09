export type Lang = 'az' | 'ru' | 'en';

export const LANGS: readonly Lang[] = ['az', 'ru', 'en'];

export interface ImageMedia {
  readonly kind: 'image';
  /** Path prefix under /media without the width suffix, e.g. "p/DQG6KxOjYcW/1". */
  readonly base: string;
  readonly w: number;
  readonly h: number;
  /** Widths that exist on disk as `${base}-${width}.webp`. */
  readonly widths: readonly number[];
  /** Average colour, used as the placeholder behind the image. */
  readonly color: string;
  /** The darkest large tone of the picture, used for colour fields. */
  readonly dark: string;
  /** How text-heavy the picture is, 0..1; low means a clean product shot (see sync-catalog.mjs). */
  readonly busy: number;
}

export interface VideoMedia {
  readonly kind: 'video';
  readonly src: string;
  readonly poster: string | null;
}

export type Media = ImageMedia | VideoMedia;

/** One listing as written by scripts/sync-catalog.mjs into src/data/catalog.json. */
export interface RawItem {
  readonly id: string;
  readonly type: 'product' | 'guide';
  readonly index: number;
  readonly brandKey: string;
  readonly title: string;
  readonly officialName: string;
  readonly category: string;
  readonly subcategory: string;
  readonly priceText: string;
  readonly priceMin: number | null;
  readonly priceMax: number | null;
  readonly inStockBaku: boolean;
  readonly isLimited: boolean;
  readonly isDiscount: boolean;
  readonly summary: Readonly<Record<Lang, string>>;
  readonly keyActives: readonly string[];
  readonly benefits: readonly string[];
  readonly howToUse: string;
  readonly target: string;
  readonly safety: string;
  readonly volume: string;
  readonly hook: string;
  readonly caption: string;
  readonly instagramUrl: string;
  readonly postedAt: string;
  readonly media: readonly Media[];
  readonly fulfillmentMode?: string;
  readonly bakuStockQty?: number;
  readonly sourceCountry?: string;
  readonly cargoClass?: string;
  readonly weightGrams?: number;
}

export interface Product extends RawItem {
  readonly slug: string;
  readonly name: string;
  readonly brand: string;
  readonly brandSlug: string;
}
