import type { APIRoute } from 'astro';

export const prerender = false;

export const GET: APIRoute = ({ url, site }) => {
  const origin = site?.origin || url.origin;
  const body = [
    'User-agent: *',
    'Allow: /',
    'Disallow: /admin',
    'Disallow: /api/',
    'Disallow: /checkout',
    'Disallow: /ru/checkout',
    'Disallow: /en/checkout',
    'Disallow: /track',
    'Disallow: /ru/track',
    'Disallow: /en/track',
    'Disallow: /account',
    'Disallow: /ru/account',
    'Disallow: /en/account',
    'Disallow: /basket',
    'Disallow: /ru/basket',
    'Disallow: /en/basket',
    '',
    `Sitemap: ${origin}/sitemap.xml`,
    '',
  ].join('\n');

  return new Response(body, {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, s-maxage=3600',
    },
  });
};
