import { describe, expect, test } from 'vitest';
import catalogData from '../data/catalog.json';
import { CATEGORY_LABELS } from '../i18n/ui';
import { buildSearchHaystack, foldSearch, matchesSearchQuery } from './search';
import { brandName, cleanName } from './text';
import type { RawItem } from './types';

const products = (catalogData as unknown as { products: RawItem[] }).products.map((r) => {
  const brand = brandName(r.brandKey);
  const name = cleanName(r.officialName);
  const cats = Object.values(CATEGORY_LABELS[r.category] ?? {});
  return {
    ...r,
    brand,
    name,
    haystack: buildSearchHaystack({ ...r, brand, name }, cats),
  };
});

describe('search folding and local query matching', () => {
  test('matches Azerbaijani query "ətir" across fragrance catalog items', () => {
    const hits = products.filter((p) => matchesSearchQuery(p.haystack, 'ətir'));
    expect(hits.length).toBeGreaterThanOrEqual(5);
  });

  test('matches Azerbaijani query "göz kremi" across eye care items', () => {
    const hits = products.filter((p) => matchesSearchQuery(p.haystack, 'göz kremi'));
    expect(hits.length).toBeGreaterThanOrEqual(5);
  });

  test('matches unaccented brand names: lancome, kerastase, ysl', () => {
    expect(products.filter((p) => matchesSearchQuery(p.haystack, 'lancome')).length).toBe(12);
    expect(products.filter((p) => matchesSearchQuery(p.haystack, 'kerastase')).length).toBe(6);
    expect(products.filter((p) => matchesSearchQuery(p.haystack, 'ysl')).length).toBeGreaterThanOrEqual(7);
  });

  test('foldSearch normalizes Azerbaijani letters', () => {
    expect(foldSearch('Ətir, Göz Kremi, Şampun, Üz')).toBe('etir, goz kremi, sampun, uz');
  });
});
