import request from 'supertest';
import path from 'node:path';
import { promises as fs } from 'node:fs';
import { INestApplication } from '@nestjs/common';
import { Pool } from 'pg';
import { createTestApp, loginAs, mediaIdle } from './setup';
import { ConsoleSmsProvider } from '../src/auth/sms/sms.provider';

const fx = (n: string) => path.join(__dirname, 'fixtures', n);

describe('صفحه‌ی اصلی: بخش‌ها، پرفروش‌ها و تخفیف‌دارها', () => {
  let app: INestApplication; let sms: ConsoleSmsProvider; let pool: Pool; let admin: string; let editor: string; let buyer: string;
  const http = () => request(app.getHttpServer());
  const A = (r: request.Test, t: string) => r.set('Authorization', `Bearer ${t}`);
  async function publish(title: string, discount: number) {
    const b = await A(http().post('/api/v1/admin/books'), admin).send({ title, authors: ['نن'], narrators: ['گگ'], priceAudio: 100000, discountPercent: discount }).expect(201);
    await A(http().post(`/api/v1/admin/books/${b.body.id}/cover`), admin).attach('file', fx('cover.png')).expect(200);
    await A(http().post(`/api/v1/admin/books/${b.body.id}/media/audio`), admin).attach('file', fx('sample.mp3')).expect(200);
    await mediaIdle(app);
    await A(http().post(`/api/v1/admin/books/${b.body.id}/publish`), admin).expect(200);
    return b.body.id as string;
  }

  beforeAll(async () => {
    ({ app, sms, pool } = await createTestApp());
    admin = await loginAs(app, sms, pool, '09190000001', 'admin');
    editor = await loginAs(app, sms, pool, '09190000002', 'editor');
    buyer = await loginAs(app, sms, pool, '09190000003');
  });
  afterAll(async () => { await pool.end(); await app.close(); await fs.rm(process.env.STORAGE_DIR!, { recursive: true, force: true }); });

  it('بخش‌های پیش‌فرض ساخته می‌شوند؛ مدیر ترتیب، عنوان و نمایش را تغییر می‌دهد؛ ویراستار نه', async () => {
    const pub = await http().get('/api/v1/home-blocks').expect(200);
    expect(pub.body.map((b: any) => b.kind)).toEqual(['hero', 'latest', 'bestselling', 'discounted', 'categories', 'features']);
    await A(http().get('/api/v1/admin/home-blocks'), editor).expect(403);
    const list = (await A(http().get('/api/v1/admin/home-blocks'), admin).expect(200)).body;
    const next = [list[3], list[0], list[1], list[2], list[4], list[5]].map((b: any) => ({ kind: b.kind, title: b.title, visible: b.kind !== 'features' }));
    next[0].title = 'حراج این هفته';
    await A(http().put('/api/v1/admin/home-blocks'), admin).send(next).expect(200);
    const after = await http().get('/api/v1/home-blocks').expect(200);
    expect(after.body.map((b: any) => b.kind)).toEqual(['discounted', 'hero', 'latest', 'bestselling', 'categories']);
    expect(after.body[0].title).toBe('حراج این هفته');
    await A(http().put('/api/v1/admin/home-blocks'), admin).send([{ kind: 'latest', title: 'آ', visible: true }]).expect(400);
    await A(http().put('/api/v1/admin/home-blocks'), admin).send([{ kind: 'nope', title: 'بخش', visible: true }]).expect(400);
    await A(http().put('/api/v1/admin/home-blocks'), admin).send([{ kind: 'latest', title: 'یک', visible: true }, { kind: 'latest', title: 'دو', visible: true }]).expect(400);
  });

  it('تخفیف‌دارها و پرفروش‌ها (فقط فروش واقعی، نه اهدا)', async () => {
    const plain = await publish('کتاب بی‌تخفیف', 0);
    const sale = await publish('کتاب تخفیف‌دار', 30);
    const d = await http().get('/api/v1/books?discounted=1').expect(200);
    expect(d.body.items.map((b: any) => b.id)).toEqual([sale]);
    expect((await http().get('/api/v1/books?sort=bestselling').expect(200)).body.items).toEqual([]);
    // اهدا فروش حساب نمی‌شود
    const buyerId = (await pool.query("SELECT id FROM users WHERE mobile = '09190000003'")).rows[0].id;
    await A(http().post(`/api/v1/admin/users/${buyerId}/gifts`), admin).send({ bookId: sale, package: 'audio', reason: 'آزمون' }).expect(201);
    expect((await http().get('/api/v1/books?sort=bestselling')).body.items).toEqual([]);
    // خرید واقعی با درگاه آزمایشی
    await A(http().put(`/api/v1/cart/items/${plain}`), buyer).send({ package: 'audio' }).expect(200);
    const co = await A(http().post('/api/v1/cart/checkout'), buyer).send({}).expect(200);
    const page = await http().get(new URL(co.body.redirectUrl).pathname).expect(200);
    await http().get([...page.text.matchAll(/href="([^"]+)"/g)][0][1].replace(/&amp;/g, '&')).expect(302);
    expect((await http().get('/api/v1/books?sort=bestselling')).body.items.map((b: any) => b.id)).toEqual([plain]);
    await http().get('/api/v1/books?sort=random').expect(400);
  });
});
