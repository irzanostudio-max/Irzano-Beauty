import type { APIRoute } from 'astro';
import { localePath } from '../i18n/ui';
import { getLiveCatalog } from '../lib/live-catalog';
import { LANGS } from '../lib/types';

export const prerender = false;

function xmlEscape(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export const GET: APIRoute = async ({ url, site }) => {
  const origin = (site?.origin || url.origin).replace(/\/$/, '');
  const { products, brands, guides } = await getLiveCatalog();

  const paths: Array<{ path: string; priority: string }> = [
    { path: '/', priority: '1.0' },
    { path: '/catalog', priority: '0.9' },
    { path: '/routine', priority: '0.9' },
    { path: '/brands', priority: '0.8' },
    { path: '/guides', priority: '0.8' },
    { path: '/about', priority: '0.7' },
    { path: '/contact', priority: '0.7' },
    { path: '/policies', priority: '0.7' },
    ...products.map((p) => ({ path: `/product/${p.slug}`, priority: '0.8' })),
    ...brands.map((b) => ({ path: `/brand/${b.slug}`, priority: '0.7' })),
    ...guides.map((g) => ({ path: `/guide/${g.slug}`, priority: '0.7' })),
  ];

  const entries: string[] = [];
  for (const item of paths) {
    for (const lang of LANGS) {
      const loc = `${origin}${localePath(lang, item.path)}`;
      const alts = LANGS.map(
        (alt) => `<xhtml:link rel="alternate" hreflang="${alt}" href="${xmlEscape(`${origin}${localePath(alt, item.path)}`)}" />`,
      ).join('');
      const xdef = `<xhtml:link rel="alternate" hreflang="x-default" href="${xmlEscape(`${origin}${localePath('az', item.path)}`)}" />`;
      entries.push(`<url><loc>${xmlEscape(loc)}</loc>${alts}${xdef}<priority>${item.priority}</priority></url>`);
    }
  }

  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${entries.join('\n')}\n</urlset>`;

  return new Response(xml, {
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=7200',
    },
  });
};
