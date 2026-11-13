import request from 'supertest';
import { promises as fs } from 'node:fs';
import { INestApplication } from '@nestjs/common';
import { Pool } from 'pg';
import { createTestApp, loginAs } from './setup';
import { ConsoleSmsProvider } from '../src/auth/sms/sms.provider';

describe('مدیریت نویسندگان، گویندگان و ناشران', () => {
  let app: INestApplication; let sms: ConsoleSmsProvider; let pool: Pool; let admin: string; let editor: string; let user: string;
  let b1: string; let b2: string;
  const http = () => request(app.getHttpServer());
  const A = (r: request.Test, t: string) => r.set('Authorization', `Bearer ${t}`);

  beforeAll(async () => {
    ({ app, sms, pool } = await createTestApp());
    admin = await loginAs(app, sms, pool, '09180000001', 'admin');
    editor = await loginAs(app, sms, pool, '09180000002', 'editor');
    user = await loginAs(app, sms, pool, '09180000003');
    b1 = (await A(http().post('/api/v1/admin/books'), admin).send({ title: 'کتاب یک', authors: ['نویسنده‌ی نمونه'], narrators: ['گوینده‌ی نمونه'], publisherName: 'نشر نمونه', priceAudio: 50000 }).expect(201)).body.id;
    // غلط تایپی: «گوینده نمونه» بدون «ی» و ناشر با نام دیگر
    b2 = (await A(http().post('/api/v1/admin/books'), admin).send({ title: 'کتاب دو', authors: ['نویسنده‌ی نمونه'], narrators: ['گوینده نمونه', 'گوینده‌ی نمونه'], publisherName: 'انتشارات نمونه', priceAudio: 50000 }).expect(201)).body.id;
  });
  afterAll(async () => { await pool.end(); await app.close(); await fs.rm(process.env.STORAGE_DIR!, { recursive: true, force: true }).catch(() => undefined); });

  it('دسترسی: مدیر و ویراستار؛ مشتری ۴۰۳', async () => {
    await A(http().get('/api/v1/admin/people'), user).expect(403);
    await A(http().get('/api/v1/admin/people'), editor).expect(200);
    await A(http().get('/api/v1/admin/publishers'), editor).expect(200);
  });

  it('فهرست با تعداد کتاب و نقش؛ جستجو', async () => {
    const l = await A(http().get('/api/v1/admin/people'), admin).expect(200);
    const byName = Object.fromEntries(l.body.map((p: any) => [p.name, p]));
    expect(byName['نویسنده‌ی نمونه']).toMatchObject({ books: 2, roles: ['author'] });
    expect(byName['گوینده‌ی نمونه'].books).toBe(2);
    expect(byName['گوینده نمونه'].books).toBe(1);
    expect((await A(http().get(`/api/v1/admin/people?q=${encodeURIComponent('نویسنده')}`), admin)).body).toHaveLength(1);
  });

  it('تغییر نام به نام موجود = ادغام، بدون نقش تکراری در کتابی که هر دو را داشت', async () => {
    const l = await A(http().get('/api/v1/admin/people'), admin).expect(200);
    const typo = l.body.find((p: any) => p.name === 'گوینده نمونه');
    const r = await A(http().patch(`/api/v1/admin/people/${typo.id}`), editor).send({ name: 'گوینده‌ی نمونه' }).expect(200);
    expect(r.body.merged).toBe(true);
    const book2 = await A(http().get(`/api/v1/admin/books/${b2}`), admin).expect(200);
    expect(book2.body.narrators).toEqual(['گوینده‌ی نمونه']);
    const after = await A(http().get('/api/v1/admin/people'), admin).expect(200);
    expect(after.body.map((p: any) => p.name).sort()).toEqual(['نویسنده‌ی نمونه', 'گوینده‌ی نمونه'].sort());
    // تغییر نام ساده
    const author = after.body.find((p: any) => p.name === 'نویسنده‌ی نمونه');
    expect((await A(http().patch(`/api/v1/admin/people/${author.id}`), admin).send({ name: 'نویسنده‌ی اصلاح‌شده' }).expect(200)).body.merged).toBe(false);
    expect((await A(http().get(`/api/v1/admin/books/${b1}`), admin)).body.authors).toEqual(['نویسنده‌ی اصلاح‌شده']);
    await A(http().patch(`/api/v1/admin/people/${author.id}`), admin).send({ name: 'ن' }).expect(400);
  });

  it('حذف: فقط نام‌های بی‌استفاده', async () => {
    const used = (await A(http().get('/api/v1/admin/people'), admin)).body[0];
    const r = await A(http().delete(`/api/v1/admin/people/${used.id}`), admin).expect(409);
    expect(r.body.message).toMatch(/استفاده شده/);
    const { rows: [lonely] } = await pool.query("INSERT INTO people (name) VALUES ('نام بی‌استفاده') RETURNING id");
    await A(http().delete(`/api/v1/admin/people/${lonely.id}`), admin).expect(204);
  });

  it('ناشران: ادغام و حذف', async () => {
    const l = await A(http().get('/api/v1/admin/publishers'), admin).expect(200);
    expect(l.body.map((p: any) => [p.name, p.books]).sort()).toEqual([['انتشارات نمونه', 1], ['نشر نمونه', 1]]);
    const other = l.body.find((p: any) => p.name === 'انتشارات نمونه');
    expect((await A(http().patch(`/api/v1/admin/publishers/${other.id}`), admin).send({ name: 'نشر نمونه' }).expect(200)).body.merged).toBe(true);
    expect((await A(http().get(`/api/v1/admin/books/${b2}`), admin)).body.publisher).toBe('نشر نمونه');
    const left = (await A(http().get('/api/v1/admin/publishers'), admin)).body;
    expect(left).toEqual([expect.objectContaining({ name: 'نشر نمونه', books: 2 })]);
    await A(http().delete(`/api/v1/admin/publishers/${left[0].id}`), admin).expect(409);
  });
});
