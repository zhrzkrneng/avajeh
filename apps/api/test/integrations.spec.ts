import request from 'supertest';
import { INestApplication } from '@nestjs/common';
import { Pool } from 'pg';
import { createTestApp } from './setup';
import { startFakeKavenegar, startFakeZarinpal } from './fake-services';

const MERCHANT = '1344b5d4-0048-11e8-94db-005056a205be';

describe('اتصال زرین‌پال و کاوه‌نگار (با شبیه‌ساز)', () => {
  let app: INestApplication; let pool: Pool;
  let zp: Awaited<ReturnType<typeof startFakeZarinpal>>;
  let kv: Awaited<ReturnType<typeof startFakeKavenegar>>;
  const http = () => request(app.getHttpServer());
  const KEYS = ['PAYMENT_GATEWAY', 'ZARINPAL_MERCHANT_ID', 'ZARINPAL_API_BASE', 'SMS_PROVIDER', 'KAVENEGAR_API_KEY', 'KAVENEGAR_TEMPLATE', 'KAVENEGAR_API_BASE'];

  async function login(mobile: string) {
    await pool.query("UPDATE otp_codes SET created_at = created_at - interval '2 minutes' WHERE mobile = $1", [mobile]);
    await http().post('/api/v1/auth/otp/request').send({ mobile }).expect(200);
    const code = [...kv.sent].reverse().find((s) => s.receptor === mobile)!.token;
    return (await http().post('/api/v1/auth/otp/verify').send({ mobile, code }).expect(200)).body.accessToken as string;
  }

  beforeAll(async () => {
    zp = await startFakeZarinpal(MERCHANT);
    kv = await startFakeKavenegar('test-kave-key');
    Object.assign(process.env, { PAYMENT_GATEWAY: 'zarinpal', ZARINPAL_MERCHANT_ID: MERCHANT, ZARINPAL_API_BASE: zp.url, SMS_PROVIDER: 'kavenegar', KAVENEGAR_API_KEY: 'test-kave-key', KAVENEGAR_TEMPLATE: 'avajeh-otp', KAVENEGAR_API_BASE: kv.url });
    ({ app, pool } = await createTestApp());
  });
  afterAll(async () => { await pool.end(); await app.close(); await zp.close(); await kv.close(); for (const k of KEYS) delete process.env[k]; });

  it('کاوه‌نگار: کد با قالب درست ارسال می‌شود؛ خطای سرویس پیام فارسی می‌دهد و کاربر را قفل نمی‌کند', async () => {
    await http().post('/api/v1/auth/otp/request').send({ mobile: '۰۹۱۷۰۰۰۰۰۰۱' }).expect(200);
    expect(kv.sent.at(-1)).toMatchObject({ receptor: '09170000001', template: 'avajeh-otp' });
    expect(kv.sent.at(-1)!.token).toMatch(/^\d{5}$/);
    kv.setFail(true);
    const r = await http().post('/api/v1/auth/otp/request').send({ mobile: '09170000002' }).expect(503);
    expect(r.body.message).toBe('ارسال پیامک ناموفق بود؛ کمی بعد دوباره تلاش کنید');
    kv.setFail(false);
    await http().post('/api/v1/auth/otp/request').send({ mobile: '09170000002' }).expect(200); // بدون انتظار ۶۰ ثانیه
  });

  it('زرین‌پال: مبلغ به ریال، هدایت به StartPay، تأیید سمت سرور، Status=NOK، تکرار بازگشت، قطعی درگاه', async () => {
    const user = await login('09170000003');
    const { rows: [plan] } = await pool.query("SELECT id FROM subscription_plans WHERE code = 'monthly'");
    const A = (r: request.Test) => r.set('Authorization', `Bearer ${user}`);

    // ناموفق (انصراف کاربر)
    const c1 = await A(http().post('/api/v1/subscriptions/checkout')).send({ planId: plan.id }).expect(200);
    const req1 = zp.calls.at(-1)!;
    expect(req1).toMatchObject({ path: '/pg/v4/payment/request.json', body: { merchant_id: MERCHANT, amount: 3_000_000 } }); // ۳۰۰٬۰۰۰ تومان = ۳٬۰۰۰٬۰۰۰ ریال
    expect(String(req1.body.callback_url)).toMatch(/\/api\/v1\/payments\/callback\/[0-9a-f-]{36}$/);
    const auth1 = c1.body.redirectUrl.split('/StartPay/')[1];
    expect(c1.body.redirectUrl).toBe(`${zp.url}/pg/StartPay/${auth1}`);
    const cb1 = String(req1.body.callback_url).replace('http://localhost:4000', '');
    await http().get(`${cb1}?Authority=${auth1}&Status=NOK`).expect(302);
    expect((await A(http().get(`/api/v1/me/orders/${c1.body.orderId}`))).body.status).toBe('failed');
    expect(zp.calls.filter((c) => c.path.includes('verify'))).toHaveLength(0); // برای NOK استعلام لازم نیست

    // موفق
    const c2 = await A(http().post('/api/v1/subscriptions/checkout')).send({ planId: plan.id }).expect(200);
    const req2 = zp.calls.at(-1)!;
    const auth2 = c2.body.redirectUrl.split('/StartPay/')[1];
    const cb2 = String(req2.body.callback_url).replace('http://localhost:4000', '');
    // Authority دستکاری‌شده (مال پرداخت دیگر) رد می‌شود
    await http().get(`${cb2}?Authority=${auth1}&Status=OK`).expect(302);
    expect((await A(http().get(`/api/v1/me/orders/${c2.body.orderId}`))).body.status).toBe('failed');

    const c3 = await A(http().post('/api/v1/subscriptions/checkout')).send({ planId: plan.id }).expect(200);
    const req3 = zp.calls.at(-1)!;
    const auth3 = c3.body.redirectUrl.split('/StartPay/')[1];
    const cb3 = String(req3.body.callback_url).replace('http://localhost:4000', '');
    const back = await http().get(`${cb3}?Authority=${auth3}&Status=OK`).expect(302);
    expect(back.headers.location).toBe(`http://localhost:3000/checkout/result?order=${c3.body.orderId}`);
    const verify = zp.calls.filter((c) => c.path === '/pg/v4/payment/verify.json').at(-1)!;
    expect(verify.body).toEqual({ merchant_id: MERCHANT, amount: 3_000_000, authority: auth3 });
    const ord = (await A(http().get(`/api/v1/me/orders/${c3.body.orderId}`))).body;
    expect(ord).toMatchObject({ status: 'paid', refId: '201' });
    expect((await A(http().get('/api/v1/me/subscription'))).body.active.plan.code).toBe('monthly');
    // بازگشت دوباره: استعلام دوباره انجام نمی‌شود و دوبار تحویل نمی‌دهد
    const verifies = zp.calls.filter((c) => c.path.includes('verify')).length;
    await http().get(`${cb3}?Authority=${auth3}&Status=OK`).expect(302);
    expect(zp.calls.filter((c) => c.path.includes('verify')).length).toBe(verifies);
    const { rows } = await pool.query("SELECT count(*)::int n FROM subscriptions s JOIN users u ON u.id = s.user_id WHERE u.mobile = '09170000003'");
    expect(rows[0].n).toBe(1);

    // قطعی درگاه: پیام فارسی و سفارش ناموفق
    zp.setMode('down');
    const down = await A(http().post('/api/v1/subscriptions/checkout')).send({ planId: plan.id }).expect(503);
    expect(down.body.message).toBe('اتصال به درگاه پرداخت ممکن نشد؛ چند دقیقه‌ی دیگر دوباره تلاش کنید');
    zp.setMode('ok');
    // صفحه‌ی درگاه آزمایشی در حالت زرین‌پال وجود ندارد
    const { rows: [p] } = await pool.query('SELECT id FROM payments ORDER BY created_at DESC LIMIT 1');
    await http().get(`/api/v1/payments/dev/${p.id}`).expect(404);
  });

  it('تنظیمات ناقص زرین‌پال یا کاوه‌نگار اجازه‌ی راه‌اندازی نمی‌دهد', async () => {
    const { loadEnv } = await import('../src/config/env');
    const base = { ...process.env };
    expect(() => loadEnv({ ...base, ZARINPAL_MERCHANT_ID: 'bad' })).toThrow('مرچنت‌کد ۳۶ نویسه‌ای');
    expect(() => loadEnv({ ...base, KAVENEGAR_TEMPLATE: '' })).toThrow('KAVENEGAR_API_KEY و KAVENEGAR_TEMPLATE');
  });
});
