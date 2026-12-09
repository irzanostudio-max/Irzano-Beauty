# Irzano Beauty Studio

Official e-commerce platform and operations suite for **Irzano Beauty Studio** (`irzano-beauty.vercel.app`), built on Hybrid Astro SSR, Turso (libSQL + Drizzle ORM), and Vercel Blob.

- **Languages:** Azerbaijani (`/`), Russian (`/ru/`), English (`/en/`).
- **Storefront:** Home, filterable catalogue (24-per-page progressive grid), brand hubs, beauty guides, basket drawer with split-parcel & 300 USD Smart Customs breakdown, `/checkout`, and `/track`.
- **Operations Portal (`/admin`):** Role-based workspace for Owner (Baku) and Sourcing Partner (Denmark / EU / UK) covering product catalogue, media uploads, manual 3-language descriptions, split-parcel cargo dispatch (`/admin/orders` + CSV manifest), settings (`/admin/settings`), and business analytics (`/admin/analytics`).

## Development

```bash
npm install
npm run dev          # http://localhost:4321
npm run build:local  # production build on exFAT drives (.vercel/output)
npm test             # Vitest unit suite
npm run check        # TypeScript and Astro diagnostics
```

Requires Node 24 (`engines` in `package.json`).

## Environment Variables (Vercel / `.env`)

| Variable | Purpose |
| --- | --- |
| `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN` | Turso libSQL database connection (falls back to `file:local.db` in local dev) |
| `BLOB_READ_WRITE_TOKEN` | Vercel Blob storage for admin media uploads |
| `ADMIN_OWNER_PASSWORD`, `ADMIN_PARTNER_PASSWORD` | Initial admin passwords for `npm run db:seed` |
| `PUBLIC_WHATSAPP_NUMBER` | Studio WhatsApp fallback number (digits only) |
| `SITE_URL` | Canonical public URL (`https://irzano-beauty.vercel.app`) |

## Media Credits

- "Nyhavn 33 (Copenhagen) 01" by Lorie Shaull, CC BY 2.0, via Wikimedia Commons
- "Flame towers from Baku boulevard" by Xoncha, CC BY-SA 4.0, via Wikimedia Commons
