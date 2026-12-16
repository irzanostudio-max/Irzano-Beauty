/**
 * Adaptive catalog query layer.
 *
 * One stable API for every catalog read, with two interchangeable execution strategies:
 *
 *  - `memory`: the whole published catalog is already in process (`getLiveCatalog()`, 30s TTL).
 *    Filtering and sorting run over that array. Zero extra round trips — this is what keeps the
 *    site instant today, and it stays the chosen strategy while the catalog is small.
 *
 *  - `sql`: filtering, sorting and paging run in SQLite with `WHERE` / `ORDER BY` / `LIMIT`, so
 *    the work of narrowing the catalog scales with the index rather than with the array, and a
 *    search is answered by the full-text index instead of a scan over every product.
 *
 * The strategy is chosen per call from the catalog's own size, so nothing needs rewriting as the
 * catalog grows. Both paths are ordered by the same pure comparator and are covered by the same
 * tests, so results are identical at any size.
 *
 * **What the SQL path does not yet do.** It selects ids, then resolves them through the in-process
 * catalog, so it still loads the whole catalog once per 30s window — on top of its own queries.
 * That is strictly more work than the memory path, not less. It buys the right things even so:
 * filtering and ordering happen in the database, the page is bounded, and search is indexed. But
 * the row-count ceiling only really lifts when this selects product columns directly and
 * `live-catalog.ts` stops being the way rows become `Product`s. Until then, treat
 * `CATALOG_MEMORY_MAX` as the point where the two costs cross over, not as a hard ceiling that has
 * been removed. `nextOffset` exists because of this: the id set and the resolved products can
 * disagree when the catalog cache is stale.
 */

import { and, asc, desc, eq, gt, gte, inArray, isNotNull, like, lte, ne, or, sql, type SQL } from 'drizzle-orm';
import { client as libsqlClient, db, ensureReady } from '../db';
import { isFtsEnabled } from '../db/migrate';
import { ftsMatchExpression } from '../db/products-fts';
import { products as productsTable } from '../db/schema';
import {
  CANONICAL_ACTIVES,
  CLINICAL_GOALS,
  DELIVERY_SPEEDS,
  extractProductActives,
  extractProductGoals,
  normalizeActive,
  normalizeDelivery,
  normalizeGoal,
  parsePositivePrice,
  productDeliverySpeed,
  type CanonicalActive,
  type ClinicalGoal,
  type DeliverySpeed,
} from './facets';
import { isStudioPresentation, STUDIO_DEPRIORITIZE_IDS } from './presentation';
import { getLiveCatalog } from './live-catalog';
import { buildSearchHaystack, expandSearchTokens, matchesSearchQuery } from './search';
import { verifiedRatingMap, verifiedReview } from './verified-rating';
import type { Brand } from './catalog';
import type { Product } from './types';

export type CatalogSort = 'featured' | 'new' | 'price-up' | 'price-down' | 'rating';
export type CatalogStrategy = 'memory' | 'sql';

export interface ProductQuery {
  readonly category?: string;
  readonly brandSlug?: string;
  readonly q?: string;
  readonly inBakuOnly?: boolean;
  readonly pricedOnly?: boolean;
  readonly goal?: ClinicalGoal;
  readonly active?: CanonicalActive;
  readonly delivery?: DeliverySpeed;
  readonly minPrice?: number;
  readonly maxPrice?: number;
  readonly sort?: CatalogSort;
  readonly limit?: number;
  readonly offset?: number;
  /** Excludes one product id — used for "related products" so the current item never lists itself. */
  readonly excludeId?: string;
  /**
   * Returns every match instead of one page, ignoring `limit`. Server-only: the catalog page uses
   * it while the catalog is small enough to render in full. It is never derived from a URL
   * parameter, so a request can never ask the database for the whole table.
   */
  readonly all?: boolean;
}

export interface ProductPage {
  readonly items: readonly Product[];
  readonly total: number;
  readonly offset: number;
  readonly limit: number;
  /**
   * Where the next page starts. Normally `offset + items.length`, but the SQL strategy can resolve
   * fewer products than it selected ids when its catalog cache is a few seconds stale — and a pager
   * that advanced by the number of rendered cards would then ask for the same offset forever.
   * Callers paging through the catalog must use this rather than counting what they rendered.
   */
  readonly nextOffset: number;
  readonly hasMore: boolean;
  readonly strategy: CatalogStrategy;
}

export interface CatalogShape {
  readonly total: number;
  readonly strategy: CatalogStrategy;
  /**
   * True while the catalog is small enough to ship every card in the HTML and let the client filter
   * instantly with no network. False past `RENDER_ALL_MAX`, where the catalog page switches to
   * server-side paging against `/api/catalog.json`.
   */
  readonly renderAll: boolean;
  readonly pageSize: number;
}

export interface CategoryFacet {
  readonly key: string;
  readonly count: number;
}

export interface CatalogFacets {
  readonly total: number;
  readonly categories: readonly CategoryFacet[];
  readonly brands: readonly Brand[];
  readonly goals: readonly { key: ClinicalGoal; count: number }[];
  readonly actives: readonly { key: CanonicalActive; count: number }[];
  readonly deliveries: readonly { key: DeliverySpeed; count: number }[];
}

/** Rows a single page renders. Mirrors `PAGE_SIZE` in `src/scripts/catalog-filter.ts`. */
export const PAGE_SIZE = 24;

/** Hard ceiling on a single page, so a crafted `?limit=` can never ask for the whole table. */
export const MAX_PAGE_SIZE = 96;

function envInt(name: string, fallback: number): number {
  const raw = typeof process !== 'undefined' ? process.env?.[name] : undefined;
  if (raw === undefined || raw === null || String(raw).trim() === '') return fallback;
  const parsed = Number(raw);
  // Zero is meaningful here — it forces the SQL strategy — so only junk falls back.
  return Number.isFinite(parsed) && parsed >= 0 ? Math.floor(parsed) : fallback;
}

/** Default for `CATALOG_MEMORY_MAX`. */
export const DEFAULT_MEMORY_CATALOG_MAX = 1200;

/** Default for `CATALOG_RENDER_ALL_MAX`. */
export const DEFAULT_RENDER_ALL_MAX = 600;

/**
 * Past this many published products the in-memory catalog stops being the cheap option: every cold
 * start would pull the whole table plus its media. Above it, reads go to SQL.
 *
 * Read from the environment on each call rather than captured at module load, so the thresholds can
 * be tuned by setting an env var without rebuilding, and so tests can exercise both strategies.
 */
export function memoryCatalogMax(): number {
  return envInt('CATALOG_MEMORY_MAX', DEFAULT_MEMORY_CATALOG_MAX);
}

/**
 * Past this many published products the catalog page stops shipping every card in the HTML.
 * Deliberately lower than `memoryCatalogMax()`: the HTML weight bites before the query cost does.
 */
export function renderAllMax(): number {
  return envInt('CATALOG_RENDER_ALL_MAX', DEFAULT_RENDER_ALL_MAX);
}

function clampLimit(limit: number | undefined): number {
  if (!Number.isFinite(limit) || (limit ?? 0) <= 0) return PAGE_SIZE;
  return Math.min(Math.floor(limit as number), MAX_PAGE_SIZE);
}

function clampOffset(offset: number | undefined): number {
  if (!Number.isFinite(offset) || (offset ?? 0) <= 0) return 0;
  return Math.floor(offset as number);
}

export function catalogFilters(params: URLSearchParams): ProductQuery {
  return {
    category: params.get('category') || undefined,
    brandSlug: params.get('brand') || undefined,
    q: params.get('q')?.trim().slice(0, 80) || undefined,
    inBakuOnly: params.get('baku') === '1',
    pricedOnly: params.get('priced') === '1',
    goal: normalizeGoal(params.get('goal')),
    active: normalizeActive(params.get('active')),
    delivery: normalizeDelivery(params.get('delivery')),
    minPrice: parsePositivePrice(params.get('minPrice')),
    maxPrice: parsePositivePrice(params.get('maxPrice')),
    sort: normalizeSort(params.get('sort')),
  };
}

export function normalizeSort(raw: string | null | undefined): CatalogSort {
  return raw === 'new' || raw === 'price-up' || raw === 'price-down' || raw === 'rating' ? raw : 'featured';
}

/* ------------------------------------------------------------------ *
 * Ordering — one comparator, used by the memory path and mirrored by  *
 * the SQL `ORDER BY` below. Pure, so it is unit-tested directly.      *
 * ------------------------------------------------------------------ */

function baseOrder(a: Product, b: Product): number {
  return (b.postedAt || '').localeCompare(a.postedAt || '') || a.index - b.index;
}

function lowPrice(p: Product): number | null {
  return p.priceMin ?? null;
}

/**
 * The catalog's sort orders, matching `compare()` in `src/scripts/catalog-filter.ts` exactly:
 * `featured` floats Baku stock, clean studio packshots, then priced items; unpriced items
 * always sink in price sorts.
 */
export function compareProducts(
  sort: CatalogSort,
  ratings?: ReadonlyMap<string, { n: number; mean: number }>,
): (a: Product, b: Product) => number {
  if (sort === 'new') return baseOrder;

  const featuredCompare = (a: Product, b: Product): number => {
    const bakuDelta = Number(b.inStockBaku) - Number(a.inStockBaku);
    if (bakuDelta !== 0) return bakuDelta;
    const pricedDelta = Number(lowPrice(b) !== null) - Number(lowPrice(a) !== null);
    if (pricedDelta !== 0) return pricedDelta;
    const studioDelta = Number(isStudioPresentation(b.id)) - Number(isStudioPresentation(a.id));
    if (studioDelta !== 0) return studioDelta;
    return baseOrder(a, b);
  };

  if (sort === 'featured') return featuredCompare;

  if (sort === 'rating') {
    return (a, b) => {
      const ra = ratings?.get(a.id);
      const rb = ratings?.get(b.id);
      const meanDelta = (rb?.mean ?? 0) - (ra?.mean ?? 0);
      if (meanDelta !== 0) return meanDelta;
      const countDelta = (rb?.n ?? 0) - (ra?.n ?? 0);
      if (countDelta !== 0) return countDelta;
      return featuredCompare(a, b);
    };
  }

  const direction = sort === 'price-down' ? -1 : 1;
  return (a, b) => {
    const pa = lowPrice(a);
    const pb = lowPrice(b);
    if (pa === null && pb === null) return baseOrder(a, b);
    if (pa === null) return 1;
    if (pb === null) return -1;
    return (pa - pb) * direction || baseOrder(a, b);
  };
}

/* ------------------------------------------------------------------ *
 * Predicate — again one definition, mirrored by the SQL `WHERE`.      *
 * ------------------------------------------------------------------ */

const haystackCache = new WeakMap<Product, string>();

function haystackFor(product: Product): string {
  const hit = haystackCache.get(product);
  if (hit !== undefined) return hit;
  const built = buildSearchHaystack(product);
  haystackCache.set(product, built);
  return built;
}

export function matchesQuery(product: Product, q: ProductQuery): boolean {
  if (q.category && product.category !== q.category) return false;
  if (q.brandSlug && product.brandSlug !== q.brandSlug) return false;
  if (q.excludeId && product.id === q.excludeId) return false;
  if (q.inBakuOnly && !product.inStockBaku) return false;
  if (q.pricedOnly && product.priceMin == null) return false;
  if (q.delivery && productDeliverySpeed(product) !== q.delivery) return false;
  if (q.minPrice !== undefined && (product.priceMin === null || product.priceMin < q.minPrice)) return false;
  if (q.maxPrice !== undefined && (product.priceMin === null || product.priceMin > q.maxPrice)) return false;
  if (q.goal && !extractProductGoals(product).includes(q.goal)) return false;
  if (q.active && !extractProductActives(product).includes(q.active)) return false;
  if (q.q && !matchesSearchQuery(haystackFor(product), q.q)) return false;
  return true;
}

/* ------------------------------------------------------------------ *
 * Strategy selection                                                   *
 * ------------------------------------------------------------------ */

let shapeCache: { value: CatalogShape; expiresAt: number } | null = null;
const SHAPE_TTL_MS = 30_000;

/** Clears the cached catalog shape so an admin mutation is reflected on this instance at once. */
export function invalidateCatalogShape(): void {
  shapeCache = null;
}

async function publishedCount(): Promise<number | null> {
  try {
    await ensureReady();
    const rows = await db
      .select({ n: sql<number>`count(*)` })
      .from(productsTable)
      .where(and(eq(productsTable.status, 'published'), eq(productsTable.type, 'product')));
    const n = Number(rows[0]?.n);
    return Number.isFinite(n) ? n : null;
  } catch {
    return null;
  }
}

/**
 * Reports how big the catalog is and therefore how it should be read and rendered.
 * Falls back to the in-memory catalog whenever the count query is unavailable, so a database
 * outage degrades to today's behaviour rather than to an error.
 */
export async function getCatalogShape(): Promise<CatalogShape> {
  const now = Date.now();
  if (shapeCache && shapeCache.expiresAt > now) return shapeCache.value;

  // A zero count is treated like an unavailable one. `getLiveCatalog()` serves the static catalog
  // when the products table comes back empty, so the cards would still render while every count,
  // the page heading and the category pills said zero. The number must describe the same catalog
  // the cards came from.
  const counted = await publishedCount();
  const total = counted ? counted : (await getLiveCatalog()).products.length;

  const value: CatalogShape = {
    total,
    strategy: total > memoryCatalogMax() ? 'sql' : 'memory',
    renderAll: total <= renderAllMax(),
    pageSize: PAGE_SIZE,
  };
  shapeCache = { value, expiresAt: now + SHAPE_TTL_MS };
  return value;
}

/* ------------------------------------------------------------------ *
 * Memory strategy                                                      *
 * ------------------------------------------------------------------ */

async function safeVerifiedRatings(): Promise<Map<string, { n: number; mean: number }>> {
  try {
    await ensureReady();
    return await verifiedRatingMap(libsqlClient);
  } catch {
    return new Map();
  }
}

async function queryFromMemory(q: ProductQuery): Promise<ProductPage> {
  const sort = normalizeSort(q.sort);
  const [{ products }, ratings] = await Promise.all([
    getLiveCatalog(),
    sort === 'rating' ? safeVerifiedRatings() : Promise.resolve(undefined),
  ]);
  const offset = q.all ? 0 : clampOffset(q.offset);

  const matched = products.filter((p) => matchesQuery(p, q));
  const limit = q.all ? matched.length : clampLimit(q.limit);
  const sorted = [...matched].sort(compareProducts(sort, ratings));
  const items = sorted.slice(offset, offset + limit);

  return {
    items,
    total: matched.length,
    offset,
    limit,
    nextOffset: offset + items.length,
    hasMore: offset + items.length < matched.length,
    strategy: 'memory',
  };
}

/* ------------------------------------------------------------------ *
 * SQL strategy                                                         *
 * ------------------------------------------------------------------ */

const inStockBakuSql = and(eq(productsTable.fulfillmentMode, 'baku_stock'), gt(productsTable.bakuStockQty, 0));

/** How the SQL path resolved a text query, so the caller can decide whether to retry. */
type TextMatch = 'none' | 'fts' | 'like';

/**
 * Mirrors `matchesSearchQuery`: every token group must match, and a group matches on any of its
 * alternatives. `searchBlob` holds the same folded haystack the memory path builds, so a LIKE scan
 * is exact — it just cannot use an index.
 */
function likeConditions(query: string): SQL[] {
  const out: SQL[] = [];
  for (const group of expandSearchTokens(query)) {
    const alternatives = group.map((alt) => like(productsTable.searchBlob, `%${alt}%`));
    const clause = alternatives.length === 1 ? alternatives[0] : or(...alternatives);
    if (clause) out.push(clause as SQL);
  }
  return out;
}

function sqlConditions(
  q: ProductQuery,
  brandKey: string | undefined,
  textMatch: TextMatch,
  liveProducts: readonly Product[],
): SQL[] {
  const where: SQL[] = [eq(productsTable.status, 'published'), eq(productsTable.type, 'product')];

  if (q.category) where.push(eq(productsTable.category, q.category));
  if (brandKey) where.push(eq(productsTable.brandKey, brandKey));
  if (q.excludeId) where.push(sql`${productsTable.id} <> ${q.excludeId}`);
  if (q.inBakuOnly) where.push(inStockBakuSql as SQL);
  if (q.pricedOnly) where.push(isNotNull(productsTable.priceMin));
  if (q.minPrice !== undefined) where.push(and(isNotNull(productsTable.priceMin), gte(productsTable.priceMin, q.minPrice)) as SQL);
  if (q.maxPrice !== undefined) where.push(and(isNotNull(productsTable.priceMin), lte(productsTable.priceMin, q.maxPrice)) as SQL);

  if (q.delivery === 'baku') {
    where.push(inStockBakuSql as SQL);
  } else if (q.delivery === 'uk') {
    where.push(sql`NOT (${inStockBakuSql})`, eq(productsTable.sourceCountry, 'GB'));
  } else if (q.delivery === 'eu_liquid') {
    where.push(sql`NOT (${inStockBakuSql})`, ne(productsTable.sourceCountry, 'GB'), eq(productsTable.cargoClass, 'perfume_aerosol_liquid'));
  } else if (q.delivery === 'eu_standard') {
    where.push(sql`NOT (${inStockBakuSql})`, ne(productsTable.sourceCountry, 'GB'), ne(productsTable.cargoClass, 'perfume_aerosol_liquid'));
  }

  if (q.goal || q.active) {
    const matchedIds = liveProducts
      .filter((p) => (!q.goal || extractProductGoals(p).includes(q.goal)) && (!q.active || extractProductActives(p).includes(q.active)))
      .map((p) => p.id);
    if (matchedIds.length === 0) where.push(sql`1 = 0`);
    else where.push(inArray(productsTable.id, matchedIds));
  }

  if (q.q && textMatch === 'fts') {
    const groups = expandSearchTokens(q.q);
    const expression = ftsMatchExpression(groups);
    if (expression) {
      // Indexed match. Kept as a subquery so no id list has to be marshalled through the app.
      where.push(
        sql`${productsTable.id} IN (SELECT product_id FROM products_fts WHERE products_fts MATCH ${expression})`,
      );
    } else if (groups.length > 0) {
      where.push(sql`1 = 0`);
    }
  } else if (q.q && textMatch === 'like') {
    where.push(...likeConditions(q.q));
  }

  return where;
}

function sqlOrder(sort: CatalogSort): SQL[] {
  const recency: SQL[] = [desc(productsTable.postedAt), asc(productsTable.index)];

  if (sort === 'new') return recency;
  const studioExpr = STUDIO_DEPRIORITIZE_IDS.length
    ? desc(sql`CASE WHEN ${productsTable.id} NOT IN (${sql.join(STUDIO_DEPRIORITIZE_IDS.map((id) => sql`${id}`), sql`, `)}) THEN 1 ELSE 0 END`)
    : desc(sql`1`);
  const featured: SQL[] = [
    desc(sql`CASE WHEN ${inStockBakuSql} THEN 1 ELSE 0 END`),
    desc(sql`CASE WHEN ${productsTable.priceMin} IS NOT NULL THEN 1 ELSE 0 END`),
    studioExpr,
    ...recency,
  ];
  if (sort === 'featured') return featured;
  if (sort === 'rating') {
    return [
      desc(sql`COALESCE((SELECT avg(r.rating) FROM reviews r WHERE r.product_id = ${productsTable.id} AND ${sql.raw(verifiedReview)}), 0)`),
      desc(sql`COALESCE((SELECT count(*) FROM reviews r WHERE r.product_id = ${productsTable.id} AND ${sql.raw(verifiedReview)}), 0)`),
      ...featured,
    ];
  }
  // Unpriced products sink in both directions, matching the client comparator.
  const priced = desc(sql`CASE WHEN ${productsTable.priceMin} IS NOT NULL THEN 1 ELSE 0 END`);
  const amount =
    sort === 'price-down' ? desc(productsTable.priceMin) : asc(productsTable.priceMin);
  return [priced, amount, ...recency];
}

async function queryFromSql(q: ProductQuery): Promise<ProductPage> {
  const live = await getLiveCatalog();
  const brandKey = q.brandSlug ? live.brandBySlug(q.brandSlug)?.key : undefined;
  if (q.brandSlug && !brandKey) {
    return { items: [], total: 0, offset: 0, limit: clampLimit(q.limit), nextOffset: 0, hasMore: false, strategy: 'sql' };
  }

  // `all` is only ever set while the catalog is small enough to render in full, so it cannot reach
  // this path in practice. It is still capped here so no caller can ask SQL for an unbounded table.
  const limit = q.all ? renderAllMax() : clampLimit(q.limit);
  const offset = q.all ? 0 : clampOffset(q.offset);

  await ensureReady();

  const runWith = async (textMatch: TextMatch) => {
    const where = sqlConditions(q, brandKey, textMatch, live.products);
    const [idRows, countRows] = await Promise.all([
      db
        .select({ id: productsTable.id })
        .from(productsTable)
        .where(and(...where))
        .orderBy(...sqlOrder(normalizeSort(q.sort)))
        .limit(limit)
        .offset(offset),
      db
        .select({ n: sql<number>`count(*)` })
        .from(productsTable)
        .where(and(...where)),
    ]);
    return { idRows, total: Number(countRows[0]?.n ?? 0) };
  };

  const wantsText = Boolean(q.q);
  const canUseFts = wantsText && isFtsEnabled();

  let result = await runWith(canUseFts ? 'fts' : wantsText ? 'like' : 'none');

  // The index matches on word prefixes, a LIKE scan matches anywhere inside a word. So a search
  // that found something before the index existed — a fragment from the middle of a word — would
  // now find nothing. Retrying the exact scan on the empty result keeps the index strictly a
  // speed-up and never a loss of results. The extra query happens only when the answer was zero.
  if (canUseFts && result.total === 0) {
    result = await runWith('like');
  }

  const items = result.idRows
    .map((row) => live.productById(row.id))
    .filter((p): p is Product => p !== undefined);

  return {
    items,
    total: result.total,
    offset,
    limit,
    nextOffset: offset + result.idRows.length,
    hasMore: offset + result.idRows.length < result.total,
    strategy: 'sql',
  };
}

/* ------------------------------------------------------------------ *
 * Public API                                                           *
 * ------------------------------------------------------------------ */

/**
 * The single entry point for every paged catalog read. Picks its strategy from the catalog's size
 * and degrades to the in-memory path if the database is unreachable, so a page never fails on a
 * query error.
 */
export async function queryProducts(q: ProductQuery = {}): Promise<ProductPage> {
  const shape = await getCatalogShape();
  if (shape.strategy === 'memory') return queryFromMemory(q);
  try {
    return await queryFromSql(q);
  } catch (err) {
    console.warn('[catalog-query] SQL path failed, serving from memory:', err instanceof Error ? err.message : err);
    return queryFromMemory(q);
  }
}

/** Convenience wrapper for the many callers that want a short fixed list, not a page. */
export async function listProducts(q: ProductQuery = {}): Promise<readonly Product[]> {
  const page = await queryProducts(q);
  return page.items;
}

/**
 * Category counts and the brand list for the filter UI. Counts come from SQL once the catalog is
 * large, so building the filter sheet never walks the whole table in JS.
 */
function deriveClinicalFacets(products: readonly Product[]) {
  const goalCounts = new Map<ClinicalGoal, number>();
  const activeCounts = new Map<CanonicalActive, number>();
  const deliveryCounts = new Map<DeliverySpeed, number>();

  for (const p of products) {
    for (const g of extractProductGoals(p)) goalCounts.set(g, (goalCounts.get(g) ?? 0) + 1);
    for (const a of extractProductActives(p)) activeCounts.set(a, (activeCounts.get(a) ?? 0) + 1);
    const d = productDeliverySpeed(p);
    deliveryCounts.set(d, (deliveryCounts.get(d) ?? 0) + 1);
  }

  return {
    goals: CLINICAL_GOALS.map((key) => ({ key, count: goalCounts.get(key) ?? 0 })).filter((x) => x.count > 0),
    actives: CANONICAL_ACTIVES.map((key) => ({ key, count: activeCounts.get(key) ?? 0 })).filter((x) => x.count > 0),
    deliveries: DELIVERY_SPEEDS.map((key) => ({ key, count: deliveryCounts.get(key) ?? 0 })).filter((x) => x.count > 0),
  };
}

export async function getCatalogFacets(): Promise<CatalogFacets> {
  const shape = await getCatalogShape();
  const live = await getLiveCatalog();
  const clinical = deriveClinicalFacets(live.products);

  if (shape.strategy === 'memory') {
    const counts = new Map<string, number>();
    for (const p of live.products) counts.set(p.category, (counts.get(p.category) ?? 0) + 1);
    return {
      total: live.products.length,
      categories: [...counts.entries()].map(([key, count]) => ({ key, count })),
      brands: live.brands,
      ...clinical,
    };
  }

  try {
    await ensureReady();
    const rows = await db
      .select({ key: productsTable.category, n: sql<number>`count(*)` })
      .from(productsTable)
      .where(and(eq(productsTable.status, 'published'), eq(productsTable.type, 'product')))
      .groupBy(productsTable.category);
    return {
      total: shape.total,
      categories: rows.map((r) => ({ key: r.key, count: Number(r.n) })),
      brands: live.brands,
      ...clinical,
    };
  } catch {
    const counts = new Map<string, number>();
    for (const p of live.products) counts.set(p.category, (counts.get(p.category) ?? 0) + 1);
    return {
      total: live.products.length,
      categories: [...counts.entries()].map(([key, count]) => ({ key, count })),
      brands: live.brands,
      ...clinical,
    };
  }
}

/**
 * The folded haystack a product's `search_blob` column must hold, so a write path and the SQL
 * query agree on the text being searched. `buildSearchHaystack` already folds its output.
 */
export function searchBlobFor(product: Parameters<typeof buildSearchHaystack>[0]): string {
  // Deliberately takes no category-label argument. It used to default to `[]`, which overrode the
  // labels `buildSearchHaystack` derives from the product — so the one helper named "the blob a
  // product must hold" was the one place guaranteed to build it wrong.
  return buildSearchHaystack(product);
}
