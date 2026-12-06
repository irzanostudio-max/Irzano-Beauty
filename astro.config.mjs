// @ts-check
import node from '@astrojs/node';
import { defineConfig } from 'astro/config';

// Hybrid rendering: every page is prerendered (static, fast) unless it opts out with
// `export const prerender = false` — only /admin, /api, /checkout and /track do, so the
// public catalogue stays static while those run on the Node server.
// Set SITE_URL (e.g. https://irzano.az) when the domain is known for canonical/hreflang links.
export default defineConfig({
  site: process.env.SITE_URL || undefined,
  output: 'static',
  adapter: node({ mode: 'standalone' }),
  trailingSlash: 'ignore',
  build: { format: 'directory' },
  devToolbar: { enabled: false },
});
