import os from 'node:os';
import path from 'node:path';

// باید پیش از بارگذاری کد برنامه تنظیم شود (مسیر بارگذاری در دکوراتورها خوانده می‌شود)
Object.assign(process.env, {
  NODE_ENV: 'test',
  DATABASE_URL: process.env.TEST_DATABASE_URL ?? 'postgres://avajeh:avajeh@localhost:5432/avajeh_test',
  JWT_SECRET: 'test-jwt-secret-0123456789', OTP_SECRET: 'test-otp-secret-0123456789', SMS_PROVIDER: 'console',
  MEDIA_KEY_SECRET: 'test-media-key-secret-0123456789abcdef',
  STORAGE_DIR: path.join(os.tmpdir(), `avajeh-test-storage-${process.pid}`),
  MAX_COVER_MB: '1',
  // تست‌ها از یک IP ورودهای زیادی انجام می‌دهند؛ سقف‌ها در security.spec.ts جداگانه آزموده می‌شوند
  RATE_LIMIT_API_PER_MIN: '100000', OTP_IP_PER_10MIN: '100000', OTP_IP_PER_DAY: '100000', OTP_VERIFY_IP_PER_10MIN: '100000', OTP_GLOBAL_PER_HOUR: '100000',
});
