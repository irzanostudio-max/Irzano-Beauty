// @ts-check
import vercel from '@astrojs/vercel';
import { defineConfig } from 'astro/config';

// Hybrid rendering: every page is prerendered (static, fast) unless it opts out with
// `export const prerender = false` — only /admin, /api, /checkout and /track do, so the
// public catalogue stays static on Vercel's CDN while those run as serverless functions.
// Set SITE_URL (e.g. https://irzano.az) when the domain is known for canonical/hreflang links.
export default defineConfig({
  site: process.env.SITE_URL || undefined,
  output: 'static',
  // maxDuration: the AI description studio calls Claude, which can take longer than a function's short default.
  adapter: vercel({ maxDuration: 60 }),
  trailingSlash: 'ignore',
  build: { format: 'directory' },
  devToolbar: { enabled: false },
});
