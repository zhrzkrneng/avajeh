import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { Pool } from 'pg';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/main';
import { runMigrations } from '../src/db/migrate';
import { ConsoleSmsProvider } from '../src/auth/sms/sms.provider';

export const TEST_DB_URL = process.env.DATABASE_URL!;

/** پایگاه داده‌ی تست را از صفر می‌سازد و برنامه‌ی کامل Nest را بالا می‌آورد. */
export async function createTestApp(): Promise<{ app: INestApplication; sms: ConsoleSmsProvider; pool: Pool }> {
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

/** ورود با یک شماره و (در صورت نیاز) تعیین نقش؛ توکن دسترسی برمی‌گرداند. */
export async function loginAs(app: INestApplication, sms: ConsoleSmsProvider, pool: Pool, mobile: string, role?: 'admin' | 'editor'): Promise<string> {
  const request = (await import('supertest')).default;
  await pool.query("UPDATE otp_codes SET created_at = created_at - interval '2 minutes' WHERE mobile = $1", [mobile]);
  await request(app.getHttpServer()).post('/api/v1/auth/otp/request').send({ mobile }).expect(200);
  if (role) await pool.query('INSERT INTO users (mobile, role) VALUES ($1, $2) ON CONFLICT (mobile) DO UPDATE SET role = $2', [mobile, role]);
  const res = await request(app.getHttpServer()).post('/api/v1/auth/otp/verify').send({ mobile, code: sms.lastCodeFor(mobile) }).expect(200);
  return res.body.accessToken;
}

/** صبر تا پایان پردازش همه‌ی فایل‌های در صف (تبدیل به HLS رمزگذاری‌شده). */
export async function mediaIdle(app: INestApplication): Promise<void> {
  const { MediaProcessorService } = await import('../src/media/media-processor.service');
  await app.get(MediaProcessorService).idle();
}
