/** Structured data for search engines. Only verified studio facts go in; nothing is inferred. */

import { imageSrc } from './media';
import type { Media } from './types';

/** The widest picture a crawler or a chat preview should be handed. */
export const SHARE_IMAGE_WIDTH = 1200;

export interface JsonLdProductInput {
  readonly id: string;
  readonly name: string;
  readonly brand: string;
  readonly description: string;
  readonly image: string | null;
  readonly url: string;
  readonly priceMin: number | null;
  readonly priceMax: number | null;
  readonly inStockBaku: boolean;
  readonly outOfStock?: boolean;
  readonly verifiedRating?: { n: number; mean: number } | null;
  readonly fulfillmentMode?: string;
  readonly cargoClass?: string;
}

/** A product plus every real picture it has, for the richest Product entity the studio supports. */
export interface ProductLdInput extends Omit<JsonLdProductInput, 'image'> {
  /** Every real image path for this product, cover first. Never padded with stand-ins. */
  readonly images: readonly string[];
}

export interface OrganizationLdInput {
  readonly name: string;
  /** Instagram handle without the "@", e.g. "irzano_beauty". */
  readonly instagram: string;
  /** Path or URL of a real logo asset in the project; omitted when there is none. */
  readonly logo?: string | null;
  /** Digits-only phone, as kept in config; omitted when unknown. */
  readonly phone?: string | null;
}

export interface Crumb {
  readonly name: string;
  readonly url: string;
}

type JsonLd = Record<string, unknown>;

/** An absolute URL when the site address is known, otherwise the path as given. */
function resolve(path: string, base: string): string {
  if (!base) return path;
  try {
    return new URL(path, base).href;
  } catch {
    return path;
  }
}

/**
 * Resolves a path against the configured site URL. Returns the path unchanged when no site
 * URL is configured, so a page never links to a guessed domain.
 */
export function absoluteUrl(path: string, siteUrl: string): string {
  return resolve(path, siteUrl);
}

/** An origin with no trailing slash, or '' when the value is not a usable absolute URL. */
export function normalizeSiteUrl(value: string | undefined | null): string {
  const raw = (value ?? '').trim();
  if (!raw) return '';
  const candidate = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  try {
    const url = new URL(candidate);
    return `${url.origin}${url.pathname.replace(/\/+$/, '')}`;
  } catch {
    return '';
  }
}

/**
 * The picture an Open Graph / Twitter card should show, absolute when the site URL is known.
 * `undefined` when the page has no real picture — a card with no image beats a stand-in.
 */
export function socialImageUrl(image: string | null | undefined, siteUrl: string): string | undefined {
  if (!image) return undefined;
  return resolve(image, siteUrl);
}

/** Every still image of a listing, in order, as site-relative URLs. Clips and posters are skipped. */
export function productImageUrls(media: readonly Media[], wanted: number = SHARE_IMAGE_WIDTH): string[] {
  return media.filter((m): m is Extract<Media, { kind: 'image' }> => m.kind === 'image').map((m) => imageSrc(m, wanted));
}

const amount = (n: number): string => String(Math.round(n * 100) / 100);

function offers(p: Omit<JsonLdProductInput, 'image'>, base: string): JsonLd | undefined {
  if (p.priceMin == null) return undefined;
  const max = p.priceMax ?? p.priceMin;
  const low = Math.min(p.priceMin, max);
  const high = Math.max(p.priceMin, max);
  // In Baku means it can ship today; everything else is brought from Europe to order, which is
  // exactly what PreOrder describes. No third state is invented.
  const isBaku = p.inStockBaku || p.fulfillmentMode === 'baku_stock';
  const availability = { availability: p.outOfStock ? 'https://schema.org/OutOfStock' : isBaku ? 'https://schema.org/InStock' : 'https://schema.org/PreOrder' };

  const isLiquid = p.cargoClass === 'perfume_aerosol_liquid';
  const shippingExtras = p.fulfillmentMode
    ? {
        shippingDetails: {
          '@type': 'OfferShippingDetails',
          shippingDestination: { '@type': 'DefinedRegion', addressCountry: 'AZ' },
          deliveryTime: {
            '@type': 'ShippingDeliveryTime',
            transitTime: {
              '@type': 'QuantitativeValue',
              minValue: isBaku ? 1 : isLiquid ? 15 : 5,
              maxValue: isBaku ? 2 : isLiquid ? 30 : 10,
              unitCode: 'DAY',
            },
          },
        },
        hasMerchantReturnPolicy: {
          '@type': 'MerchantReturnPolicy',
          applicableCountry: 'AZ',
          returnPolicyCategory: 'https://schema.org/MerchantReturnFiniteReturnWindow',
          merchantReturnDays: 7,
        },
      }
    : {};

  if (low === high) {
    return { '@type': 'Offer', price: amount(low), priceCurrency: 'AZN', url: resolve(p.url, base), ...availability, ...shippingExtras };
  }
  return { '@type': 'AggregateOffer', lowPrice: amount(low), highPrice: amount(high), priceCurrency: 'AZN', ...availability, ...shippingExtras };
}

/**
 * The Product entity for one listing, carrying every real photograph the studio holds for it.
 * `siteUrl` may be '' — then paths stay relative rather than pointing at a guessed domain.
 */
export function buildProductLd(p: ProductLdInput, siteUrl: string): JsonLd {
  const offer = offers(p, siteUrl);
  const rating = p.verifiedRating;
  const aggregateRating = rating && Number.isSafeInteger(rating.n) && rating.n > 0 && rating.mean >= 1 && rating.mean <= 5
    ? { '@type': 'AggregateRating', ratingValue: Number(rating.mean.toFixed(1)), reviewCount: rating.n }
    : undefined;
  const images = p.images.filter(Boolean).map((src) => resolve(src, siteUrl));
  return {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: p.name,
    sku: p.id,
    brand: { '@type': 'Brand', name: p.brand },
    ...(p.description ? { description: p.description } : {}),
    ...(images.length > 0 ? { image: images } : {}),
    ...(offer ? { offers: offer } : {}),
    ...(aggregateRating ? { aggregateRating } : {}),
  };
}

/** Single-image form, kept for callers that only have a cover. */
export function productJsonLd(p: JsonLdProductInput, base: string): JsonLd {
  const { image, ...rest } = p;
  return buildProductLd({ ...rest, images: image ? [image] : [] }, base);
}

/**
 * The brand as an entity, emitted once site-wide, tying the site to its real Instagram profile.
 * No rating, review count or customer figure is included: none is published anywhere.
 */
export function buildOrganizationLd(input: OrganizationLdInput, siteUrl: string): JsonLd {
  const phone = (input.phone ?? '').replace(/\D/g, '');
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    ...(siteUrl ? { '@id': `${siteUrl.replace(/\/+$/, '')}/#organization` } : {}),
    name: input.name,
    ...(siteUrl ? { url: resolve('/', siteUrl) } : {}),
    ...(input.logo ? { logo: resolve(input.logo, siteUrl) } : {}),
    ...(phone ? { telephone: `+${phone}` } : {}),
    sameAs: [`https://www.instagram.com/${input.instagram.replace(/^@/, '')}/`],
  };
}

export function breadcrumbJsonLd(items: readonly Crumb[], base: string): JsonLd {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: item.name,
      item: resolve(item.url, base),
    })),
  };
}

export function faqPageJsonLd(entries: readonly { question: string; answer: string }[]): JsonLd {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: entries.map((e) => ({
      '@type': 'Question',
      name: e.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: e.answer,
      },
    })),
  };
}

/** Escapes any JSON payload for safe embedding inside an inline script tag. */
export function safeJsonScript(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

/** Escapes a JSON-LD payload for an inline script tag. */
export function jsonLdScript(data: JsonLd): string {
  return safeJsonScript(data);
}
