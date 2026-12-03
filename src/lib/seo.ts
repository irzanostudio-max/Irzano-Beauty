/** Structured data for search engines. Only verified vault facts go in; nothing is inferred. */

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
}

export interface Crumb {
  readonly name: string;
  readonly url: string;
}

type JsonLd = Record<string, unknown>;

/** An absolute URL when the site address is known, otherwise the path as given. */
function resolve(path: string, base: string): string {
  return base ? new URL(path, base).href : path;
}

const amount = (n: number): string => String(Math.round(n * 100) / 100);

function offers(p: JsonLdProductInput, base: string): JsonLd | undefined {
  if (p.priceMin == null) return undefined;
  const max = p.priceMax ?? p.priceMin;
  const low = Math.min(p.priceMin, max);
  const high = Math.max(p.priceMin, max);
  const availability = p.inStockBaku ? { availability: 'https://schema.org/InStock' } : {};
  if (low === high) {
    return { '@type': 'Offer', price: amount(low), priceCurrency: 'AZN', url: resolve(p.url, base), ...availability };
  }
  return { '@type': 'AggregateOffer', lowPrice: amount(low), highPrice: amount(high), priceCurrency: 'AZN', ...availability };
}

export function productJsonLd(p: JsonLdProductInput, base: string): JsonLd {
  const offer = offers(p, base);
  return {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: p.name,
    sku: p.id,
    brand: { '@type': 'Brand', name: p.brand },
    ...(p.description ? { description: p.description } : {}),
    ...(p.image ? { image: [resolve(p.image, base)] } : {}),
    ...(offer ? { offers: offer } : {}),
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

/** Escapes a JSON-LD payload for an inline script tag. */
export function jsonLdScript(data: JsonLd): string {
  return JSON.stringify(data).replace(/</g, '\\u003c');
}
