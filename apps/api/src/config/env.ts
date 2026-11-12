import { z } from 'zod';

/** همه‌ی تنظیمات از متغیرهای محیطی خوانده و هنگام راه‌اندازی اعتبارسنجی می‌شوند. */
const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  DATABASE_URL: z.string().url(),
  API_PORT: z.coerce.number().int().positive().default(4000),
  JWT_SECRET: z.string().min(16, 'JWT_SECRET باید دست‌کم ۱۶ نویسه باشد'),
  OTP_SECRET: z.string().min(16, 'OTP_SECRET باید دست‌کم ۱۶ نویسه باشد'),
  SMS_PROVIDER: z.enum(['console']).default('console'),
  WEB_ORIGIN: z.string().default('http://localhost:3000'),
  /** پوشه‌ی ذخیره‌ی فایل‌ها؛ زیرپوشه‌ی private هرگز مستقیم سرو نمی‌شود */
  STORAGE_DIR: z.string().default('storage'),
  MAX_MEDIA_MB: z.coerce.number().int().positive().default(2048),
  MAX_COVER_MB: z.coerce.number().int().positive().default(5),
  /** dev = درگاه آزمایشی (فقط توسعه)؛ درگاه واقعی پس از دریافت مرچنت اضافه می‌شود */
  PAYMENT_GATEWAY: z.enum(['dev']).default('dev'),
  /** آدرس عمومی API برای ساخت آدرس بازگشت از درگاه */
  API_PUBLIC_URL: z.string().url().default('http://localhost:4000'),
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
  if (parsed.data.STORAGE_DRIVER === 's3') {
    const missing = (['S3_ENDPOINT', 'S3_BUCKET', 'S3_ACCESS_KEY', 'S3_SECRET_KEY', 'CDN_BASE_URL'] as const).filter((k) => !parsed.data[k]);
    if (missing.length) throw new Error(`برای STORAGE_DRIVER=s3 این تنظیمات لازم است: ${missing.join('، ')}`);
  }
  if (parsed.data.NODE_ENV === 'production' && parsed.data.PAYMENT_GATEWAY === 'dev') {
    throw new Error('در محیط production درگاه پرداخت نمی‌تواند dev باشد');
  }
  return parsed.data;
}

export const ENV = Symbol('ENV');
