import request from 'supertest';
import path from 'node:path';
import { promises as fs } from 'node:fs';
import { INestApplication } from '@nestjs/common';
import { Pool } from 'pg';
import { createTestApp, loginAs, mediaIdle } from './setup';
import { ConsoleSmsProvider } from '../src/auth/sms/sms.provider';

const fx = (n: string) => path.join(__dirname, 'fixtures', n);

describe('نظرات و امتیاز', () => {
  let app: INestApplication; let sms: ConsoleSmsProvider; let pool: Pool;
  let admin: string; let editor: string; let buyer: string; let reader: string; let book: string; let slug: string;
  const http = () => request(app.getHttpServer());
  const A = (r: request.Test, t: string) => r.set('Authorization', `Bearer ${t}`);

  beforeAll(async () => {
    ({ app, sms, pool } = await createTestApp());
    admin = await loginAs(app, sms, pool, '09170000001', 'admin');
    editor = await loginAs(app, sms, pool, '09170000002', 'editor');
    buyer = await loginAs(app, sms, pool, '09170000003');
    reader = await loginAs(app, sms, pool, '09170000004');
    const b = await A(http().post('/api/v1/admin/books'), admin).send({ title: 'کتاب نمونه‌ی نظرها', authors: ['نن'], narrators: ['گگ'], priceAudio: 100000, priceBundle: null, discountPercent: 0 }).expect(201);
    book = b.body.id; slug = b.body.slug;
    await A(http().post(`/api/v1/admin/books/${book}/cover`), admin).attach('file', fx('cover.png')).expect(200);
    await A(http().post(`/api/v1/admin/books/${book}/media/audio`), admin).attach('file', fx('sample.mp3')).expect(200);
    await mediaIdle(app);
    await A(http().post(`/api/v1/admin/books/${book}/publish`), admin).expect(200);
    const buyerId = (await pool.query("SELECT id FROM users WHERE mobile = '09170000003'")).rows[0].id;
    await A(http().post(`/api/v1/admin/users/${buyerId}/gifts`), admin).send({ bookId: book, package: 'audio', reason: 'آزمون نظرها' }).expect(201);
    await A(http().patch('/api/v1/me'), buyer).send({ name: 'سارای نمونه' }).expect(200);
  });
  afterAll(async () => { await pool.end(); await app.close(); await fs.rm(process.env.STORAGE_DIR!, { recursive: true, force: true }); });

  it('ثبت نظر: اعتبارسنجی، برچسب خریدار از روی خرید واقعی، منتظر تأیید', async () => {
    await http().put(`/api/v1/me/reviews/${book}`).send({ rating: 5 }).expect(401);
    await A(http().put(`/api/v1/me/reviews/${book}`), buyer).send({ rating: 7 }).expect(400);
    await A(http().put(`/api/v1/me/reviews/${book}`), buyer).send({ body: 'بی امتیاز' }).expect(400);
    await A(http().put(`/api/v1/me/reviews/${book}`), buyer).send({ rating: 5, body: 'گوینده عالی بود' }).expect(200)
      .expect((r) => expect(r.body).toEqual({ rating: 5, body: 'گوینده عالی بود', approved: false, isBuyer: true }));
    await A(http().put(`/api/v1/me/reviews/${book}`), reader).send({ rating: 2, body: '' }).expect(200)
      .expect((r) => expect(r.body).toMatchObject({ isBuyer: false, body: null }));
    // پیش از تأیید چیزی منتشر نمی‌شود
    const pub = await http().get(`/api/v1/books/${encodeURIComponent(slug)}/reviews`).expect(200);
    expect(pub.body).toEqual({ summary: { count: 0, average: null }, items: [], page: 1 });
    expect((await A(http().get('/api/v1/admin/dashboard'), admin)).body.attention.pendingReviews).toBe(2);
  });

  it('بررسی مدیر: فقط مدیر؛ تأیید ← انتشار با نام و برچسب، بدون شماره‌ی موبایل', async () => {
    await A(http().get('/api/v1/admin/reviews'), editor).expect(403);
    const q = await A(http().get('/api/v1/admin/reviews?status=pending'), admin).expect(200);
    expect(q.body.total).toBe(2);
    for (const r of q.body.items) await A(http().patch(`/api/v1/admin/reviews/${r.id}`), admin).send({ approved: true }).expect(200);
    const pub = await http().get(`/api/v1/books/${encodeURIComponent(slug)}/reviews`).expect(200);
    expect(pub.body.summary).toEqual({ count: 2, average: 3.5 });
    const names = pub.body.items.map((i: any) => [i.name, i.isBuyer]).sort();
    expect(names).toEqual([['سارای نمونه', true], ['کاربر آواژه', false]]);
    expect(JSON.stringify(pub.body)).not.toContain('0917');
  });

  it('ویرایش نظر دوباره به صف بررسی می‌رود؛ حذف توسط کاربر و مدیر', async () => {
    await A(http().put(`/api/v1/me/reviews/${book}`), reader).send({ rating: 4, body: 'بهتر از انتظار' }).expect(200);
    expect((await http().get(`/api/v1/books/${encodeURIComponent(slug)}/reviews`)).body.summary).toEqual({ count: 1, average: 5 });
    expect((await A(http().get(`/api/v1/me/reviews/${book}`), reader)).body.review).toMatchObject({ rating: 4, approved: false });
    await A(http().delete(`/api/v1/me/reviews/${book}`), reader).expect(204);
    expect((await A(http().get(`/api/v1/me/reviews/${book}`), reader)).body.review).toBeNull();
    const q = await A(http().get('/api/v1/admin/reviews?status=approved'), admin).expect(200);
    await A(http().delete(`/api/v1/admin/reviews/${q.body.items[0].id}`), admin).expect(204);
    expect((await http().get(`/api/v1/books/${encodeURIComponent(slug)}/reviews`)).body.summary.count).toBe(0);
    await http().get('/api/v1/books/no-such-book/reviews').expect(404);
  });
});
