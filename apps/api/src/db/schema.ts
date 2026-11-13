/**
 * مدل داده‌ی آواژه — مطابق docs/backend/README.md بخش ۳.
 * همه‌ی مبالغ به تومان و از نوع integer ذخیره می‌شوند.
 */
import {
  pgTable, pgEnum, uuid, text, integer, boolean, timestamp, smallint, primaryKey, uniqueIndex, index, jsonb,
} from 'drizzle-orm/pg-core';

const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();
const updatedAt = () => timestamp('updated_at', { withTimezone: true }).notNull().defaultNow();

export const userRole = pgEnum('user_role', ['customer', 'editor', 'admin']);
export const bookStatus = pgEnum('book_status', ['draft', 'published']);
export const mediaType = pgEnum('media_type', ['audio', 'video']);
export const mediaStatus = pgEnum('media_status', ['uploaded', 'processing', 'ready', 'failed']);
export const packageType = pgEnum('package_type', ['audio', 'bundle']);
export const orderItemKind = pgEnum('order_item_kind', ['audio', 'bundle', 'upgrade', 'subscription']);
export const orderStatus = pgEnum('order_status', ['pending', 'paid', 'failed', 'cancelled']);
export const orderChannel = pgEnum('order_channel', ['web', 'app', 'bazaar', 'myket']);
export const storeName = pgEnum('store_name', ['bazaar', 'myket']);
export const paymentStatus = pgEnum('payment_status', ['initiated', 'succeeded', 'failed']);
export const entitlementSource = pgEnum('entitlement_source', ['purchase', 'subscription']);
export const personRole = pgEnum('person_role', ['author', 'narrator', 'translator']);

// ---------- کاربران و احراز هویت ----------
export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  mobile: text('mobile').notNull().unique(),
  name: text('name'),
  role: userRole('role').notNull().default('customer'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const otpCodes = pgTable('otp_codes', {
  id: uuid('id').primaryKey().defaultRandom(),
  mobile: text('mobile').notNull(),
  codeHash: text('code_hash').notNull(),
  attempts: smallint('attempts').notNull().default(0),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  consumedAt: timestamp('consumed_at', { withTimezone: true }),
  createdAt: createdAt(),
}, (t) => [index('otp_mobile_created_idx').on(t.mobile, t.createdAt)]);

export const sessions = pgTable('sessions', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  refreshHash: text('refresh_hash').notNull(),
  userAgent: text('user_agent'),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
  createdAt: createdAt(),
}, (t) => [index('sessions_user_idx').on(t.userId)]);

export const devices = pgTable('devices', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  deviceKey: text('device_key').notNull(),
  label: text('label'),
  lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).notNull().defaultNow(),
  createdAt: createdAt(),
}, (t) => [uniqueIndex('devices_user_key_uq').on(t.userId, t.deviceKey)]);

// ---------- کاتالوگ ----------
export const categories = pgTable('categories', {
  id: uuid('id').primaryKey().defaultRandom(),
  slug: text('slug').notNull().unique(),
  title: text('title').notNull(),
  sortOrder: integer('sort_order').notNull().default(0),
});

export const publishers = pgTable('publishers', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull().unique(),
});

export const people = pgTable('people', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  bio: text('bio'),
});

export const books = pgTable('books', {
  id: uuid('id').primaryKey().defaultRandom(),
  slug: text('slug').notNull().unique(),
  title: text('title').notNull(),
  description: text('description'),
  coverPath: text('cover_path'),
  /** جلد روی فضای ابری/CDN است */
  coverRemote: boolean('cover_remote').notNull().default(false),
  categoryId: uuid('category_id').references(() => categories.id, { onDelete: 'set null' }),
  publisherId: uuid('publisher_id').references(() => publishers.id, { onDelete: 'set null' }),
  status: bookStatus('status').notNull().default('draft'),
  priceAudio: integer('price_audio').notNull(),
  /** null یعنی کتاب ویدیو ندارد و بسته‌ی «صوتی + تصویری» فروخته نمی‌شود */
  priceBundle: integer('price_bundle'),
  discountPercent: smallint('discount_percent').notNull().default(0),
  previewAudioSeconds: smallint('preview_audio_seconds').notNull().default(120),
  previewVideoSeconds: smallint('preview_video_seconds').notNull().default(60),
  publishedAt: timestamp('published_at', { withTimezone: true }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [index('books_status_published_idx').on(t.status, t.publishedAt)]);

export const bookPeople = pgTable('book_people', {
  bookId: uuid('book_id').notNull().references(() => books.id, { onDelete: 'cascade' }),
  personId: uuid('person_id').notNull().references(() => people.id, { onDelete: 'cascade' }),
  role: personRole('role').notNull(),
}, (t) => [primaryKey({ columns: [t.bookId, t.personId, t.role] })]);

/** حداکثر یک فایل صوتی و یک فایل ویدیو برای هر کتاب (ایندکس یکتا). */
export const mediaFiles = pgTable('media_files', {
  id: uuid('id').primaryKey().defaultRandom(),
  bookId: uuid('book_id').notNull().references(() => books.id, { onDelete: 'cascade' }),
  type: mediaType('type').notNull(),
  status: mediaStatus('status').notNull().default('uploaded'),
  /** فایل خام؛ فقط در فضای خصوصی سرور، هرگز لینک عمومی ندارد */
  sourcePath: text('source_path').notNull(),
  hlsPath: text('hls_path'),
  previewPath: text('preview_path'),
  keyId: text('key_id'),
  /** کلید AES-128 همین فایل، رمزشده با MEDIA_KEY_SECRET (AES-256-GCM) */
  keyEnc: text('key_enc'),
  /** اگر تکه‌ها روی فضای ابری/CDN باشند، پیشوند مسیر آن‌ها (مثلاً hls/<dir>)؛ null یعنی روی دیسک سرور */
  cdnPrefix: text('cdn_prefix'),
  /** پیام خطای پردازش برای نمایش به ادمین */
  error: text('error'),
  durationSeconds: integer('duration_seconds'),
  sizeBytes: integer('size_bytes'),
  quality: text('quality'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [uniqueIndex('media_book_type_uq').on(t.bookId, t.type)]);

// ---------- خرید ----------
export const cartItems = pgTable('cart_items', {
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  bookId: uuid('book_id').notNull().references(() => books.id, { onDelete: 'cascade' }),
  package: packageType('package').notNull(),
  createdAt: createdAt(),
}, (t) => [primaryKey({ columns: [t.userId, t.bookId] })]);

export const coupons = pgTable('coupons', {
  id: uuid('id').primaryKey().defaultRandom(),
  code: text('code').notNull().unique(),
  percent: smallint('percent').notNull(),
  maxUses: integer('max_uses'),
  usedCount: integer('used_count').notNull().default(0),
  expiresAt: timestamp('expires_at', { withTimezone: true }),
  active: boolean('active').notNull().default(true),
});

export const orders = pgTable('orders', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'restrict' }),
  status: orderStatus('status').notNull().default('pending'),
  subtotal: integer('subtotal').notNull(),
  discount: integer('discount').notNull().default(0),
  total: integer('total').notNull(),
  couponId: uuid('coupon_id').references(() => coupons.id),
  /** کانال خرید: web = سایت، app = اپ نسخه‌ی مستقیم (زرین‌پال)، bazaar/myket = پرداخت درون‌برنامه‌ای فروشگاه */
  channel: orderChannel('channel').notNull().default('web'),
  /** اهدای دستی: شناسه‌ی مدیری که اهدا کرده و دلیل آن. این سفارش‌ها مبلغ صفر دارند و در گزارش فروش شمرده نمی‌شوند. */
  giftedBy: uuid('gifted_by').references(() => users.id, { onDelete: 'set null' }),
  note: text('note'),
  createdAt: createdAt(),
  paidAt: timestamp('paid_at', { withTimezone: true }),
}, (t) => [index('orders_user_idx').on(t.userId)]);

export const orderItems = pgTable('order_items', {
  id: uuid('id').primaryKey().defaultRandom(),
  orderId: uuid('order_id').notNull().references(() => orders.id, { onDelete: 'cascade' }),
  kind: orderItemKind('kind').notNull(),
  bookId: uuid('book_id').references(() => books.id),
  planId: uuid('plan_id').references(() => subscriptionPlans.id),
  /** قیمت لحظه‌ی خرید */
  price: integer('price').notNull(),
});

export const payments = pgTable('payments', {
  id: uuid('id').primaryKey().defaultRandom(),
  orderId: uuid('order_id').notNull().references(() => orders.id, { onDelete: 'restrict' }),
  gateway: text('gateway').notNull(),
  amount: integer('amount').notNull(),
  authority: text('authority'),
  refId: text('ref_id'),
  status: paymentStatus('status').notNull().default('initiated'),
  raw: jsonb('raw'),
  createdAt: createdAt(),
  verifiedAt: timestamp('verified_at', { withTimezone: true }),
});

/** خریدهای درون‌برنامه‌ای بازار/مایکت؛ هر توکن خرید فقط یک بار پذیرفته می‌شود (جلوگیری از استفاده‌ی دوباره). */
export const storePurchases = pgTable('store_purchases', {
  id: uuid('id').primaryKey().defaultRandom(),
  store: storeName('store').notNull(),
  purchaseToken: text('purchase_token').notNull(),
  sku: text('sku').notNull(),
  orderId: uuid('order_id').notNull().references(() => orders.id, { onDelete: 'restrict' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  storeOrderId: text('store_order_id'),
  raw: jsonb('raw'),
  createdAt: createdAt(),
}, (t) => [uniqueIndex('store_purchases_token_uq').on(t.store, t.purchaseToken), uniqueIndex('store_purchases_order_uq').on(t.orderId)]);

/** تنها منبع تصمیم برای باز کردن صوت یا ویدیو. */
export const entitlements = pgTable('entitlements', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  bookId: uuid('book_id').notNull().references(() => books.id, { onDelete: 'cascade' }),
  package: packageType('package').notNull(),
  source: entitlementSource('source').notNull(),
  /** برای منبع اشتراک: پایان اشتراک؛ برای خرید: null یعنی همیشگی */
  expiresAt: timestamp('expires_at', { withTimezone: true }),
  createdAt: createdAt(),
}, (t) => [uniqueIndex('entitlements_user_book_source_uq').on(t.userId, t.bookId, t.source)]);

// ---------- اشتراک ----------
export const subscriptionPlans = pgTable('subscription_plans', {
  id: uuid('id').primaryKey().defaultRandom(),
  code: text('code').notNull().unique(),
  title: text('title').notNull(),
  months: smallint('months').notNull(),
  price: integer('price').notNull(),
  monthlyQuota: smallint('monthly_quota').notNull().default(20),
  active: boolean('active').notNull().default(true),
});

export const subscriptions = pgTable('subscriptions', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  planId: uuid('plan_id').notNull().references(() => subscriptionPlans.id),
  orderId: uuid('order_id').references(() => orders.id),
  startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
  endsAt: timestamp('ends_at', { withTimezone: true }).notNull(),
  createdAt: createdAt(),
}, (t) => [index('subscriptions_user_ends_idx').on(t.userId, t.endsAt)]);

/** هر دریافت با اشتراک = یک ردیف؛ سهمیه‌ی دوره‌ی جاری = تعداد ردیف‌ها با همان period. انتقال ندارد. */
export const subscriptionRedemptions = pgTable('subscription_redemptions', {
  id: uuid('id').primaryKey().defaultRandom(),
  subscriptionId: uuid('subscription_id').notNull().references(() => subscriptions.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  bookId: uuid('book_id').notNull().references(() => books.id, { onDelete: 'cascade' }),
  /** شماره‌ی دوره‌ی ماهانه از شروع اشتراک (۰، ۱، ۲، …) */
  period: smallint('period').notNull(),
  createdAt: createdAt(),
}, (t) => [uniqueIndex('redemptions_sub_book_uq').on(t.subscriptionId, t.bookId), index('redemptions_sub_period_idx').on(t.subscriptionId, t.period)]);

// ---------- تجربه‌ی کاربری ----------
export const listeningProgress = pgTable('listening_progress', {
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  mediaId: uuid('media_id').notNull().references(() => mediaFiles.id, { onDelete: 'cascade' }),
  positionSeconds: integer('position_seconds').notNull().default(0),
  updatedAt: updatedAt(),
}, (t) => [primaryKey({ columns: [t.userId, t.mediaId] })]);

export const reviews = pgTable('reviews', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  bookId: uuid('book_id').notNull().references(() => books.id, { onDelete: 'cascade' }),
  rating: smallint('rating').notNull(),
  body: text('body'),
  isBuyer: boolean('is_buyer').notNull().default(false),
  approved: boolean('approved').notNull().default(false),
  createdAt: createdAt(),
}, (t) => [uniqueIndex('reviews_user_book_uq').on(t.userId, t.bookId)]);

export const walletTransactions = pgTable('wallet_transactions', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  amount: integer('amount').notNull(),
  reason: text('reason').notNull(),
  orderId: uuid('order_id').references(() => orders.id),
  createdAt: createdAt(),
});

export const homeBlocks = pgTable('home_blocks', {
  id: uuid('id').primaryKey().defaultRandom(),
  kind: text('kind').notNull(),
  title: text('title').notNull(),
  config: jsonb('config').notNull().default({}),
  sortOrder: integer('sort_order').notNull().default(0),
  visible: boolean('visible').notNull().default(true),
});

/** گزارش تغییرات مدیران: تغییر نقش، اهدا، حذف دستگاه، خروج اجباری، تغییر طرح‌ها. */
export const adminAudit = pgTable('admin_audit', {
  id: uuid('id').primaryKey().defaultRandom(),
  adminId: uuid('admin_id').references(() => users.id, { onDelete: 'set null' }),
  action: text('action').notNull(),
  targetUserId: uuid('target_user_id').references(() => users.id, { onDelete: 'cascade' }),
  data: jsonb('data').notNull().default({}),
  createdAt: createdAt(),
}, (t) => [index('admin_audit_target_idx').on(t.targetUserId, t.createdAt)]);
