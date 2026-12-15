import { asc, eq } from 'drizzle-orm';
import { db, ensureReady } from '../db';
import { productMedia, products as productsTable } from '../db/schema';
import {
  BRANDS as STATIC_BRANDS,
  CATEGORY_ORDER,
  GUIDES as STATIC_GUIDES,
  PRODUCTS as STATIC_PRODUCTS,
  type Brand,
} from './catalog';
import type { MediaRow } from './media-repo';
import { priceRange, type PriceRange } from './price';
import { estimateWeightGramsFromVolume } from './product-meta';
import type { ProductRow } from './product-repo';
import { brandName, cleanName, productSlug, slugify } from './text';
import type { ImageMedia, Media, Product } from './types';

/** Vault video clips verified to be personal/travel footage rather than product shots. */
const BLOCKED_CLIPS = new Set(['p/Dcd2YnptlHp/2.mp4']);

const LIVE_TTL_MS = 30_000;

export interface LiveCatalog {
  readonly products: readonly Product[];
  readonly guides: readonly Product[];
  readonly brands: readonly Brand[];
  readonly inBaku: readonly Product[];
  readonly fromDb: boolean;
  productBySlug(slug: string): Product | undefined;
  productById(id: string): Product | undefined;
  guideBySlug(slug: string): Product | undefined;
  brandBySlug(slug: string): Brand | undefined;
  brandsByCategory(): { category: string; brands: Brand[] }[];
}

function parseJsonArray(raw: string | null | undefined): string[] {
  try {
    const parsed = JSON.parse(raw || '[]');
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

function parseWidths(raw: string | null | undefined): number[] {
  try {
    const parsed = JSON.parse(raw || '[]');
    return Array.isArray(parsed) ? parsed.map(Number).filter((n) => Number.isFinite(n) && n > 0) : [];
  } catch {
    return [];
  }
}

function toMediaList(rows: readonly MediaRow[]): Media[] {
  const out: Media[] = [];
  for (const m of rows) {
    if (m.kind === 'image' && m.base) {
      const img: ImageMedia = {
        kind: 'image',
        base: m.base,
        w: m.w ?? 800,
        h: m.h ?? 1000,
        widths: parseWidths(m.widthsJson),
        color: m.color ?? '#f1eee7',
        dark: m.dark ?? '#303a27',
        busy: m.busy ?? 0.3,
      };
      if (img.widths.length > 0) out.push(img);
    } else if (m.kind === 'video' && m.src && !BLOCKED_CLIPS.has(m.src)) {
      out.push({ kind: 'video', src: m.src, poster: null });
    }
  }
  return out;
}

function combineRanges(ranges: readonly (PriceRange | null)[]): PriceRange | null {
  const known = ranges.filter((r): r is PriceRange => r !== null);
  if (!known.length) return null;
  return { min: Math.min(...known.map((r) => r.min)), max: Math.max(...known.map((r) => r.max)) };
}

/** Pure builder from DB rows — unit-tested independently of the network/DB client. */
export function buildLiveCatalog(
  rows: readonly ProductRow[],
  mediaRows: readonly MediaRow[],
  staticMediaById?: ReadonlyMap<string, readonly Media[]>,
): LiveCatalog {
  const mediaByProduct = new Map<string, MediaRow[]>();
  for (const m of mediaRows) {
    const list = mediaByProduct.get(m.productId);
    if (list) list.push(m);
    else mediaByProduct.set(m.productId, [m]);
  }

  const published = rows.filter((r) => r.status === 'published');
  const mappedProducts: Product[] = [];
  const mappedGuides: Product[] = [];
  const usedSlugs = new Set<string>();

  for (const r of published) {
    const brand = brandName(r.brandKey);
    const name = cleanName(r.officialName || r.title);
    let slug = r.slug || productSlug(name, r.id);
    if (usedSlugs.has(slug)) slug = `${slug}-${slugify(r.id).slice(0, 6)}`;
    usedSlugs.add(slug);

    const dbMedia = toMediaList(mediaByProduct.get(r.id) ?? []);
    const media = dbMedia.length > 0 ? dbMedia : (staticMediaById?.get(r.id) ?? []);
    const inStockBaku = r.fulfillmentMode === 'baku_stock' && r.bakuStockQty > 0;

    const item: Product = {
      id: r.id,
      type: r.type === 'guide' ? 'guide' : 'product',
      index: r.index ?? 0,
      brandKey: r.brandKey,
      title: r.title,
      officialName: r.officialName,
      category: r.category,
      subcategory: r.subcategory,
      priceText: r.priceText,
      priceMin: r.priceMin,
      priceMax: r.priceMax,
      inStockBaku,
      isLimited: false,
      isDiscount: false,
      summary: { az: r.summaryAz, ru: r.summaryRu, en: r.summaryEn },
      keyActives: parseJsonArray(r.keyActivesJson),
      benefits: parseJsonArray(r.benefitsJson),
      howToUse: r.howToUse,
      target: r.target,
      safety: r.safety,
      volume: r.volume,
      hook: r.hook,
      caption: r.caption,
      instagramUrl: r.instagramUrl,
      postedAt: r.postedAt,
      media,
      fulfillmentMode: r.fulfillmentMode,
      bakuStockQty: r.bakuStockQty,
      sourceCountry: r.sourceCountry,
      cargoClass: r.cargoClass,
      weightGrams: r.weightGrams > 0 ? r.weightGrams : estimateWeightGramsFromVolume(r.volume, r.category),
      slug,
      name,
      brand,
      brandSlug: slugify(brand),
    };
    if (item.type === 'guide') mappedGuides.push(item);
    else mappedProducts.push(item);
  }

  mappedProducts.sort((a, b) => (b.postedAt || '').localeCompare(a.postedAt || '') || a.index - b.index);

  const brandGroups = new Map<string, Product[]>();
  for (const p of mappedProducts) {
    const arr = brandGroups.get(p.brandKey);
    if (arr) arr.push(p);
    else brandGroups.set(p.brandKey, [p]);
  }

  const brands: Brand[] = [...brandGroups.entries()]
    .map(([, list]) => {
      const counts = new Map<string, number>();
      for (const p of list) counts.set(p.category, (counts.get(p.category) ?? 0) + 1);
      const categories = CATEGORY_ORDER.filter((c) => counts.has(c));
      const mainCategory =
        [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] ?? list[0].category;
      return {
        key: list[0].brandKey,
        name: list[0].brand,
        slug: list[0].brandSlug,
        products: list,
        mainCategory,
        categories,
        price: combineRanges(list.map(priceRange)),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'en'));

  return wrapCatalog(mappedProducts, mappedGuides, brands, true);
}

function wrapCatalog(
  products: readonly Product[],
  guides: readonly Product[],
  brands: readonly Brand[],
  fromDb: boolean,
): LiveCatalog {
  const bySlug = new Map(products.map((p) => [p.slug, p]));
  const byId = new Map([...products, ...guides].map((p) => [p.id, p]));
  const gBySlug = new Map(guides.map((g) => [g.slug, g]));
  const bBySlug = new Map(brands.map((b) => [b.slug, b]));
  const inBaku = products.filter((p) => p.inStockBaku);

  return {
    products,
    guides,
    brands,
    inBaku,
    fromDb,
    productBySlug: (slug) => bySlug.get(slug),
    productById: (id) => byId.get(id),
    guideBySlug: (slug) => gBySlug.get(slug),
    brandBySlug: (slug) => bBySlug.get(slug),
    brandsByCategory: () =>
      CATEGORY_ORDER.map((category) => ({
        category,
        brands: brands.filter((b) => b.mainCategory === category),
      })).filter((g) => g.brands.length > 0),
  };
}

const STATIC_MEDIA_MAP = new Map([...STATIC_PRODUCTS, ...STATIC_GUIDES].map((p) => [p.id, p.media]));
const STATIC_FALLBACK = wrapCatalog(STATIC_PRODUCTS, STATIC_GUIDES, STATIC_BRANDS, false);

let cached: { value: LiveCatalog; expiresAt: number } | null = null;
let inFlight: Promise<LiveCatalog> | null = null;

/** Clears the in-process catalog cache so admin mutations surface immediately on this instance. */
export function invalidateLiveCatalogCache(): void {
  cached = null;
}

/**
 * Loads the live published catalog from Turso/libSQL with a short 30s TTL cache and in-flight
 * promise deduplication. Falls back cleanly to build-time `catalog.json` if the DB is unavailable.
 */
export async function getLiveCatalog(): Promise<LiveCatalog> {
  const now = Date.now();
  if (cached && cached.expiresAt > now) return cached.value;
  if (inFlight) return inFlight;
  inFlight = (async () => {
    try {
      await ensureReady();
      const [rows, media] = await Promise.all([
        db.select().from(productsTable).where(eq(productsTable.status, 'published')).orderBy(asc(productsTable.index)),
        db.select().from(productMedia).orderBy(asc(productMedia.position)),
      ]);
      const live = buildLiveCatalog(rows, media, STATIC_MEDIA_MAP);
      cached = { value: live, expiresAt: Date.now() + LIVE_TTL_MS };
      return live;
    } catch (err) {
      console.warn('[live-catalog] falling back to static catalog.json:', err instanceof Error ? err.message : err);
      return STATIC_FALLBACK;
    } finally {
      inFlight = null;
    }
  })();
  return inFlight;
}
