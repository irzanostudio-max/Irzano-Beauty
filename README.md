# Irzano Beauty Studio — storefront

A static storefront for Irzano Beauty Studio, built with Astro from the Obsidian vault catalogue.
Customers browse 176 products, put them in a basket, and send the basket as one WhatsApp message.
No database, no server, no checkout: the site is plain files and can be hosted anywhere.

- Languages: Azerbaijani at `/`, Russian at `/ru/`, English at `/en/`.
- Pages: home, catalogue (filters, search, sort), 176 product pages, 43 brand pages, brands index, 13 guides.
- Prices come only from the vault. A product without a verified price shows "price on request" and is never added to a total.

## Run it

```bash
npm install
npm run dev        # http://localhost:4321
npm run build      # writes dist/
npm run preview    # serves dist/ at http://localhost:4321
npm test           # unit tests (basket, prices, slugs, media)
npm run check      # TypeScript and Astro diagnostics
```

On the exFAT drive this vault lives on, `npm` works as is (no symlinks needed).

## Before going live

1. Copy `.env.example` to `.env` and set `PUBLIC_WHATSAPP_NUMBER` (digits only, e.g. `994501234567`).
   `npm run build` stops with an error until it is set, so a live site can never send orders to a placeholder.
   `npm run dev` works without it. For a review copy built without the number, set `ALLOW_PLACEHOLDER_WHATSAPP=1`
   (PowerShell: `$env:ALLOW_PLACEHOLDER_WHATSAPP='1'; npm run build`).
2. Set `SITE_URL` once the domain is known; it adds canonical and hreflang links.

## Updating from the vault

The site does not read the vault at build time. `npm run sync` copies what it needs:

- `../website_catalog_master.json` → `src/data/catalog.json` (normalised, prices untouched)
- `../03_Products_Catalog/**/media/*` → `public/media/p/<post-code>/` (WebP at 640 and 1280 px, letterbox bars and
  screenshot corners trimmed; clips without a picture track are skipped)
- `assets/*.jpg` + `assets/credits.json` → `public/media/found/` and `src/data/found.json` (found pictures with licences)

Run it after the vault changes, then build. Existing images are kept; `npm run sync -- --force` redoes them all.

Both `src/data/` and `public/media/` (about 15 MB) are committed, so a host such as Vercel or Netlify can build
from the repository alone. The vault's root `.gitignore` excludes all images; this folder's `.gitignore` re-includes its own.

## Deploy

Any static host. On Vercel or Netlify: root directory `website-claude`, build command `npm run build`,
output directory `dist`, environment variable `PUBLIC_WHATSAPP_NUMBER`.

## Where things are

| Path | What it holds |
| --- | --- |
| `src/config.ts` | WhatsApp number fallback, Instagram handle, hand-picked home page products |
| `src/i18n/ui.ts` | Every interface string in three languages, category labels, guide titles |
| `src/lib/` | Pure logic with tests: basket and message, prices, slugs, catalogue access |
| `src/scripts/` | Browser code: basket drawer, catalogue filters, gallery, motion |
| `src/pages/[...lang]/` | Routes; each exists once and is generated for all three languages |
| `src/styles/` | `global.css` (tokens, shared parts), `home.css`, `pages.css` |

## Pictures from outside the vault

Two found pictures appear on the home page and are credited in its footer:

- "Nyhavn 33 (Copenhagen) 01" by Lorie Shaull, CC BY 2.0, via Wikimedia Commons
- "Flame towers from Baku boulevard" by Xoncha, CC BY-SA 4.0, via Wikimedia Commons
