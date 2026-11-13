import os from 'node:os';
import path from 'node:path';

/** درگاه‌ها و پایگاه داده‌ی جدا تا با سرور توسعه تداخل نداشته باشد. هیچ کلید واقعی‌ای این‌جا نیست. */
export const API_PORT = 4100;
export const WEB_PORT = 3100;
export const E2E_ENV = {
  NODE_ENV: 'development', // درگاه آزمایشی و پیامک console فقط در توسعه مجازند
  DATABASE_URL: process.env.E2E_DATABASE_URL ?? 'postgres://avajeh:avajeh@localhost:5432/avajeh_e2e',
  API_PORT: String(API_PORT),
  API_PUBLIC_URL: `http://localhost:${API_PORT}`,
  WEB_ORIGIN: `http://localhost:${WEB_PORT}`,
  JWT_SECRET: 'e2e-jwt-secret-0123456789',
  OTP_SECRET: 'e2e-otp-secret-0123456789',
  MEDIA_KEY_SECRET: 'e2e-media-key-secret-0123456789abcdef',
  SMS_PROVIDER: 'console',
  PAYMENT_GATEWAY: 'dev',
  STORAGE_DIR: path.join(os.tmpdir(), 'avajeh-e2e-storage'),
  // همه‌ی ورودها از یک IP‌اند
  RATE_LIMIT_API_PER_MIN: '100000', OTP_RESEND_SECONDS: '1', OTP_NUMBER_PER_HOUR: '1000', OTP_IP_PER_10MIN: '100000', OTP_IP_PER_DAY: '100000', OTP_VERIFY_IP_PER_10MIN: '100000', OTP_GLOBAL_PER_HOUR: '100000',
};
export const API_URL = `${E2E_ENV.API_PUBLIC_URL}/api/v1`;
export const WEB_URL = `http://localhost:${WEB_PORT}`;
