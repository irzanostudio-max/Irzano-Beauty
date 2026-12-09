import { integer, real, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/** Two real people run the shop: the Baku owner and the Denmark sourcing partner. */
export const users = sqliteTable('users', {
  id: text('id').primaryKey(),
  role: text('role').notNull(), // 'owner' | 'denmark_partner'
  name: text('name').notNull(),
  passwordHash: text('password_hash').notNull(),
  createdAt: integer('created_at').notNull(),
  lastLoginAt: integer('last_login_at'),
  failedAttempts: integer('failed_attempts').notNull().default(0),
  lockedUntil: integer('locked_until'),
});

export const sessions = sqliteTable('sessions', {
  id: text('id').primaryKey(), // opaque high-entropy token
  userId: text('user_id').notNull(),
  createdAt: integer('created_at').notNull(),
  expiresAt: integer('expires_at').notNull(),
});

export const loginRateLimits = sqliteTable('login_rate_limits', {
  ipHash: text('ip_hash').primaryKey(),
  attempts: integer('attempts').notNull().default(0),
  windowStart: integer('window_start').notNull(),
  lockedUntil: integer('locked_until'),
});

export const products = sqliteTable('products', {
  id: text('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  type: text('type').notNull().default('product'), // 'product' | 'guide'
  status: text('status').notNull().default('published'), // 'draft' | 'published'
  source: text('source').notNull().default('vault'), // 'vault' | 'partner'
  index: integer('idx').notNull().default(0),
  brandKey: text('brand_key').notNull(),
  title: text('title').notNull(),
  officialName: text('official_name').notNull(),
  category: text('category').notNull(),
  subcategory: text('subcategory').notNull().default(''),
  // Prices are never invented: null stays "Qiyməti soruşun".
  priceText: text('price_text').notNull().default(''),
  priceMin: real('price_min'),
  priceMax: real('price_max'),
  summaryAz: text('summary_az').notNull().default(''),
  summaryRu: text('summary_ru').notNull().default(''),
  summaryEn: text('summary_en').notNull().default(''),
  keyActivesJson: text('key_actives_json').notNull().default('[]'),
  benefitsJson: text('benefits_json').notNull().default('[]'),
  howToUse: text('how_to_use').notNull().default(''),
  target: text('target').notNull().default(''),
  safety: text('safety').notNull().default(''),
  volume: text('volume').notNull().default(''),
  hook: text('hook').notNull().default(''),
  caption: text('caption').notNull().default(''),
  instagramUrl: text('instagram_url').notNull().default(''),
  postedAt: text('posted_at').notNull().default(''),
  // Logistics and customs metadata.
  fulfillmentMode: text('fulfillment_mode').notNull().default('europe_preorder'), // 'baku_stock' | 'europe_preorder'
  bakuStockQty: integer('baku_stock_qty').notNull().default(0),
  sourceCountry: text('source_country').notNull().default('DK'), // DK | DE | GB | NO | CH
  cargoClass: text('cargo_class').notNull().default('standard_cosmetics_bags'),
  weightGrams: integer('weight_grams').notNull().default(0),
  // Private cost fields — never serialised into a public payload.
  costEur: real('cost_eur'),
  costDkk: real('cost_dkk'),
  createdBy: text('created_by'),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
});

export const productMedia = sqliteTable('product_media', {
  id: text('id').primaryKey(),
  productId: text('product_id').notNull(),
  position: integer('position').notNull().default(0),
  kind: text('kind').notNull().default('image'), // 'image' | 'video'
  base: text('base'), // image: served path prefix without -<w>.webp
  src: text('src'), // video: served mp4 path
  w: integer('w'),
  h: integer('h'),
  widthsJson: text('widths_json').notNull().default('[]'),
  color: text('color'),
  dark: text('dark'),
  busy: real('busy'),
});

export const orders = sqliteTable('orders', {
  id: text('id').primaryKey(),
  code: text('code').notNull().unique(), // public tracking code
  status: text('status').notNull().default('received'),
  lang: text('lang').notNull().default('az'),
  customerName: text('customer_name').notNull(),
  phone: text('phone').notNull(),
  contact: text('contact').notNull().default(''), // email or whatsapp
  finCode: text('fin_code'),
  deliveryMethod: text('delivery_method').notNull().default('pickup'), // 'pickup' | 'courier'
  addressJson: text('address_json').notNull().default('{}'),
  totalMinAzn: real('total_min_azn').notNull().default(0),
  totalMaxAzn: real('total_max_azn').notNull().default(0),
  cargoFeeAzn: real('cargo_fee_azn').notNull().default(0),
  usdTotal: real('usd_total').notNull().default(0),
  dutyAzn: real('duty_azn').notNull().default(0),
  paymentMode: text('payment_mode').notNull().default('manual'),
  paymentStatus: text('payment_status').notNull().default('pending'),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
});

export const orderItems = sqliteTable('order_items', {
  id: text('id').primaryKey(),
  orderId: text('order_id').notNull(),
  productId: text('product_id').notNull(),
  brandSnapshot: text('brand_snapshot').notNull().default(''),
  nameSnapshot: text('name_snapshot').notNull().default(''),
  qty: integer('qty').notNull().default(1),
  note: text('note').notNull().default(''),
  priceMinSnapshot: real('price_min_snapshot'),
  priceMaxSnapshot: real('price_max_snapshot'),
  sourceCountry: text('source_country').notNull().default('DK'),
  cargoClass: text('cargo_class').notNull().default('standard_cosmetics_bags'),
  fulfillmentMode: text('fulfillment_mode').notNull().default('europe_preorder'),
  weightGrams: integer('weight_grams').notNull().default(0),
});

export const orderShipments = sqliteTable('order_shipments', {
  id: text('id').primaryKey(),
  orderId: text('order_id').notNull(),
  parcelType: text('parcel_type').notNull().default('eu_dry'), // 'baku_stock' | 'eu_dry' | 'uk_dry' | 'eu_liquid'
  warehouse: text('warehouse').notNull().default('DE'), // 'BAKU' | 'DE' | 'UK'
  cargoCompany: text('cargo_company').notNull().default(''),
  cargoTrackingId: text('cargo_tracking_id').notNull().default(''),
  status: text('status').notNull().default('pending_buy'),
  cargoFeeAzn: real('cargo_fee_azn').notNull().default(0),
  etaText: text('eta_text').notNull().default(''),
  batchCode: text('batch_code').notNull().default(''),
  receiptUrl: text('receipt_url').notNull().default(''),
  note: text('note').notNull().default(''),
  updatedAt: integer('updated_at').notNull(),
});

export const orderEvents = sqliteTable('order_events', {
  id: text('id').primaryKey(),
  orderId: text('order_id').notNull(),
  type: text('type').notNull(),
  note: text('note').notNull().default(''),
  trackingId: text('tracking_id'),
  cargoCompany: text('cargo_company'),
  createdAt: integer('created_at').notNull(),
  createdBy: text('created_by'),
});

export const priceInquiries = sqliteTable('price_inquiries', {
  id: text('id').primaryKey(),
  code: text('code').notNull().unique(),
  productId: text('product_id').notNull(),
  productName: text('product_name').notNull().default(''),
  customerName: text('customer_name').notNull(),
  phone: text('phone').notNull(),
  note: text('note').notNull().default(''),
  status: text('status').notNull().default('new'), // 'new' | 'quoted' | 'closed'
  quotedPriceAzn: real('quoted_price_azn'),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
});

export const analyticsEvents = sqliteTable('analytics_events', {
  id: text('id').primaryKey(),
  type: text('type').notNull(),
  productId: text('product_id'),
  path: text('path'),
  createdAt: integer('created_at').notNull(),
  metaJson: text('meta_json').notNull().default('{}'),
});

export const settings = sqliteTable('settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  updatedAt: integer('updated_at').notNull(),
});
