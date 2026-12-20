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
  source TEXT NOT NULL DEFAULT 'studio', idx INTEGER NOT NULL DEFAULT 0,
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
  search_blob TEXT NOT NULL DEFAULT '',
  created_by TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS products_brand ON products(brand_key);
CREATE INDEX IF NOT EXISTS products_category ON products(category);
-- Published catalog: WHERE status = 'published' ORDER BY idx (src/lib/live-catalog.ts).
-- A standalone products(status) index is deliberately absent: status is this index's leftmost column.
CREATE INDEX IF NOT EXISTS products_status_order ON products(status, idx);
-- Product / guide split, with the catalog ordering carried along; its leftmost column serves products(type).
CREATE INDEX IF NOT EXISTS products_type_status ON products(type, status, idx);
-- search_blob holds buildSearchHaystack() + foldSearch() output (src/lib/search.ts): already folded and
-- lowercased, so NOCASE lets SQLite use this index for LIKE 'token%' prefix scans. Substring ('%token%')
-- matching still cannot use any b-tree index; that would need FTS5.
CREATE INDEX IF NOT EXISTS products_search ON products(search_blob COLLATE NOCASE);
-- The FTS5 index over search_blob (products_fts) and its sync triggers live in src/db/migrate.ts:
-- trigger bodies contain semicolons, which this file's split(';') loader would tear apart, and FTS5 is
-- an optional module that has to be created inside a try/catch. src/db/products-fts.ts queries it.

CREATE TABLE IF NOT EXISTS product_media (
  id TEXT PRIMARY KEY, product_id TEXT NOT NULL, position INTEGER NOT NULL DEFAULT 0,
  kind TEXT NOT NULL DEFAULT 'image', base TEXT, src TEXT, w INTEGER, h INTEGER,
  widths_json TEXT NOT NULL DEFAULT '[]', color TEXT, dark TEXT, busy REAL
);
CREATE INDEX IF NOT EXISTS media_product ON product_media(product_id);

CREATE TABLE IF NOT EXISTS customers (
  id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, password_hash TEXT NOT NULL,
  email_verified INTEGER NOT NULL DEFAULT 0, display_name TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  first_name TEXT NOT NULL DEFAULT '', last_name TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '', avatar_key TEXT NOT NULL DEFAULT '',
  locale TEXT NOT NULL DEFAULT '',
  notify_order INTEGER NOT NULL DEFAULT 1, notify_marketing INTEGER NOT NULL DEFAULT 0,
  pending_email TEXT NOT NULL DEFAULT '', pending_email_expires_at INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS customer_avatars (
  customer_id TEXT PRIMARY KEY REFERENCES customers(id) ON DELETE CASCADE,
  key TEXT NOT NULL,
  content_type TEXT NOT NULL DEFAULT 'image/webp',
  bytes BLOB NOT NULL,
  size INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS media_blobs (
  key TEXT PRIMARY KEY,
  content_type TEXT NOT NULL DEFAULT 'image/webp',
  bytes BLOB NOT NULL,
  size INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS customer_addresses (
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  label TEXT NOT NULL DEFAULT '',
  recipient TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  region TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL DEFAULT '',
  line1 TEXT NOT NULL DEFAULT '',
  line2 TEXT NOT NULL DEFAULT '',
  postal TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  latitude REAL,
  longitude REAL,
  place_name TEXT NOT NULL DEFAULT '',
  is_default INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS customer_addresses_owner ON customer_addresses(customer_id, is_default DESC, created_at);
CREATE TABLE IF NOT EXISTS customer_otps (
  id TEXT PRIMARY KEY, email TEXT NOT NULL, code_hash TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0, expires_at INTEGER NOT NULL, created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS customer_otps_lookup ON customer_otps(email, created_at);
CREATE INDEX IF NOT EXISTS customer_otps_expiry ON customer_otps(expires_at);
CREATE TABLE IF NOT EXISTS customer_identities (
  provider TEXT NOT NULL, subject TEXT NOT NULL,
  customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  PRIMARY KEY(provider, subject), UNIQUE(customer_id, provider)
);
CREATE TABLE IF NOT EXISTS customer_sessions (
  digest TEXT PRIMARY KEY, customer_id TEXT NOT NULL REFERENCES customers(id), expires INTEGER NOT NULL,
  created_at INTEGER NOT NULL DEFAULT 0, agent TEXT NOT NULL DEFAULT '', last_seen_at INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS customer_sessions_owner ON customer_sessions(customer_id);
CREATE INDEX IF NOT EXISTS customer_expiry ON customer_sessions(expires);
CREATE TABLE IF NOT EXISTS customer_limits (
  digest TEXT PRIMARY KEY, attempts INTEGER NOT NULL, expires INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS favorites (
  customer_id TEXT NOT NULL REFERENCES customers(id), product_id TEXT NOT NULL REFERENCES products(id),
  created_at INTEGER NOT NULL, PRIMARY KEY(customer_id, product_id)
);
CREATE TABLE IF NOT EXISTS reviews (
  customer_id TEXT NOT NULL REFERENCES customers(id), product_id TEXT NOT NULL REFERENCES products(id),
  rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5), body TEXT NOT NULL,
  skin_profile TEXT NOT NULL DEFAULT '', photo_key TEXT NOT NULL DEFAULT '',
  photos_json TEXT NOT NULL DEFAULT '[]', author_name TEXT NOT NULL DEFAULT '',
  verified_purchase INTEGER NOT NULL DEFAULT 1, helpful_count INTEGER NOT NULL DEFAULT 0,
  variant_label TEXT NOT NULL DEFAULT '', hidden INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL, PRIMARY KEY(customer_id, product_id)
);
CREATE INDEX IF NOT EXISTS reviews_product ON reviews(product_id, created_at);

CREATE TABLE IF NOT EXISTS review_votes (
  review_customer_id TEXT NOT NULL, product_id TEXT NOT NULL, voter_key TEXT NOT NULL,
  created_at INTEGER NOT NULL, PRIMARY KEY(review_customer_id, product_id, voter_key),
  FOREIGN KEY(review_customer_id, product_id) REFERENCES reviews(customer_id, product_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS review_votes_product ON review_votes(product_id, review_customer_id);

CREATE TABLE IF NOT EXISTS product_questions (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL,
  topic TEXT NOT NULL DEFAULT 'other',
  question_text TEXT NOT NULL,
  asker_name TEXT NOT NULL DEFAULT '',
  answer_text TEXT NOT NULL DEFAULT '',
  answered_by TEXT,
  answered_at INTEGER,
  response_minutes INTEGER,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS questions_product_status ON product_questions(product_id, status, created_at);
CREATE INDEX IF NOT EXISTS questions_status_time ON product_questions(status, created_at);

CREATE TABLE IF NOT EXISTS product_alerts (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL,
  alert_type TEXT NOT NULL,
  contact_channel TEXT NOT NULL,
  contact_value TEXT NOT NULL,
  lang TEXT NOT NULL DEFAULT 'az',
  status TEXT NOT NULL DEFAULT 'active',
  created_at INTEGER NOT NULL,
  notified_at INTEGER
);
CREATE INDEX IF NOT EXISTS alerts_product_status ON product_alerts(product_id, status, created_at);
CREATE TABLE IF NOT EXISTS orders (
  customer_id TEXT REFERENCES customers(id), claimable INTEGER NOT NULL DEFAULT 1,
  id TEXT PRIMARY KEY, code TEXT NOT NULL UNIQUE, status TEXT NOT NULL DEFAULT 'received',
  lang TEXT NOT NULL DEFAULT 'az', customer_name TEXT NOT NULL, phone TEXT NOT NULL,
  contact TEXT NOT NULL DEFAULT '', fin_code TEXT, delivery_method TEXT NOT NULL DEFAULT 'pickup',
  address_json TEXT NOT NULL DEFAULT '{}', total_min_azn REAL NOT NULL DEFAULT 0,
  total_max_azn REAL NOT NULL DEFAULT 0, cargo_fee_azn REAL NOT NULL DEFAULT 0,
  usd_total REAL NOT NULL DEFAULT 0, duty_azn REAL NOT NULL DEFAULT 0,
  payment_mode TEXT NOT NULL DEFAULT 'manual', payment_status TEXT NOT NULL DEFAULT 'pending',
  -- Optional client-supplied retry key. Declared without an inline UNIQUE because schema-sync.mjs
  -- skips UNIQUE columns on the additive ALTER path; the uniqueness lives in the partial index below,
  -- which runs after the column is guaranteed to exist.
  idempotency_key TEXT, request_hash TEXT,
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
-- Admin order list: ORDER BY created_at DESC (src/lib/orders-repo.ts listAdminOrders).
CREATE INDEX IF NOT EXISTS orders_customer ON orders(customer_id, created_at);
CREATE INDEX IF NOT EXISTS orders_time ON orders(created_at);
CREATE INDEX IF NOT EXISTS orders_status_time_id ON orders(status, created_at, id);
CREATE INDEX IF NOT EXISTS orders_time_id ON orders(created_at, id);
-- One order per idempotency key; multiple NULLs are allowed (checkout without a key still works).
CREATE UNIQUE INDEX IF NOT EXISTS orders_idempotency ON orders(idempotency_key) WHERE idempotency_key IS NOT NULL;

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
-- Order timeline: WHERE order_id = ? ORDER BY created_at DESC (src/lib/orders-repo.ts).
-- This supersedes events_order, which is kept only so existing databases need no DROP INDEX.
CREATE INDEX IF NOT EXISTS events_order_time ON order_events(order_id, created_at);

CREATE TABLE IF NOT EXISTS price_inquiries (
  id TEXT PRIMARY KEY, code TEXT NOT NULL UNIQUE, product_id TEXT NOT NULL,
  product_name TEXT NOT NULL DEFAULT '', customer_name TEXT NOT NULL, phone TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'new',
  quoted_price_azn REAL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS inquiries_code ON price_inquiries(code);
-- Admin inquiry list: ORDER BY created_at DESC (src/lib/orders-repo.ts listPriceInquiries).
CREATE INDEX IF NOT EXISTS inquiries_time ON price_inquiries(created_at);

CREATE TABLE IF NOT EXISTS analytics_events (
  id TEXT PRIMARY KEY, type TEXT NOT NULL, product_id TEXT, path TEXT,
  created_at INTEGER NOT NULL, meta_json TEXT NOT NULL DEFAULT '{}'
);
CREATE INDEX IF NOT EXISTS analytics_type_time ON analytics_events(type, created_at);
-- Time-bounded reads: the recent-events table on /admin/analytics (ORDER BY created_at DESC LIMIT 25),
-- MIN(created_at) and the per-day range scans in scripts/prune-analytics.mjs.
CREATE INDEX IF NOT EXISTS analytics_time ON analytics_events(created_at);

-- Retention rollup for analytics_events: one row per UTC day, event type and product.
-- Deliberately carries no PII and no free text: path and meta_json (which can hold a search query)
-- are dropped at rollup time. product_id '' means "event had no product".
CREATE TABLE IF NOT EXISTS analytics_daily (
  day TEXT NOT NULL, type TEXT NOT NULL, product_id TEXT NOT NULL DEFAULT '',
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, type, product_id)
);
-- No secondary index: the primary key's implicit index already serves the day-range reads on
-- /admin/analytics, and nothing queries this table by type alone.

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS order_notifications (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  channel TEXT NOT NULL DEFAULT 'queue',
  status TEXT NOT NULL DEFAULT 'queued',
  created_at INTEGER NOT NULL,
  error_code TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS notifications_order ON order_notifications(order_id, created_at);
CREATE INDEX IF NOT EXISTS customer_limits_expires ON customer_limits(expires);
CREATE INDEX IF NOT EXISTS order_shipments_batch ON order_shipments(batch_code);
CREATE INDEX IF NOT EXISTS order_shipments_warehouse ON order_shipments(warehouse);
CREATE INDEX IF NOT EXISTS order_items_product_order ON order_items(product_id, order_id);
CREATE INDEX IF NOT EXISTS sessions_expires ON sessions(expires_at);
