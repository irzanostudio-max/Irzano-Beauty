import catalogData from '../data/catalog.json';
import foundData from '../data/found.json';
import { CATEGORY_LABELS, GUIDE_TITLES, label } from '../i18n/ui';
import { pickCleanest } from './brand';
import { PREFERRED_COVER_SLIDE, isStudioPresentation } from './presentation';
import { priceRange, type PriceRange } from './price';
import { brandName, cleanName, productSlug, slugify } from './text';
import type { ImageMedia, Lang, Product, RawItem } from './types';

export interface Brand {
  readonly key: string;
  readonly name: string;
  readonly slug: string;
  readonly products: readonly Product[];
  /** Category the brand has most products in; used to group the line-up. */
  readonly mainCategory: string;
  readonly categories: readonly string[];
  readonly price: PriceRange | null;
}

export interface FoundPicture extends ImageMedia {
  readonly name: string;
  readonly title: string;
  readonly creator: string;
  readonly license: string;
  readonly licenseUrl: string;
  readonly page: string;
  readonly via: string;
}

export const CATEGORY_ORDER = [
  '01_Skincare_Deri_Baximi',
  '02_Makeup_Dekorativ_Kosmetika',
  '03_Hair_Care_Sac_Baximi',
  '04_Fragrance_and_Body',
  '05_Supplements_Qida_Elaveleri',
  '06_Kids_LEGO_and_Accessories',
] as const;

function toProduct(raw: RawItem): Product {
  const brand = brandName(raw.brandKey);
  const name = cleanName(raw.officialName);
  return { ...raw, name, brand, brandSlug: slugify(brand), slug: productSlug(name, raw.id) };
}

function assertUniqueSlugs(items: readonly Product[]): void {
  const seen = new Map<string, string>();
  for (const item of items) {
    const other = seen.get(item.slug);
    if (other) throw new Error(`Two listings share the slug "${item.slug}": ${other} and ${item.id}`);
    seen.set(item.slug, item.id);
  }
}

const data = catalogData as unknown as { products: RawItem[]; guides: RawItem[]; generatedAt: string };

/** Newest Instagram post first. */
export const PRODUCTS: readonly Product[] = data.products
  .map(toProduct)
  .sort((a, b) => (b.postedAt || '').localeCompare(a.postedAt || '') || a.index - b.index);

export const GUIDES: readonly Product[] = data.guides.map(toProduct);

assertUniqueSlugs([...PRODUCTS, ...GUIDES]);

export const CATALOG_GENERATED_AT = data.generatedAt;

const byId = new Map([...PRODUCTS, ...GUIDES].map((p) => [p.id, p]));

export function productById(id: string): Product {
  const product = byId.get(id);
  if (!product) throw new Error(`No listing with id ${id} in src/data/catalog.json`);
  return product;
}

export function guideTitle(guide: Product, lang: Lang): string {
  return GUIDE_TITLES[guide.id]?.[lang] ?? guide.title;
}

function combineRanges(ranges: readonly (PriceRange | null)[]): PriceRange | null {
  const known = ranges.filter((r): r is PriceRange => r !== null);
  if (!known.length) return null;
  return { min: Math.min(...known.map((r) => r.min)), max: Math.max(...known.map((r) => r.max)) };
}

function buildBrands(): Brand[] {
  const groups = new Map<string, Product[]>();
  for (const product of PRODUCTS) groups.set(product.brandKey, [...(groups.get(product.brandKey) ?? []), product]);
  return [...groups.entries()]
    .map(([key, products]) => {
      const counts = new Map<string, number>();
      for (const p of products) counts.set(p.category, (counts.get(p.category) ?? 0) + 1);
      const categories = CATEGORY_ORDER.filter((c) => counts.has(c));
      const mainCategory = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0][0];
      return {
        key,
        name: products[0].brand,
        slug: products[0].brandSlug,
        products,
        mainCategory,
        categories,
        price: combineRanges(products.map(priceRange)),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'en'));
}

export const BRANDS: readonly Brand[] = buildBrands();

export function brandsByCategory(): { category: string; brands: Brand[] }[] {
  return CATEGORY_ORDER.map((category) => ({
    category,
    brands: BRANDS.filter((b) => b.mainCategory === category),
  })).filter((group) => group.brands.length > 0);
}

export function categoryLabel(category: string, lang: Lang): string {
  return label(CATEGORY_LABELS, category, lang);
}

export const IN_BAKU: readonly Product[] = PRODUCTS.filter((p) => p.inStockBaku);

export const FOUND: readonly FoundPicture[] = foundData as unknown as FoundPicture[];

export function foundPicture(name: string): FoundPicture {
  const picture = FOUND.find((f) => f.name === name);
  if (!picture) throw new Error(`No found picture called ${name}; run npm run sync`);
  return picture;
}

export function images(product: Product): ImageMedia[] {
  return product.media.filter((m): m is ImageMedia => m.kind === 'image');
}

export function coverImage(product: Product): ImageMedia | null {
  const imgs = images(product);
  if (imgs.length === 0) return null;
  const preferred = PREFERRED_COVER_SLIDE[product.id];
  if (preferred !== undefined && imgs[preferred]) return imgs[preferred];
  return imgs[0];
}

export function hoverImage(product: Product): ImageMedia | null {
  const imgs = images(product);
  const cover = coverImage(product);
  return imgs.find((img) => img !== cover) ?? null;
}

export interface BrandCardData {
  readonly brand: Brand;
  readonly hero: ImageMedia | null;
  readonly count: number;
  readonly inBaku: number;
}

const MIN_HERO_WIDTH = 400;

/** The single cleanest product photograph across a set of products, to front a brand or category. */
export function cleanestImage(products: readonly Product[]): ImageMedia | null {
  const studioProducts = products.filter((p) => isStudioPresentation(p.id) && images(p).some((img) => img.w >= MIN_HERO_WIDTH));
  const pool = studioProducts.length > 0 ? studioProducts : products;
  const candidates = pool.flatMap((p, index) => {
    const imgs = images(p);
    const preferred = PREFERRED_COVER_SLIDE[p.id];
    const picked =
      preferred !== undefined && imgs[preferred] && imgs[preferred].w >= MIN_HERO_WIDTH
        ? [imgs[preferred]]
        : imgs.filter((img) => img.w >= MIN_HERO_WIDTH);
    return picked.map((img) => ({
      img,
      priced: p.priceMin !== null,
      // Slight preference toward near-square/portrait proportions so wide strips don't get vertically cropped.
      busy: img.busy + (img.h / img.w < 0.85 ? 0.08 : 0),
      area: img.w * img.h,
      index,
    }));
  });
  return pickCleanest(candidates)?.img ?? null;
}

/** A representative photograph and the product count for a category card. */
export function categoryCardFrom(items: readonly Product[], category: string): { hero: ImageMedia | null; count: number } {
  const products = items.filter((p) => p.category === category);
  return { hero: cleanestImage(products), count: products.length };
}

/** A representative photograph and the product count for a category card. */
export function categoryCard(category: string): { hero: ImageMedia | null; count: number } {
  return categoryCardFrom(PRODUCTS, category);
}

/** Everything a brand card shows, with the cleanest product photograph fronting it. */
export function brandCard(brand: Brand): BrandCardData {
  return {
    brand,
    hero: cleanestImage(brand.products),
    count: brand.products.length,
    inBaku: brand.products.reduce((n, p) => n + (p.inStockBaku ? 1 : 0), 0),
  };
}
