import { createClient, type Client } from '@libsql/client';
import { beforeAll, describe, expect, test } from 'vitest';
import { buildSearchHaystack, expandSearchTokens, matchesSearchQuery } from '../lib/search';
import { migrate } from './migrate';
import { ftsMatchExpression, ftsProductIds } from './products-fts';

/**
 * Parity cover between the FTS5 index and the in-memory matcher. Both must read the same folded
 * haystack and honour the same semantics (AND between token groups, OR inside a group); where the
 * prefix-vs-substring change makes them legitimately disagree, the difference is asserted on purpose.
 *
 * Every fixture is synthetic. Brand keys are real code constants from src/lib/search.ts (the alias
 * table is keyed on them), but no product name, volume, price or claim here describes a real product.
 */

interface Fixture {
  id: string;
  blob: string;
}

const fixture = (
  id: string,
  brand: string,
  brandKey: string,
  name: string,
  summary: { az: string; ru: string; en: string },
  keyActives: string[] = [],
): Fixture => ({
  id,
  blob: buildSearchHaystack({
    brand,
    brandKey,
    name,
    title: name,
    category: 'skincare',
    subcategory: '',
    volume: '50 ml',
    keyActives,
    summary,
  }),
});

const FIXTURES: readonly Fixture[] = [
  fixture('test_p_ysl', 'Yves Saint Laurent', 'Yves_Saint_Laurent', 'Test Parfum A', {
    az: 'Test ətir nümunəsi',
    ru: 'Тестовый образец',
    en: 'test eau de parfum sample',
  }),
  fixture('test_p_kerastase', 'Kerastase', 'Kerastase', 'Test Saç Maskası', {
    az: 'Test saç baxımı nümunəsi',
    ru: 'Тестовый уход за волосами',
    en: 'test hair mask sample',
  }),
  fixture(
    'test_p_avene',
    'Avene',
    'Avene',
    'Test Göz Kremi',
    { az: 'Test göz ətrafı nümunəsi', ru: 'Тестовый крем', en: 'test eye cream sample' },
    ['Niacinamide', 'Panthenol'],
  ),
  fixture('test_p_blocks', 'Test Brand', 'Test_Brand', 'Test Blok Dəsti', {
    az: 'Test oyuncaq nümunəsi',
    ru: 'Тестовый набор',
    en: 'test building blocks sample',
  }),
];

let client: Client;

/** Ids the in-memory matcher returns for a query — the behaviour the storefront has today. */
const memoryIds = (query: string): string[] =>
  FIXTURES.filter((f) => matchesSearchQuery(f.blob, query))
    .map((f) => f.id)
    .sort();

/** Ids the FTS5 index returns for the same query. */
const indexIds = async (query: string): Promise<string[]> => {
  const ids = await ftsProductIds(expandSearchTokens(query), { client });
  return (ids ?? []).sort();
};

beforeAll(async () => {
  client = createClient({ url: ':memory:' });
  await migrate(client);
  for (const [i, f] of FIXTURES.entries()) {
    await client.execute({
      sql: `INSERT INTO products (id, slug, brand_key, title, official_name, category, search_blob, idx, created_at, updated_at)
            VALUES (?, ?, 'Test_Brand', 'Test', 'Test', 'skincare', ?, ?, 1, 1)`,
      args: [f.id, `${f.id}-slug`, f.blob, i],
    });
  }
});

describe('ftsMatchExpression', () => {
  test('ANDs the groups and ORs the alternatives, as prefix phrases', () => {
    expect(ftsMatchExpression([['ysl'], ['krem', 'cream']])).toBe('("ysl"*) AND ("krem"* OR "cream"*)');
  });

  test('quotes alternatives that hold separators or spaces so FTS5 reads them as phrases', () => {
    // "eau de"* is a phrase prefix (eau followed by de*), and "d&g"* tokenizes to the adjacent pair d + g*.
    expect(ftsMatchExpression([['eau de', 'd&g']])).toBe('("eau de"* OR "d&g"*)');
  });

  test('an empty query is "no opinion", an untokenizable group matches nothing', () => {
    expect(ftsMatchExpression([])).toBeNull();
    expect(ftsMatchExpression([['!!!']])).toBeNull();
    expect(ftsMatchExpression([['ysl'], ['???']])).toBeNull();
  });
});

describe('products_fts triggers', () => {
  test('indexes every product inserted through the ordinary INSERT path', async () => {
    const indexed = (await client.execute('SELECT COUNT(*) AS n FROM products_fts')).rows[0].n;
    expect(Number(indexed)).toBe(FIXTURES.length);
  });

  test('a plain UPDATE of search_blob re-indexes the product, without the writer knowing', async () => {
    await client.execute({
      sql: 'UPDATE products SET search_blob = ? WHERE id = ?',
      args: ['test retinol renewed sample', 'test_p_blocks'],
    });

    expect(await indexIds('retinol')).toEqual(['test_p_blocks']);
    expect(await indexIds('blok')).toEqual([]);
    // Exactly one index row survives the delete-then-insert.
    const rows = await client.execute({
      sql: 'SELECT COUNT(*) AS n FROM products_fts WHERE product_id = ?',
      args: ['test_p_blocks'],
    });
    expect(Number(rows.rows[0].n)).toBe(1);

    // Restore the fixture for the parity cases below.
    await client.execute({
      sql: 'UPDATE products SET search_blob = ? WHERE id = ?',
      args: [FIXTURES[3].blob, 'test_p_blocks'],
    });
    expect(await indexIds('blok')).toEqual(['test_p_blocks']);
  });

  test('deleting a product drops it from the index', async () => {
    await client.execute({
      sql: `INSERT INTO products (id, slug, brand_key, title, official_name, category, search_blob, idx, created_at, updated_at)
            VALUES ('test_p_temp', 'test-temp-slug', 'Test_Brand', 'Test', 'Test', 'skincare', 'test ephemeral sample', 99, 1, 1)`,
      args: [],
    });
    expect(await indexIds('ephemeral')).toEqual(['test_p_temp']);

    await client.execute("DELETE FROM products WHERE id = 'test_p_temp'");

    expect(await indexIds('ephemeral')).toEqual([]);
  });
});

describe('FTS5 and the in-memory matcher agree', () => {
  const AGREEING_QUERIES: readonly [label: string, query: string][] = [
    ['a brand name', 'Kerastase'],
    ['a brand alias', 'ysl'],
    ['an Azerbaijani word with ə', 'ətir'],
    ['an Azerbaijani word with ö, via its synonym group', 'göz'],
    ['a synonym matching an English description', 'krem'],
    ['two tokens, both of which must hold', 'test göz'],
    ['two tokens where one fails', 'ysl saç'],
    ['a query that should match nothing', 'zzzqwerty'],
  ];

  test.each(AGREEING_QUERIES)('%s: %s', async (_label, query) => {
    expect(await indexIds(query)).toEqual(memoryIds(query));
  });

  test('"krem" really does reach the English "eye cream" fixture', async () => {
    expect(await indexIds('krem')).toEqual(['test_p_avene']);
  });

  test('a two-token query narrows instead of widening', async () => {
    expect(await indexIds('test göz')).toEqual(['test_p_avene']);
    // "test" alone is in every fixture, which is what makes the narrowing meaningful.
    expect(await indexIds('test')).toHaveLength(FIXTURES.length);
  });

  test('an empty query is no opinion, not an empty result', async () => {
    expect(await ftsProductIds(expandSearchTokens(''), { client })).toBeNull();
  });
});

describe('where FTS5 deliberately differs from LIKE', () => {
  /**
   * This is the trade that comes with the index: `LIKE '%token%'` matched a token anywhere inside a
   * word, FTS5 prefix matching only matches at a word boundary. Customers type prefixes, so this is
   * normally what they want — but a mid-word fragment that used to hit will now miss.
   */
  test('a mid-word fragment matched in memory and does not match the index', async () => {
    expect(memoryIds('erast')).toEqual(['test_p_kerastase']); // '%erast%' is inside 'kerastase'
    expect(await indexIds('erast')).toEqual([]); // 'erast*' is not a prefix of any word
  });

  test('the prefix of a word still matches both', async () => {
    expect(await indexIds('keras')).toEqual(memoryIds('keras'));
    expect(await indexIds('keras')).toEqual(['test_p_kerastase']);
  });

  test('a suffix query is the same trade, stated for the record', async () => {
    expect(memoryIds('kimi')).toEqual([]); // nothing in the fixtures, in either engine
    expect(memoryIds('maskasi')).toEqual(['test_p_kerastase']);
    // 'maskasi' is a whole word in the blob, so prefix matching reaches it too.
    expect(await indexIds('maskasi')).toEqual(['test_p_kerastase']);
  });
});
