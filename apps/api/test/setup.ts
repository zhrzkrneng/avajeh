import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { Pool } from 'pg';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/main';
import { runMigrations } from '../src/db/migrate';
import { ConsoleSmsProvider } from '../src/auth/sms/sms.provider';

export const TEST_DB_URL = process.env.TEST_DATABASE_URL ?? 'postgres://avajeh:avajeh@localhost:5432/avajeh_test';

/** پایگاه داده‌ی تست را از صفر می‌سازد و برنامه‌ی کامل Nest را بالا می‌آورد. */
export async function createTestApp(): Promise<{ app: INestApplication; sms: ConsoleSmsProvider; pool: Pool }> {
  Object.assign(process.env, {
    NODE_ENV: 'test', DATABASE_URL: TEST_DB_URL,
    JWT_SECRET: 'test-jwt-secret-0123456789', OTP_SECRET: 'test-otp-secret-0123456789', SMS_PROVIDER: 'console',
  });
  const admin = new Pool({ connectionString: TEST_DB_URL });
  await admin.query('DROP SCHEMA IF EXISTS public CASCADE; DROP SCHEMA IF EXISTS drizzle CASCADE; CREATE SCHEMA public;');
  await admin.end();
  await runMigrations(TEST_DB_URL);

  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = moduleRef.createNestApplication({ logger: false });
  configureApp(app);
  await app.init();
  const pool = new Pool({ connectionString: TEST_DB_URL });
  return { app, sms: app.get(ConsoleSmsProvider), pool };
}
