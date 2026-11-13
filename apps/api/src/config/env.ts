import { z } from 'zod';

/** همه‌ی تنظیمات از متغیرهای محیطی خوانده و هنگام راه‌اندازی اعتبارسنجی می‌شوند. */
const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  DATABASE_URL: z.string().url(),
  API_PORT: z.coerce.number().int().positive().default(4000),
  JWT_SECRET: z.string().min(16, 'JWT_SECRET باید دست‌کم ۱۶ نویسه باشد'),
  OTP_SECRET: z.string().min(16, 'OTP_SECRET باید دست‌کم ۱۶ نویسه باشد'),
  SMS_PROVIDER: z.enum(['console', 'kavenegar']).default('console'),
  /** کاوه‌نگار: کلید API و نام قالب «تأیید» که در پنل کاوه‌نگار ساخته شده (قالب باید %token را داشته باشد) */
  KAVENEGAR_API_KEY: z.string().optional(),
  KAVENEGAR_TEMPLATE: z.string().optional(),
  KAVENEGAR_API_BASE: z.string().url().default('https://api.kavenegar.com'),
  WEB_ORIGIN: z.string().default('http://localhost:3000'),
  /** پوشه‌ی ذخیره‌ی فایل‌ها؛ زیرپوشه‌ی private هرگز مستقیم سرو نمی‌شود */
  STORAGE_DIR: z.string().default('storage'),
  MAX_MEDIA_MB: z.coerce.number().int().positive().default(2048),
  MAX_COVER_MB: z.coerce.number().int().positive().default(5),
  /** dev = درگاه آزمایشی (فقط توسعه)؛ درگاه واقعی پس از دریافت مرچنت اضافه می‌شود */
  PAYMENT_GATEWAY: z.enum(['dev', 'zarinpal']).default('dev'),
  /** زرین‌پال: مرچنت‌کد ۳۶ نویسه‌ای از پنل زرین‌پال؛ ZARINPAL_SANDBOX=true برای محیط آزمایشی زرین‌پال */
  ZARINPAL_MERCHANT_ID: z.string().optional(),
  ZARINPAL_SANDBOX: z.enum(['true', 'false']).default('false').transform((v) => v === 'true'),
  /** فقط برای تست؛ به‌طور عادی از روی ZARINPAL_SANDBOX تعیین می‌شود */
  ZARINPAL_API_BASE: z.string().url().optional(),
  /** آدرس عمومی API برای ساخت آدرس بازگشت از درگاه */
  API_PUBLIC_URL: z.string().url().default('http://localhost:4000'),
  /** اسکیم اپ موبایل برای بازگشت از درگاه به اپ (avajeh://checkout/result) */
  APP_SCHEME: z.string().regex(/^[a-z][a-z0-9+.-]*$/).default('avajeh'),
  /** نام بسته‌ی اندروید، همان که در بازار و مایکت ثبت می‌شود */
  ANDROID_PACKAGE: z.string().default('ir.avajeh.app'),
  /** بازار: توکن API از پیشخان توسعه‌دهندگان (بخش API). نام هدر از سند پیشخان؛ پس از ساخت حساب با سند «روش جدید» تطبیق داده شود */
  BAZAAR_API_TOKEN: z.string().optional(),
  BAZAAR_AUTH_HEADER: z.string().default('CAFEBAZAAR-PISHKHAN-API-SECRET'),
  BAZAAR_API_BASE: z.string().url().default('https://pardakht.cafebazaar.ir'),
  /** مایکت: توکن دسترسی از پنل توسعه‌دهنده (هدر X-Access-Token) */
  MYKET_ACCESS_TOKEN: z.string().optional(),
  MYKET_API_BASE: z.string().url().default('https://developer.myket.ir'),
  /**
   * فقط برای پیش‌نمایش در محیط توسعه: آدرس‌های داخلی نسبی می‌شوند (سایت و API پشت یک درگاه با مبدأ ناشناخته)
   * و کد ورود در پاسخ برگردانده می‌شود چون پیامک واقعی نیست. در production و با درگاه یا پیامک واقعی ممنوع است.
   */
  DEMO_MODE: z.enum(['true', 'false']).default('false').transform((v) => v === 'true'),
  /** تعداد پروکسی‌های جلوی API (Caddy = 1) تا IP واقعی کاربر از X-Forwarded-For خوانده شود؛ بدون پروکسی 0 */
  TRUST_PROXY: z.coerce.number().int().min(0).max(5).default(0),
  /** محدودیت درخواست هر IP به API در دقیقه (پخش و دانلود تکه‌ها شمرده نمی‌شوند) */
  RATE_LIMIT_API_PER_MIN: z.coerce.number().int().positive().default(600),
  /** کد پیامکی: سقف هر IP در ۱۰ دقیقه و در روز، سقف تلاش ورود هر IP در ۱۰ دقیقه */
  OTP_IP_PER_10MIN: z.coerce.number().int().positive().default(10),
  OTP_IP_PER_DAY: z.coerce.number().int().positive().default(30),
  OTP_VERIFY_IP_PER_10MIN: z.coerce.number().int().positive().default(30),
  /** سقف کل پیامک‌های ورود در ساعت برای همه‌ی کاربران؛ ترمز اضطراری هزینه‌ی پیامک */
  /** فاصله‌ی دو درخواست کد برای یک شماره (ثانیه) و سقف ساعتی هر شماره */
  OTP_RESEND_SECONDS: z.coerce.number().int().min(1).max(600).default(60),
  OTP_NUMBER_PER_HOUR: z.coerce.number().int().min(1).max(1000).default(5),
  OTP_GLOBAL_PER_HOUR: z.coerce.number().int().positive().default(300),
  /** رمزگذاری کلیدهای فایل‌ها در پایگاه داده؛ اگر گم شود فایل‌های پردازش‌شده دیگر پخش نمی‌شوند */
  MEDIA_KEY_SECRET: z.string().min(32, 'MEDIA_KEY_SECRET باید دست‌کم ۳۲ نویسه باشد'),
  /** عمر لینک پخش (ثانیه) */
  STREAM_TOKEN_TTL: z.coerce.number().int().positive().default(6 * 3600),
  /** سقف دستگاه‌های دانلود آفلاین برای هر کاربر و عمر مجوز آفلاین (روز) */
  MAX_DOWNLOAD_DEVICES: z.coerce.number().int().positive().default(3),
  OFFLINE_LICENSE_DAYS: z.coerce.number().int().positive().default(30),
  /** local = همه‌چیز روی دیسک سرور | s3 = جلدها، پیش‌نمایش‌ها و تکه‌های رمزگذاری‌شده روی فضای ابری سازگار با S3 (مثلاً ابرآروان) */
  STORAGE_DRIVER: z.enum(['local', 's3']).default('local'),
  S3_ENDPOINT: z.string().url().optional(),
  S3_REGION: z.string().default('default'),
  S3_BUCKET: z.string().optional(),
  S3_ACCESS_KEY: z.string().optional(),
  S3_SECRET_KEY: z.string().optional(),
  /** آدرس عمومی CDN یا باکت، مثلاً https://cdn.avajeh.ir (بدون / پایانی) */
  CDN_BASE_URL: z.string().url().optional().transform((v) => v?.replace(/\/+$/, '')),
});

export type Env = z.infer<typeof schema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = schema.safeParse(source);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`تنظیمات محیطی نامعتبر است:\n${issues}`);
  }
  if (parsed.data.NODE_ENV === 'production' && parsed.data.SMS_PROVIDER === 'console') {
    throw new Error('در محیط production ارسال پیامک نمی‌تواند console باشد');
  }
  if (parsed.data.PAYMENT_GATEWAY === 'zarinpal' && !/^[0-9a-fA-F-]{36}$/.test(parsed.data.ZARINPAL_MERCHANT_ID ?? '')) {
    throw new Error('برای PAYMENT_GATEWAY=zarinpal مرچنت‌کد ۳۶ نویسه‌ای ZARINPAL_MERCHANT_ID لازم است');
  }
  if (parsed.data.SMS_PROVIDER === 'kavenegar' && (!parsed.data.KAVENEGAR_API_KEY || !parsed.data.KAVENEGAR_TEMPLATE)) {
    throw new Error('برای SMS_PROVIDER=kavenegar تنظیم KAVENEGAR_API_KEY و KAVENEGAR_TEMPLATE لازم است');
  }
  if (parsed.data.DEMO_MODE && (parsed.data.NODE_ENV === 'production' || parsed.data.PAYMENT_GATEWAY !== 'dev' || parsed.data.SMS_PROVIDER !== 'console')) {
    throw new Error('DEMO_MODE فقط در توسعه و با درگاه آزمایشی و پیامک console مجاز است');
  }
  if (parsed.data.STORAGE_DRIVER === 's3') {
    const missing = (['S3_ENDPOINT', 'S3_BUCKET', 'S3_ACCESS_KEY', 'S3_SECRET_KEY', 'CDN_BASE_URL'] as const).filter((k) => !parsed.data[k]);
    if (missing.length) throw new Error(`برای STORAGE_DRIVER=s3 این تنظیمات لازم است: ${missing.join('، ')}`);
  }
  if (parsed.data.NODE_ENV === 'production' && parsed.data.PAYMENT_GATEWAY === 'dev') {
    throw new Error('در محیط production درگاه پرداخت نمی‌تواند dev باشد');
  }
  return parsed.data;
}

/** پایه‌ی آدرس‌های عمومی API؛ در حالت نمایشی خالی (آدرس نسبی) */
export const publicBase = (env: Env) => (env.DEMO_MODE ? '' : env.API_PUBLIC_URL);
/** مبدأ وب‌سایت برای بازگشت از درگاه؛ در حالت نمایشی خالی (آدرس نسبی) */
export const webBase = (env: Env) => (env.DEMO_MODE ? '' : env.WEB_ORIGIN.split(',')[0]);

export const ENV = Symbol('ENV');
