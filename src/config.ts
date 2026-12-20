/** The studio's WhatsApp number for orders. PUBLIC_WHATSAPP_NUMBER (in .env or the host's settings) overrides it. */
const DEFAULT_WHATSAPP = '994997270599';
/** Dedicated dermatologist consultation WhatsApp line. PUBLIC_CONSULT_WHATSAPP overrides it. */
const DEFAULT_CONSULT_WHATSAPP = '994554962497';

import { normalizeSiteUrl } from './lib/seo';

/**
 * Where the site answers today. Switching to a real domain is one variable: set SITE_URL
 * (astro.config.mjs reads the same name for `site`), and canonical, hreflang, Open Graph,
 * Twitter cards and JSON-LD all follow.
 */
const DEFAULT_SITE_URL = 'https://irzano-beauty.vercel.app';

/** Reads a build-time variable from .env (import.meta.env) or from the shell (process.env). */
function buildEnv(name: string): string {
  const publicValues: Record<string, string | undefined> = {
    PUBLIC_WHATSAPP_NUMBER: import.meta.env.PUBLIC_WHATSAPP_NUMBER,
    PUBLIC_CONSULT_WHATSAPP: import.meta.env.PUBLIC_CONSULT_WHATSAPP,
    PUBLIC_SITE_URL: import.meta.env.PUBLIC_SITE_URL,
    SITE_URL: import.meta.env.SITE_URL,
    VERCEL_PROJECT_PRODUCTION_URL: import.meta.env.VERCEL_PROJECT_PRODUCTION_URL,
  };
  const fromVite = publicValues[name];
  const fromShell = typeof process !== 'undefined' ? process.env[name] : undefined;
  return (fromVite ?? fromShell ?? '').trim();
}

// Digits only; a variable with no digits in it falls back to the studio number instead of an empty link.
const whatsapp = buildEnv('PUBLIC_WHATSAPP_NUMBER').replace(/\D/g, '') || DEFAULT_WHATSAPP;
const consultWhatsapp = buildEnv('PUBLIC_CONSULT_WHATSAPP').replace(/\D/g, '') || DEFAULT_CONSULT_WHATSAPP;

// Preference order: an explicit domain, then the deployment Vercel gives us, then the current
// preview address. Normalised so nothing downstream has to care about trailing slashes.
const siteUrl =
  normalizeSiteUrl(buildEnv('SITE_URL')) ||
  normalizeSiteUrl(buildEnv('PUBLIC_SITE_URL')) ||
  normalizeSiteUrl(buildEnv('VERCEL_PROJECT_PRODUCTION_URL')) ||
  DEFAULT_SITE_URL;

export const SITE = {
  name: 'Irzano Beauty Studio',
  wordmark: 'Irzano Beauty',
  whatsapp,
  consultWhatsapp,
  /** Absolute origin, no trailing slash. */
  url: siteUrl,
  /** The only real logo asset in the project. */
  logo: '/brand/app.png',
  instagram: (import.meta.env.PUBLIC_INSTAGRAM_HANDLE ?? 'irzano_beauty').replace(/^@/, ''),
} as const;

/**
 * Hand-picked listings for the home page, by Instagram post code.
 * Every one is a real studio listing; prices come from the studio, never from here.
 */
export const FEATURED = {
  /** Frames that pass between the two halves of the hero sentence. */
  heroReel: ['DfQPN-3jZCm', 'DemBpczjdW3', 'DeVHIS-jZHp', 'DdLglk_jUgg'],
  /**
   * "New in": the newest catalogue additions whose cover is a clean product photograph
   * (newest first; infographic covers left out). Each is a real studio listing.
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
