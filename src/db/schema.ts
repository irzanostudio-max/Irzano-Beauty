import { blob, index, uniqueIndex, foreignKey, integer, primaryKey, real, sqliteTable, text } from 'drizzle-orm/sqlite-core';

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
  source: text('source').notNull().default('studio'), // 'studio' | 'partner'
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
  /**
   * Precomputed search haystack: buildSearchHaystack() + foldSearch() output from src/lib/search.ts,
   * so the SQL catalog path can match without loading every row. Written by the catalog sync/seed and
   * the admin product-save path; empty string means "not yet computed".
   */
  searchBlob: text('search_blob').notNull().default(''),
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

export const customers = sqliteTable('customers', {
  id: text('id').primaryKey(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  emailVerified: integer('email_verified').notNull().default(0),
  displayName: text('display_name').notNull().default(''),
  createdAt: integer('created_at').notNull(),
  firstName: text('first_name').notNull().default(''),
  lastName: text('last_name').notNull().default(''),
  phone: text('phone').notNull().default(''),
  avatarKey: text('avatar_key').notNull().default(''),
  locale: text('locale').notNull().default(''),
  notifyOrder: integer('notify_order').notNull().default(1),
  notifyMarketing: integer('notify_marketing').notNull().default(0),
  pendingEmailExpiresAt: integer('pending_email_expires_at').notNull().default(0),
  pendingEmail: text('pending_email').notNull().default(''),
});

export const customerAvatars = sqliteTable('customer_avatars', {
  customerId: text('customer_id').primaryKey().references(() => customers.id, { onDelete: 'cascade' }),
  key: text('key').notNull(),
  contentType: text('content_type').notNull().default('image/webp'),
  bytes: blob('bytes', { mode: 'buffer' }).notNull(),
  size: integer('size').notNull(),
  updatedAt: integer('updated_at').notNull(),
});

export const mediaBlobs = sqliteTable('media_blobs', {
  key: text('key').primaryKey(),
  contentType: text('content_type').notNull().default('image/webp'),
  bytes: blob('bytes', { mode: 'buffer' }).notNull(),
  size: integer('size').notNull(),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
});

export const customerAddresses = sqliteTable('customer_addresses', {
  id: text('id').primaryKey(),
  customerId: text('customer_id').notNull().references(() => customers.id, { onDelete: 'cascade' }),
  label: text('label').notNull().default(''),
  recipient: text('recipient').notNull().default(''),
  phone: text('phone').notNull().default(''),
  region: text('region').notNull().default(''),
  city: text('city').notNull().default(''),
  line1: text('line1').notNull().default(''),
  line2: text('line2').notNull().default(''),
  postal: text('postal').notNull().default(''),
  notes: text('notes').notNull().default(''),
  latitude: real('latitude'),
  longitude: real('longitude'),
  placeName: text('place_name').notNull().default(''),
  isDefault: integer('is_default').notNull().default(0),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
}, t => [index('customer_addresses_owner').on(t.customerId, t.isDefault, t.createdAt)]);

export const customerIdentities = sqliteTable('customer_identities', {
  provider: text('provider').notNull(),
  subject: text('subject').notNull(),
  customerId: text('customer_id').notNull().references(() => customers.id, {onDelete:'cascade'}),
}, t => [primaryKey({columns:[t.provider,t.subject]}), uniqueIndex('customer_provider').on(t.customerId,t.provider)]);

export const customerSessions = sqliteTable('customer_sessions', {
  digest: text('digest').primaryKey(),
  customerId: text('customer_id').notNull().references(() => customers.id),
  expires: integer('expires').notNull(),
  createdAt: integer('created_at').notNull().default(0),
  lastSeenAt: integer('last_seen_at').notNull().default(0),
  agent: text('agent').notNull().default(''),
}, t => [index('customer_sessions_owner').on(t.customerId), index('customer_expiry').on(t.expires)]);

export const customerLimits = sqliteTable('customer_limits', {
  digest: text('digest').primaryKey(), attempts: integer('attempts').notNull(), expires: integer('expires').notNull(),
});

export const customerOtps = sqliteTable('customer_otps', {
  id: text('id').primaryKey(),
  email: text('email').notNull(),
  codeHash: text('code_hash').notNull(),
  attempts: integer('attempts').notNull().default(0),
  expiresAt: integer('expires_at').notNull(),
  createdAt: integer('created_at').notNull(),
}, t => [index('customer_otps_lookup').on(t.email,t.createdAt), index('customer_otps_expiry').on(t.expiresAt)]);

export const favorites = sqliteTable('favorites', {
  customerId: text('customer_id').notNull().references(() => customers.id),
  productId: text('product_id').notNull().references(() => products.id),
  createdAt: integer('created_at').notNull(),
}, t => [primaryKey({columns:[t.customerId,t.productId]})]);

export const reviews = sqliteTable('reviews', {
  customerId: text('customer_id').notNull().references(() => customers.id),
  productId: text('product_id').notNull().references(() => products.id),
  rating: integer('rating').notNull(),
  body: text('body').notNull(),
  skinProfile: text('skin_profile').notNull().default(''),
  photoKey: text('photo_key').notNull().default(''),
  photosJson: text('photos_json').notNull().default('[]'),
  authorName: text('author_name').notNull().default(''),
  verifiedPurchase: integer('verified_purchase').notNull().default(1),
  helpfulCount: integer('helpful_count').notNull().default(0),
  variantLabel: text('variant_label').notNull().default(''),
  hidden: integer('hidden').notNull().default(0),
  createdAt: integer('created_at').notNull(),
}, t => [primaryKey({columns:[t.customerId,t.productId]}), index('reviews_product').on(t.productId,t.createdAt)]);

export const reviewVotes = sqliteTable('review_votes', {
  reviewCustomerId: text('review_customer_id').notNull(),
  productId: text('product_id').notNull(),
  voterKey: text('voter_key').notNull(),
  createdAt: integer('created_at').notNull(),
}, t => [
  primaryKey({columns:[t.reviewCustomerId,t.productId,t.voterKey]}),
  index('review_votes_product').on(t.productId,t.reviewCustomerId),
  foreignKey({columns:[t.reviewCustomerId,t.productId],foreignColumns:[reviews.customerId,reviews.productId]}).onDelete('cascade'),
]);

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
  // Optional client retry key; uniqueness enforced by a partial index in schema.sql, not inline.
  claimable: integer('claimable').notNull().default(1),
  customerId: text('customer_id'),
  idempotencyKey: text('idempotency_key'),
  requestHash: text('request_hash'),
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

/**
 * Daily rollup of analyticsEvents, written by scripts/prune-analytics.mjs before the raw rows are
 * deleted. Holds counts only — never a path, a query string or any other PII-bearing field.
 * `productId` is '' (not null) for product-less events so the upsert conflict target always matches.
 */
export const analyticsDaily = sqliteTable(
  'analytics_daily',
  {
    day: text('day').notNull(), // UTC 'YYYY-MM-DD'
    type: text('type').notNull(),
    productId: text('product_id').notNull().default(''),
    count: integer('count').notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.day, t.type, t.productId] })],
);

export const settings = sqliteTable('settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  updatedAt: integer('updated_at').notNull(),
});

export const productQuestions = sqliteTable('product_questions', {
  id: text('id').primaryKey(),
  productId: text('product_id').notNull(),
  topic: text('topic').notNull().default('other'),
  questionText: text('question_text').notNull(),
  askerName: text('asker_name').notNull().default(''),
  answerText: text('answer_text').notNull().default(''),
  answeredBy: text('answered_by'),
  answeredAt: integer('answered_at'),
  responseMinutes: integer('response_minutes'),
  status: text('status').notNull().default('pending'), // 'pending' | 'published' | 'rejected'
  createdAt: integer('created_at').notNull(),
});

export const productAlerts = sqliteTable('product_alerts', {
  id: text('id').primaryKey(),
  productId: text('product_id').notNull(),
  alertType: text('alert_type').notNull(), // 'price_ready' | 'back_in_stock'
  contactChannel: text('contact_channel').notNull(), // 'whatsapp' | 'email'
  contactValue: text('contact_value').notNull(),
  lang: text('lang').notNull().default('az'),
  status: text('status').notNull().default('active'), // 'active' | 'notified' | 'cancelled'
  createdAt: integer('created_at').notNull(),
  notifiedAt: integer('notified_at'),
});

export const orderNotifications = sqliteTable('order_notifications', {
  id: text('id').primaryKey(),
  orderId: text('order_id').notNull(),
  eventType: text('event_type').notNull(),
  channel: text('channel').notNull().default('queue'),
  status: text('status').notNull().default('queued'),
  createdAt: integer('created_at').notNull(),
  errorCode: text('error_code').notNull().default(''),
});
