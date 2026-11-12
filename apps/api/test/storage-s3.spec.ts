import request from 'supertest';
import path from 'node:path';
import { promises as fs } from 'node:fs';
import { createDecipheriv } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { Pool } from 'pg';
import { createTestApp, loginAs, mediaIdle } from './setup';
import { ConsoleSmsProvider } from '../src/auth/sms/sms.provider';
import { startFakeS3 } from './fake-s3';

const fx = (n: string) => path.join(__dirname, 'fixtures', n);

describe('فضای ابری S3 و CDN', () => {
  let app: INestApplication; let sms: ConsoleSmsProvider; let pool: Pool;
  let s3: Awaited<ReturnType<typeof startFakeS3>>;
  let admin: string; let buyer: string;
  const http = () => request(app.getHttpServer());
  const A = (r: request.Test, t: string) => r.set('Authorization', `Bearer ${t}`);
  const rel = (u: string) => { const x = new URL(u); return x.pathname + x.search; };
  const bin = (r: request.Test) => r.buffer(true).parse((res, cb) => { const c: Buffer[] = []; res.on('data', (x: Buffer) => c.push(x)); res.on('end', () => cb(null, Buffer.concat(c))); });

  beforeAll(async () => {
    s3 = await startFakeS3('avajeh');
    Object.assign(process.env, { STORAGE_DRIVER: 's3', S3_ENDPOINT: s3.url, S3_BUCKET: 'avajeh', S3_ACCESS_KEY: 'test-access', S3_SECRET_KEY: 'test-secret', CDN_BASE_URL: `${s3.url}/avajeh/` });
    ({ app, sms, pool } = await createTestApp());
    admin = await loginAs(app, sms, pool, '09160000001', 'admin');
    buyer = await loginAs(app, sms, pool, '09160000002');
  });
  afterAll(async () => {
    await pool.end(); await app.close(); await s3.close();
    for (const k of ['STORAGE_DRIVER', 'S3_ENDPOINT', 'S3_BUCKET', 'S3_ACCESS_KEY', 'S3_SECRET_KEY', 'CDN_BASE_URL']) delete process.env[k];
    await fs.rm(process.env.STORAGE_DIR!, { recursive: true, force: true });
  });

  it('جلد، پیش‌نمایش و تکه‌های رمزگذاری‌شده روی CDN؛ فهرست و کلید فقط از API؛ حذف کامل', async () => {
    const b = await A(http().post('/api/v1/admin/books'), admin).send({ title: 'کتاب ابری', authors: ['نویسنده'], narrators: ['گوینده'], priceAudio: 100000, priceBundle: 150000 }).expect(201);
    const id = b.body.id;
    const cov = await A(http().post(`/api/v1/admin/books/${id}/cover`), admin).attach('file', fx('cover.png')).expect(200);
    expect(cov.body.coverUrl).toMatch(new RegExp(`^${s3.url}/avajeh/covers/[0-9a-f-]+\\.png$`));
    const coverKey = cov.body.coverUrl.split('/avajeh/')[1];
    expect(s3.objects.get(coverKey)?.type).toBe('image/png');
    expect(s3.objects.get(coverKey)?.auth).toMatch(/^AWS4-HMAC-SHA256 Credential=test-access\//); // درخواست امضاشده
    expect(await fs.readdir(path.join(process.env.STORAGE_DIR!, 'public', 'covers'))).toEqual([]);

    await A(http().post(`/api/v1/admin/books/${id}/media/audio`), admin).attach('file', fx('sample.mp3')).expect(200);
    await A(http().post(`/api/v1/admin/books/${id}/media/video`), admin).attach('file', fx('hd.mp4')).expect(200);
    await mediaIdle(app);
    await A(http().post(`/api/v1/admin/books/${id}/publish`), admin).expect(200);

    const keys = [...s3.objects.keys()];
    expect(keys.filter((k) => k.startsWith('previews/'))).toHaveLength(2);
    expect(keys.filter((k) => /^hls\/[^/]+\/seg_\d{5}\.ts$/.test(k)).length).toBeGreaterThan(0); // صوت
    expect(keys.filter((k) => /^hls\/[^/]+\/v[012]\/seg_\d{5}\.ts$/.test(k)).length).toBeGreaterThanOrEqual(3); // سه کیفیت ویدیو
    expect(keys.some((k) => /\.m3u8$|\.key$|raw|private/.test(k))).toBe(false); // نه فهرست، نه کلید، نه فایل خام
    // تکه‌ها روی دیسک سرور نمانده‌اند، فهرست‌ها مانده‌اند
    const { rows } = await pool.query('SELECT hls_path, cdn_prefix FROM media_files WHERE book_id = $1', [id]);
    for (const r of rows) {
      expect(r.cdn_prefix).toBe(`hls/${r.hls_path}`);
      const local = await fs.readdir(path.join(process.env.STORAGE_DIR!, 'private', 'hls', r.hls_path), { recursive: true });
      expect(local.some((f) => String(f).endsWith('.ts'))).toBe(false);
      expect(local.some((f) => String(f).endsWith('.m3u8'))).toBe(true);
    }

    // پیش‌نمایش عمومی به CDN هدایت می‌شود
    const pv = await http().get(`/api/v1/books/${encodeURIComponent(b.body.slug)}/preview/audio`).expect(302);
    expect(pv.headers.location).toMatch(new RegExp(`^${s3.url}/avajeh/previews/`));

    // پخش: فهرست از API، تکه از CDN، کلید از API؛ رمزگشایی درست
    await pool.query("INSERT INTO entitlements (user_id, book_id, package, source) SELECT id, $1, 'bundle', 'purchase' FROM users WHERE mobile = '09160000002'", [id]);
    for (const type of ['audio', 'video']) {
      const p = await A(http().post(`/api/v1/me/play/${id}`), buyer).send({ type }).expect(200);
      let pl = (await http().get(rel(p.body.playlistUrl)).expect(200)).text;
      if (type === 'video') pl = (await http().get(rel(pl.split('\n').find((l) => l.includes('/v/'))!)).expect(200)).text;
      const segUrl = pl.split('\n').find((l) => l.includes('seg_'))!;
      expect(segUrl.startsWith(`${s3.url}/avajeh/hls/`)).toBe(true);
      expect(segUrl).not.toContain('t='); // تکه‌ی CDN نیاز به توکن ندارد چون رمزشده است
      const key = (await bin(http().get(rel(pl.match(/URI="([^"]+)"/)![1]))).expect(200)).body as Buffer;
      const enc = Buffer.from(await (await fetch(segUrl)).arrayBuffer());
      const d = createDecipheriv('aes-128-cbc', key, Buffer.from(pl.match(/IV=0x([0-9a-f]{32})/)![1], 'hex'));
      expect(Buffer.concat([d.update(enc), d.final()])[0]).toBe(0x47);
      // مسیر قدیمی تکه از API به CDN هدایت می‌شود
      const name = segUrl.split('/').pop();
      const apiSeg = type === 'audio' ? `/api/v1/stream/${p.body.mediaId}/${name}` : `/api/v1/stream/${p.body.mediaId}/v/0/${name}`;
      expect((await http().get(`${apiSeg}?t=${encodeURIComponent(new URL(p.body.playlistUrl).searchParams.get('t')!)}`).expect(302)).headers.location).toContain('/avajeh/hls/');
    }

    // حذف کتاب: همه‌ی اشیای ابری پاک می‌شوند
    await pool.query('DELETE FROM entitlements WHERE book_id = $1', [id]);
    await A(http().delete(`/api/v1/admin/books/${id}`), admin).expect(204);
    expect([...s3.objects.keys()]).toEqual([]);
  });
});
