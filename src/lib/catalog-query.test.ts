import { describe, expect, it } from 'vitest';
import { compareProducts, matchesQuery, normalizeSort, type CatalogSort } from './catalog-query';
import { expandSearchTokens, matchesSearchQuery } from './search';
import type { Product } from './types';

function makeProduct(overrides: Partial<Product> = {}): Product {
  return {
    id: 'prod-1',
    type: 'product',
    index: 0,
    brandKey: 'Kiko',
    title: 'Lip Gloss',
    officialName: 'Kiko Lip Gloss',
    category: '02_Makeup_Dekorativ_Kosmetika',
    subcategory: 'Lips',
    priceText: '40 azn',
    priceMin: 40,
    priceMax: 40,
    inStockBaku: false,
    isLimited: false,
    isDiscount: false,
    summary: { az: '', ru: '', en: '' },
    keyActives: [],
    benefits: [],
    howToUse: '',
    target: '',
    safety: '',
    volume: '5 ml',
    hook: '',
    caption: '',
    instagramUrl: '',
    postedAt: '2026-12-01',
    media: [],
    fulfillmentMode: 'eu_cargo',
    bakuStockQty: 0,
    sourceCountry: 'DE',
    cargoClass: 'standard_cosmetics_bags',
    weightGrams: 180,
    slug: 'kiko-lip-gloss',
    name: 'Lip Gloss',
    brand: 'Kiko Milano',
    brandSlug: 'kiko-milano',
    ...overrides,
  } as Product;
}

/** Mirrors `compare()` in src/scripts/catalog-filter.ts, which sorts the rendered cards. */
function clientCompare(sort: CatalogSort): (a: Product, b: Product) => number {
  const order = (p: Product) => p.index;
  const price = (p: Product) => p.priceMin;
  const baku = (p: Product) => (p.inStockBaku ? 1 : 0);

  if (sort === 'featured') {
    return (a, b) => {
      if (baku(a) !== baku(b)) return baku(b) - baku(a);
      const pa = price(a) !== null ? 1 : 0;
      const pb = price(b) !== null ? 1 : 0;
      if (pa !== pb) return pb - pa;
      return order(a) - order(b);
    };
  }
  if (sort === 'new') return (a, b) => order(a) - order(b);

  const direction = sort === 'price-down' ? -1 : 1;
  return (a, b) => {
    const pa = price(a);
    const pb = price(b);
    if (pa === null && pb === null) return order(a) - order(b);
    if (pa === null) return 1;
    if (pb === null) return -1;
    return (pa - pb) * direction || order(a) - order(b);
  };
}

describe('normalizeSort', () => {
  it('accepts the four known sorts', () => {
    expect(normalizeSort('new')).toBe('new');
    expect(normalizeSort('price-up')).toBe('price-up');
    expect(normalizeSort('price-down')).toBe('price-down');
    expect(normalizeSort('featured')).toBe('featured');
  });

  it('falls back to featured for anything else', () => {
    expect(normalizeSort(null)).toBe('featured');
    expect(normalizeSort(undefined)).toBe('featured');
    expect(normalizeSort('; DROP TABLE products')).toBe('featured');
  });
});

describe('compareProducts', () => {
  const sameDay = '2026-12-01';

  it('floats Baku stock above everything else in featured', () => {
    const baku = makeProduct({ id: 'b', index: 9, inStockBaku: true, postedAt: sameDay });
    const other = makeProduct({ id: 'o', index: 0, postedAt: sameDay });
    expect([other, baku].sort(compareProducts('featured'))[0].id).toBe('b');
  });

  it('floats priced above unpriced in featured', () => {
    const priced = makeProduct({ id: 'p', index: 5, priceMin: 40, postedAt: sameDay });
    const unpriced = makeProduct({ id: 'u', index: 0, priceMin: null, priceMax: null, postedAt: sameDay });
    expect([unpriced, priced].sort(compareProducts('featured'))[0].id).toBe('p');
  });

  it('sinks unpriced products in both price directions', () => {
    const cheap = makeProduct({ id: 'cheap', index: 1, priceMin: 20, postedAt: sameDay });
    const dear = makeProduct({ id: 'dear', index: 2, priceMin: 300, postedAt: sameDay });
    const unpriced = makeProduct({ id: 'none', index: 0, priceMin: null, priceMax: null, postedAt: sameDay });

    const up = [unpriced, dear, cheap].sort(compareProducts('price-up')).map((p) => p.id);
    const down = [unpriced, cheap, dear].sort(compareProducts('price-down')).map((p) => p.id);

    expect(up).toEqual(['cheap', 'dear', 'none']);
    expect(down).toEqual(['dear', 'cheap', 'none']);
  });

  it('orders by recency then index for new', () => {
    const older = makeProduct({ id: 'older', postedAt: '2026-01-01', index: 0 });
    const newer = makeProduct({ id: 'newer', postedAt: '2026-12-01', index: 9 });
    expect([older, newer].sort(compareProducts('new')).map((p) => p.id)).toEqual(['newer', 'older']);
  });

  it('agrees with the client-side comparator when every product shares a date', () => {
    const fixtures = [
      makeProduct({ id: 'a', index: 0, priceMin: 120, postedAt: sameDay }),
      makeProduct({ id: 'b', index: 1, priceMin: null, priceMax: null, postedAt: sameDay }),
      makeProduct({ id: 'c', index: 2, priceMin: 35, inStockBaku: true, postedAt: sameDay }),
      makeProduct({ id: 'd', index: 3, priceMin: 35, postedAt: sameDay }),
      makeProduct({ id: 'e', index: 4, priceMin: null, priceMax: null, inStockBaku: true, postedAt: sameDay }),
    ];

    for (const sort of ['featured', 'new', 'price-up', 'price-down'] as const) {
      const server = [...fixtures].sort(compareProducts(sort)).map((p) => p.id);
      const client = [...fixtures].sort(clientCompare(sort)).map((p) => p.id);
      expect(server, `sort=${sort}`).toEqual(client);
    }
  });
});

describe('matchesQuery', () => {
  const product = makeProduct({ category: 'cat-a', brandSlug: 'kiko-milano', priceMin: 40, inStockBaku: false });

  it('passes an empty query', () => {
    expect(matchesQuery(product, {})).toBe(true);
  });

  it('filters on category and brand', () => {
    expect(matchesQuery(product, { category: 'cat-a' })).toBe(true);
    expect(matchesQuery(product, { category: 'cat-b' })).toBe(false);
    expect(matchesQuery(product, { brandSlug: 'kiko-milano' })).toBe(true);
    expect(matchesQuery(product, { brandSlug: 'dior' })).toBe(false);
  });

  it('filters on availability and pricing', () => {
    expect(matchesQuery(product, { inBakuOnly: true })).toBe(false);
    expect(matchesQuery(makeProduct({ inStockBaku: true }), { inBakuOnly: true })).toBe(true);
    expect(matchesQuery(product, { pricedOnly: true })).toBe(true);
    expect(matchesQuery(makeProduct({ priceMin: null, priceMax: null }), { pricedOnly: true })).toBe(false);
  });

  it('excludes a product by id, for related-product lists', () => {
    expect(matchesQuery(product, { excludeId: product.id })).toBe(false);
    expect(matchesQuery(product, { excludeId: 'someone-else' })).toBe(true);
  });

  it('combines every filter with AND', () => {
    expect(matchesQuery(product, { category: 'cat-a', brandSlug: 'dior' })).toBe(false);
  });

  it('filters on clinical goal, canonical active, delivery speed, and price bounds', () => {
    const retinal = makeProduct({
      id: 'r1',
      category: '01_Skincare_Deri_Baximi',
      name: 'Crystal Retinal',
      keyActives: ['Retinaldehyde', 'Niasinamid'],
      priceMin: 120,
      sourceCountry: 'DK',
      cargoClass: 'standard_cosmetics_bags',
    });
    expect(matchesQuery(retinal, { goal: 'anti_aging', active: 'retinol', delivery: 'eu_standard', minPrice: 100, maxPrice: 150 })).toBe(true);
    expect(matchesQuery(retinal, { active: 'niacinamide' })).toBe(true);
    expect(matchesQuery(retinal, { delivery: 'uk' })).toBe(false);
    expect(matchesQuery(retinal, { minPrice: 150 })).toBe(false);
    expect(matchesQuery(retinal, { maxPrice: 100 })).toBe(false);
  });
});

describe('expandSearchTokens', () => {
  it('returns no groups for an empty query, so everything matches', () => {
    expect(expandSearchTokens('')).toEqual([]);
    expect(expandSearchTokens('   ')).toEqual([]);
    expect(matchesSearchQuery('anything', '')).toBe(true);
  });

  it('folds Azerbaijani characters before tokenizing', () => {
    expect(expandSearchTokens('Ətir')[0]).toContain('etir');
  });

  it('always keeps the literal token in its own group', () => {
    for (const group of expandSearchTokens('krem spf')) {
      expect(group.length).toBeGreaterThan(0);
    }
    expect(expandSearchTokens('krem')[0][0]).toBe('krem');
  });

  it('lists a token only once even when it is its own synonym', () => {
    const group = expandSearchTokens('etir')[0];
    expect(new Set(group).size).toBe(group.length);
  });

  it('produces one group per token, so tokens are ANDed', () => {
    expect(expandSearchTokens('dior krem')).toHaveLength(2);
  });

  it('stays consistent with matchesSearchQuery', () => {
    const haystack = 'dior prestige krem face cream';
    expect(matchesSearchQuery(haystack, 'dior krem')).toBe(true);
    expect(matchesSearchQuery(haystack, 'dior sac')).toBe(false);
    // 'krem' expands to include 'cream', so a product described only in English still matches.
    expect(matchesSearchQuery('chanel hydrating cream', 'krem')).toBe(true);
  });
});
