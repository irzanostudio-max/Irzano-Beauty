-- Single source of truth for the database shape. Mirrors src/db/schema.ts (Drizzle, for typed queries).
-- Loaded by src/db/migrate.ts (Vite ?raw) and scripts/seed-db.mjs (fs); comments are stripped, then split.

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY, role TEXT NOT NULL, name TEXT NOT NULL, password_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL, last_login_at INTEGER,
  failed_attempts INTEGER NOT NULL DEFAULT 0, locked_until INTEGER
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);

CREATE TABLE IF NOT EXISTS login_rate_limits (
  ip_hash TEXT PRIMARY KEY, attempts INTEGER NOT NULL DEFAULT 0,
  window_start INTEGER NOT NULL, locked_until INTEGER
);

CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY, slug TEXT NOT NULL UNIQUE,
  type TEXT NOT NULL DEFAULT 'product', status TEXT NOT NULL DEFAULT 'published',
  source TEXT NOT NULL DEFAULT 'vault', idx INTEGER NOT NULL DEFAULT 0,
  brand_key TEXT NOT NULL, title TEXT NOT NULL, official_name TEXT NOT NULL,
  category TEXT NOT NULL, subcategory TEXT NOT NULL DEFAULT '',
  price_text TEXT NOT NULL DEFAULT '', price_min REAL, price_max REAL,
  summary_az TEXT NOT NULL DEFAULT '', summary_ru TEXT NOT NULL DEFAULT '', summary_en TEXT NOT NULL DEFAULT '',
  key_actives_json TEXT NOT NULL DEFAULT '[]', benefits_json TEXT NOT NULL DEFAULT '[]',
  how_to_use TEXT NOT NULL DEFAULT '', target TEXT NOT NULL DEFAULT '', safety TEXT NOT NULL DEFAULT '',
  volume TEXT NOT NULL DEFAULT '', hook TEXT NOT NULL DEFAULT '', caption TEXT NOT NULL DEFAULT '',
  instagram_url TEXT NOT NULL DEFAULT '', posted_at TEXT NOT NULL DEFAULT '',
  fulfillment_mode TEXT NOT NULL DEFAULT 'europe_preorder', baku_stock_qty INTEGER NOT NULL DEFAULT 0,
  source_country TEXT NOT NULL DEFAULT 'DK', cargo_class TEXT NOT NULL DEFAULT 'standard_cosmetics_bags',
  weight_grams INTEGER NOT NULL DEFAULT 0, cost_eur REAL, cost_dkk REAL,
  created_by TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS products_brand ON products(brand_key);
CREATE INDEX IF NOT EXISTS products_category ON products(category);

CREATE TABLE IF NOT EXISTS product_media (
  id TEXT PRIMARY KEY, product_id TEXT NOT NULL, position INTEGER NOT NULL DEFAULT 0,
  kind TEXT NOT NULL DEFAULT 'image', base TEXT, src TEXT, w INTEGER, h INTEGER,
  widths_json TEXT NOT NULL DEFAULT '[]', color TEXT, dark TEXT, busy REAL
);
CREATE INDEX IF NOT EXISTS media_product ON product_media(product_id);

CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY, code TEXT NOT NULL UNIQUE, status TEXT NOT NULL DEFAULT 'received',
  lang TEXT NOT NULL DEFAULT 'az', customer_name TEXT NOT NULL, phone TEXT NOT NULL,
  contact TEXT NOT NULL DEFAULT '', fin_code TEXT, delivery_method TEXT NOT NULL DEFAULT 'pickup',
  address_json TEXT NOT NULL DEFAULT '{}', total_min_azn REAL NOT NULL DEFAULT 0,
  total_max_azn REAL NOT NULL DEFAULT 0, cargo_fee_azn REAL NOT NULL DEFAULT 0,
  usd_total REAL NOT NULL DEFAULT 0, duty_azn REAL NOT NULL DEFAULT 0,
  payment_mode TEXT NOT NULL DEFAULT 'manual', payment_status TEXT NOT NULL DEFAULT 'pending',
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS order_items (
  id TEXT PRIMARY KEY, order_id TEXT NOT NULL, product_id TEXT NOT NULL,
  brand_snapshot TEXT NOT NULL DEFAULT '', name_snapshot TEXT NOT NULL DEFAULT '',
  qty INTEGER NOT NULL DEFAULT 1, note TEXT NOT NULL DEFAULT '',
  price_min_snapshot REAL, price_max_snapshot REAL,
  source_country TEXT NOT NULL DEFAULT 'DK',
  cargo_class TEXT NOT NULL DEFAULT 'standard_cosmetics_bags',
  fulfillment_mode TEXT NOT NULL DEFAULT 'europe_preorder', weight_grams INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS items_order ON order_items(order_id);

CREATE TABLE IF NOT EXISTS order_shipments (
  id TEXT PRIMARY KEY, order_id TEXT NOT NULL,
  parcel_type TEXT NOT NULL DEFAULT 'eu_dry', warehouse TEXT NOT NULL DEFAULT 'DE',
  cargo_company TEXT NOT NULL DEFAULT '', cargo_tracking_id TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending_buy', cargo_fee_azn REAL NOT NULL DEFAULT 0,
  eta_text TEXT NOT NULL DEFAULT '', batch_code TEXT NOT NULL DEFAULT '',
  receipt_url TEXT NOT NULL DEFAULT '', note TEXT NOT NULL DEFAULT '',
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS shipments_order ON order_shipments(order_id);

CREATE TABLE IF NOT EXISTS order_events (
  id TEXT PRIMARY KEY, order_id TEXT NOT NULL, type TEXT NOT NULL, note TEXT NOT NULL DEFAULT '',
  tracking_id TEXT, cargo_company TEXT, created_at INTEGER NOT NULL, created_by TEXT
);
CREATE INDEX IF NOT EXISTS events_order ON order_events(order_id);

CREATE TABLE IF NOT EXISTS price_inquiries (
  id TEXT PRIMARY KEY, code TEXT NOT NULL UNIQUE, product_id TEXT NOT NULL,
  product_name TEXT NOT NULL DEFAULT '', customer_name TEXT NOT NULL, phone TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'new',
  quoted_price_azn REAL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS inquiries_code ON price_inquiries(code);

CREATE TABLE IF NOT EXISTS analytics_events (
  id TEXT PRIMARY KEY, type TEXT NOT NULL, product_id TEXT, path TEXT,
  created_at INTEGER NOT NULL, meta_json TEXT NOT NULL DEFAULT '{}'
);
CREATE INDEX IF NOT EXISTS analytics_type_time ON analytics_events(type, created_at);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at INTEGER NOT NULL
);
