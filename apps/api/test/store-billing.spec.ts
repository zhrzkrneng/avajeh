import request from 'supertest';
import path from 'node:path';
import { promises as fs } from 'node:fs';
import { INestApplication } from '@nestjs/common';
import { Pool } from 'pg';
import { createTestApp, loginAs, mediaIdle } from './setup';
import { ConsoleSmsProvider } from '../src/auth/sms/sms.provider';
import { startFakeStores } from './fake-services';

const fx = (n: string) => path.join(__dirname, 'fixtures', n);
const PKG = 'ir.avajeh.app';

describe('خرید داخل اپ: زرین‌پال (نسخه‌ی مستقیم) و بازار/مایکت (نسخه‌های فروشگاهی)', () => {
  let app: INestApplication; let sms: ConsoleSmsProvider; let pool: Pool;
  let st: Awaited<ReturnType<typeof startFakeStores>>;
  let admin: string; let user: string; let other: string; let book: string; let planId: string;
  const http = () => request(app.getHttpServer());
  const A = (r: request.Test, t: string) => r.set('Authorization', `Bearer ${t}`);
  const KEYS = ['BAZAAR_API_TOKEN', 'BAZAAR_API_BASE', 'MYKET_ACCESS_TOKEN', 'MYKET_API_BASE'];

  beforeAll(async () => {
    st = await startFakeStores({ pkg: PKG, bazaarToken: 'bz-secret', bazaarHeader: 'CAFEBAZAAR-PISHKHAN-API-SECRET', myketToken: 'mk-secret' });
    Object.assign(process.env, { BAZAAR_API_TOKEN: 'bz-secret', BAZAAR_API_BASE: st.url, MYKET_ACCESS_TOKEN: 'mk-secret', MYKET_API_BASE: st.url });
    ({ app, sms, pool } = await createTestApp());
    admin = await loginAs(app, sms, pool, '09150000001', 'admin');
    user = await loginAs(app, sms, pool, '09150000002');
    other = await loginAs(app, sms, pool, '09150000003');
    const b = await A(http().post('/api/v1/admin/books'), admin).send({ title: 'کتاب نمونه‌ی فروشگاه', authors: ['نن'], narrators: ['گگ'], priceAudio: 100000, priceBundle: 150000, discountPercent: 0 }).expect(201);
    book = b.body.id;
    await A(http().post(`/api/v1/admin/books/${book}/cover`), admin).attach('file', fx('cover.png')).expect(200);
    await A(http().post(`/api/v1/admin/books/${book}/media/audio`), admin).attach('file', fx('sample.mp3')).expect(200);
    await A(http().post(`/api/v1/admin/books/${book}/media/video`), admin).attach('file', fx('sample.mp4')).expect(200);
    await mediaIdle(app);
    await A(http().post(`/api/v1/admin/books/${book}/publish`), admin).expect(200);
    planId = (await pool.query("SELECT id FROM subscription_plans WHERE code = 'monthly'")).rows[0].id;
  });
  afterAll(async () => { await pool.end(); await app.close(); await st.close(); for (const k of KEYS) delete process.env[k]; await fs.rm(process.env.STORAGE_DIR!, { recursive: true, force: true }); });

  it('نسخه‌ی مستقیم: پس از درگاه به خود اپ برمی‌گردد (avajeh://checkout/result)', async () => {
    await A(http().put(`/api/v1/cart/items/${book}`), other).send({ package: 'audio' }).expect(200);
    const co = await A(http().post('/api/v1/cart/checkout'), other).send({ client: 'app' }).expect(200);
    const page = await http().get(new URL(co.body.redirectUrl).pathname).expect(200);
    const ok = [...page.text.matchAll(/href="([^"]+)"/g)].map((m) => m[1].replace(/&amp;/g, '&'))[0];
    const cb = await http().get(ok).expect(302);
    expect(cb.headers.location).toBe(`avajeh://checkout/result?order=${co.body.orderId}`);
    expect((await A(http().get(`/api/v1/me/orders/${co.body.orderId}`), other)).body.status).toBe('paid');
    // سایت مثل قبل به وب برمی‌گردد
    const s = await A(http().post('/api/v1/subscriptions/checkout'), other).send({ planId }).expect(200);
    const page2 = await http().get(new URL(s.body.redirectUrl).pathname).expect(200);
    const fail = [...page2.text.matchAll(/href="([^"]+)"/g)].map((m) => m[1].replace(/&amp;/g, '&'))[1];
    expect((await http().get(fail).expect(302)).headers.location).toBe(`http://localhost:3000/checkout/result?order=${s.body.orderId}`);
    await A(http().post('/api/v1/cart/checkout'), other).send({ client: 'evil' }).expect(400);
  });

  it('بازار: سفارش ← SKU پله‌ی قیمت ← تأیید سمت سرور ← کتابخانه؛ تکرار تأیید امن است', async () => {
    const o = await A(http().post('/api/v1/store/orders'), user).send({ store: 'bazaar', bookId: book, package: 'audio' }).expect(201);
    expect(o.body).toMatchObject({ sku: 'book_100000', price: 100000, developerPayload: o.body.orderId });

    // خرید در بازار انجام نشده: رد
    const nf = await A(http().post('/api/v1/store/verify'), user).send({ store: 'bazaar', orderId: o.body.orderId, sku: 'book_100000', purchaseToken: 'tok-none' }).expect(403);
    expect(nf.body.message).toBe('فروشگاه این خرید را تأیید نکرد');

    // SKU ارزان‌تر از سفارش: رد
    st.buy('bazaar', { sku: 'book_50000', token: 'tok-cheap', payload: o.body.orderId });
    const cheap = await A(http().post('/api/v1/store/verify'), user).send({ store: 'bazaar', orderId: o.body.orderId, sku: 'book_50000', purchaseToken: 'tok-cheap' }).expect(400);
    expect(cheap.body.message).toBe('محصول خریداری‌شده با سفارش یکی نیست');

    // payload سفارش دیگری: رد
    st.buy('bazaar', { sku: 'book_100000', token: 'tok-wrongpayload', payload: '00000000-0000-0000-0000-000000000000' });
    await A(http().post('/api/v1/store/verify'), user).send({ store: 'bazaar', orderId: o.body.orderId, sku: 'book_100000', purchaseToken: 'tok-wrongpayload' }).expect(403);

    // قطعی فروشگاه: ۵۰۳ و سفارش هنوز باز است
    st.buy('bazaar', { sku: 'book_100000', token: 'tok-good', payload: o.body.orderId });
    st.setDown(true);
    const down = await A(http().post('/api/v1/store/verify'), user).send({ store: 'bazaar', orderId: o.body.orderId, sku: 'book_100000', purchaseToken: 'tok-good' }).expect(503);
    expect(down.body.retry).toBe(true);
    st.setDown(false);

    // کاربر دیگر نمی‌تواند سفارش را تأیید کند
    await A(http().post('/api/v1/store/verify'), other).send({ store: 'bazaar', orderId: o.body.orderId, sku: 'book_100000', purchaseToken: 'tok-good' }).expect(404);

    const ok = await A(http().post('/api/v1/store/verify'), user).send({ store: 'bazaar', orderId: o.body.orderId, sku: 'book_100000', purchaseToken: 'tok-good' }).expect(200);
    expect(ok.body).toEqual({ status: 'paid', orderId: o.body.orderId, consume: true });
    expect(st.calls.some((c) => c === `/devapi/v2/api/validate/${PKG}/inapp/book_100000/purchases/tok-good/`)).toBe(true);
    const lib = await A(http().get('/api/v1/me/library'), user).expect(200);
    expect(lib.body.map((x: any) => x.package)).toEqual(['audio']);
    const ord = await A(http().get(`/api/v1/me/orders/${o.body.orderId}`), user).expect(200);
    expect(ord.body).toMatchObject({ status: 'paid', total: 100000 });
    expect(ord.body.refId).toMatch(/^BAZAAR-/);

    // تکرار (مثلاً اپ پیش از consume بسته شد): موفق، بدون تحویل دوباره
    await A(http().post('/api/v1/store/verify'), user).send({ store: 'bazaar', orderId: o.body.orderId, sku: 'book_100000', purchaseToken: 'tok-good' }).expect(200);

    // همان توکن برای سفارش تازه: رد
    const o2 = await A(http().post('/api/v1/store/orders'), user).send({ store: 'bazaar', bookId: book, package: 'bundle' }).expect(201);
    expect(o2.body).toMatchObject({ sku: 'book_50000', price: 50000 }); // ارتقا با مابه‌التفاوت
    // همان توکن (قبلاً تحویل‌شده) با سفارش دیگر: تحویل دوباره نمی‌شود؛ پاسخ به سفارش اصلی اشاره می‌کند تا اپ مصرفش کند
    const re = await A(http().post('/api/v1/store/verify'), user).send({ store: 'bazaar', orderId: o2.body.orderId, sku: 'book_50000', purchaseToken: 'tok-good' }).expect(200);
    expect(re.body.orderId).toBe(o.body.orderId);
    expect((await A(http().get(`/api/v1/me/orders/${o2.body.orderId}`), user)).body.status).toBe('pending');
    expect((await A(http().get('/api/v1/me/library'), user)).body[0].package).toBe('audio');
    // کاربر دیگری توکن را بفرستد: رد
    const o3 = await A(http().post('/api/v1/store/orders'), other).send({ store: 'bazaar', bookId: book, package: 'bundle' }).expect(201);
    const steal = await A(http().post('/api/v1/store/verify'), other).send({ store: 'bazaar', orderId: o3.body.orderId, sku: o3.body.sku, purchaseToken: 'tok-good' }).expect(409);
    expect(steal.body.message).toBe('این خرید قبلاً برای سفارش دیگری ثبت شده است');
    // خرید دوباره‌ی همان بسته: رد
    await A(http().post('/api/v1/store/orders'), user).send({ store: 'bazaar', bookId: book, package: 'audio' }).expect(409);
  });

  it('مایکت: خرید اشتراک با SKU طرح و توکن X-Access-Token؛ سفارش بازار با مایکت تأیید نمی‌شود', async () => {
    const o = await A(http().post('/api/v1/store/orders'), other).send({ store: 'myket', planId }).expect(201);
    expect(o.body).toMatchObject({ sku: 'plan_monthly', price: 300000 });
    st.buy('myket', { sku: 'plan_monthly', token: 'mk-tok-1', payload: o.body.orderId });
    await A(http().post('/api/v1/store/verify'), other).send({ store: 'bazaar', orderId: o.body.orderId, sku: 'plan_monthly', purchaseToken: 'mk-tok-1' }).expect(404);
    await A(http().post('/api/v1/store/verify'), other).send({ store: 'myket', orderId: o.body.orderId, sku: 'plan_monthly', purchaseToken: 'mk-tok-1' }).expect(200);
    const s = await A(http().get('/api/v1/me/subscription'), other).expect(200);
    expect(s.body.active).toMatchObject({ quota: 20, remaining: 20 });
    // سفارش فروشگاهی از مسیر بازگشت درگاه قابل تأیید نیست
    const { rows: [p] } = await pool.query('SELECT id FROM payments WHERE order_id = $1', [o.body.orderId]);
    await http().get(`/api/v1/payments/callback/${p.id}`).expect(400);
  });

  it('فهرست SKUها برای مدیر؛ اعتبارسنجی ورودی', async () => {
    await A(http().get('/api/v1/admin/store/skus'), user).expect(403);
    const r = await A(http().get('/api/v1/admin/store/skus'), admin).expect(200);
    expect(r.body.enabledStores.sort()).toEqual(['bazaar', 'myket']);
    expect(r.body.plans.map((p: any) => p.sku)).toEqual(['plan_monthly', 'plan_semiannual', 'plan_annual']);
    expect(r.body.books.map((b: any) => b.sku)).toEqual(['book_50000', 'book_100000', 'book_150000']);
    await A(http().post('/api/v1/store/orders'), user).send({ store: 'googleplay', planId }).expect(400);
    await A(http().post('/api/v1/store/verify'), user).send({ store: 'bazaar', orderId: planId, sku: 'BAD SKU', purchaseToken: 'x' }).expect(400);
  });
});
