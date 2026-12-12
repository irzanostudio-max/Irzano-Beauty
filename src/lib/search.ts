import type { Product } from './types';

/** Normalizes Azerbaijani, Turkish, Russian, and Latin accented characters for reliable search. */
export function foldSearch(text: string): string {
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
    .replace(/[\u0300-\u036f]/g, '');
}

const BRAND_ALIASES: Readonly<Record<string, string>> = {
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

const SYNONYMS: Readonly<Record<string, readonly string[]>> = {
  etir: ['etir', 'parfum', 'perfume', 'fragrance', 'eau de', 'edp', 'edt', 'duxi', 'духи', 'парфюм'],
  duxi: ['duxi', 'etir', 'parfum', 'perfume', 'fragrance', 'eau de'],
  parfum: ['parfum', 'etir', 'perfume', 'fragrance', 'eau de', 'edp', 'edt'],
  goz: ['goz', 'eye', 'yeux', 'eyes', 'eyelift', 'глаз'],
  krem: ['krem', 'cream', 'creme', 'treatment', 'balm', 'gel', 'lotion', 'крем'],
  kremi: ['krem', 'cream', 'creme', 'treatment', 'balm', 'gel', 'lotion', 'крем'],
  sac: ['sac', 'hair', 'shampoo', 'mask', 'scalp', 'волос'],
  dodaq: ['dodaq', 'lip', 'lipstick', 'gloss', 'rouge', 'губ'],
  dodag: ['dodaq', 'lip', 'lipstick', 'gloss', 'rouge', 'губ'],
  gunes: ['gunes', 'spf', 'sun', 'uv', 'солнц'],
  uz: ['uz', 'face', 'facial', 'skin', 'лиц'],
  vitamin: ['vitamin', 'supplement', 'omega', 'magnesium', 'collagen', 'витамин'],
  palet: ['palet', 'palette', 'clutch', 'eyeshadow', 'палет'],
  enlik: ['enlik', 'blush', 'cheek', 'румян'],
  tusi: ['tus', 'mascara', 'lash', 'тушь'],
  tus: ['tus', 'mascara', 'lash', 'тушь'],
};

/** Builds a compact, folded search string covering brand, aliases, name, category, actives, and summaries. */
export function buildSearchHaystack(
  product: Pick<
    Product,
    'brand' | 'brandKey' | 'name' | 'title' | 'category' | 'subcategory' | 'volume' | 'keyActives' | 'summary'
  >,
  categoryLabels: readonly string[] = [],
): string {
  const parts = [
    product.brand,
    BRAND_ALIASES[product.brandKey] ?? '',
    product.name,
    product.title,
    ...categoryLabels,
    product.subcategory.replace(/_/g, ' '),
    product.volume,
    product.keyActives.slice(0, 6).join(' '),
    product.summary.az,
    product.summary.ru,
    product.summary.en,
  ];
  return foldSearch(parts.filter(Boolean).join(' '));
}

/** Matches all query tokens against a folded haystack, expanding common AZ/RU/EN beauty terms. */
export function matchesSearchQuery(foldedHaystack: string, query: string): boolean {
  const clean = foldSearch(query).trim();
  if (!clean) return true;
  const tokens = clean.split(/\s+/).filter(Boolean);
  return tokens.every((token) => {
    if (foldedHaystack.includes(token)) return true;
    const alts = SYNONYMS[token];
    return alts ? alts.some((alt) => foldedHaystack.includes(alt)) : false;
  });
}
