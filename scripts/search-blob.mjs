// The folded search haystack stored in `products.search_blob`, which the SQL catalog query scans
// once the catalog outgrows the in-memory strategy.
//
// This mirrors `foldSearch` + `BRAND_ALIASES` + `buildSearchHaystack` in `src/lib/search.ts`.
// The seed script is plain ESM and cannot import TypeScript, so the logic is duplicated here under
// the same convention the slug helpers in `seed-db.mjs` already follow. `src/lib/search-blob-parity.test.ts`
// asserts the two implementations agree character for character, so they cannot drift apart
// silently — if that test goes red, the SQL search is wrong and must be fixed, not the test.

import { categoryLabelsFor } from '../src/lib/category-labels.mjs';

/** Mirrors `foldSearch()` in src/lib/search.ts. */
export function foldSearch(text) {
  return (text || '')
    .toLowerCase()
    .replace(/ə/g, 'e')
    .replace(/ı/g, 'i')
    .replace(/ş/g, 's')
    .replace(/ç/g, 'c')
    .replace(/ğ/g, 'g')
    .replace(/ö/g, 'o')
    .replace(/ü/g, 'u')
    .replace(/['’`]/g, '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');
}

/** Mirrors `BRAND_ALIASES` in src/lib/search.ts. */
export const BRAND_ALIASES = {
  Yves_Saint_Laurent: 'ysl yves saint laurent',
  Dolce_and_Gabbana: 'd&g dg dolce gabbana',
  Peter_Thomas_Roth: 'ptr peter thomas roth',
  Kiko_Milano: 'kiko milano',
  Estee_Lauder: 'estee lauder',
  Giorgio_Armani: 'armani giorgio armani',
  LOccitane: 'loccitane l occitane',
  Kerastase: 'kerastase',
  Lancome: 'lancome',
  Avene: 'avene',
  Kiehls: 'kiehls',
};

/** Mirrors `BRAND_NAMES` in src/lib/text.ts. */
export const BRAND_NAMES = {
  Allies_of_Skin: 'Allies of Skin',
  Avene: 'Avène',
  Balmain_Hair: 'Balmain Hair',
  Bobbi_Brown: 'Bobbi Brown',
  Dolce_and_Gabbana: 'Dolce & Gabbana',
  Estee_Lauder: 'Estée Lauder',
  EuroHealthBeautyTravel: 'Euro Health Beauty Travel',
  Giorgio_Armani: 'Giorgio Armani',
  Hermes: 'Hermès',
  Kerastase: 'Kérastase',
  Kiehls: "Kiehl's",
  Kiko_Milano: 'KIKO Milano',
  LOccitane: "L'Occitane en Provence",
  Lancome: 'Lancôme',
  MAC_Cosmetics: 'MAC',
  'Multi-Brand': 'Multi-brand',
  Paulas_Choice: "Paula's Choice",
  Peter_Thomas_Roth: 'Peter Thomas Roth',
  The_Ordinary: 'The Ordinary',
  Yves_Saint_Laurent: 'Yves Saint Laurent',
  ZOEVA: 'ZOEVA',
};

/** Mirrors `brandName()` in src/lib/text.ts. */
export function brandName(key) {
  return BRAND_NAMES[key] ?? (key || '').replace(/_/g, ' ').trim();
}

/**
 * Mirrors `buildSearchHaystack()` in src/lib/search.ts.
 *
 * @param {{ brand: string, brandKey: string, name: string, title: string, subcategory: string,
 *           volume: string, keyActives: readonly string[],
 *           summary: { az: string, ru: string, en: string } }} product
 * @param {readonly string[]} categoryLabels
 * @returns {string}
 */
export function buildSearchBlob(product, categoryLabels = categoryLabelsFor(product.category || '')) {
  const parts = [
    product.brand,
    BRAND_ALIASES[product.brandKey] ?? '',
    product.name,
    product.title,
    ...categoryLabels,
    (product.subcategory || '').replace(/_/g, ' '),
    product.volume,
    (product.keyActives ?? []).slice(0, 6).join(' '),
    product.summary?.az,
    product.summary?.ru,
    product.summary?.en,
  ];
  return foldSearch(parts.filter(Boolean).join(' '));
}
