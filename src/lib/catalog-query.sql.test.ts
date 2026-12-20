import { pathToFileURL } from 'node:url';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

/**
 * Proves the SQL strategy agrees with the in-memory one.
 *
 * The catalog layer switches to SQL once the catalog outgrows `CATALOG_MEMORY_MAX`. That switch is
 * invisible to callers, so the only thing that makes it safe is both strategies returning the same
 * products in the same order for the same query. These tests force the SQL strategy on a small
 * fixture catalog (by setting the threshold to 0 before the module loads) and compare it, query by
 * query, against the memory strategy running on the identical data.
 *
 * Without this, the SQL path would first run in production on the day the catalog crosses the
 * threshold — which is exactly when nobody is watching.
 */

const dir = mkdtempSync(path.join(tmpdir(), 'irzano-catalog-'));
const dbFile = path.join(dir, 'catalog-test.db');

// Must be set before src/db/index.ts is imported: it builds its client at module load.
process.env.TURSO_DATABASE_URL = pathToFileURL(dbFile).href;
delete process.env.TURSO_AUTH_TOKEN;

type CatalogQueryModule = typeof import('./catalog-query');
type ProductQuery = Parameters<CatalogQueryModule['queryProducts']>[0];

let mod: CatalogQueryModule;

/** Forces the SQL strategy for the next query, whatever the catalog's real size is. */
function useSql(): void {
  process.env.CATALOG_MEMORY_MAX = '0';
  mod.invalidateCatalogShape();
}

/** Forces the in-memory strategy. */
function useMemory(): void {
  process.env.CATALOG_MEMORY_MAX = '100000';
  mod.invalidateCatalogShape();
}

async function viaSql(q: ProductQuery) {
  useSql();
  return mod.queryProducts(q);
}

async function viaMemory(q: ProductQuery) {
  useMemory();
  return mod.queryProducts(q);
}

interface Fixture {
  readonly id: string;
  readonly brandKey: string;
  readonly name: string;
  readonly category: string;
  readonly priceMin: number | null;
  readonly inBaku: boolean;
  readonly postedAt: string;
  readonly idx: number;
  readonly summary: string;
}

const fixtures: readonly Fixture[] = [
  { id: 'f1', brandKey: 'Yves_Saint_Laurent', name: 'Couture Clutch Palette', category: 'makeup', priceMin: 125, inBaku: false, postedAt: '2026-12-01', idx: 0, summary: 'Göz kölgəsi paleti' },
  { id: 'f2', brandKey: 'Lancome', name: 'Rénergie Triple Serum', category: 'skincare', priceMin: 105, inBaku: true, postedAt: '2026-11-20', idx: 1, summary: 'Üz üçün serum' },
  { id: 'f3', brandKey: 'Kiehls', name: 'Ultra Facial Cream', category: 'skincare', priceMin: null, inBaku: false, postedAt: '2026-11-10', idx: 2, summary: 'Nəmləndirici krem' },
  { id: 'f4', brandKey: 'Kiko_Milano', name: 'Sun-Kissed Bronzer', category: 'makeup', priceMin: 35, inBaku: true, postedAt: '2026-10-05', idx: 3, summary: 'Bronzer' },
  { id: 'f5', brandKey: 'The_Ordinary', name: 'Niacinamide Serum', category: 'skincare', priceMin: 28, inBaku: false, postedAt: '2026-09-01', idx: 4, summary: 'Serum' },
  { id: 'f6', brandKey: 'Lancome', name: 'Absolue Rich Cream', category: 'skincare', priceMin: null, inBaku: false, postedAt: '2026-08-01', idx: 5, summary: 'Lüks krem' },
  { id: 'f7', brandKey: 'ZOEVA', name: 'Brush Set', category: 'makeup', priceMin: 65, inBaku: false, postedAt: '2026-07-01', idx: 6, summary: 'Fırça dəsti' },
  { id: 'DeVHIS-jZHp', brandKey: 'Shiseido', name: 'Eudermine Essence', category: 'skincare', priceMin: 130, inBaku: false, postedAt: '2026-12-05', idx: 7, summary: 'Essensiya' },
];

beforeAll(async () => {
  const { client, ensureReady } = await import('../db');
  await ensureReady();

  const { buildSearchBlob, brandName } = (await import('../../scripts/search-blob.mjs')) as {
    buildSearchBlob: (p: unknown, labels?: readonly string[]) => string;
    brandName: (k: string) => string;
  };

  const now = Date.now();
  for (const f of fixtures) {
    const blob = buildSearchBlob({
      brand: brandName(f.brandKey),
      brandKey: f.brandKey,
      name: f.name,
      title: f.name,
      subcategory: '',
      volume: '',
      keyActives: [],
      summary: { az: f.summary, ru: '', en: '' },
    });
    await client.execute({
      sql: `INSERT INTO products (
              id, slug, type, status, source, idx, brand_key, title, official_name, category, subcategory,
              price_text, price_min, price_max, summary_az, summary_ru, summary_en,
              key_actives_json, benefits_json, how_to_use, target, safety, volume, hook, caption,
              instagram_url, posted_at, fulfillment_mode, baku_stock_qty, source_country, cargo_class,
              weight_grams, search_blob, created_at, updated_at
            ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
            ON CONFLICT(id) DO NOTHING`,
      args: [
        f.id, f.id, 'product', 'published', 'studio', f.idx, f.brandKey, f.name, f.name,
        f.category, '', f.priceMin ? `${f.priceMin} azn` : '', f.priceMin, f.priceMin,
        f.summary, '', '', '[]', '[]', '', '', '', '', '', '', '', f.postedAt,
        f.inBaku ? 'baku_stock' : 'europe_preorder', f.inBaku ? 1 : 0, 'DK',
        'standard_cosmetics_bags', 0, blob, now, now,
      ],
    });
  }

  mod = await import('./catalog-query');
});

afterAll(async () => {
  // Windows keeps a lock on the SQLite file until the client is closed, and the OS may still hold
  // it briefly after that. The temp directory is disposable either way, so a failed cleanup must
  // never fail the suite.
  try {
    const { client } = await import('../db');
    client.close();
  } catch {
    // Already closed.
  }
  try {
    rmSync(dir, { recursive: true, force: true });
  } catch {
    // The OS will reclaim the temp directory.
  }
});

const queries: readonly { label: string; q: ProductQuery }[] = [
  { label: 'everything, featured', q: { limit: 50 } },
  { label: 'everything, newest first', q: { sort: 'new', limit: 50 } },
  { label: 'cheapest first', q: { sort: 'price-up', limit: 50 } },
  { label: 'dearest first', q: { sort: 'price-down', limit: 50 } },
  { label: 'one category', q: { category: 'skincare', limit: 50 } },
  { label: 'one brand', q: { brandSlug: 'lancome', limit: 50 } },
  { label: 'in Baku only', q: { inBakuOnly: true, limit: 50 } },
  { label: 'priced only', q: { pricedOnly: true, limit: 50 } },
  { label: 'category + priced + sorted', q: { category: 'skincare', pricedOnly: true, sort: 'price-up', limit: 50 } },
  { label: 'first page', q: { limit: 3, offset: 0 } },
  { label: 'second page', q: { limit: 3, offset: 3 } },
  { label: 'page past the end', q: { limit: 3, offset: 90 } },
  { label: 'excluding one product', q: { excludeId: 'f2', limit: 50 } },
  { label: 'search by brand name', q: { q: 'lancome', limit: 50 } },
  { label: 'search by brand alias', q: { q: 'ysl', limit: 50 } },
  { label: 'search matching nothing', q: { q: 'zzzznothing', limit: 50 } },
  { label: 'delivery eu_standard', q: { delivery: 'eu_standard', limit: 50 } },
  { label: 'delivery baku', q: { delivery: 'baku', limit: 50 } },
  { label: 'price range 30..110', q: { minPrice: 30, maxPrice: 110, limit: 50 } },
  { label: 'sort by rating', q: { sort: 'rating', limit: 50 } },
];

describe('SQL strategy', () => {
  it('has the full-text index enabled, so the FTS path is really under test', async () => {
    const { isFtsEnabled } = await import('../db/migrate');
    expect(isFtsEnabled()).toBe(true);
  });

  it('is actually the strategy under test', async () => {
    expect((await viaSql({ limit: 1 })).strategy).toBe('sql');
    expect((await viaMemory({ limit: 1 })).strategy).toBe('memory');
  });

  it.each(queries.map((entry) => [entry.label, entry.q] as const))(
    'returns the same products in the same order as memory: %s',
    async (_label, q) => {
      const sqlPage = await viaSql(q);
      const memPage = await viaMemory(q);

      expect(sqlPage.items.map((p) => p.id)).toEqual(memPage.items.map((p) => p.id));
      expect(sqlPage.total).toBe(memPage.total);
      expect(sqlPage.hasMore).toBe(memPage.hasMore);
    },
  );

  it('pages through the whole catalog without gaps or repeats', async () => {
    const seen: string[] = [];
    let offset = 0;
    for (let guard = 0; guard < 20; guard += 1) {
      const page = await viaSql({ limit: 2, offset });
      seen.push(...page.items.map((p) => p.id));
      // Advancing by the reported window, the way the client pager does.
      expect(page.nextOffset).toBeGreaterThan(offset);
      offset = page.nextOffset;
      if (!page.hasMore) break;
    }
    expect(new Set(seen).size).toBe(seen.length);
    expect(seen.sort()).toEqual(fixtures.map((f) => f.id).sort());
  });

  it('never returns more than the hard page cap, whatever the caller asks for', async () => {
    const page = await viaSql({ limit: 1_000_000 });
    expect(page.limit).toBeLessThanOrEqual(mod.MAX_PAGE_SIZE);
  });

  it('reports a total independent of the page size', async () => {
    const small = await viaSql({ limit: 2 });
    const large = await viaSql({ limit: 50 });
    expect(small.total).toBe(large.total);
    expect(small.total).toBe(fixtures.length);
  });

  /**
   * The FTS5 index matches word prefixes; the LIKE scan it replaced matched anywhere inside a word.
   * The SQL path retries the scan when the index returns nothing, so switching the index on can
   * only ever add speed, never remove a result a customer used to get. These are the cases that
   * would regress if that retry were dropped.
   */
  describe('mid-word search still works once the index is in play', () => {
    it.each([
      ['aint', 'inside "saint" in Yves Saint Laurent'],
      ['nergie', 'inside "renergie"'],
      ['acial', 'inside "facial"'],
    ])('finds %s (%s), matching the in-memory matcher', async (fragment) => {
      const sqlPage = await viaSql({ q: fragment, limit: 50 });
      const memPage = await viaMemory({ q: fragment, limit: 50 });

      expect(memPage.items.length, 'fixture should match in memory').toBeGreaterThan(0);
      expect(sqlPage.items.map((p) => p.id)).toEqual(memPage.items.map((p) => p.id));
      expect(sqlPage.total).toBe(memPage.total);
    });

    /**
     * The full-text match expression is null both for a query with no tokens and for one whose
     * tokens cannot be satisfied. Reading the second as "no filter" would drop the text condition
     * and hand back the entire catalog — on a public endpoint — for a query that must match
     * nothing. These are the inputs that produce it.
     */
    it.each(['???', '+++', '!!!', '"', 'lancome ???'])(
      'returns nothing, not everything, for the unsatisfiable query %j',
      async (q) => {
        const sqlPage = await viaSql({ q, limit: 50 });
        const memPage = await viaMemory({ q, limit: 50 });

        expect(sqlPage.total).toBe(memPage.total);
        expect(sqlPage.items.map((p) => p.id)).toEqual(memPage.items.map((p) => p.id));
        expect(sqlPage.total).toBeLessThan(fixtures.length);
      },
    );

    it('still reports a genuinely empty result as empty', async () => {
      const sqlPage = await viaSql({ q: 'zzzqwertynothing', limit: 50 });
      const memPage = await viaMemory({ q: 'zzzqwertynothing', limit: 50 });
      expect(sqlPage.total).toBe(0);
      expect(memPage.total).toBe(0);
    });
  });

  it('returns nothing for a brand that does not exist, rather than everything', async () => {
    const page = await viaSql({ brandSlug: 'not-a-real-brand', limit: 50 });
    expect(page.items).toHaveLength(0);
    expect(page.total).toBe(0);
  });

  it('orders clean studio covers ahead of promo graphics in featured sort identically across SQL and memory', async () => {
    const sqlPage = await viaSql({ sort: 'featured', limit: 50 });
    const memPage = await viaMemory({ sort: 'featured', limit: 50 });
    expect(sqlPage.items.map((p) => p.id)).toEqual(memPage.items.map((p) => p.id));
    const idxClean = memPage.items.findIndex((p) => p.id === 'f1');
    const idxPromo = memPage.items.findIndex((p) => p.id === 'DeVHIS-jZHp');
    expect(idxClean).toBeGreaterThanOrEqual(0);
    expect(idxPromo).toBeGreaterThan(idxClean);
  });
});
