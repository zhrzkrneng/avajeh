import request from 'supertest';
import path from 'node:path';
import { promises as fs } from 'node:fs';
import { INestApplication } from '@nestjs/common';
import { Pool } from 'pg';
import { createTestApp, loginAs, mediaIdle } from './setup';
import { ConsoleSmsProvider } from '../src/auth/sms/sms.provider';

const fx = (n: string) => path.join(__dirname, 'fixtures', n);

describe('کاتالوگ و پنل ادمین', () => {
  let app: INestApplication;
  let sms: ConsoleSmsProvider;
  let pool: Pool;
  let admin: string;
  let editor: string;
  let customer: string;
  const http = () => request(app.getHttpServer());
  const A = (r: request.Test, t = admin) => r.set('Authorization', `Bearer ${t}`);
  const base = { title: 'کتاب آزمایشی', authors: ['نویسنده‌ی آزمایشی'], narrators: ['گوینده‌ی آزمایشی'], priceAudio: 100000, priceBundle: 150000 };

  beforeAll(async () => {
    ({ app, sms, pool } = await createTestApp());
    admin = await loginAs(app, sms, pool, '09130000001', 'admin');
    editor = await loginAs(app, sms, pool, '09130000002', 'editor');
    customer = await loginAs(app, sms, pool, '09130000003');
  });
  afterAll(async () => { await pool.end(); await app.close(); await fs.rm(process.env.STORAGE_DIR!, { recursive: true, force: true }); });

  it('مسیرهای ادمین برای مهمان و مشتری بسته است', async () => {
    await http().get('/api/v1/admin/books').expect(401);
    const r = await A(http().get('/api/v1/admin/books'), customer).expect(403);
    expect(r.body.message).toBe('دسترسی ندارید');
    await A(http().get('/api/v1/admin/books'), editor).expect(200);
  });

  it('دسته‌ها: ساخت، تکرار، فهرست عمومی', async () => {
    const c = await A(http().post('/api/v1/admin/categories')).send({ title: 'رمان و داستان', sortOrder: 1 }).expect(201);
    expect(c.body.slug).toBe('رمان-و-داستان');
    await A(http().post('/api/v1/admin/categories')).send({ title: 'رمان و داستان' }).expect(409);
    await A(http().post('/api/v1/admin/categories')).send({ title: 'ر' }).expect(400);
    const list = await http().get('/api/v1/categories').expect(200);
    expect(list.body.map((x: any) => x.title)).toEqual(['رمان و داستان']);
  });

  it('اعتبارسنجی کتاب با پیام فارسی', async () => {
    let r = await A(http().post('/api/v1/admin/books')).send({ ...base, priceAudio: -1 }).expect(400);
    expect(r.body.message).toBe('قیمت بسته‌ی فقط صوتی نمی‌تواند منفی باشد');
    r = await A(http().post('/api/v1/admin/books')).send({ ...base, priceBundle: 50000 }).expect(400);
    expect(r.body.message).toBe('قیمت بسته‌ی صوتی + تصویری نباید کمتر از بسته‌ی فقط صوتی باشد');
    r = await A(http().post('/api/v1/admin/books')).send({ ...base, discountPercent: 95 }).expect(400);
    expect(r.body.message).toBe('تخفیف حداکثر ۹۰ درصد است');
    r = await A(http().post('/api/v1/admin/books')).send({ ...base, categoryId: '00000000-0000-0000-0000-000000000000' }).expect(400);
    expect(r.body.message).toBe('دسته‌بندی انتخاب‌شده وجود ندارد');
  });

  it('چرخه‌ی کامل: ساخت پیش‌نویس ← بارگذاری ← انتشار ← نمایش عمومی', async () => {
    const [cat] = (await http().get('/api/v1/categories')).body;
    const created = await A(http().post('/api/v1/admin/books'), editor)
      .send({ ...base, categoryId: cat.id, publisherName: 'ناشر آزمایشی', translators: ['مترجم'], discountPercent: 20 }).expect(201);
    const id = created.body.id;
    expect(created.body).toMatchObject({ slug: 'کتاب-آزمایشی', status: 'draft', authors: ['نویسنده‌ی آزمایشی'], publisher: 'ناشر آزمایشی', audio: null, video: null });

    // پیش‌نویس در فروشگاه دیده نمی‌شود
    expect((await http().get('/api/v1/books').expect(200)).body.total).toBe(0);
    await http().get('/api/v1/books/کتاب-آزمایشی').expect(404);

    // انتشار ناقص: همه‌ی کمبودها یکجا
    const bad = await A(http().post(`/api/v1/admin/books/${id}/publish`)).expect(400);
    expect(bad.body.problems).toEqual([
      'تصویر جلد بارگذاری نشده است', 'فایل صوتی بارگذاری نشده است',
      'قیمت بسته‌ی صوتی + تصویری تعیین شده ولی فایل ویدیو بارگذاری نشده است',
    ]);

    // فایل جعلی: پسوند png ولی محتوا متن
    const fake = await A(http().post(`/api/v1/admin/books/${id}/cover`)).attach('file', Buffer.from('not an image at all, really'), 'x.png').expect(400);
    expect(fake.body.message).toBe('جلد باید تصویر JPG، PNG یا WebP باشد');
    // حجم بیش از حد (سقف تست ۱ مگابایت)
    const big = await A(http().post(`/api/v1/admin/books/${id}/cover`)).attach('file', Buffer.alloc(1.5 * 1024 * 1024, 1), 'big.png').expect(413);
    expect(big.body.message).toBe('حجم فایل بیش از حد مجاز است');
    // ویدیو به‌جای صوت
    const wrong = await A(http().post(`/api/v1/admin/books/${id}/media/audio`)).attach('file', fx('sample.mp4')).expect(400);
    expect(wrong.body.message).toBe('فایل صوتی باید MP3 یا M4A باشد');

    const cov = await A(http().post(`/api/v1/admin/books/${id}/cover`)).attach('file', fx('cover.png')).expect(200);
    expect(cov.body.coverUrl).toMatch(/^\/api\/v1\/files\/covers\/[0-9a-f-]+\.png$/);
    const img = await http().get(cov.body.coverUrl).expect(200);
    expect(img.headers['content-type']).toBe('image/png');

    const au = await A(http().post(`/api/v1/admin/books/${id}/media/audio`)).attach('file', fx('sample.mp3')).expect(200);
    expect(au.body.audio).toMatchObject({ durationSeconds: 3, sizeBytes: 12348 });
    expect(['uploaded', 'processing']).toContain(au.body.audio.status);
    const vi = await A(http().post(`/api/v1/admin/books/${id}/media/video`)).attach('file', fx('sample.mp4')).expect(200);
    expect(vi.body.video).toMatchObject({ durationSeconds: 2, quality: '240p' });

    // فایل خام فقط در پوشه‌ی private است و هیچ مسیر عمومی‌ای ندارد
    const raws = await fs.readdir(path.join(process.env.STORAGE_DIR!, 'private', 'raw'));
    expect(raws).toHaveLength(2);
    for (const f of raws) await http().get(`/api/v1/files/covers/../../private/raw/${f}`).expect(404);
    await http().get(`/api/v1/files/raw/${raws[0]}`).expect(404);

    await mediaIdle(app);
    const pub = await A(http().post(`/api/v1/admin/books/${id}/publish`)).expect(200);
    expect(pub.body.status).toBe('published');

    const list = await http().get('/api/v1/books').expect(200);
    expect(list.body.total).toBe(1);
    const card = list.body.items[0];
    expect(card).toMatchObject({ title: 'کتاب آزمایشی', priceAudio: 100000, finalPriceAudio: 80000, priceBundle: 150000, finalPriceBundle: 120000, hasVideo: true, category: { title: 'رمان و داستان' } });
    expect(JSON.stringify(list.body)).not.toMatch(/sourcePath|private|\.mp3|\.mp4/);

    const detail = await http().get(`/api/v1/books/${encodeURIComponent('کتاب-آزمایشی')}`).expect(200);
    expect(detail.body).toMatchObject({ narrators: ['گوینده‌ی آزمایشی'], translators: ['مترجم'], audio: { durationSeconds: 3 }, video: { quality: '240p' } });

    // جستجو با نام گوینده و فیلتر دسته
    expect((await http().get('/api/v1/books').query({ q: 'گوینده' })).body.total).toBe(1);
    expect((await http().get('/api/v1/books').query({ q: 'ناموجود' })).body.total).toBe(0);
    expect((await http().get('/api/v1/books').query({ category: 'رمان-و-داستان' })).body.total).toBe(1);

    // کتاب منتشرشده: حذف صوت و ویدیوی دارای قیمت بسته ممنوع
    await A(http().delete(`/api/v1/admin/books/${id}/media/audio`)).expect(400);
    await A(http().delete(`/api/v1/admin/books/${id}/media/video`)).expect(400);

    // ویرایشگر نمی‌تواند حذف کند؛ ادمین می‌تواند و فایل‌ها پاک می‌شوند
    await A(http().delete(`/api/v1/admin/books/${id}`), editor).expect(403);
    await A(http().delete(`/api/v1/admin/books/${id}`)).expect(204);
    expect(await fs.readdir(path.join(process.env.STORAGE_DIR!, 'private', 'raw'))).toHaveLength(0);
    expect(await fs.readdir(path.join(process.env.STORAGE_DIR!, 'private', 'hls'))).toHaveLength(0);
    expect(await fs.readdir(path.join(process.env.STORAGE_DIR!, 'private', 'preview'))).toHaveLength(0);
    await http().get(cov.body.coverUrl).expect(404);
  });

  it('کتاب بدون ویدیو: بسته‌ی صوتی + تصویری فروخته نمی‌شود', async () => {
    const b = await A(http().post('/api/v1/admin/books')).send({ ...base, title: 'فقط صوتی', priceBundle: null }).expect(201);
    await A(http().post(`/api/v1/admin/books/${b.body.id}/cover`)).attach('file', fx('cover.png')).expect(200);
    await A(http().post(`/api/v1/admin/books/${b.body.id}/media/audio`)).attach('file', fx('sample.mp3')).expect(200);
    await mediaIdle(app);
    await A(http().post(`/api/v1/admin/books/${b.body.id}/publish`)).expect(200);
    const d = await http().get(`/api/v1/books/${encodeURIComponent('فقط-صوتی')}`).expect(200);
    expect(d.body).toMatchObject({ hasVideo: false, priceBundle: null, finalPriceBundle: null, finalPriceAudio: 100000 });
    // افزودن قیمت بسته به کتاب منتشرشده‌ی بدون ویدیو رد می‌شود
    const r = await A(http().put(`/api/v1/admin/books/${b.body.id}`)).send({ ...base, title: 'فقط صوتی', priceBundle: 150000 }).expect(400);
    expect(r.body.message).toBe('برای قیمت بسته‌ی صوتی + تصویری، ابتدا فایل ویدیو را بارگذاری کنید');
    // خروج از انتشار
    await A(http().post(`/api/v1/admin/books/${b.body.id}/unpublish`)).expect(200);
    await http().get(`/api/v1/books/${encodeURIComponent('فقط-صوتی')}`).expect(404);
  });

  it('نامک تکراری شماره می‌گیرد؛ شناسه‌ی نامعتبر', async () => {
    const a = await A(http().post('/api/v1/admin/books')).send({ ...base, title: 'هم‌نام', priceBundle: null }).expect(201);
    const b = await A(http().post('/api/v1/admin/books')).send({ ...base, title: 'هم‌نام', priceBundle: null }).expect(201);
    expect([a.body.slug, b.body.slug]).toEqual(['هم-نام', 'هم-نام-2']);
    await A(http().get('/api/v1/admin/books/not-a-uuid')).expect(400);
    await A(http().get('/api/v1/admin/books/00000000-0000-0000-0000-000000000000')).expect(404);
  });
  it('تنظیمات عمومی برای صفحه‌ی راهنما', async () => {
    const r = await request(app.getHttpServer()).get('/api/v1/public-config').expect(200);
    expect(r.body).toEqual({ maxDownloadDevices: 3, offlineLicenseDays: 30 });
  });
});
