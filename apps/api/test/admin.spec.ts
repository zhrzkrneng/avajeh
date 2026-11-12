import request from 'supertest';
import path from 'node:path';
import { promises as fs } from 'node:fs';
import { INestApplication } from '@nestjs/common';
import { Pool } from 'pg';
import { createTestApp, loginAs, mediaIdle } from './setup';
import { ConsoleSmsProvider } from '../src/auth/sms/sms.provider';

const fx = (n: string) => path.join(__dirname, 'fixtures', n);

describe('پنل ادمین: داشبورد، سفارش‌ها، کاربران، اهدا، طرح‌ها', () => {
  let app: INestApplication; let sms: ConsoleSmsProvider; let pool: Pool;
  let admin: string; let editor: string; let buyer: string; let book: string; let buyerId: string; let planId: string;
  const http = () => request(app.getHttpServer());
  const A = (r: request.Test, t: string) => r.set('Authorization', `Bearer ${t}`);

  /** ورود با گرفتن هر دو توکن (برای آزمون باطل شدن نشست) */
  async function loginPair(mobile: string) {
    await pool.query("UPDATE otp_codes SET created_at = created_at - interval '2 minutes' WHERE mobile = $1", [mobile]);
    await http().post('/api/v1/auth/otp/request').send({ mobile }).expect(200);
    return (await http().post('/api/v1/auth/otp/verify').send({ mobile, code: sms.lastCodeFor(mobile) }).expect(200)).body as { accessToken: string; refreshToken: string };
  }
  async function payOk(redirectUrl: string) {
    const page = await http().get(new URL(redirectUrl).pathname).expect(200);
    const link = [...page.text.matchAll(/href="([^"]+)"/g)].map((m) => m[1].replace(/&amp;/g, '&'))[0];
    await http().get(link).expect(302);
  }

  beforeAll(async () => {
    ({ app, sms, pool } = await createTestApp());
    admin = await loginAs(app, sms, pool, '09160000001', 'admin');
    editor = await loginAs(app, sms, pool, '09160000002', 'editor');
    buyer = await loginAs(app, sms, pool, '09160000003');
    buyerId = (await pool.query("SELECT id FROM users WHERE mobile = '09160000003'")).rows[0].id;
    const b = await A(http().post('/api/v1/admin/books'), admin).send({ title: 'کتاب نمونه‌ی گزارش', authors: ['نن'], narrators: ['گگ'], priceAudio: 100000, priceBundle: 150000, discountPercent: 0 }).expect(201);
    book = b.body.id;
    await A(http().post(`/api/v1/admin/books/${book}/cover`), admin).attach('file', fx('cover.png')).expect(200);
    await A(http().post(`/api/v1/admin/books/${book}/media/audio`), admin).attach('file', fx('sample.mp3')).expect(200);
    await A(http().post(`/api/v1/admin/books/${book}/media/video`), admin).attach('file', fx('sample.mp4')).expect(200);
    await mediaIdle(app);
    await A(http().post(`/api/v1/admin/books/${book}/publish`), admin).expect(200);
    planId = (await pool.query("SELECT id FROM subscription_plans WHERE code = 'monthly'")).rows[0].id;
  });
  afterAll(async () => { await pool.end(); await app.close(); await fs.rm(process.env.STORAGE_DIR!, { recursive: true, force: true }); });

  it('دسترسی: فقط مدیر؛ ویراستار و مشتری ۴۰۳', async () => {
    for (const p of ['/dashboard', '/orders', '/users', '/plans', '/orders/export']) {
      await A(http().get(`/api/v1/admin${p}`), editor).expect(403);
      await A(http().get(`/api/v1/admin${p}`), buyer).expect(403);
    }
    await http().get('/api/v1/admin/dashboard').expect(401);
  });

  it('فروش در داشبورد و فهرست سفارش‌ها؛ جستجو، فیلتر، جزئیات، CSV', async () => {
    await A(http().put(`/api/v1/cart/items/${book}`), buyer).send({ package: 'audio' }).expect(200);
    const co = await A(http().post('/api/v1/cart/checkout'), buyer).send({}).expect(200);
    await payOk(co.body.redirectUrl);
    await A(http().put(`/api/v1/cart/items/${book}`), buyer).send({ package: 'bundle' }).expect(200);
    await A(http().post('/api/v1/cart/checkout'), buyer).send({ client: 'app' }).expect(200); // در انتظار می‌ماند

    const d = await A(http().get('/api/v1/admin/dashboard'), admin).expect(200);
    expect(d.body.today).toEqual({ total: 100000, orders: 1 });
    expect(d.body.last30.total).toBe(100000);
    expect(d.body.channels.find((c: any) => c.channel === 'web')).toEqual({ channel: 'web', count: 1, total: 100000 });
    expect(d.body.daily).toHaveLength(7);
    expect(d.body.daily.at(-1).total).toBe(100000);
    expect(d.body.topBooks[0]).toMatchObject({ title: 'کتاب نمونه‌ی گزارش', sold: 1, redeemed: 0 });

    const all = await A(http().get('/api/v1/admin/orders'), admin).expect(200);
    expect(all.body.total).toBe(2);
    const paid = await A(http().get('/api/v1/admin/orders?status=paid&q=۰۹۱۶۰۰۰۰۰۰۳'), admin).expect(200);
    expect(paid.body.items).toHaveLength(1);
    expect(paid.body.items[0]).toMatchObject({ mobile: '09160000003', total: 100000, channel: 'web', gifted: false, itemCount: 1 });
    expect(paid.body.items[0].refId).toMatch(/^DEV-/);
    const byRef = await A(http().get(`/api/v1/admin/orders?q=${paid.body.items[0].refId}`), admin).expect(200);
    expect(byRef.body.items.map((o: any) => o.id)).toEqual([co.body.orderId]);
    const byId = await A(http().get(`/api/v1/admin/orders?q=${co.body.orderId.slice(0, 8)}`), admin).expect(200);
    expect(byId.body.items[0].id).toBe(co.body.orderId);
    expect((await A(http().get('/api/v1/admin/orders?channel=app'), admin)).body.items[0].status).toBe('pending');
    await A(http().get('/api/v1/admin/orders?status=bogus'), admin).expect(400);

    const det = await A(http().get(`/api/v1/admin/orders/${co.body.orderId}`), admin).expect(200);
    expect(det.body).toMatchObject({ status: 'paid', total: 100000, user: { mobile: '09160000003' }, gift: null, items: [{ kind: 'audio', price: 100000, title: 'کتاب نمونه‌ی گزارش' }] });
    expect(det.body.payments[0]).toMatchObject({ gateway: 'dev', status: 'succeeded' });

    const csv = await A(http().get('/api/v1/admin/orders/export?status=paid'), admin).expect(200);
    expect(csv.headers['content-type']).toMatch(/text\/csv/);
    expect(csv.text.charCodeAt(0)).toBe(0xfeff);
    expect(csv.text).toContain(co.body.orderId);
    expect(csv.text.split('\r\n')).toHaveLength(2);
  });

  it('کاربران: جستجو و جزئیات', async () => {
    const l = await A(http().get('/api/v1/admin/users?q=0000003'), admin).expect(200);
    expect(l.body.items).toHaveLength(1);
    expect(l.body.items[0]).toMatchObject({ mobile: '09160000003', role: 'customer', purchases: 1, subscriptionUntil: null });
    expect((await A(http().get('/api/v1/admin/users?role=editor'), admin)).body.items.map((u: any) => u.mobile)).toEqual(['09160000002']);
    const u = await A(http().get(`/api/v1/admin/users/${buyerId}`), admin).expect(200);
    expect(u.body.stats).toEqual({ purchases: 1, spent: 100000 });
    expect(u.body.library).toEqual([expect.objectContaining({ title: 'کتاب نمونه‌ی گزارش', package: 'audio', source: 'purchase' })]);
    expect(u.body.orders).toHaveLength(2);
    await A(http().get('/api/v1/admin/users/00000000-0000-4000-8000-000000000000'), admin).expect(404);
  });

  it('اهدای دستی: ارتقای کتاب و اشتراک؛ در فروش شمرده نمی‌شود و در گزارش تغییرات ثبت می‌شود', async () => {
    const noReason = await A(http().post(`/api/v1/admin/users/${buyerId}/gifts`), admin).send({ bookId: book, package: 'bundle' }).expect(400);
    expect(noReason.body.message).toBeTruthy();
    await A(http().post(`/api/v1/admin/users/${buyerId}/gifts`), admin).send({ bookId: book, package: 'audio', reason: 'جبران خطا' }).expect(409); // صوتی را دارد
    const g = await A(http().post(`/api/v1/admin/users/${buyerId}/gifts`), admin).send({ bookId: book, package: 'bundle', reason: 'جبران خطای پخش' }).expect(201);
    await A(http().post(`/api/v1/admin/users/${buyerId}/gifts`), admin).send({ planId, reason: 'هدیه‌ی جشنواره' }).expect(201);
    await A(http().post(`/api/v1/admin/users/${buyerId}/gifts`), editor).send({ planId, reason: 'آزمون' }).expect(403);

    const lib = await A(http().get('/api/v1/me/library'), buyer).expect(200);
    expect(lib.body[0]).toMatchObject({ package: 'bundle', purchase: 'bundle' });
    expect((await A(http().get('/api/v1/me/subscription'), buyer)).body.active).toMatchObject({ quota: 20, remaining: 20 });

    const d = await A(http().get('/api/v1/admin/dashboard'), admin).expect(200);
    expect(d.body.today).toEqual({ total: 100000, orders: 1 }); // اهدا فروش نیست
    expect(d.body.newSubscriptions7d).toBe(0);
    expect(d.body.activeSubscribers).toBe(1);
    const gifts = await A(http().get('/api/v1/admin/orders?channel=gift'), admin).expect(200);
    expect(gifts.body.total).toBe(2);
    const det = await A(http().get(`/api/v1/admin/orders/${g.body.orderId}`), admin).expect(200);
    expect(det.body).toMatchObject({ total: 0, status: 'paid', gift: { by: '09160000001', note: 'جبران خطای پخش' }, items: [{ kind: 'upgrade', price: 0 }] });
    const u = await A(http().get(`/api/v1/admin/users/${buyerId}`), admin).expect(200);
    expect(u.body.stats.purchases).toBe(1);
    expect(u.body.audit.map((a: any) => a.action)).toEqual(['gift', 'gift']);
    expect(u.body.audit[0]).toMatchObject({ admin: '09160000001', data: expect.objectContaining({ reason: 'هدیه‌ی جشنواره' }) });
  });

  it('نقش، خروج از همه‌ی نشست‌ها، حذف دستگاه', async () => {
    const adminId = (await pool.query("SELECT id FROM users WHERE mobile = '09160000001'")).rows[0].id;
    const self = await A(http().patch(`/api/v1/admin/users/${adminId}/role`), admin).send({ role: 'customer' }).expect(400);
    expect(self.body.message).toBe('نقش خودتان را نمی‌توانید تغییر دهید');

    const t = await loginPair('09160000004');
    const uid = (await pool.query("SELECT id FROM users WHERE mobile = '09160000004'")).rows[0].id;
    await A(http().patch(`/api/v1/admin/users/${uid}/role`), admin).send({ role: 'editor' }).expect(200);
    await http().post('/api/v1/auth/refresh').send({ refreshToken: t.refreshToken }).expect(401); // نشست باطل شد
    const t2 = await loginPair('09160000004');
    await A(http().get('/api/v1/admin/categories'), t2.accessToken).expect((r) => { if (r.status === 403) throw new Error('editor role not applied'); });
    await A(http().patch(`/api/v1/admin/users/${uid}/role`), admin).send({ role: 'root' }).expect(400);

    const lo = await A(http().post(`/api/v1/admin/users/${uid}/logout-all`), admin).expect(200);
    expect(lo.body.revoked).toBe(1);
    await http().post('/api/v1/auth/refresh').send({ refreshToken: t2.refreshToken }).expect(401);

    const { rows: [dev] } = await pool.query("INSERT INTO devices (user_id, device_key, label) VALUES ($1, 'k1', 'Android · نمونه') RETURNING id", [uid]);
    const det = await A(http().get(`/api/v1/admin/users/${uid}`), admin).expect(200);
    expect(det.body.devices).toHaveLength(1);
    await A(http().delete(`/api/v1/admin/users/${buyerId}/devices/${dev.id}`), admin).expect(404); // دستگاه کاربر دیگر
    await A(http().delete(`/api/v1/admin/users/${uid}/devices/${dev.id}`), admin).expect(200);
    const after = await A(http().get(`/api/v1/admin/users/${uid}`), admin).expect(200);
    expect(after.body.devices).toHaveLength(0);
    expect(after.body.audit.map((a: any) => a.action)).toEqual(['device_removed', 'logout_all', 'role']);
  });

  it('طرح‌ها: ویرایش قیمت و سهمیه؛ اعتبارسنجی؛ اثر روی قیمت عمومی', async () => {
    const ps = await A(http().get('/api/v1/admin/plans'), admin).expect(200);
    expect(ps.body.map((p: any) => p.code)).toEqual(['monthly', 'semiannual', 'annual']);
    await A(http().patch(`/api/v1/admin/plans/${planId}`), admin).send({ price: 10 }).expect(400);
    await A(http().patch(`/api/v1/admin/plans/${planId}`), admin).send({}).expect(400);
    await A(http().patch(`/api/v1/admin/plans/${planId}`), admin).send({ price: 350000, monthlyQuota: 25 }).expect(200);
    const pub = await http().get('/api/v1/subscription-plans').expect(200);
    expect(pub.body.find((p: any) => p.code === 'monthly')).toMatchObject({ price: 350000, monthlyQuota: 25 });
    await A(http().patch(`/api/v1/admin/plans/${planId}`), admin).send({ active: false }).expect(200);
    expect((await http().get('/api/v1/subscription-plans')).body.map((p: any) => p.code)).toEqual(['semiannual', 'annual']);
    const opts = await A(http().get('/api/v1/admin/book-options?q=گزارش'), admin).expect(200);
    expect(opts.body.map((b: any) => b.title)).toEqual(['کتاب نمونه‌ی گزارش']);
  });
});

describe('خروجی CSV', () => {
  it('جلوگیری از تزریق فرمول و نقل‌قول درست', async () => {
    const { csvCell } = await import('../src/admin/admin.service');
    expect(csvCell('=HYPERLINK("x")')).toBe('"\'=HYPERLINK(""x"")"');
    expect(csvCell('+98')).toBe("'+98");
    expect(csvCell('@a')).toBe("'@a");
    expect(csvCell('کتاب، نمونه')).toBe('کتاب، نمونه');
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell(-5)).toBe('-5'); // عدد دست نمی‌خورد
    expect(csvCell(null)).toBe('');
  });
});
