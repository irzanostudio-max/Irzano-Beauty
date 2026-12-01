// @ts-check
import { defineConfig } from 'astro/config';

// Set SITE_URL (e.g. https://irzano.az) when the domain is known: it enables absolute
// canonical and hreflang links. The site works without it.
export default defineConfig({
  site: process.env.SITE_URL || undefined,
  trailingSlash: 'ignore',
  build: { format: 'directory' },
  devToolbar: { enabled: false },
});
