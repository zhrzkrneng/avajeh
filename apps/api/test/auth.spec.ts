import request from 'supertest';
import { INestApplication } from '@nestjs/common';
import { Pool } from 'pg';
import { createTestApp } from './setup';
import { ConsoleSmsProvider } from '../src/auth/sms/sms.provider';

describe('احراز هویت با کد پیامکی', () => {
  let app: INestApplication;
  let sms: ConsoleSmsProvider;
  let pool: Pool;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => ({ app, sms, pool } = await createTestApp()));
  afterAll(async () => { await pool.end(); await app.close(); });

  /** برای دور زدن محدودیت ۶۰ ثانیه در تست، زمان ساخت کدهای قبلی را عقب می‌بریم. */
  const ageCodes = (mobile: string) => pool.query("UPDATE otp_codes SET created_at = created_at - interval '2 minutes' WHERE mobile = $1", [mobile]);

  async function login(mobile: string) {
    await http().post('/api/v1/auth/otp/request').send({ mobile }).expect(200);
    const code = sms.lastCodeFor(mobile)!;
    const res = await http().post('/api/v1/auth/otp/verify').send({ mobile, code }).expect(200);
    return res.body as { accessToken: string; refreshToken: string; isNewUser: boolean };
  }

  it('سلامت سرویس و اتصال پایگاه داده', async () => {
    await http().get('/api/v1/health').expect(200, { status: 'ok' });
  });

  it('طرح‌های اشتراک با قیمت‌های تأییدشده ساخته شده‌اند', async () => {
    const res = await http().get('/api/v1/subscription-plans').expect(200);
    expect(res.body.map((p: any) => [p.code, p.months, p.price, p.monthlyQuota])).toEqual([
      ['monthly', 1, 300000, 20], ['semiannual', 6, 1500000, 20], ['annual', 12, 2000000, 20],
    ]);
  });

  it('شماره‌ی نامعتبر رد می‌شود', async () => {
    const res = await http().post('/api/v1/auth/otp/request').send({ mobile: '0812' }).expect(400);
    expect(res.body.message).toBe('شماره موبایل نامعتبر است');
    await http().post('/api/v1/auth/otp/request').send({}).expect(400);
  });

  it('ارقام فارسی پذیرفته و نرمال می‌شوند؛ درخواست دوباره زیر ۶۰ ثانیه رد می‌شود', async () => {
    const res = await http().post('/api/v1/auth/otp/request').send({ mobile: '۰۹۱۲ ۰۰۰ ۰۰۰۱' }).expect(200);
    expect(res.body).toEqual({ mobile: '09120000001', expiresIn: 120, resendIn: 60 });
    expect(sms.lastCodeFor('09120000001')).toMatch(/^\d{5}$/);
    const again = await http().post('/api/v1/auth/otp/request').send({ mobile: '09120000001' }).expect(429);
    expect(again.body.retryAfter).toBeGreaterThan(0);
  });

  it('کد اشتباه رد می‌شود و پس از ۵ تلاش قفل می‌شود', async () => {
    const mobile = '09120000002';
    await http().post('/api/v1/auth/otp/request').send({ mobile }).expect(200);
    const right = sms.lastCodeFor(mobile)!;
    const wrong = right === '11111' ? '22222' : '11111';
    for (let i = 0; i < 5; i++) {
      const r = await http().post('/api/v1/auth/otp/verify').send({ mobile, code: wrong }).expect(400);
      expect(r.body.message).toBe('کد واردشده درست نیست');
    }
    await http().post('/api/v1/auth/otp/verify').send({ mobile, code: right }).expect(429);
  });

  it('سقف ۵ کد در ساعت', async () => {
    const mobile = '09120000003';
    for (let i = 0; i < 5; i++) {
      await http().post('/api/v1/auth/otp/request').send({ mobile }).expect(200);
      await ageCodes(mobile);
    }
    await http().post('/api/v1/auth/otp/request').send({ mobile }).expect(429);
  });

  it('کد منقضی‌شده پذیرفته نمی‌شود', async () => {
    const mobile = '09120000004';
    await http().post('/api/v1/auth/otp/request').send({ mobile }).expect(200);
    await pool.query("UPDATE otp_codes SET expires_at = now() - interval '1 second' WHERE mobile = $1", [mobile]);
    const r = await http().post('/api/v1/auth/otp/verify').send({ mobile, code: sms.lastCodeFor(mobile) }).expect(400);
    expect(r.body.message).toBe('کد منقضی شده است؛ کد جدید بگیرید');
  });

  it('ورود موفق، کاربر جدید، پروفایل و کد یک‌بارمصرف', async () => {
    const mobile = '09120000005';
    const t = await login(mobile);
    expect(t.isNewUser).toBe(true);
    // همان کد دوباره قابل استفاده نیست
    await http().post('/api/v1/auth/otp/verify').send({ mobile, code: sms.lastCodeFor(mobile) }).expect(400);

    await http().get('/api/v1/me').expect(401);
    await http().get('/api/v1/me').set('Authorization', 'Bearer bad.token.here').expect(401);
    const me = await http().get('/api/v1/me').set('Authorization', `Bearer ${t.accessToken}`).expect(200);
    expect(me.body).toMatchObject({ mobile, role: 'customer', name: null });

    await http().patch('/api/v1/me').set('Authorization', `Bearer ${t.accessToken}`).send({ name: 'ز' }).expect(400);
    const upd = await http().patch('/api/v1/me').set('Authorization', `Bearer ${t.accessToken}`).send({ name: 'کاربر نمونه' }).expect(200);
    expect(upd.body.name).toBe('کاربر نمونه');

    await ageCodes(mobile);
    const second = await login(mobile);
    expect(second.isNewUser).toBe(false);
  });

  it('چرخش توکن بازیابی؛ توکن قدیمی کل نشست را باطل می‌کند؛ خروج', async () => {
    const t = await login('09120000006');
    const r1 = await http().post('/api/v1/auth/refresh').send({ refreshToken: t.refreshToken }).expect(200);
    expect(r1.body.refreshToken).not.toBe(t.refreshToken);
    await http().get('/api/v1/me').set('Authorization', `Bearer ${r1.body.accessToken}`).expect(200);

    // استفاده‌ی دوباره از توکن قدیمی → نشست باطل؛ توکن جدید هم دیگر کار نمی‌کند
    await http().post('/api/v1/auth/refresh').send({ refreshToken: t.refreshToken }).expect(401);
    await http().post('/api/v1/auth/refresh').send({ refreshToken: r1.body.refreshToken }).expect(401);

    const t2 = await login('09120000007');
    await http().post('/api/v1/auth/logout').send({ refreshToken: t2.refreshToken }).expect(204);
    await http().post('/api/v1/auth/refresh').send({ refreshToken: t2.refreshToken }).expect(401);
    await http().post('/api/v1/auth/refresh').send({ refreshToken: 'not-a-token' }).expect(401);
  });
});
