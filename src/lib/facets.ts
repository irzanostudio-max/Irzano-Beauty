import { foldSearch } from './search';
import type { Product } from './types';

export const CLINICAL_GOALS = [
  'hydration',
  'anti_aging',
  'brightening',
  'barrier',
  'blemish',
  'hair_repair',
  'supplements',
] as const;
export type ClinicalGoal = (typeof CLINICAL_GOALS)[number];

export const CANONICAL_ACTIVES = [
  'retinol',
  'vitamin_c',
  'niacinamide',
  'hyaluronic',
  'peptides',
  'ceramides',
  'spf',
  'collagen',
  'omega3',
  'magnesium',
] as const;
export type CanonicalActive = (typeof CANONICAL_ACTIVES)[number];

export const DELIVERY_SPEEDS = ['baku', 'eu_standard', 'eu_liquid', 'uk'] as const;
export type DeliverySpeed = (typeof DELIVERY_SPEEDS)[number];

export const PRICE_PRESETS = [
  { id: 'u50', min: undefined, max: 50 },
  { id: '50_100', min: 50, max: 100 },
  { id: '100_200', min: 100, max: 200 },
  { id: '200p', min: 200, max: undefined },
] as const;

const GOAL_PATTERNS: Readonly<Record<ClinicalGoal, readonly string[]>> = {
  hydration: ['hyaluron', 'hialuron', 'nemlendir', 'nemlik', 'moistur', 'hydrat', 'aqua', 'squalane', 'glycerin', 'gliserin'],
  anti_aging: ['retinol', 'retinal', 'peptid', 'peptide', 'collagen', 'kollagen', 'anti-ag', 'anti ag', 'qiris', 'wrinkle', 'lift', 'firm', 'bakuchiol'],
  brightening: ['vitamin c', 'vitamini c', 'c-tetra', 'ascorb', 'niacinamid', 'nicotinamid', 'leke', 'piqment', 'pigment', 'parlaq', 'bright', 'glow', 'spot', 'azelaic', 'vinoperfect'],
  barrier: ['ceramid', 'seramid', 'baryer', 'barrier', 'panthenol', 'b5', 'centella', 'cica', 'hessas', 'sensitive', 'soothing', 'sakitlesdir', 'calming'],
  blemish: ['salicylic', 'salisil', 'bha', 'aha', 'acne', 'akne', 'mesame', 'pore', 'sebum', 'yagli', 'blemish', 'niacinamid', 'clay', 'charcoal'],
  hair_repair: ['sac ', 'hair', 'scalp', 'bas derisi', 'keratin', 'shampoo', 'sampun', 'mask', 'olaplex', 'kerastase', 'redken', 'moroccanoil', 'tokulme'],
  supplements: ['vitamin', 'omega', 'omeqa', 'magnesium', 'maqnezium', 'collagen', 'kollagen', 'biotin', 'ashwagandha', 'berberin', 'inositol', 'kapsul', 'tablet', 'gummies', 'qida elave'],
};

const ACTIVE_PATTERNS: Readonly<Record<CanonicalActive, readonly string[]>> = {
  retinol: ['retinol', 'retinal', 'retinoid', 'bakuchiol'],
  vitamin_c: ['vitamin c', 'vitamini c', 'ascorb', 'c-tetra', 'ethyl ascorbic', 'thd ascorbate'],
  niacinamide: ['niacinamide', 'niasinamid', 'nicotinamide', 'vitamin b3'],
  hyaluronic: ['hyaluron', 'hialuron', 'sodium hyaluronate'],
  peptides: ['peptide', 'peptid', 'matrixyl', 'argireline', 'copper tripeptide'],
  ceramides: ['ceramide', 'seramid'],
  spf: ['spf', 'sunscreen', 'gunes', 'sunblock', 'uv protection'],
  collagen: ['collagen', 'kollagen'],
  omega3: ['omega-3', 'omega 3', 'omeqa-3', 'omeqa 3', 'epa', 'dha', 'fish oil', 'baliq yagi'],
  magnesium: ['magnesium', 'maqnezium', 'bisglycinate'],
};

function productHaystack(p: Pick<Product, 'category' | 'subcategory' | 'name' | 'officialName' | 'keyActives' | 'benefits' | 'target' | 'summary'>): string {
  return foldSearch(
    [
      p.category,
      p.subcategory,
      p.name,
      p.officialName,
      ...p.keyActives,
      ...p.benefits,
      p.target,
      p.summary.az,
    ]
      .filter(Boolean)
      .join(' '),
  );
}

const goalsMemo = new WeakMap<object, ClinicalGoal[]>();
const activesMemo = new WeakMap<object, CanonicalActive[]>();

/** Deterministic clinical goals derived strictly from verified product metadata. */
export function extractProductGoals(
  p: Pick<Product, 'category' | 'subcategory' | 'name' | 'officialName' | 'keyActives' | 'benefits' | 'target' | 'summary'>,
): ClinicalGoal[] {
  const cached = goalsMemo.get(p);
  if (cached) return cached;
  const hay = productHaystack(p);
  const goals = new Set<ClinicalGoal>();

  if (p.category === '03_Hair_Care_Sac_Baximi') goals.add('hair_repair');
  if (p.category === '05_Supplements_Qida_Elaveleri') goals.add('supplements');

  for (const goal of CLINICAL_GOALS) {
    if (goal === 'hair_repair' && p.category !== '03_Hair_Care_Sac_Baximi') {
      // Avoid matching facial masks as hair repair.
      if (!/(sac|hair|scalp|bas derisi)/.test(hay)) continue;
    }
    if (goal === 'supplements' && p.category !== '05_Supplements_Qida_Elaveleri') {
      if (!/(qida elave|kapsul|tablet|omega|magnesium|ashwagandha|berberin)/.test(hay)) continue;
    }
    if (GOAL_PATTERNS[goal].some((kw) => hay.includes(kw))) {
      goals.add(goal);
    }
  }
  const out = CLINICAL_GOALS.filter((g) => goals.has(g));
  goalsMemo.set(p, out);
  return out;
}

/** Canonical active ingredients extracted with synonym deduplication (e.g. Nicotinamide -> niacinamide). */
export function extractProductActives(
  p: Pick<Product, 'category' | 'subcategory' | 'name' | 'officialName' | 'keyActives' | 'benefits' | 'target' | 'summary'>,
): CanonicalActive[] {
  const cached = activesMemo.get(p);
  if (cached) return cached;
  const hay = foldSearch([p.name, p.officialName, ...p.keyActives, p.summary.az].filter(Boolean).join(' '));
  const out = CANONICAL_ACTIVES.filter((active) => ACTIVE_PATTERNS[active].some((kw) => hay.includes(kw)));
  activesMemo.set(p, out);
  return out;
}

/** Normalized delivery speed tier matching checkout parcel routing rules. */
export function productDeliverySpeed(
  p: Pick<Product, 'inStockBaku' | 'fulfillmentMode' | 'sourceCountry' | 'cargoClass'>,
): DeliverySpeed {
  const isBakuReady = typeof p.inStockBaku === 'boolean' ? p.inStockBaku : p.fulfillmentMode === 'baku_stock';
  if (isBakuReady) return 'baku';
  if (p.sourceCountry === 'GB') return 'uk';
  if (p.cargoClass === 'perfume_aerosol_liquid') return 'eu_liquid';
  return 'eu_standard';
}

export function normalizeGoal(raw: string | null | undefined): ClinicalGoal | undefined {
  return (CLINICAL_GOALS as readonly string[]).includes(raw ?? '') ? (raw as ClinicalGoal) : undefined;
}

export function normalizeActive(raw: string | null | undefined): CanonicalActive | undefined {
  return (CANONICAL_ACTIVES as readonly string[]).includes(raw ?? '') ? (raw as CanonicalActive) : undefined;
}

export function normalizeDelivery(raw: string | null | undefined): DeliverySpeed | undefined {
  return (DELIVERY_SPEEDS as readonly string[]).includes(raw ?? '') ? (raw as DeliverySpeed) : undefined;
}

export function parsePositivePrice(raw: string | null | undefined): number | undefined {
  if (raw === null || raw === undefined || raw.trim() === '') return undefined;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 && n <= 100_000 ? n : undefined;
}
