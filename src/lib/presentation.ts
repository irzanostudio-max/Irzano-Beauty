import { shortName } from './text';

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
] as const;

const STUDIO_DEPRIORITIZE_SET = new Set<string>(STUDIO_DEPRIORITIZE_IDS);

/** True when a listing uses calm studio product photography for its primary cover. */
export function isStudioPresentation(productId: string): boolean {
  return !STUDIO_DEPRIORITIZE_SET.has(productId);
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
