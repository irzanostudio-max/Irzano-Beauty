// Idempotent seed: creates the schema, imports the 176 products + 13 guides from src/data/catalog.json
// into the database, seeds default settings, and creates the two admin accounts.
//
//   node scripts/seed-db.mjs
//
// Admin passwords come from ADMIN_OWNER_PASSWORD / ADMIN_PARTNER_PASSWORD; if unset, a random one is
// generated and printed once. Re-running never clobbers existing products, settings or admin edits.

import { createClient } from '@libsql/client';
import { randomBytes, scryptSync } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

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

  // Schema.
  const statements = read('src/db/schema.sql').replace(/--.*$/gm, '').split(';').map((s) => s.trim()).filter(Boolean);
  for (const sql of statements) await client.execute(sql);

  const catalog = JSON.parse(read('src/data/catalog.json'));
  const now = Date.now();
  const all = [
    ...catalog.products.map((p) => ({ ...p, type: 'product' })),
    ...catalog.guides.map((g) => ({ ...g, type: 'guide' })),
  ];

  let inserted = 0;
  for (const p of all) {
    const name = cleanName(p.officialName || p.title || '');
    const slug = productSlug(name, p.id);
    const inStock = p.inStockBaku === true;
    const res = await client.execute({
      sql: `INSERT INTO products (
        id, slug, type, status, source, idx, brand_key, title, official_name, category, subcategory,
        price_text, price_min, price_max, summary_az, summary_ru, summary_en, key_actives_json, benefits_json,
        how_to_use, target, safety, volume, hook, caption, instagram_url, posted_at,
        fulfillment_mode, baku_stock_qty, source_country, cargo_class, weight_grams, created_at, updated_at
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(id) DO NOTHING`,
      args: [
        p.id, slug, p.type, 'published', 'vault', p.index ?? 0, p.brandKey, p.title ?? name, p.officialName ?? name,
        p.category, p.subcategory ?? '', p.priceText ?? '', p.priceMin ?? null, p.priceMax ?? null,
        p.summary?.az ?? '', p.summary?.ru ?? '', p.summary?.en ?? '',
        JSON.stringify(p.keyActives ?? []), JSON.stringify(p.benefits ?? []),
        p.howToUse ?? '', p.target ?? '', p.safety ?? '', p.volume ?? '', p.hook ?? '', p.caption ?? '',
        p.instagramUrl ?? '', p.postedAt ?? '',
        inStock ? 'baku_stock' : 'europe_preorder', inStock ? 1 : 0, 'DK', defaultCargoClass(p.category), 0, now, now,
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

  // Admin accounts.
  const accounts = [
    { role: 'owner', name: 'Irzano (Bakı)', env: 'ADMIN_OWNER_PASSWORD' },
    { role: 'denmark_partner', name: 'Partnyor (Danimarka)', env: 'ADMIN_PARTNER_PASSWORD' },
  ];
  const printed = [];
  for (const a of accounts) {
    const existing = await client.execute({ sql: 'SELECT id FROM users WHERE role = ?', args: [a.role] });
    if (existing.rows.length > 0) continue;
    let password = process.env[a.env];
    if (!password) {
      password = randomBytes(9).toString('base64url');
      printed.push({ role: a.role, password });
    }
    await client.execute({
      sql: 'INSERT INTO users (id, role, name, password_hash, created_at, failed_attempts) VALUES (?,?,?,?,?,0)',
      args: [`user_${a.role}`, a.role, a.name, hashPassword(password), now],
    });
  }

  client.close();
  console.log(`seeded: ${inserted} new product rows (of ${all.length}); settings and users ensured`);
  if (printed.length) {
    console.log('\n=== GENERATED ADMIN PASSWORDS (save now; shown once) ===');
    for (const p of printed) console.log(`  ${p.role}: ${p.password}`);
    console.log('Set ADMIN_OWNER_PASSWORD / ADMIN_PARTNER_PASSWORD in .env to choose your own.\n');
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
