// Idempotent seed: creates the schema, imports the 176 products + 13 guides from src/data/catalog.json
// into the database, seeds default settings, and creates the two admin accounts.
//
//   node scripts/seed-db.mjs
//
// Provide initial passwords via the environment for missing roles. Re-runs never reset existing
// accounts, settings or product edits. Search metadata is always derived from stored rows.

import { refreshSearchBlobs } from './refresh-search-blobs.mjs';
import { createClient } from '@libsql/client';
import { randomBytes, scryptSync } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { syncSchema } from './schema-sync.mjs';
import { brandName, buildSearchBlob } from './search-blob.mjs';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(DIR, '..');
const read = (p) => readFileSync(path.join(ROOT, p), 'utf8');

// --- slug helpers: copied from src/lib/text.ts so DB slugs match the static site exactly. ---
const AZ = { ə: 'e', Ə: 'e', ı: 'i', İ: 'i', ş: 's', Ş: 's', ç: 'c', Ç: 'c', ğ: 'g', Ğ: 'g', ö: 'o', Ö: 'o', ü: 'u', Ü: 'u' };
function slugify(text) {
  const ascii = [...text].map((ch) => AZ[ch] ?? ch).join('')
    .normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/&/g, ' and ')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  if (ascii.length <= 60) return ascii;
  const cut = ascii.slice(0, 60);
  const dash = cut.lastIndexOf('-');
  return (dash > 20 ? cut.slice(0, dash) : cut).replace(/-+$/g, '');
}
const cleanName = (n) => n.replace(/\s*\(\s*BAKU IN-STOCK!?\s*\)\s*/gi, ' ').replace(/\s+/g, ' ').trim();
const productSlug = (name, id) => `${slugify(name)}-${slugify(id)}`;

// --- password hashing: same format as src/lib/auth.ts (scrypt$salt$hash, keylen 64). ---
function hashPassword(password) {
  const salt = randomBytes(16);
  const key = scryptSync(password, salt, 64);
  return `scrypt$${salt.toString('hex')}$${key.toString('hex')}`;
}

/** Default cargo class from the product's category, routable in the admin later. */
function defaultCargoClass(category) {
  if (category === '05_Supplements_Qida_Elaveleri') return 'supplements_vitamins';
  if (category === '04_Fragrance_and_Body') return 'perfume_aerosol_liquid';
  return 'standard_cosmetics_bags';
}

async function main() {
  const url = process.env.TURSO_DATABASE_URL?.trim() || 'file:local.db';
  const authToken = process.env.TURSO_AUTH_TOKEN?.trim();
  const client = createClient(authToken ? { url, authToken } : { url });

  try {
    await seed(client);
  } finally {
    client.close();
  }
}

async function seed(client) {
  // Schema.
  // One shared bootstrap with the runtime migration, so the two can never disagree about what
  // the schema is — they did once, and a seeded database ended up with no full-text index.
  const { added, fts } = await syncSchema(client, read('src/db/schema.sql'));
  for (const column of added) console.log(`schema: added ${column}`);
  if (!fts) console.log('schema: FTS5 unavailable; search will use the scan fallback');

  // Admin accounts.
  const accounts = [
    { role: 'owner', name: 'Cavid', env: 'ADMIN_OWNER_PASSWORD' },
    { role: 'denmark_partner', name: 'Samira', env: 'ADMIN_PARTNER_PASSWORD' },
  ];
  const { rows: existing } = await client.execute('SELECT DISTINCT role FROM users');
  const missing = accounts.filter(a => !existing.some(row => row.role === a.role));
  for (const account of missing) {
    if (!process.env[account.env]?.trim()) {
      console.error(`Set ${account.env} before provisioning a new admin account.`);
      process.exitCode = 1;
      return;
    }
  }

  const catalog = JSON.parse(read('src/data/catalog.json'));
  const now = Date.now();
  const all = [
    ...catalog.products.map((p) => ({ ...p, type: 'product' })),
    ...catalog.guides.map((g) => ({ ...g, type: 'guide' })),
  ];

  const syncContent = process.argv.includes('--sync-content');
  let inserted = 0;
  let syncedContent = 0;
  for (const p of all) {
    const name = cleanName(p.officialName || p.title || '');
    const slug = productSlug(name, p.id);
    const inStock = p.inStockBaku === true;
    const keyActivesJson = JSON.stringify(p.keyActives ?? []);
    const benefitsJson = JSON.stringify(p.benefits ?? []);
    const res = await client.execute({
      sql: `INSERT INTO products (
        id, slug, type, status, source, idx, brand_key, title, official_name, category, subcategory,
        price_text, price_min, price_max, summary_az, summary_ru, summary_en, key_actives_json, benefits_json,
        how_to_use, target, safety, volume, hook, caption, instagram_url, posted_at,
        fulfillment_mode, baku_stock_qty, source_country, cargo_class, weight_grams, search_blob, created_at, updated_at
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(id) DO NOTHING`,
      args: [
        p.id, slug, p.type, 'published', 'studio', p.index ?? 0, p.brandKey, p.title ?? name, p.officialName ?? name,
        p.category, p.subcategory ?? '', p.priceText ?? '', p.priceMin ?? null, p.priceMax ?? null,
        p.summary?.az ?? '', p.summary?.ru ?? '', p.summary?.en ?? '',
        keyActivesJson, benefitsJson,
        p.howToUse ?? '', p.target ?? '', p.safety ?? '', p.volume ?? '', p.hook ?? '', p.caption ?? '',
        p.instagramUrl ?? '', p.postedAt ?? '',
        inStock ? 'baku_stock' : 'europe_preorder', inStock ? 1 : 0, 'DK', defaultCargoClass(p.category), 0,
        buildSearchBlob({
          brand: brandName(p.brandKey),
          brandKey: p.brandKey,
          category: p.category ?? '',
          name,
          title: p.title ?? name,
          subcategory: p.subcategory ?? '',
          volume: p.volume ?? '',
          keyActives: p.keyActives ?? [],
          summary: p.summary ?? { az: '', ru: '', en: '' },
        }),
        now, now,
      ],
    });
    if (res.rowsAffected > 0) {
      inserted += 1;
      const media = Array.isArray(p.media) ? p.media : [];
      for (let i = 0; i < media.length; i++) {
        const m = media[i];
        await client.execute({
          sql: `INSERT INTO product_media (id, product_id, position, kind, base, src, w, h, widths_json, color, dark, busy)
                VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
          args: [
            `${p.id}_${i}`, p.id, i, m.kind, m.base ?? null, m.src ?? null, m.w ?? null, m.h ?? null,
            JSON.stringify(m.widths ?? []), m.color ?? null, m.dark ?? null, m.busy ?? null,
          ],
        });
      }
    } else if (syncContent) {
      // Refreshes catalog content fields from the seed file while preserving DB operational edits (price, stock, costs).
      const upd = await client.execute({
        sql: `UPDATE products SET
          brand_key = ?, title = ?, official_name = ?, category = ?, subcategory = ?,
          summary_az = ?, summary_ru = ?, summary_en = ?, key_actives_json = ?, benefits_json = ?,
          how_to_use = ?, target = ?, safety = ?, volume = ?, hook = ?, caption = ?,
          instagram_url = ?, posted_at = ?, updated_at = ?
        WHERE id = ? AND source IN ('studio', 'vault') AND (
          brand_key IS NOT ? OR title IS NOT ? OR official_name IS NOT ? OR category IS NOT ? OR subcategory IS NOT ? OR
          summary_az IS NOT ? OR summary_ru IS NOT ? OR summary_en IS NOT ? OR key_actives_json IS NOT ? OR benefits_json IS NOT ? OR
          how_to_use IS NOT ? OR target IS NOT ? OR safety IS NOT ? OR volume IS NOT ? OR hook IS NOT ? OR caption IS NOT ? OR
          instagram_url IS NOT ? OR posted_at IS NOT ?
        )`,
        args: [
          p.brandKey, p.title ?? name, p.officialName ?? name, p.category, p.subcategory ?? '',
          p.summary?.az ?? '', p.summary?.ru ?? '', p.summary?.en ?? '', keyActivesJson, benefitsJson,
          p.howToUse ?? '', p.target ?? '', p.safety ?? '', p.volume ?? '', p.hook ?? '', p.caption ?? '',
          p.instagramUrl ?? '', p.postedAt ?? '', now,
          p.id,
          p.brandKey, p.title ?? name, p.officialName ?? name, p.category, p.subcategory ?? '',
          p.summary?.az ?? '', p.summary?.ru ?? '', p.summary?.en ?? '', keyActivesJson, benefitsJson,
          p.howToUse ?? '', p.target ?? '', p.safety ?? '', p.volume ?? '', p.hook ?? '', p.caption ?? '',
          p.instagramUrl ?? '', p.postedAt ?? '',
        ],
      });
      syncedContent += upd.rowsAffected;
    }
  }

  // Settings — created once; the owner edits them in Admin later. Figures below are the brief's own rules.
  const defaults = {
    USD_AZN: '1.70',
    EUR_AZN: '',
    DKK_AZN: '',
    customs_free_limit_usd: '300',
    customs_duty_rate: '0.36',
    customs_declaration_fee_azn: '10',
    payment_mode: 'manual',
    whatsapp: process.env.PUBLIC_WHATSAPP_NUMBER?.replace(/\D/g, '') || '994997270599',
    baku_hub_address: 'Bakı şəhəri, mərkəzi təhvil məntəqəsi (təsdiqdən sonra ünvan göndərilir)',
    next_liquid_flight_date: '',
    smart_customs_video_url: '',
    cargo_rules: JSON.stringify({
      standard_cosmetics_bags: { carriers: ['Aser', 'Colibri', 'Expargo', 'Postlink', 'KoliPlus'], days: '5–10' },
      supplements_vitamins: { carriers: ['Aser', 'Colibri', 'Expargo', 'Postlink', 'KoliPlus'], days: '7–14' },
      perfume_aerosol_liquid: { carriers: ['Aser', 'Colibri', 'Expargo'], days: '15–30' },
    }),
  };
  for (const [key, value] of Object.entries(defaults)) {
    await client.execute({ sql: `INSERT INTO settings (key, value, updated_at) VALUES (?,?,?) ON CONFLICT(key) DO NOTHING`, args: [key, value, now] });
  }

  if (missing.length) {
    await client.batch(missing.map(a => ({
      sql: 'INSERT INTO users (id, role, name, password_hash, created_at, failed_attempts) VALUES (?,?,?,?,?,0)',
      args: [`user_${a.role}`, a.role, a.name, hashPassword(process.env[a.env]), now],
    })), 'write');
  }

  const { changed } = await refreshSearchBlobs(client);
  console.log(`seeded: ${inserted} new product rows (of ${all.length}); content synced for ${syncedContent}; search_blob written for ${changed}; settings and users ensured`);
}

main().catch(() => {
  // Client exceptions may contain connection strings or SQL parameters.
  console.error('Database seed failed. Check configuration, schema and catalog.');
  process.exitCode = 1;
});
