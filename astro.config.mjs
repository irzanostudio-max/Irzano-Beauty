// @ts-check
import os from 'node:os';
import path from 'node:path';
import vercel from '@astrojs/vercel';
import { defineConfig } from 'astro/config';

// Static default. Runtime routes, including catalog and product pages, opt out via prerender = false.
// Set SITE_URL (e.g. https://irzano.beauty) when the domain is known for canonical/hreflang links.
export default defineConfig({
  site: process.env.SITE_URL || undefined,
  output: 'static',
  security: { checkOrigin: true },
  adapter: vercel({ maxDuration: 30 }),
  trailingSlash: 'ignore',
  build: { format: 'directory' },
  devToolbar: { enabled: false },
  vite: {
    // Keep Vite's pre-bundle cache off exFAT drives onto internal NTFS temp storage.
    cacheDir: path.join(os.tmpdir(), 'irzano-vite-cache'),
    server: {
      watch: {
        ignored: [
          '**/dist/**',
          '**/.vercel/**',
          '**/.cache/**',
          '**/public/media/**',
          '**/qa/**',
          '**/e2e/**',
          '**/local.db*',
          '**/.tmp*',
        ],
      },
    },
  },
});
