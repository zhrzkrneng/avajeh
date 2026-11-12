import request from 'supertest';
import path from 'node:path';
import { promises as fs } from 'node:fs';
import { INestApplication } from '@nestjs/common';
import { Pool } from 'pg';
import { createTestApp, loginAs, mediaIdle } from './setup';
import { ConsoleSmsProvider } from '../src/auth/sms/sms.provider';

const fx = (n: string) => path.join(__dirname, 'fixtures', n);

describe('خرید، پرداخت و اشتراک', () => {
  let app: INestApplication; let sms: ConsoleSmsProvider; let pool: Pool;
  let admin: string; let user: string; let other: string;
  let withVideo: string; let audioOnly: string; let draft: string;
  const http = () => request(app.getHttpServer());
  const A = (r: request.Test, t: string) => r.set('Authorization', `Bearer ${t}`);

  async function makeBook(title: string, opts: { video: boolean; bundle: number | null; publish: boolean; discount?: number }) {
    const b = await A(http().post('/api/v1/admin/books'), admin).send({ title, authors: ['ن'.repeat(2)], narrators: ['گ'.repeat(2)], priceAudio: 100000, priceBundle: opts.bundle, discountPercent: opts.discount ?? 0 }).expect(201);
    await A(http().post(`/api/v1/admin/books/${b.body.id}/cover`), admin).attach('file', fx('cover.png')).expect(200);
    await A(http().post(`/api/v1/admin/books/${b.body.id}/media/audio`), admin).attach('file', fx('sample.mp3')).expect(200);
    if (opts.video) await A(http().post(`/api/v1/admin/books/${b.body.id}/media/video`), admin).attach('file', fx('sample.mp4')).expect(200);
    await mediaIdle(app);
    if (opts.publish) await A(http().post(`/api/v1/admin/books/${b.body.id}/publish`), admin).expect(200);
    return b.body.id as string;
  }

  /** پرداخت را در درگاه آزمایشی انجام می‌دهد؛ آدرس بازگشت به وب را برمی‌گرداند. */
  async function pay(redirectUrl: string, result: 'ok' | 'fail') {
    const page = await http().get(new URL(redirectUrl).pathname).expect(200);
    const link = [...page.text.matchAll(/href="([^"]+)"/g)].map((m) => m[1].replace(/&amp;/g, '&'))[result === 'ok' ? 0 : 1];
    const cb = await http().get(link).expect(302);
    return cb.headers.location as string;
  }

  beforeAll(async () => {
    ({ app, sms, pool } = await createTestApp());
    admin = await loginAs(app, sms, pool, '09140000001', 'admin');
    user = await loginAs(app, sms, pool, '09140000002');
    other = await loginAs(app, sms, pool, '09140000003');
    withVideo = await makeBook('کتاب با ویدیو', { video: true, bundle: 150000, publish: true, discount: 20 });
    audioOnly = await makeBook('کتاب بی‌ویدیو', { video: false, bundle: null, publish: true });
    draft = await makeBook('پیش‌نویس', { video: false, bundle: null, publish: false });
  });
  afterAll(async () => { await pool.end(); await app.close(); await fs.rm(process.env.STORAGE_DIR!, { recursive: true, force: true }); });

  it('سبد: ورود لازم است، قوانین بسته‌ها', async () => {
    await http().get('/api/v1/cart').expect(401);
    await A(http().put(`/api/v1/cart/items/${draft}`), user).send({ package: 'audio' }).expect(404);
    const nb = await A(http().put(`/api/v1/cart/items/${audioOnly}`), user).send({ package: 'bundle' }).expect(400);
    expect(nb.body.message).toBe('این کتاب بسته‌ی صوتی + تصویری ندارد');
    await A(http().put(`/api/v1/cart/items/${audioOnly}`), user).send({ package: 'video' }).expect(400);
    await A(http().put(`/api/v1/cart/items/${withVideo}`), user).send({ package: 'audio' }).expect(200);
    const c = await A(http().put(`/api/v1/cart/items/${withVideo}`), user).send({ package: 'bundle' }).expect(200);
    expect(c.body.items).toHaveLength(1);
    expect(c.body.items[0]).toMatchObject({ package: 'bundle', kind: 'bundle', price: 120000 });
    await A(http().delete(`/api/v1/cart/items/${withVideo}`), user).expect(200);
    await A(http().post('/api/v1/cart/checkout'), user).send({}).expect(400);
  });

  it('خرید فقط صوتی ← پرداخت ناموفق ← پرداخت موفق ← کتابخانه', async () => {
    await A(http().put(`/api/v1/cart/items/${withVideo}`), user).send({ package: 'audio' }).expect(200);
    await A(http().put(`/api/v1/cart/items/${audioOnly}`), user).send({ package: 'audio' }).expect(200);
    const co1 = await A(http().post('/api/v1/cart/checkout'), user).send({}).expect(200);
    expect(co1.body.total).toBe(80000 + 100000);
    const back1 = await pay(co1.body.redirectUrl, 'fail');
    expect(back1).toBe(`http://localhost:3000/checkout/result?order=${co1.body.orderId}`);
    expect((await A(http().get(`/api/v1/me/orders/${co1.body.orderId}`), user).expect(200)).body.status).toBe('failed');
    expect((await A(http().get('/api/v1/me/library'), user)).body).toEqual([]);
    expect((await A(http().get('/api/v1/cart'), user)).body.items).toHaveLength(2); // سبد پس از شکست می‌ماند

    const co2 = await A(http().post('/api/v1/cart/checkout'), user).send({}).expect(200);
    await pay(co2.body.redirectUrl, 'ok');
    const ord = await A(http().get(`/api/v1/me/orders/${co2.body.orderId}`), user).expect(200);
    expect(ord.body).toMatchObject({ status: 'paid', total: 180000 });
    expect(ord.body.refId).toMatch(/^DEV-/);
    const lib = await A(http().get('/api/v1/me/library'), user).expect(200);
    expect(lib.body.map((x: any) => [x.title, x.package]).sort()).toEqual([['کتاب با ویدیو', 'audio'], ['کتاب بی‌ویدیو', 'audio']]);
    expect((await A(http().get('/api/v1/cart'), user)).body.items).toHaveLength(0);
    // سفارش کاربر دیگر دیده نمی‌شود
    await A(http().get(`/api/v1/me/orders/${co2.body.orderId}`), other).expect(404);
  });

  it('امنیت بازگشت درگاه: جعل، تکرار و توکن ناموفق', async () => {
    await A(http().put(`/api/v1/cart/items/${audioOnly}`), other).send({ package: 'audio' }).expect(200);
    const co = await A(http().post('/api/v1/cart/checkout'), other).send({}).expect(200);
    const pid = new URL(co.body.redirectUrl).pathname.split('/').pop();
    // توکن جعلی
    await http().get(`/api/v1/payments/callback?paymentId=${pid}&devToken=${'a'.repeat(64)}`).expect(302);
    expect((await A(http().get(`/api/v1/me/orders/${co.body.orderId}`), other)).body.status).toBe('failed');
    // پس از ثبت نتیجه، بازگشت دوباره حتی با توکن درست چیزی را عوض نمی‌کند
    const co2 = await A(http().post('/api/v1/cart/checkout'), other).send({}).expect(200);
    const page = await http().get(new URL(co2.body.redirectUrl).pathname).expect(200);
    const okLink = page.text.match(/href="([^"]+)"/)![1].replace(/&amp;/g, '&');
    await http().get(okLink).expect(302);
    await http().get(okLink).expect(302);
    const { rows } = await pool.query("SELECT count(*)::int n FROM entitlements e JOIN users u ON u.id = e.user_id WHERE u.mobile = '09140000003'");
    expect(rows[0].n).toBe(1);
    // توکن یک پرداخت برای پرداخت دیگر کار نمی‌کند
    await A(http().put(`/api/v1/cart/items/${withVideo}`), other).send({ package: 'audio' }).expect(200);
    const co3 = await A(http().post('/api/v1/cart/checkout'), other).send({}).expect(200);
    const pid3 = new URL(co3.body.redirectUrl).pathname.split('/').pop();
    const stolenToken = new URL(okLink, 'http://x').searchParams.get('devToken');
    await http().get(`/api/v1/payments/callback?paymentId=${pid3}&devToken=${stolenToken}`).expect(302);
    expect((await A(http().get(`/api/v1/me/orders/${co3.body.orderId}`), other)).body.status).toBe('failed');
    // صفحه‌ی درگاه برای پرداخت انجام‌شده بسته است
    await http().get(new URL(co2.body.redirectUrl).pathname).expect(404);
    await http().get('/api/v1/payments/callback?paymentId=bad').expect(400);
  });

  it('خرید تکراری رد می‌شود؛ ارتقا با مابه‌التفاوت', async () => {
    const dup = await A(http().put(`/api/v1/cart/items/${audioOnly}`), user).send({ package: 'audio' }).expect(409);
    expect(dup.body.message).toBe('این کتاب را قبلاً خریده‌اید');
    const acc = await A(http().get(`/api/v1/me/access/${withVideo}`), user).expect(200);
    expect(acc.body).toMatchObject({ purchase: 'audio', canUpgrade: true, upgradePrice: 40000 });
    const c = await A(http().put(`/api/v1/cart/items/${withVideo}`), user).send({ package: 'bundle' }).expect(200);
    expect(c.body.items[0]).toMatchObject({ kind: 'upgrade', price: 40000 });
    const co = await A(http().post('/api/v1/cart/checkout'), user).send({}).expect(200);
    expect(co.body.total).toBe(40000);
    await pay(co.body.redirectUrl, 'ok');
    const lib = (await A(http().get('/api/v1/me/library'), user)).body;
    expect(lib.find((x: any) => x.title === 'کتاب با ویدیو').package).toBe('bundle');
    await A(http().put(`/api/v1/cart/items/${withVideo}`), user).send({ package: 'bundle' }).expect(409);
  });

  it('کد تخفیف: اعتبارسنجی، اعمال، سقف استفاده و کد ۱۰۰٪', async () => {
    await A(http().post('/api/v1/admin/coupons'), user).send({ code: 'X50', percent: 50 }).expect(403);
    await A(http().post('/api/v1/admin/coupons'), admin).send({ code: 'HALF50', percent: 50, maxUses: 1 }).expect(201);
    await A(http().post('/api/v1/admin/coupons'), admin).send({ code: 'FREE100', percent: 100 }).expect(201);
    await A(http().post('/api/v1/admin/coupons'), admin).send({ code: 'OLD', percent: 10, expiresAt: '2020-01-01' }).expect(201);
    expect((await A(http().post('/api/v1/cart/coupon'), other).send({ code: 'nope' }).expect(400)).body.message).toBe('کد تخفیف معتبر نیست');
    expect((await A(http().post('/api/v1/cart/coupon'), other).send({ code: 'OLD' }).expect(400)).body.message).toBe('مهلت این کد تخفیف تمام شده است');
    expect((await A(http().post('/api/v1/cart/coupon'), other).send({ code: 'half50' }).expect(200)).body.percent).toBe(50);

    const co = await A(http().post('/api/v1/cart/checkout'), other).send({ couponCode: 'half50' }).expect(200);
    expect(co.body.total).toBe(40000); // ۸۰٬۰۰۰ با ۵۰٪
    await pay(co.body.redirectUrl, 'ok');
    expect((await A(http().post('/api/v1/cart/coupon'), other).send({ code: 'HALF50' }).expect(400)).body.message).toBe('ظرفیت این کد تخفیف تمام شده است');

    const third = await loginAs(app, sms, pool, '09140000004');
    await A(http().put(`/api/v1/cart/items/${audioOnly}`), third).send({ package: 'audio' }).expect(200);
    const free = await A(http().post('/api/v1/cart/checkout'), third).send({ couponCode: 'FREE100' }).expect(200);
    expect(free.body.total).toBe(0);
    expect(free.body.redirectUrl).toContain('/checkout/result?order=');
    expect((await A(http().get('/api/v1/me/library'), third)).body).toHaveLength(1);
  });

  it('اشتراک: خرید، سهمیه‌ی ماهانه بدون انتقال، تمدید و انقضا', async () => {
    const sub = await loginAs(app, sms, pool, '09140000005');
    expect((await A(http().get('/api/v1/me/subscription'), sub)).body.active).toBeNull();
    const noSub = await A(http().post(`/api/v1/subscriptions/redeem/${withVideo}`), sub).expect(409);
    expect(noSub.body.message).toBe('اشتراک فعالی ندارید');

    const plans = (await http().get('/api/v1/subscription-plans')).body;
    const monthly = plans.find((p: any) => p.code === 'monthly');
    const co = await A(http().post('/api/v1/subscriptions/checkout'), sub).send({ planId: monthly.id }).expect(200);
    expect(co.body.total).toBe(300000);
    await pay(co.body.redirectUrl, 'ok');
    let st = (await A(http().get('/api/v1/me/subscription'), sub)).body;
    expect(st.active).toMatchObject({ plan: { code: 'monthly' }, quota: 20, used: 0, remaining: 20 });

    // سهمیه‌ی آزمایشی ۲ برای کوتاه شدن تست
    await pool.query("UPDATE subscription_plans SET monthly_quota = 2 WHERE code = 'monthly'");
    const r1 = await A(http().post(`/api/v1/subscriptions/redeem/${withVideo}`), sub).expect(200);
    expect(r1.body.active).toMatchObject({ used: 1, remaining: 1 });
    // دوباره همان کتاب: از قبل دارد
    await A(http().post(`/api/v1/subscriptions/redeem/${withVideo}`), sub).expect(409);
    const lib = (await A(http().get('/api/v1/me/library'), sub)).body;
    expect(lib[0]).toMatchObject({ package: 'bundle', viaSubscription: true, purchase: null });
    await A(http().post(`/api/v1/subscriptions/redeem/${audioOnly}`), sub).expect(200);
    // کتاب سوم: سهمیه تمام (درخواست‌های هم‌زمان هم از سقف رد نمی‌شوند)
    const third = await makeBook('کتاب سوم', { video: false, bundle: null, publish: true });
    const fourth = await makeBook('کتاب چهارم', { video: false, bundle: null, publish: true });
    const results = await Promise.all([third, fourth].map((id) => A(http().post(`/api/v1/subscriptions/redeem/${id}`), sub)));
    expect(results.map((r) => r.status)).toEqual([409, 409]);
    expect(results[0].body.message).toContain('سهمیه‌ی این ماه تمام شده است');

    // تمدید یک‌ماهه: از پایان اشتراک فعلی شروع می‌شود و کتاب‌های اشتراکی تمدید می‌شوند
    const before = (await A(http().get('/api/v1/me/subscription'), sub)).body;
    const co2 = await A(http().post('/api/v1/subscriptions/checkout'), sub).send({ planId: monthly.id }).expect(200);
    await pay(co2.body.redirectUrl, 'ok');
    const after = (await A(http().get('/api/v1/me/subscription'), sub)).body;
    expect(after.active.endsAt).toBe(before.active.endsAt); // هنوز در اشتراک اول
    expect(new Date(after.paidUntil).getTime()).toBeGreaterThan(new Date(before.active.endsAt).getTime());
    const { rows: ent } = await pool.query("SELECT e.expires_at FROM entitlements e JOIN users u ON u.id = e.user_id WHERE u.mobile = '09140000005'");
    for (const e of ent) expect(new Date(e.expires_at).toISOString()).toBe(new Date(after.paidUntil).toISOString());

    // جلو بردن زمان: اشتراک اول تمام شده، اشتراک دوم فعال؛ سهمیه‌ی تازه (بدون انتقال)
    await pool.query("UPDATE subscriptions SET starts_at = starts_at - interval '32 days', ends_at = ends_at - interval '32 days' FROM users u WHERE u.id = subscriptions.user_id AND u.mobile = '09140000005'");
    st = (await A(http().get('/api/v1/me/subscription'), sub)).body;
    expect(st.active).toMatchObject({ used: 0, remaining: 2 });
    await A(http().post(`/api/v1/subscriptions/redeem/${third}`), sub).expect(200);

    // انقضای کامل: دسترسی‌های اشتراکی بسته می‌شوند، خریدها می‌مانند
    await pool.query("UPDATE subscriptions SET ends_at = now() - interval '1 minute' FROM users u WHERE u.id = subscriptions.user_id AND u.mobile = '09140000005'");
    await pool.query("UPDATE entitlements SET expires_at = now() - interval '1 minute' FROM users u WHERE u.id = entitlements.user_id AND u.mobile = '09140000005' AND source = 'subscription'");
    expect((await A(http().get('/api/v1/me/subscription'), sub)).body.active).toBeNull();
    expect((await A(http().get('/api/v1/me/library'), sub)).body).toEqual([]);
    expect((await A(http().get(`/api/v1/me/access/${withVideo}`), sub)).body).toMatchObject({ effective: null, canRedeem: false });
  });

  it('دوره‌ی اشتراک ۶ ماهه: ۶ دوره‌ی ماهانه‌ی مستقل', async () => {
    const { currentPeriod } = await import('../src/commerce/subscription.service');
    const start = new Date('2026-01-31T10:00:00Z');
    const end = new Date('2026-07-31T10:00:00Z');
    expect(currentPeriod(start, end, new Date('2026-02-01T00:00:00Z')).period).toBe(0);
    expect(currentPeriod(start, end, new Date('2026-02-28T10:00:00Z')).period).toBe(1);
    expect(currentPeriod(start, end, new Date('2026-07-30T00:00:00Z'))).toMatchObject({ period: 5, periodEnd: end });
  });
});
