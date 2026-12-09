import type { Product } from './types';

export const ROUTINE_GOALS = ['anti_aging', 'hydration', 'brightening', 'blemish', 'hair_repair'] as const;
export type RoutineGoal = (typeof ROUTINE_GOALS)[number];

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
    .filter((p) => p.type === 'product' && p.priceMin !== null && p.priceMin > 0 && p.media.some((m) => m.kind === 'image'))
    .map((p) => {
      const { score, signals } = scoreProduct(p, options.goal, Boolean(options.bakuFirst));
      return { product: p, score, signals, bucket: stepBucket(p, options.goal) };
    })
    .filter((c) => c.score >= 0)
    .sort((a, b) => b.score - a.score || (a.product.priceMin ?? 0) - (b.product.priceMin ?? 0));

  const picked: RoutineStepResult[] = [];
  const usedIds = new Set<string>();
  const usedBrands = new Set<string>();
  let runningMax = 0;

  for (const targetStep of [0, 1, 2] as const) {
    const pool = candidates.filter((c) => !usedIds.has(c.product.id) && c.bucket === targetStep);
    const fallbackPool = pool.length ? pool : candidates.filter((c) => !usedIds.has(c.product.id));

    const match =
      fallbackPool.find((c) => !usedBrands.has(c.product.brand) && runningMax + (c.product.priceMax ?? c.product.priceMin ?? 0) <= maxAzn) ??
      fallbackPool.find((c) => runningMax + (c.product.priceMax ?? c.product.priceMin ?? 0) <= maxAzn) ??
      fallbackPool[0];

    if (match) {
      usedIds.add(match.product.id);
      usedBrands.add(match.product.brand);
      runningMax += match.product.priceMax ?? match.product.priceMin ?? 0;
      picked.push({
        stepIndex: targetStep,
        product: match.product,
        matchedSignals: match.product.keyActives.slice(0, 3),
      });
    }
  }

  const totalMinAzn = Math.round(picked.reduce((s, x) => s + (x.product.priceMin ?? 0), 0));
  const totalMaxAzn = Math.round(picked.reduce((s, x) => s + (x.product.priceMax ?? x.product.priceMin ?? 0), 0));
  const crossBorderMax = picked
    .filter((x) => !x.product.inStockBaku)
    .reduce((s, x) => s + (x.product.priceMax ?? x.product.priceMin ?? 0), 0);
  const totalUsd = Math.round((crossBorderMax / usdAzn) * 100) / 100;

  return {
    goal: options.goal,
    steps: picked,
    totalMinAzn,
    totalMaxAzn,
    totalUsd,
    underCustomsLimit: totalUsd <= limitUsd,
  };
}
