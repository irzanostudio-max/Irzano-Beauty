import { describe, expect, test } from 'vitest';
import catalogData from '../data/catalog.json';
import { CATEGORY_LABELS } from '../i18n/ui';
import { buildSearchHaystack, damerauLevenshtein, foldSearch, matchesSearchQuery, scoreSearchMatch, suggestSearchTerms } from './search';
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

  test('matches common phonetic typos cleanly via SYNONYMS across SQL and memory', () => {
    expect(products.filter((p) => matchesSearchQuery(p.haystack, 'ritinol')).length).toBeGreaterThanOrEqual(4);
    expect(products.filter((p) => matchesSearchQuery(p.haystack, 'kielhs')).length).toBeGreaterThanOrEqual(8);
  });

  test('suggests closest catalog keywords with Damerau-Levenshtein typo recovery', () => {
    const vocab = ['Retinol', "Kiehl's", 'Lancôme', 'Niacinamide', 'Kerastase', 'Hyaluronic'];
    expect(damerauLevenshtein('retinol', 'retynol')).toBe(1);
    expect(suggestSearchTerms('ritnol', vocab)[0]).toBe('Retinol');
    expect(suggestSearchTerms('kielh', vocab)[0]).toBe("Kiehl's");
    expect(suggestSearchTerms('lancom', vocab)[0]).toBe('Lancôme');
  });

  test('scores exact brand matches above generic mentions', () => {
    const directBrand = scoreSearchMatch({ brand: 'Dior', name: 'Forever Cushion', studio: true }, 'Dior');
    const vagueMention = scoreSearchMatch({ brand: 'Clinique', name: 'Skin Set', actives: 'Dior', studio: false }, 'Dior');
    expect(directBrand).toBeGreaterThan(vagueMention);
  });
});
