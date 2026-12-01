/** The studio's WhatsApp number; PUBLIC_WHATSAPP_NUMBER in .env overrides it. */
const PLACEHOLDER_WHATSAPP = '994997270599';

/** Reads a build-time variable from .env (import.meta.env) or from the shell (process.env). */
function buildEnv(name: string): string {
  const fromVite = (import.meta.env as Record<string, string | undefined>)[name];
  const fromShell = typeof process !== 'undefined' ? process.env[name] : undefined;
  return (fromVite ?? fromShell ?? '').trim();
}

const whatsapp = (buildEnv('PUBLIC_WHATSAPP_NUMBER') || PLACEHOLDER_WHATSAPP).replace(/\D/g, '');

// A production build without a real number would send every order nowhere. Fail loudly unless
// the build is explicitly a review build (ALLOW_PLACEHOLDER_WHATSAPP=1).
if (import.meta.env.PROD && !whatsapp && buildEnv('ALLOW_PLACEHOLDER_WHATSAPP') !== '1') {
  throw new Error(
    'PUBLIC_WHATSAPP_NUMBER is not set. Add it to .env (digits only, e.g. 994501234567), ' +
      'or build a review copy with ALLOW_PLACEHOLDER_WHATSAPP=1.',
  );
}

export const SITE = {
  name: 'Irzano Beauty Studio',
  wordmark: 'Irzano Beauty',
  whatsapp: whatsapp || PLACEHOLDER_WHATSAPP,
  whatsappIsPlaceholder: !whatsapp,
  instagram: (import.meta.env.PUBLIC_INSTAGRAM_HANDLE ?? 'irzano_beauty').replace(/^@/, ''),
} as const;

/**
 * Hand-picked listings for the home page, by Instagram post code.
 * Every one is a real vault listing; prices come from the vault, never from here.
 */
export const FEATURED = {
  /** Frames that pass between the two halves of the hero sentence. */
  heroReel: ['DfQPN-3jZCm', 'DemBpczjdW3', 'Ddjd15_jdms', 'DdLglk_jUgg'],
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
