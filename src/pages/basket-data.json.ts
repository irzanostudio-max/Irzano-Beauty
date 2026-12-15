import type { APIRoute } from 'astro';
import { CATEGORY_LABELS } from '../i18n/ui';
import { coverImage } from '../lib/catalog';
import { getLiveCatalog } from '../lib/live-catalog';
import { imageSrc } from '../lib/media';
import { estimateWeightGramsFromVolume, extractShortSpec, hasSingleConfirmedVariant, isMultiProductCollage } from '../lib/product-meta';
import { buildSearchHaystack } from '../lib/search';
import { shortName } from '../lib/text';

export const prerender = false;

const serializedCache = new WeakMap<object, string>();

/** Everything the basket, search, and checkout preview need about each published product. */
export const GET: APIRoute = async () => {
  const { products } = await getLiveCatalog();
  let body = serializedCache.get(products);
  if (!body) {
    const items = products.map((p) => {
      const cover = coverImage(p);
      const catLabels = Object.values(CATEGORY_LABELS[p.category] ?? {});
      return {
        id: p.id,
        brand: p.brand,
        name: shortName(p.name, p.brand),
        priceMin: p.priceMin,
        priceMax: p.priceMax,
        slug: p.slug,
        thumb: cover ? imageSrc(cover, 200) : null,
        inStockBaku: p.inStockBaku,
        fulfillmentMode: p.fulfillmentMode ?? (p.inStockBaku ? 'baku_stock' : 'europe_preorder'),
        sourceCountry: p.sourceCountry ?? 'DK',
        cargoClass: p.cargoClass ?? 'standard_cosmetics_bags',
        weightGrams: p.weightGrams && p.weightGrams > 0 ? p.weightGrams : estimateWeightGramsFromVolume(p.volume, p.category),
        shortSpec: extractShortSpec(p, 'az'),
        singleVariant: hasSingleConfirmedVariant(p),
        isCollage: isMultiProductCollage(p),
        searchText: buildSearchHaystack(p, catLabels),
      };
    });
    body = JSON.stringify(items);
    serializedCache.set(products, body);
  }
  return new Response(body, {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'public, max-age=60, s-maxage=120, stale-while-revalidate=600',
    },
  });
};
