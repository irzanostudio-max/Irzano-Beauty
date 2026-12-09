/** The studio's WhatsApp number for orders. PUBLIC_WHATSAPP_NUMBER (in .env or the host's settings) overrides it. */
const DEFAULT_WHATSAPP = '994997270599';

/** Reads a build-time variable from .env (import.meta.env) or from the shell (process.env). */
function buildEnv(name: string): string {
  const fromVite = (import.meta.env as Record<string, string | undefined>)[name];
  const fromShell = typeof process !== 'undefined' ? process.env[name] : undefined;
  return (fromVite ?? fromShell ?? '').trim();
}

// Digits only; a variable with no digits in it falls back to the studio number instead of an empty link.
const whatsapp = buildEnv('PUBLIC_WHATSAPP_NUMBER').replace(/\D/g, '') || DEFAULT_WHATSAPP;

export const SITE = {
  name: 'Irzano Beauty Studio',
  wordmark: 'Irzano Beauty',
  whatsapp,
  instagram: (import.meta.env.PUBLIC_INSTAGRAM_HANDLE ?? 'irzano_beauty').replace(/^@/, ''),
} as const;

/**
 * Hand-picked listings for the home page, by Instagram post code.
 * Every one is a real vault listing; prices come from the vault, never from here.
 */
export const FEATURED = {
  /** Frames that pass between the two halves of the hero sentence. */
  heroReel: ['DfQPN-3jZCm', 'DemBpczjdW3', 'Ddjd15_jdms', 'DdLglk_jUgg'],
  /**
   * "New in": the newest catalogue additions whose cover is a clean product photograph
   * (newest first; infographic covers left out). Each is a real vault listing.
   */
  newIn: ['DgK1kIPjV5i', 'Df_ti7dDQVP', 'Df9Iwz8Fqyx', 'Df2tqbajZXT', 'DfxS9I-DY_u', 'Dft82p9NVxN', 'DfsVI3tjVL7', 'DfmWhk_DWXx'],
  /** Chapters of the showcase, each on the darkest tone of its own photograph; a listing with a clip plays it. */
  showcase: ['DbarZo5DYKw', 'Dcd2YnptlHp', 'DcqUF0qiqy1', 'Dc_4JRFDTKX'],
  /** Photographs behind the first two verbs of "how it works". */
  chooseImage: 'DfhH6KvDUqs',
  writeImage: 'DfWusd-jcNs',
  /** The last photograph before the footer: a picture whose right half is calm enough to carry text. */
  closing: { id: 'DeMQB7KjWjG', image: 3 },
  /** Found pictures (assets/credits.json) behind "we buy" and "we bring". */
  buyPicture: 'nyhavn-33-copenhagen-01',
  bringPicture: 'flame-towers-from-baku-boulevard',
} as const;
