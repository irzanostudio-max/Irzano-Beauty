import type { APIRoute } from 'astro';
import { getLiveCatalog } from '../lib/live-catalog';
import { foldSearch } from '../lib/search';

export const prerender = false;

/** Compact brand and scientific guide metadata for grouped search autocomplete. */
export const GET: APIRoute = async () => {
  const { brands, guides } = await getLiveCatalog();
  const payload = {
    brands: brands.map((b) => ({
      key: b.key,
      slug: b.slug,
      name: b.name,
      count: b.products.length,
      searchText: foldSearch(`${b.name} ${b.key}`),
    })),
    guides: guides.map((g) => ({
      id: g.id,
      slug: g.slug,
      title: g.name,
      summary: g.summary,
      searchText: foldSearch(`${g.name} ${g.title} ${g.summary.az} ${g.summary.ru} ${g.summary.en}`),
    })),
  };
  return new Response(JSON.stringify(payload), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300',
    },
  });
};
