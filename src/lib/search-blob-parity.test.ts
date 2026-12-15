import { describe, expect, it } from 'vitest';
// Plain ESM helper shared with scripts/seed-db.mjs, which cannot import TypeScript.
// Its JSDoc types are checked here too, so the shapes cannot drift either.
import { brandName as brandNameMjs, buildSearchBlob, foldSearch as foldSearchMjs } from '../../scripts/search-blob.mjs';
import { buildSearchHaystack, foldSearch } from './search';
import { brandName } from './text';

/**
 * `products.search_blob` is written by the seed script (plain ESM) and read by the SQL catalog
 * query (TypeScript). If the two implementations ever disagree, catalog search silently returns
 * wrong results once the catalog is large enough to use the SQL strategy — the kind of bug that
 * only shows up in production. These tests fail loudly instead.
 */

type Haystack = Parameters<typeof buildSearchHaystack>[0];

const fixtures: readonly Haystack[] = [
  {
    brand: 'Yves Saint Laurent',
    brandKey: 'Yves_Saint_Laurent',
    name: 'Couture Mini Clutch Eyeshadow Palette',
    title: 'YSL Couture Mini Clutch',
    category: '02_Makeup_Dekorativ_Kosmetika',
    subcategory: 'Eye_Makeup',
    volume: '4 q',
    keyActives: ['Sweet Almond Oil', 'Coffee Seed Oil', 'Prickly Pear Extract'],
    summary: { az: 'Göz kölgəsi paleti', ru: 'Палетка теней', en: 'Eyeshadow palette' },
  },
  {
    brand: 'Lancôme',
    brandKey: 'Lancome',
    name: 'Rénergie H.C.F. Triple Serum',
    title: 'Lancôme Rénergie',
    category: '01_Skincare_Deri_Baximi',
    subcategory: 'Serums',
    volume: '15 ml',
    keyActives: ['Hyaluronic Acid', 'Niacinamide', 'Ferulic Acid'],
    summary: { az: 'Üz üçün serum — qırışlara qarşı', ru: 'Сыворотка для лица', en: 'Facial serum' },
  },
  {
    // Every optional field empty: the two implementations must agree on the degenerate case too.
    brand: '',
    brandKey: 'Unknown_Brand',
    name: '',
    title: '',
    category: '',
    subcategory: '',
    volume: '',
    keyActives: [],
    summary: { az: '', ru: '', en: '' },
  },
  {
    // More than six actives, to pin the slice(0, 6) boundary in both copies.
    brand: "Kiehl's",
    brandKey: 'Kiehls',
    name: 'Ultra Facial Cream',
    title: "Kiehl's Ultra Facial",
    category: '01_Skincare_Deri_Baximi',
    subcategory: 'Moisturisers',
    volume: '50 ml',
    keyActives: ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'],
    summary: { az: 'Nəmləndirici krem', ru: 'Увлажняющий крем', en: 'Moisturiser' },
  },
];

describe('search blob parity between src/lib/search.ts and scripts/search-blob.mjs', () => {
  it('folds identically, including Azerbaijani letters and combining accents', () => {
    const samples = ['Ətir', 'Şampun', 'Lancôme', 'Kiehl’s', 'ĞÖÜIİÇŞƏ', '', 'Üz kremi'];
    for (const sample of samples) {
      expect(foldSearchMjs(sample), `fold(${JSON.stringify(sample)})`).toBe(foldSearch(sample));
    }
  });

  it('builds identical haystacks for every fixture', () => {
    for (const fixture of fixtures) {
      expect(buildSearchBlob(fixture), `blob for ${fixture.brandKey}`).toBe(buildSearchHaystack(fixture));
    }
  });

  it('builds identical haystacks when category labels are supplied', () => {
    const labels = ['Makiyaj', 'Göz makiyajı'];
    for (const fixture of fixtures) {
      expect(buildSearchBlob(fixture, labels), `labelled blob for ${fixture.brandKey}`).toBe(
        buildSearchHaystack(fixture, labels),
      );
    }
  });

  it('resolves every brand key to the same customer-facing name', () => {
    const keys = [
      ...fixtures.map((f) => f.brandKey),
      'Allies_of_Skin', 'Avene', 'Balmain_Hair', 'Bobbi_Brown', 'Dolce_and_Gabbana', 'Estee_Lauder',
      'EuroHealthBeautyTravel', 'Giorgio_Armani', 'Hermes', 'Kerastase', 'Kiehls', 'Kiko_Milano',
      'LOccitane', 'Lancome', 'MAC_Cosmetics', 'Multi-Brand', 'Paulas_Choice', 'Peter_Thomas_Roth',
      'The_Ordinary', 'Yves_Saint_Laurent', 'ZOEVA',
      // Unmapped keys must fall back identically.
      'Some_New_Brand', 'Dior', '',
    ];
    for (const key of keys) {
      expect(brandNameMjs(key), `brandName(${JSON.stringify(key)})`).toBe(brandName(key));
    }
  });

  it('expands brand aliases the same way, so "ysl" finds Yves Saint Laurent', () => {
    const ysl = fixtures[0];
    expect(buildSearchBlob(ysl)).toContain('ysl');
    expect(buildSearchHaystack(ysl)).toContain('ysl');
  });
});
