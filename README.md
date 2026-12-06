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

1. Orders go to the studio's WhatsApp number in `src/config.ts`. To use another number without editing code,
   set `PUBLIC_WHATSAPP_NUMBER` (digits only) in `.env` or in the host's environment settings.
2. Set `SITE_URL` once the domain is known; it adds canonical and hreflang links and absolute URLs in the
   structured data.

## Database & admin (Phase 1)

The site is **hybrid**: the public catalogue, product, brand and guide pages stay prerendered (static, fast),
while `/admin`, `/api/*`, `/checkout` and `/track` run on a Node server (`@astrojs/node`, `output: 'static'`
with `prerender = false` per server route).

- **Database: Turso (libSQL) with Drizzle ORM.** Local dev uses a local SQLite file (`file:local.db`) — the same
  engine as Turso, so there are no surprises in production. Set `TURSO_DATABASE_URL` + `TURSO_AUTH_TOKEN` in
  `.env` to point at a cloud Turso database; no code change is needed.
- **Seed once:** `npm run db:seed` creates the schema and imports the 176 products + 13 guides from
  `src/data/catalog.json`, plus default settings and the two admin accounts. It is idempotent.
- **Admin:** `/admin` (sign in at `/admin/login`). Two roles — `owner` (Baku) sees everything; `denmark_partner`
  (Denmark) sees products and orders only. Passwords are scrypt-hashed; sessions are HTTP-only cookies with a
  login lockout. Set `ADMIN_OWNER_PASSWORD` / `ADMIN_PARTNER_PASSWORD` before seeding, or use the printed ones.

The local database and `public/uploads/` are gitignored. Turso holds the data in production; uploaded media will
use object storage (S3/R2/Vercel Blob) via the storage provider added in Phase 2.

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

Any static host. On Vercel or Netlify, import the GitHub repository: the site is at the repository root,
build command `npm run build`, output directory `dist`. No environment variables are required.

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
