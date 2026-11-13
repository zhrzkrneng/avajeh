import request from 'supertest';
import { INestApplication } from '@nestjs/common';
import { Pool } from 'pg';
import { createTestApp } from './setup';
import { ConsoleSmsProvider } from '../src/auth/sms/sms.provider';

/** سقف‌های پایین فقط برای همین فایل؛ TRUST_PROXY=1 تا X-Forwarded-For مثل پشت Caddy خوانده شود. */
const LIMITS = { OTP_IP_PER_10MIN: '3', OTP_IP_PER_DAY: '1000', OTP_VERIFY_IP_PER_10MIN: '4', OTP_GLOBAL_PER_HOUR: '50', RATE_LIMIT_API_PER_MIN: '40', TRUST_PROXY: '1' };

describe('امنیت: محدودیت درخواست، سقف پیامک و کوکی توکن بازیابی', () => {
  let app: INestApplication; let sms: ConsoleSmsProvider; let pool: Pool;
  const saved: Record<string, string | undefined> = {};
  const http = () => request(app.getHttpServer());
  const otp = (mobile: string, ip: string) => http().post('/api/v1/auth/otp/request').set('X-Forwarded-For', ip).send({ mobile });

  beforeAll(async () => {
    for (const [k, v] of Object.entries(LIMITS)) { saved[k] = process.env[k]; process.env[k] = v; }
    ({ app, sms, pool } = await createTestApp());
  });
  afterAll(async () => {
    await pool.end(); await app.close();
    for (const [k, v] of Object.entries(saved)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  });

  it('کد پیامکی: سقف هر IP، حتی برای شماره‌های مختلف؛ IP دیگر آزاد است', async () => {
    for (let i = 1; i <= 3; i++) await otp(`0912000000${i}`, '1.1.1.1').expect(200);
    const r = await otp('09120000004', '1.1.1.1').expect(429);
    expect(r.body.message).toMatch(/بیش از حد مجاز/);
    expect(r.body.retryAfter).toBeGreaterThan(0);
    await otp('09120000004', '2.2.2.2').expect(200);
  });

  it('جعل IP با افزودن آدرس به ابتدای X-Forwarded-For کار نمی‌کند (فقط آدرسی که پروکسی افزوده خوانده می‌شود)', async () => {
    await otp('09120000005', '9.9.9.9, 1.1.1.1').expect(429);
  });

  it('سقف کل پیامک در ساعت: پس از پر شدن، ۵۰۳ با پیام روشن و بدون ارسال پیامک', async () => {
    const before = (await pool.query('SELECT count(*)::int AS c FROM otp_codes')).rows[0].c;
    await pool.query(`INSERT INTO otp_codes (mobile, code_hash, expires_at) SELECT '0919' || lpad(g::text, 7, '0'), 'x', now() + interval '2 minutes' FROM generate_series(1, ${50 - before}) g`);
    const r = await otp('09120000006', '3.3.3.3').expect(503);
    expect(r.body.message).toBe('ارسال کد ورود موقتاً محدود شده است؛ چند دقیقه‌ی دیگر دوباره تلاش کنید');
    expect(sms.lastCodeFor('09120000006')).toBeUndefined();
    await pool.query("DELETE FROM otp_codes WHERE code_hash = 'x'");
  });

  it('تلاش ورود: سقف هر IP روی شماره‌های مختلف', async () => {
    for (let i = 0; i < 4; i++) {
      await http().post('/api/v1/auth/otp/verify').set('X-Forwarded-For', '4.4.4.4').send({ mobile: `0913000000${i}`, code: '12345' }).expect((x) => { if (x.status === 429) throw new Error('too early'); });
    }
    await http().post('/api/v1/auth/otp/verify').set('X-Forwarded-For', '4.4.4.4').send({ mobile: '09130000009', code: '12345' }).expect(429);
  });

  it('سقف عمومی API برای هر IP؛ بررسی سلامت و تکه‌های پخش شمرده نمی‌شوند', async () => {
    for (let i = 0; i < 40; i++) await http().get('/api/v1/subscription-plans').set('X-Forwarded-For', '5.5.5.5').expect(200);
    const r = await http().get('/api/v1/subscription-plans').set('X-Forwarded-For', '5.5.5.5').expect(429);
    expect(Number(r.headers['retry-after'])).toBeGreaterThan(0);
    await http().get('/api/v1/health').set('X-Forwarded-For', '5.5.5.5').expect(200);
    const seg = await http().get('/api/v1/stream/00000000-0000-4000-8000-000000000000/seg_00000.ts').set('X-Forwarded-For', '5.5.5.5');
    expect(seg.status).not.toBe(429);
    await http().get('/api/v1/subscription-plans').set('X-Forwarded-For', '6.6.6.6').expect(200);
  });

  describe('کوکی توکن بازیابی (وب)', () => {
    const cookieOf = (r: request.Response) => ([] as string[]).concat(r.headers['set-cookie'] ?? []).find((c) => c.startsWith('avajeh_rt='));
    const value = (c: string) => c.split(';')[0];
    async function login(mobile: string, ip: string, cookieMode: boolean) {
      await otp(mobile, ip).expect(200);
      const req = http().post('/api/v1/auth/otp/verify').set('X-Forwarded-For', ip);
      if (cookieMode) req.set('X-Auth-Mode', 'cookie');
      return req.send({ mobile, code: sms.lastCodeFor(mobile) }).expect(200);
    }

    it('ورود وب: توکن بازیابی فقط در کوکی HttpOnly؛ چرخش؛ استفاده‌ی دوباره باطل می‌کند؛ بدون سربرگ پذیرفته نمی‌شود', async () => {
      const r = await login('09140000001', '7.7.7.1', true);
      expect(r.body.refreshToken).toBeUndefined();
      expect(r.body.accessToken).toBeTruthy();
      const c1 = cookieOf(r)!;
      expect(c1).toMatch(/HttpOnly/i);
      expect(c1).toMatch(/SameSite=Strict/i);
      expect(c1).toMatch(/Path=\/api\/v1\/auth/);
      await http().get('/api/v1/me').set('Authorization', `Bearer ${r.body.accessToken}`).expect(200);

      // CSRF: کوکی بدون سربرگ سفارشی پذیرفته نمی‌شود
      await http().post('/api/v1/auth/refresh').set('Cookie', value(c1)).send({}).expect(401);

      const r2 = await http().post('/api/v1/auth/refresh').set('Cookie', value(c1)).set('X-Auth-Mode', 'cookie').send({}).expect(200);
      expect(r2.body.refreshToken).toBeUndefined();
      const c2 = cookieOf(r2)!;
      expect(value(c2)).not.toBe(value(c1));
      // کوکی قدیمی دوباره: نشست باطل و کوکی پاک می‌شود
      const reuse = await http().post('/api/v1/auth/refresh').set('Cookie', value(c1)).set('X-Auth-Mode', 'cookie').send({}).expect(401);
      expect(cookieOf(reuse)).toMatch(/avajeh_rt=;/);
      await http().post('/api/v1/auth/refresh').set('Cookie', value(c2)).set('X-Auth-Mode', 'cookie').send({}).expect(401);
    });

    it('انتقال کاربر قدیمی وب: توکن بدنه + سربرگ ← کوکی؛ خروج کوکی را پاک و نشست را باطل می‌کند', async () => {
      const old = await login('09140000002', '7.7.7.2', false); // مثل نسخه‌ی قبلی وب و اپ موبایل
      expect(old.body.refreshToken).toBeTruthy();
      expect(cookieOf(old)).toBeUndefined();
      const mig = await http().post('/api/v1/auth/refresh').set('X-Auth-Mode', 'cookie').send({ refreshToken: old.body.refreshToken }).expect(200);
      expect(mig.body.refreshToken).toBeUndefined();
      const c = cookieOf(mig)!;
      const out = await http().post('/api/v1/auth/logout').set('Cookie', value(c)).set('X-Auth-Mode', 'cookie').send({}).expect(204);
      expect(cookieOf(out)).toMatch(/avajeh_rt=;/);
      await http().post('/api/v1/auth/refresh').set('Cookie', value(c)).set('X-Auth-Mode', 'cookie').send({}).expect(401);
      // خروج با توکن نامعتبر هم خطا نمی‌دهد
      await http().post('/api/v1/auth/logout').send({ refreshToken: 'x'.repeat(20) }).expect(204);
    });

    it('اپ موبایل (حالت بدنه) مثل قبل کار می‌کند', async () => {
      const r = await login('09140000003', '7.7.7.3', false);
      const r2 = await http().post('/api/v1/auth/refresh').send({ refreshToken: r.body.refreshToken }).expect(200);
      expect(r2.body.refreshToken).toBeTruthy();
      expect(cookieOf(r2)).toBeUndefined();
    });

    it('CORS: فقط مبدأ وب‌سایت با credentials پذیرفته می‌شود', async () => {
      const ok = await http().options('/api/v1/auth/refresh').set('Origin', 'http://localhost:3000').set('Access-Control-Request-Method', 'POST').set('Access-Control-Request-Headers', 'x-auth-mode,content-type');
      expect(ok.headers['access-control-allow-origin']).toBe('http://localhost:3000');
      expect(ok.headers['access-control-allow-credentials']).toBe('true');
      const bad = await http().options('/api/v1/auth/refresh').set('Origin', 'https://evil.example').set('Access-Control-Request-Method', 'POST');
      expect(bad.headers['access-control-allow-origin']).toBeUndefined();
    });
  });
});

describe('حالت نمایشی (DEMO_MODE)', () => {
  it('در production یا با درگاه و پیامک واقعی پذیرفته نمی‌شود', async () => {
    const { loadEnv } = await import('../src/config/env');
    const base = { DATABASE_URL: 'postgres://a:b@localhost/x', JWT_SECRET: 'x'.repeat(20), OTP_SECRET: 'y'.repeat(20), MEDIA_KEY_SECRET: 'z'.repeat(40), DEMO_MODE: 'true' };
    expect(() => loadEnv({ ...base, NODE_ENV: 'production', SMS_PROVIDER: 'kavenegar', KAVENEGAR_API_KEY: 'k', KAVENEGAR_TEMPLATE: 't', PAYMENT_GATEWAY: 'zarinpal', ZARINPAL_MERCHANT_ID: '00000000-0000-0000-0000-000000000000' })).toThrow(/DEMO_MODE/);
    expect(() => loadEnv({ ...base, NODE_ENV: 'development', PAYMENT_GATEWAY: 'zarinpal', ZARINPAL_MERCHANT_ID: '00000000-0000-0000-0000-000000000000' })).toThrow(/DEMO_MODE/);
    const ok = loadEnv({ ...base, NODE_ENV: 'development' });
    expect(ok.DEMO_MODE).toBe(true);
    const { publicBase, webBase } = await import('../src/config/env');
    expect(publicBase(ok)).toBe('');
    expect(webBase(ok)).toBe('');
    expect(publicBase(loadEnv({ ...base, DEMO_MODE: 'false' }))).toBe('http://localhost:4000');
  });
});
