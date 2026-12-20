import type { APIRoute } from 'astro';
import { localePath, t } from '../../i18n/ui';
import { coverImage } from '../../lib/catalog';
import { getLiveCatalog } from '../../lib/live-catalog';
import { imageSrc } from '../../lib/media';
import { formatRange, priceRange } from '../../lib/price';
import { extractShortSpec, getCardAction, hasSingleConfirmedVariant, isMultiProductCollage, isOutOfStock } from '../../lib/product-meta';
import { parseDetailedVariants } from '../../lib/product-variants';
import { shortName } from '../../lib/text';
import type { Lang } from '../../lib/types';

export const prerender = false;

export const GET: APIRoute = async ({ url }) => {
  const id = (url.searchParams.get('id') ?? '').trim();
  const rawLang = url.searchParams.get('lang');
  const lang: Lang = rawLang === 'ru' || rawLang === 'en' ? rawLang : 'az';
  if (!id) {
    return new Response(JSON.stringify({ error: 'missing_id' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    });
  }

  const { products } = await getLiveCatalog();
  const item = products.find((p) => p.id === id);
  if (!item) {
    return new Response(JSON.stringify({ error: 'not_found' }), {
      status: 404,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    });
  }

  const s = t(lang);
  const cover = coverImage(item);
  const name = shortName(item.name, item.brand);
  const baseRange = priceRange(item);
  const basePriceDisplay = formatRange(baseRange) ?? s.product.priceOnRequest;
  const outOfStock = isOutOfStock(item);
  const singleConfirmed = hasSingleConfirmedVariant(item);
  const isCollage = isMultiProductCollage(item);
  const cardAction = getCardAction(item);
  const rawVariants = parseDetailedVariants(item.priceText, item.volume, item.summary.az);
  const variants = rawVariants.map((v) => ({
    label: v.label,
    priceLabel:
      v.priceMin != null
        ? (formatRange({ min: v.priceMin, max: v.priceMax ?? v.priceMin }) ?? v.priceLabel)
        : v.priceLabel,
    priceMin: v.priceMin,
    priceMax: v.priceMax,
  }));
  const defaultVariant = variants[0];
  const initialPriceDisplay =
    defaultVariant?.priceMin != null
      ? (formatRange({ min: defaultVariant.priceMin, max: defaultVariant.priceMax ?? defaultVariant.priceMin }) ?? basePriceDisplay)
      : basePriceDisplay;

  const etaLabel = outOfStock
    ? s.product.outOfStock
    : item.inStockBaku
      ? s.product.deliveryBaku
      : item.sourceCountry === 'GB'
        ? s.product.deliveryUk
        : item.cargoClass === 'perfume_aerosol_liquid'
          ? s.product.deliveryLiquid
          : s.product.deliveryEu;

  const availability = outOfStock
    ? s.product.outOfStock
    : item.inStockBaku
      ? s.product.inBaku
      : s.catalog.etaEu;

  return new Response(
    JSON.stringify({
      id: item.id,
      slug: item.slug,
      brand: item.brand,
      name,
      productUrl: localePath(lang, `/product/${item.slug}`),
      imageUrl: cover ? imageSrc(cover, 640) : null,
      imageWidth: cover?.w ?? 640,
      imageHeight: cover?.h ?? 800,
      shortSpec: extractShortSpec(item, lang),
      basePriceDisplay,
      initialPriceDisplay,
      hasPrice: baseRange !== null || variants.some((v) => v.priceMin != null),
      inStockBaku: item.inStockBaku,
      outOfStock,
      singleConfirmed,
      isCollage,
      cardAction,
      availability,
      etaLabel,
      variants,
    }),
    {
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'public, max-age=30, s-maxage=60, stale-while-revalidate=300',
      },
    },
  );
};
