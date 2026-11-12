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
});
