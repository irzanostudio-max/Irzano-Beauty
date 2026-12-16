import type { Product } from './types';
import { isStudioPresentation } from './presentation';

export const ROUTINE_GOALS = ['anti_aging', 'hydration', 'brightening', 'blemish', 'hair_repair'] as const;
export type RoutineGoal = (typeof ROUTINE_GOALS)[number];

/** Distills verbose encyclopedic keyActives entries into calm 1–3 word ingredient labels for UI badges. */
export function conciseSignal(raw: string): string {
  const cleaned = raw.split(/[(\u2014–:]/)[0]?.trim() ?? raw.trim();
  const short = cleaned.split(/\s+/).slice(0, 3).join(' ');
  return short.replace(/[,+&]+$/g, '').trim() || raw.slice(0, 24);
}

export interface RoutineStepResult {
  readonly stepIndex: 0 | 1 | 2;
  readonly product: Product;
  readonly matchedSignals: readonly string[];
}

export interface BuiltRoutine {
  readonly goal: RoutineGoal;
  readonly steps: readonly RoutineStepResult[];
  readonly totalMinAzn: number;
  readonly totalMaxAzn: number;
  readonly totalUsd: number;
  readonly bakuExcludedAzn: number;
  readonly hasBakuStock: boolean;
  readonly underCustomsLimit: boolean;
}

const GOAL_KEYWORDS: Readonly<Record<RoutineGoal, readonly string[]>> = {
  anti_aging: ['retinol', 'retinal', 'peptide', 'collagen', 'lift', 'firm', 'anti-aging', 'qırış', 'vital perfection', 'bakuchiol'],
  hydration: ['hyaluron', 'ceramide', 'b5', 'moisture', 'barrier', 'baryer', 'nəmləndir', 'panthenol', 'squalane', 'cream'],
  brightening: ['vitamin c', 'c-tetra', 'niacinamide', 'azelaic', 'vinoperfect', 'ləkə', 'parlaq', 'bright', 'glow', 'tone'],
  blemish: ['salicylic', 'bha', 'aha', 'acne', 'akne', 'məsamə', 'pore', 'charcoal', 'clay', 'sebum', 'niacinamide'],
  hair_repair: ['hair', 'saç', 'scalp', 'baş dərisi', 'keratin', 'acidic', 'oil', 'mask', 'maska', 'shampoo', 'şampun', 'olaplex', 'kérastase', 'redken'],
};

function stepBucket(p: Product, goal: RoutineGoal): 0 | 1 | 2 {
  const hay = `${p.subcategory} ${p.name} ${p.officialName}`.toLowerCase();
  if (goal === 'hair_repair') {
    if (/(shampoo|şampun|scalp|baş dərisi|cleans|scrub)/.test(hay)) return 0;
    if (/(mask|maska|conditioner|kondisioner|treatment|repair)/.test(hay)) return 1;
    return 2;
  }
  if (/(cleanser|təmizləy|toner|tonik|peel|pilinq|exfol|wash|essence|mask)/.test(hay)) return 0;
  if (/(serum|treatment|retinol|ampoule|concentrate)/.test(hay)) return 1;
  return 2;
}

function scoreProduct(p: Product, goal: RoutineGoal, bakuFirst: boolean): { score: number; signals: string[] } {
  const isHairGoal = goal === 'hair_repair';
  if (isHairGoal && p.category !== '03_Hair_Care_Sac_Baximi') return { score: -1, signals: [] };
  if (!isHairGoal && p.category !== '01_Skincare_Deri_Baximi') return { score: -1, signals: [] };

  const hay = `${p.name} ${p.summary.az} ${p.keyActives.join(' ')} ${p.target}`.toLowerCase();
  const signals: string[] = [];
  for (const kw of GOAL_KEYWORDS[goal]) {
    if (hay.includes(kw)) signals.push(kw);
  }
  let score = signals.length * 10;
  if (isStudioPresentation(p.id)) score += 16;
  if (bakuFirst && p.inStockBaku) score += 25;
  if (p.cargoClass !== 'perfume_aerosol_liquid') score += 2;
  return { score, signals };
}

/**
 * Deterministic, rule-based 3-step clinical routine builder using ONLY priced products from the catalog.
 */
export function buildClinicalRoutine(
  products: readonly Product[],
  options: {
    goal: RoutineGoal;
    usdAzn?: number;
    customsLimitUsd?: number;
    under300?: boolean;
    bakuFirst?: boolean;
  },
): BuiltRoutine {
  const usdAzn = options.usdAzn && options.usdAzn > 0 ? options.usdAzn : 1.7;
  const limitUsd = options.customsLimitUsd && options.customsLimitUsd > 0 ? options.customsLimitUsd : 300;
  const maxAzn = options.under300 ? limitUsd * usdAzn : Number.POSITIVE_INFINITY;

  const candidates = products
    .filter(
      (p) =>
        p.type === 'product' &&
        p.priceMin !== null &&
        p.priceMin > 0 &&
        p.media.some((m) => m.kind === 'image') &&
        !(p.fulfillmentMode === 'baku_stock' && (!p.inStockBaku || (typeof p.bakuStockQty === 'number' && p.bakuStockQty <= 0))),
    )
    .map((p) => {
      const { score, signals } = scoreProduct(p, options.goal, Boolean(options.bakuFirst));
      return { product: p, score, signals, bucket: stepBucket(p, options.goal) };
    })
    .filter((c) => c.score >= 0)
    .sort((a, b) => b.score - a.score || (a.product.priceMin ?? 0) - (b.product.priceMin ?? 0));

  const picked: RoutineStepResult[] = [];
  const usedIds = new Set<string>();
  const usedBrands = new Set<string>();
  let runningCrossBorderMax = 0;

  const crossBorderDelta = (p: Product): number =>
    p.inStockBaku ? 0 : (p.priceMax ?? p.priceMin ?? 0);

  for (const targetStep of [0, 1, 2] as const) {
    const pool = candidates.filter((c) => !usedIds.has(c.product.id) && c.bucket === targetStep);
    const fallbackPool = pool.length ? pool : candidates.filter((c) => !usedIds.has(c.product.id));

    const match =
      fallbackPool.find((c) => !usedBrands.has(c.product.brand) && runningCrossBorderMax + crossBorderDelta(c.product) <= maxAzn) ??
      fallbackPool.find((c) => runningCrossBorderMax + crossBorderDelta(c.product) <= maxAzn) ??
      fallbackPool[0];

    if (match) {
      usedIds.add(match.product.id);
      usedBrands.add(match.product.brand);
      runningCrossBorderMax += crossBorderDelta(match.product);
      picked.push({
        stepIndex: targetStep,
        product: match.product,
        matchedSignals: Array.from(new Set(match.product.keyActives.map(conciseSignal).filter(Boolean))).slice(0, 2),
      });
    }
  }

  const totalMinAzn = Math.round(picked.reduce((s, x) => s + (x.product.priceMin ?? 0), 0));
  const totalMaxAzn = Math.round(picked.reduce((s, x) => s + (x.product.priceMax ?? x.product.priceMin ?? 0), 0));
  const crossBorderMax = picked
    .filter((x) => !x.product.inStockBaku)
    .reduce((s, x) => s + (x.product.priceMax ?? x.product.priceMin ?? 0), 0);
  const bakuExcludedAzn = Math.round(
    picked
      .filter((x) => x.product.inStockBaku)
      .reduce((s, x) => s + (x.product.priceMax ?? x.product.priceMin ?? 0), 0),
  );
  const hasBakuStock = picked.some((x) => x.product.inStockBaku);
  const totalUsd = Math.round((crossBorderMax / usdAzn) * 100) / 100;

  return {
    goal: options.goal,
    steps: picked,
    totalMinAzn,
    totalMaxAzn,
    totalUsd,
    bakuExcludedAzn,
    hasBakuStock,
    underCustomsLimit: totalUsd <= limitUsd,
  };
}

export interface ComplementaryPairing {
  readonly product: Product;
  readonly reasonKey: 'spf' | 'barrier' | 'cleanser' | 'serum' | 'moisturizer' | 'supplement' | 'hair';
}

function isRetinoid(p: Product): boolean {
  const hay = `${p.name} ${p.officialName} ${p.keyActives.join(' ')}`.toLowerCase();
  return /(retinol|retinal|retinoid)/.test(hay);
}

function isSpf(p: Product): boolean {
  const hay = `${p.subcategory} ${p.name} ${p.officialName} ${p.keyActives.join(' ')}`.toLowerCase();
  return /(spf|sun|gunes|günəş|uv)/.test(hay);
}

function isBarrierCream(p: Product): boolean {
  const hay = `${p.subcategory} ${p.name} ${p.keyActives.join(' ')} ${p.summary.az}`.toLowerCase();
  return /(ceramid|seramid|barrier|baryer|panthenol|b5|hyaluron|cream|krem|moistur)/.test(hay);
}

/**
 * Deterministic clinical cross-sell pairings for a PDP ("Rutini tamamla").
 * Excludes unpriced items, out-of-stock Baku items, and conflicting duplicate actives (e.g. retinol + retinol).
 */
export function buildComplementaryPairings(
  target: Product,
  catalog: readonly Product[],
  limit = 3,
): readonly ComplementaryPairing[] {
  const targetIsRetinoid = isRetinoid(target);
  const targetIsSpf = isSpf(target);
  const targetSub = `${target.subcategory} ${target.name}`.toLowerCase();

  const pool = catalog.filter(
    (p) =>
      p.id !== target.id &&
      p.type === 'product' &&
      p.priceMin !== null &&
      p.priceMin > 0 &&
      p.media.some((m) => m.kind === 'image') &&
      !(p.fulfillmentMode === 'baku_stock' && !p.inStockBaku) &&
      !(targetIsRetinoid && isRetinoid(p)),
  );

  const picked: ComplementaryPairing[] = [];
  const usedIds = new Set<string>([target.id]);

  const pickOne = (
    reasonKey: ComplementaryPairing['reasonKey'],
    pred: (p: Product) => boolean,
  ) => {
    if (picked.length >= limit) return;
    const candidates = pool
      .filter((p) => !usedIds.has(p.id) && pred(p))
      .sort((a, b) => Number(b.inStockBaku) - Number(a.inStockBaku) || (a.priceMin ?? 0) - (b.priceMin ?? 0));
    if (candidates[0]) {
      usedIds.add(candidates[0].id);
      picked.push({ product: candidates[0], reasonKey });
    }
  };

  if (target.category === '05_Supplements_Qida_Elaveleri') {
    const targetWords = new Set(target.name.toLowerCase().split(/\s+/).filter((w) => w.length >= 4));
    pickOne('supplement', (p) =>
      p.category === '05_Supplements_Qida_Elaveleri' &&
      !p.name.toLowerCase().split(/\s+/).some((w) => targetWords.has(w)),
    );
    pickOne('supplement', (p) => p.category === '05_Supplements_Qida_Elaveleri');
    pickOne('supplement', (p) => p.category === '05_Supplements_Qida_Elaveleri');
    return picked;
  }

  if (target.category === '03_Hair_Care_Sac_Baximi') {
    if (!/(shampoo|sampun|şampun)/.test(targetSub)) {
      pickOne('hair', (p) => p.category === '03_Hair_Care_Sac_Baximi' && /(shampoo|sampun|şampun)/.test(`${p.subcategory} ${p.name}`.toLowerCase()));
    }
    if (!/(mask|maska|conditioner)/.test(targetSub)) {
      pickOne('hair', (p) => p.category === '03_Hair_Care_Sac_Baximi' && /(mask|maska|conditioner)/.test(`${p.subcategory} ${p.name}`.toLowerCase()));
    }
    pickOne('hair', (p) => p.category === '03_Hair_Care_Sac_Baximi');
    return picked;
  }

  // Skincare & general beauty flow
  if (targetIsRetinoid) {
    pickOne('spf', (p) => p.category === '01_Skincare_Deri_Baximi' && isSpf(p));
    pickOne('barrier', (p) => p.category === '01_Skincare_Deri_Baximi' && isBarrierCream(p));
    pickOne('cleanser', (p) => p.category === '01_Skincare_Deri_Baximi' && /(cleanser|təmizləy|wash|toner|tonik)/.test(`${p.subcategory} ${p.name}`.toLowerCase()));
    return picked;
  }

  if (targetIsSpf) {
    pickOne('cleanser', (p) => p.category === '01_Skincare_Deri_Baximi' && /(cleanser|təmizləy|wash)/.test(`${p.subcategory} ${p.name}`.toLowerCase()));
    pickOne('serum', (p) => p.category === '01_Skincare_Deri_Baximi' && /(serum|vitamin c|niacinamide|hyaluron)/.test(`${p.subcategory} ${p.name}`.toLowerCase()));
    pickOne('moisturizer', (p) => p.category === '01_Skincare_Deri_Baximi' && isBarrierCream(p));
    return picked;
  }

  const isCleanser = /(cleanser|təmizləy|wash|toner|tonik)/.test(targetSub);
  const isSerum = /(serum|ampoule|concentrate)/.test(targetSub);

  if (isCleanser) {
    pickOne('serum', (p) => p.category === '01_Skincare_Deri_Baximi' && /(serum|concentrate)/.test(`${p.subcategory} ${p.name}`.toLowerCase()));
    pickOne('moisturizer', (p) => p.category === '01_Skincare_Deri_Baximi' && isBarrierCream(p));
    pickOne('spf', (p) => p.category === '01_Skincare_Deri_Baximi' && isSpf(p));
  } else if (isSerum) {
    pickOne('cleanser', (p) => p.category === '01_Skincare_Deri_Baximi' && /(cleanser|təmizləy|wash)/.test(`${p.subcategory} ${p.name}`.toLowerCase()));
    pickOne('moisturizer', (p) => p.category === '01_Skincare_Deri_Baximi' && isBarrierCream(p));
    pickOne('spf', (p) => p.category === '01_Skincare_Deri_Baximi' && isSpf(p));
  } else {
    pickOne('cleanser', (p) => p.category === target.category || p.category === '01_Skincare_Deri_Baximi');
    pickOne('serum', (p) => p.category === '01_Skincare_Deri_Baximi' && /(serum|hyaluron)/.test(`${p.subcategory} ${p.name}`.toLowerCase()));
    pickOne('spf', (p) => p.category === '01_Skincare_Deri_Baximi' && isSpf(p));
  }

  return picked;
}
