import { categoryLabelsFor } from './category-labels.mjs';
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
  pilinq: ['pilinq', 'peeling', 'exfoliat', 'scrub', 'skrab', 'aha', 'bha', 'пилинг', 'скраб'],
  peeling: ['peeling', 'pilinq', 'exfoliat', 'scrub', 'aha', 'bha'],
  retinol: ['retinol', 'retinal', 'retinoid', 'bakuchiol', 'ретинол'],
  ritinol: ['retinol', 'retinal', 'retinoid'],
  retynol: ['retinol', 'retinal', 'retinoid'],
  niasinamid: ['niacinamide', 'niasinamid', 'nicotinamide', 'vitamin b3', 'ниацинамид'],
  nyasinamid: ['niacinamide', 'niasinamid', 'nicotinamide'],
  niacinamide: ['niacinamide', 'niasinamid', 'nicotinamide', 'vitamin b3', 'ниацинамид'],
  hialuron: ['hyaluron', 'hyaluronic', 'sodium hyaluronate', 'гиалурон'],
  hyalron: ['hyaluron', 'hyaluronic', 'sodium hyaluronate'],
  seramid: ['ceramide', 'seramid', 'церамид'],
  kielhs: ['kiehls'],
  shisedo: ['shiseido'],
  kerastaz: ['kerastase'],
  olapleks: ['olaplex'],
  lankom: ['lancome'],
  kiko: ['kiko', 'kiko milano'],
  armani: ['armani', 'giorgio armani'],
  sampun: ['sampun', 'shampoo', 'шампунь'],
  serum: ['serum', 'essence', 'ampoule', 'elixir', 'сыворотка'],
  nemlendirici: ['nemlendirici', 'hydrat', 'moistur', 'hyaluron', 'ceramide', 'увлажн'],
  leke: ['leke', 'pigment', 'bright', 'dark spot', 'vitamin c', 'niacinamide', 'пигментац'],
  qiris: ['qiris', 'anti-ag', 'wrinkle', 'retinol', 'peptide', 'collagen', 'морщин'],
};

/** Bounded Damerau-Levenshtein distance supporting adjacent transpositions cleanly. */
export function damerauLevenshtein(a: string, b: string, maxDist = 2): number {
  const la = a.length;
  const lb = b.length;
  if (Math.abs(la - lb) > maxDist) return maxDist + 1;
  if (a === b) return 0;

  const dp: number[][] = Array.from({ length: la + 1 }, (_, i) =>
    Array.from({ length: lb + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)),
  );

  for (let i = 1; i <= la; i++) {
    let rowMin = maxDist + 1;
    for (let j = 1; j <= lb; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let val = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        val = Math.min(val, dp[i - 2][j - 2] + 1);
      }
      dp[i][j] = val;
      if (val < rowMin) rowMin = val;
    }
    if (rowMin > maxDist) return maxDist + 1;
  }
  return dp[la][lb];
}

/** Suggests closest catalog vocabulary terms ("Did you mean?") for typo recovery. */
export function suggestSearchTerms(query: string, vocabulary: readonly string[], limit = 3): string[] {
  const clean = foldSearch(query).trim();
  if (clean.length < 3) return [];
  const qTokens = clean.split(/\s+/).filter((t) => t.length >= 3);
  if (qTokens.length === 0) return [];

  const scored = new Map<string, { label: string; score: number }>();
  for (const term of vocabulary) {
    const foldedTerm = foldSearch(term).trim();
    if (!foldedTerm || foldedTerm === clean) continue;
    const termWords = foldedTerm.split(/\s+/);
    let bestTokenScore = 0;

    for (const qt of qTokens) {
      const maxDist = qt.length >= 5 ? 2 : 1;
      for (const w of termWords) {
        if (w.length < 3) continue;
        if (w.startsWith(qt) || qt.startsWith(w)) {
          bestTokenScore = Math.max(bestTokenScore, 10 - Math.abs(w.length - qt.length));
        } else {
          const d = damerauLevenshtein(qt, w, maxDist);
          if (d <= maxDist) {
            bestTokenScore = Math.max(bestTokenScore, (maxDist + 2 - d) * 4);
          }
        }
      }
    }
    if (bestTokenScore > 0) {
      const prev = scored.get(foldedTerm);
      if (!prev || bestTokenScore > prev.score) scored.set(foldedTerm, { label: term, score: bestTokenScore });
    }
  }

  return [...scored.values()]
    .sort((a, b) => b.score - a.score || a.label.length - b.label.length)
    .slice(0, limit)
    .map((x) => x.label);
}

/** Weighted search relevance score for active user queries. */
export function scoreSearchMatch(
  fields: { brand: string; name: string; actives?: string; studio?: boolean; baku?: boolean },
  query: string,
): number {
  const q = foldSearch(query).trim();
  if (!q) return 0;
  const tokens = q.split(/\s+/).filter(Boolean);
  const b = foldSearch(fields.brand);
  const n = foldSearch(fields.name);
  const act = foldSearch(fields.actives ?? '');

  let score = 0;
  if (b === q) score += 80;
  else if (b.includes(q)) score += 45;
  if (n.startsWith(q)) score += 55;
  else if (n.includes(q)) score += 32;

  for (const tk of tokens) {
    if (b.startsWith(tk)) score += 26;
    if (n.includes(tk)) score += 20;
    if (act.includes(tk)) score += 14;
  }
  if (fields.studio) score += 8;
  if (fields.baku) score += 6;
  return score;
}

/** Builds a compact, folded search string covering brand, aliases, name, category, actives, and summaries. */
export function buildSearchHaystack(
  product: Pick<
    Product,
    'brand' | 'brandKey' | 'name' | 'title' | 'category' | 'subcategory' | 'volume' | 'keyActives' | 'summary'
  >,
  // Derived from the product by default rather than left to the caller. Passing them was optional,
  // and so the client card passed them while the stored `search_blob` did not — which meant a
  // category word found products in the browser but stopped finding them the moment the catalog
  // grew past the render-all threshold and the same search started being answered by SQL.
  categoryLabels: readonly string[] = categoryLabelsFor(product.category),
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

/**
 * Splits a query into folded tokens and expands each into the alternatives that satisfy it.
 * A product matches when EVERY token group is satisfied by ANY of its alternatives.
 *
 * Shared by the in-memory matcher below and by the SQL catalog query, so both agree on what a
 * search means no matter which strategy serves the page.
 */
export function expandSearchTokens(query: string): readonly (readonly string[])[] {
  const clean = foldSearch(query).trim();
  if (!clean) return [];
  return clean
    .split(/\s+/)
    .filter(Boolean)
    .map((token) => {
      const alts = SYNONYMS[token];
      // The literal token always satisfies its own group, synonyms or not.
      return alts ? [token, ...alts.filter((alt) => alt !== token)] : [token];
    });
}

/** Matches all query tokens against a folded haystack, expanding common AZ/RU/EN beauty terms. */
export function matchesSearchQuery(foldedHaystack: string, query: string): boolean {
  return expandSearchTokens(query).every((alternatives) =>
    alternatives.some((alt) => foldedHaystack.includes(alt)),
  );
}
