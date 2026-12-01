import type { APIRoute } from 'astro';
import { PRODUCTS, coverImage } from '../lib/catalog';
import { imageSrc } from '../lib/media';
import { shortName } from '../lib/text';

/** Everything the basket needs about each product, fetched once by the browser. */
export const GET: APIRoute = () => {
  const items = PRODUCTS.map((p) => {
    const cover = coverImage(p);
    return {
      id: p.id,
      brand: p.brand,
      name: shortName(p.name, p.brand),
      priceMin: p.priceMin,
      priceMax: p.priceMax,
      slug: p.slug,
      thumb: cover ? imageSrc(cover, 200) : null,
    };
  });
  return new Response(JSON.stringify(items), { headers: { 'Content-Type': 'application/json; charset=utf-8' } });
};
