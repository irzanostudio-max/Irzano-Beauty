import { shortName } from './text';
import type { Product } from './types';

/**
 * Verified clean carousel slide overrides (0-based image index) where Slide 0 of an
 * Instagram carousel carries promo callout text while a later slide holds an
 * unobstructed studio product photograph.
 */
export const PREFERRED_COVER_SLIDE: Readonly<Record<string, number>> = {
  DemBpczjdW3: 2, // Guerlain Rouge G pure gold/crimson studio bullet
  DfCwhY4Ddfa: 2, // Medik8 Age-Defying Essentials midnight-blue satin studio photo
  DdqxbDBjRbO: 9, // Dior Forever Cushion quilted luxury studio trio
  Ddjd15_jdms: 2, // Guerlain Météorites brush & pearl case pure packshot
  Dfe1osEjTc2: 1, // KIKO Sculpting / Sun-Kissed Bronzer pure macro compact (Slide 0 has IG UI heart)
  DfZEtNGDVSa: 2, // Lancôme Rénergie Yeux iridescent amethyst glass jar (Slide 0 has poster text)
  DfArIZpDZET: 1, // Clinique gift vault architectural white pedestals (Slide 0 has promo headlines)
  Dc_4JRFDTKX: 0, // Dior Backstage Glow Palette metallic studio flatlay (Slide 2 has overlay label)
  'DfQPN-3jZCm': 0, // YSL Couture Mini Clutch burgundy quilted studio leather
  'DeVHIS-jZHp': 4, // Shiseido Eudermine & Ultimune crimson velvet studio bottle
  DdDnZnAjemL: 4, // Shiseido Vital Perfection minimal porcelain & cream macro
  Df2tqbajZXT: 4, // Dior Prestige Sucre de Gommage rose-petal jar
  'DfxS9I-DY_u': 0, // Clarins holiday pink velvet pouch & skincare set
  Dd4rgqoDfPo: 4, // WeightWorld clean collagen jar & fresh raspberries studio shot
  DeYgJiYDfEl: 1, // Dior sculpted gold couture compact close-up
  DePn8NXDWfp: 1, // Dior couture palette with brush on cream satin
  DdYyCM5DUum: 0, // Filorga Pro-Collagen crimson vials on dark obsidian velvet
  Dfj3AXdjSdM: 0, // Dior Sauvage skincare ritual on volcanic stone
  Df_ti7dDQVP: 0, // Dior La Mousse OFF/ON cleansers neutral marble trio
};

/**
 * Known listings whose primary cover contains dense promotional text banners or
 * multi-product comparison graphics rather than calm gallery packshots.
 * Used deterministically across SQL, in-memory, and client `featured` ranking
 * (kept strictly below clean studio items within the same fulfillment/price tier).
 */
export const STUDIO_DEPRIORITIZE_IDS = [
  'DdTDBEXDeCq',
  'Dc1IRXBDaSd',
  'DfS4xoSDYEh',
  'DeoITXAjR4p',
  'DeVHIS-jZHp',
  'DeJUFWTDZ0K',
  'DeEVCFQjUV6',
  'Dd_Ykf2jcKx',
  'Ddx-sMiNTGO',
  'DdYyCM5DUum',
  'DcMOVjUDaqV',
  'DbsqgoJjSi_',
  'DaH2PCADaI4',
  'DZux_8-Db2k',
  'DcyArCODWU9',
  'Damw-27jR0g',
  'Dcd2YnptlHp',
  'Dddit0ejYJp',
  'Deg6XlHN7fk',
  'DclFNf0jVak',
  'Dbcme3rje8v',
  'De9G-RMjQTT',
  'DX59-lJth2R',
  'DbxYTnpjb1F',
  'DYq5Higt3BP',
  'DZZ0I4RDcuC',
  'DXdqVChDc3W',
  'DW_cI1TDUta',
  'DY0JO29t-wb',
  'DaAqvMLt4gx',
  'DZcayPtjaW0',
  'Dcb5AtcDbfa',
  'DgXhotlDaJO',
  'DazigjyDdwD',
  'DcQ479ntGrl',
  'DZ-UVSFtCZh',
  'DaflEvwDXcB',
  'DQG6KxOjYcW',
] as const;

const STUDIO_DEPRIORITIZE_SET = new Set<string>(STUDIO_DEPRIORITIZE_IDS);

/** True when a listing uses calm studio product photography for its primary cover. */
export function isStudioPresentation(productId: string): boolean {
  return !STUDIO_DEPRIORITIZE_SET.has(productId);
}

/**
 * Curated house showcase ordering: Baku-ready items first, then confirmed-price
 * items with clean studio photography before inquiry/collage posts.
 */
export function sortBrandProducts(products: readonly Product[]): Product[] {
  return [...products].sort((a, b) => {
    const bakuDiff = (b.inStockBaku ? 1 : 0) - (a.inStockBaku ? 1 : 0);
    if (bakuDiff !== 0) return bakuDiff;
    const pricedDiff = (b.priceMin !== null ? 1 : 0) - (a.priceMin !== null ? 1 : 0);
    if (pricedDiff !== 0) return pricedDiff;
    const studioDiff = (isStudioPresentation(b.id) ? 1 : 0) - (isStudioPresentation(a.id) ? 1 : 0);
    if (studioDiff !== 0) return studioDiff;
    return (b.postedAt || '').localeCompare(a.postedAt || '') || a.index - b.index;
  });
}

/**
 * Formats a product title cleanly for card grids: strips redundant brand prefix and
 * splits long comma-separated showcase parentheticals `(Product A, Product B, ...)`
 * so 2-line gallery cards never clip awkwardly mid-word while keeping single-variant
 * shade notes like `(1982 Burgundy Millésime)` intact.
 */
export function conciseCardTitle(name: string, brand: string): { headline: string; showcaseNote: string } {
  const base = shortName(name, brand).trim();
  const parenMatch = base.match(/^(.*?)\s*\(([^()]{26,})\)\s*$/);
  if (parenMatch && parenMatch[2].includes(',')) {
    const cleanHead =
      parenMatch[1]
        .replace(/\s*(?:Multi-Product\s+)?(?:Price\s+)?(?:Collection|Showcase|Complete Ritual)$/i, '')
        .trim() || parenMatch[1].trim();
    return { headline: cleanHead, showcaseNote: parenMatch[2].trim() };
  }
  return { headline: base, showcaseNote: '' };
}
