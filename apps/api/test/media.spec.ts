import request from 'supertest';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { promises as fs } from 'node:fs';
import { createDecipheriv } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { Pool } from 'pg';
import { createTestApp, loginAs, mediaIdle } from './setup';
import { ConsoleSmsProvider } from '../src/auth/sms/sms.provider';
import { signStream } from '../src/media/stream-token';

const fx = (n: string) => path.join(__dirname, 'fixtures', n);
const STORAGE = () => process.env.STORAGE_DIR!;

describe('پردازش، پخش امن، پیش‌نمایش و دانلود رمزگذاری‌شده', () => {
  let app: INestApplication; let sms: ConsoleSmsProvider; let pool: Pool;
  let admin: string; let buyer: string; let stranger: string;
  let bookId: string; let slug: string; let buyerId: string;
  const http = () => request(app.getHttpServer());
  const A = (r: request.Test, t: string) => r.set('Authorization', `Bearer ${t}`);
  const rel = (u: string) => { const x = new URL(u); return x.pathname + x.search; };

  beforeAll(async () => {
    ({ app, sms, pool } = await createTestApp());
    admin = await loginAs(app, sms, pool, '09150000001', 'admin');
    buyer = await loginAs(app, sms, pool, '09150000002');
    stranger = await loginAs(app, sms, pool, '09150000003');
    buyerId = (await A(http().get('/api/v1/me'), buyer)).body.id;
    const b = await A(http().post('/api/v1/admin/books'), admin).send({ title: 'کتاب پخش', authors: ['نویسنده'], narrators: ['گوینده'], priceAudio: 100000, priceBundle: 150000, previewAudioSeconds: 10, previewVideoSeconds: 10 }).expect(201);
    bookId = b.body.id; slug = b.body.slug;
    await A(http().post(`/api/v1/admin/books/${bookId}/cover`), admin).attach('file', fx('cover.png')).expect(200);
    await A(http().post(`/api/v1/admin/books/${bookId}/media/audio`), admin).attach('file', fx('sample.mp3')).expect(200);
    await A(http().post(`/api/v1/admin/books/${bookId}/media/video`), admin).attach('file', fx('sample.mp4')).expect(200);
  });
  afterAll(async () => { await pool.end(); await app.close(); await fs.rm(STORAGE(), { recursive: true, force: true }); });

  it('انتشار پیش از پایان پردازش رد می‌شود', async () => {
    await pool.query("UPDATE media_files SET status = 'processing' WHERE book_id = $1 AND type = 'audio'", [bookId]);
    const r = await A(http().post(`/api/v1/admin/books/${bookId}/publish`), admin).expect(400);
    expect(r.body.problems).toContain('فایل صوتی هنوز در حال پردازش است؛ چند دقیقه‌ی دیگر دوباره تلاش کنید');
    await pool.query("UPDATE media_files SET status = 'uploaded' WHERE book_id = $1 AND type = 'audio'", [bookId]);
  });

  it('پردازش: HLS رمزگذاری‌شده، کلید فقط رمزشده در پایگاه داده، بدون کلید خام روی دیسک', async () => {
    const { MediaProcessorService } = await import('../src/media/media-processor.service');
    const { rows: [audio] } = await pool.query("SELECT id FROM media_files WHERE book_id = $1 AND type = 'audio'", [bookId]);
    app.get(MediaProcessorService).enqueue(audio.id);
    await mediaIdle(app);
    const { rows } = await pool.query('SELECT type, status, hls_path, preview_path, key_enc, error FROM media_files WHERE book_id = $1 ORDER BY type', [bookId]);
    expect(rows.map((r) => r.status)).toEqual(['ready', 'ready']);
    for (const r of rows) {
      expect(r.key_enc).toBeTruthy();
      // صوت: یک فهرست؛ ویدیو: فهرست اصلی + یک پوشه برای هر کیفیت (این نمونه ۲۴۰p است ← فقط یک کیفیت)
      const sub = r.type === 'video' ? 'v0' : '';
      if (r.type === 'video') expect(await fs.readdir(path.join(STORAGE(), 'private', 'hls', r.hls_path))).toEqual(['master.m3u8', 'v0']);
      const files = await fs.readdir(path.join(STORAGE(), 'private', 'hls', r.hls_path, sub));
      expect(files).toContain('index.m3u8');
      expect(files.filter((f) => f.endsWith('.ts')).length).toBeGreaterThan(0);
      expect(files.some((f) => f.endsWith('.key'))).toBe(false);
      const pl = await fs.readFile(path.join(STORAGE(), 'private', 'hls', r.hls_path, sub, 'index.m3u8'), 'utf8');
      expect(pl).toMatch(/#EXT-X-KEY:METHOD=AES-128,URI="avajeh-key",IV=0x[0-9a-f]{32}/);
    }
    expect((await fs.readdir(path.join(STORAGE(), 'private', 'tmp'))).filter((f) => f.includes('key'))).toEqual([]);
    // تکه‌ی رمزگذاری‌شده ساختار MPEG-TS ندارد (بایت همگام‌سازی 0x47 در هر ۱۸۸ بایت)
    const dir = path.join(STORAGE(), 'private', 'hls', rows.find((r) => r.type === 'audio')!.hls_path);
    const seg = await fs.readFile(path.join(dir, (await fs.readdir(dir)).find((f) => f.endsWith('.ts'))!));
    let sync = 0; for (let i = 0; i < seg.length; i += 188) if (seg[i] === 0x47) sync++;
    expect(sync / Math.ceil(seg.length / 188)).toBeLessThan(0.2);
    await A(http().post(`/api/v1/admin/books/${bookId}/publish`), admin).expect(200);
  });

  it('پیش‌نمایش عمومی کوتاه و بدون نیاز به ورود', async () => {
    const d = await http().get(`/api/v1/books/${encodeURIComponent(slug)}`).expect(200);
    expect(d.body.audio.hasPreview).toBe(true);
    expect(d.body.video.hasPreview).toBe(true);
    const a = await http().get(`/api/v1/books/${encodeURIComponent(slug)}/preview/audio`).buffer(true).parse((res, cb) => { const c: Buffer[] = []; res.on('data', (x: Buffer) => c.push(x)); res.on('end', () => cb(null, Buffer.concat(c))); }).expect(200);
    expect(a.headers['content-type']).toBe('audio/mp4');
    const tmp = path.join(STORAGE(), 'pv.m4a'); await fs.writeFile(tmp, a.body);
    const dur = Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', tmp]).toString());
    expect(dur).toBeLessThanOrEqual(3.2); // نمونه ۳ ثانیه است و پیش‌نمایش نمی‌تواند بلندتر باشد
    await http().get(`/api/v1/books/${encodeURIComponent(slug)}/preview/video`).expect(200);
    await http().get(`/api/v1/books/${encodeURIComponent(slug)}/preview/other`).expect(404);
  });

  it('پخش بدون دسترسی رد می‌شود؛ خریدار صوت را پخش و رمزگشایی می‌کند ولی ویدیو را نه', async () => {
    await http().post(`/api/v1/me/play/${bookId}`).send({ type: 'audio' }).expect(401);
    await A(http().post(`/api/v1/me/play/${bookId}`), stranger).send({ type: 'audio' }).expect(403);
    await pool.query("INSERT INTO entitlements (user_id, book_id, package, source) VALUES ($1, $2, 'audio', 'purchase')", [buyerId, bookId]);
    const v = await A(http().post(`/api/v1/me/play/${bookId}`), buyer).send({ type: 'video' }).expect(403);
    expect(v.body.message).toBe('ویدیوی این کتاب برای شما باز نیست');

    const p = await A(http().post(`/api/v1/me/play/${bookId}`), buyer).send({ type: 'audio' }).expect(200);
    expect(p.body).toMatchObject({ position: 0, durationSeconds: 3 });
    const pl = await http().get(rel(p.body.playlistUrl)).expect(200);
    expect(pl.headers['content-type']).toContain('mpegurl');
    expect(pl.text).not.toContain('avajeh-key');
    const keyUrl = pl.text.match(/URI="([^"]+)"/)![1];
    const iv = Buffer.from(pl.text.match(/IV=0x([0-9a-f]{32})/)![1], 'hex');
    const segUrl = pl.text.split('\n').find((l) => l.includes('/seg_'))!;
    const key = await http().get(rel(keyUrl)).buffer(true).parse((res, cb) => { const c: Buffer[] = []; res.on('data', (x: Buffer) => c.push(x)); res.on('end', () => cb(null, Buffer.concat(c))); }).expect(200);
    expect(key.headers['cache-control']).toContain('no-store');
    expect(key.body.length).toBe(16);
    const seg = await http().get(rel(segUrl)).buffer(true).parse((res, cb) => { const c: Buffer[] = []; res.on('data', (x: Buffer) => c.push(x)); res.on('end', () => cb(null, Buffer.concat(c))); }).expect(200);
    const d = createDecipheriv('aes-128-cbc', key.body, iv);
    const plain = Buffer.concat([d.update(seg.body), d.final()]);
    expect(plain[0]).toBe(0x47);
    expect(plain[188]).toBe(0x47);

    // ذخیره و بازیابی محل توقف
    await A(http().put(`/api/v1/me/progress/${p.body.mediaId}`), buyer).send({ position: 2.4 }).expect(204);
    await A(http().put(`/api/v1/me/progress/${p.body.mediaId}`), stranger).send({ position: 1 }).expect(403);
    expect((await A(http().post(`/api/v1/me/play/${bookId}`), buyer).send({ type: 'audio' })).body.position).toBe(2);

    // «ادامه‌ی شنیدن»: شروع‌نشده (کمتر از ۵ ثانیه) و تمام‌شده نمایش داده نمی‌شوند؛ کاربر بی‌دسترسی چیزی نمی‌بیند
    expect((await A(http().get('/api/v1/me/continue'), buyer).expect(200)).body).toEqual([]);
    await pool.query('UPDATE media_files SET duration_seconds = 600 WHERE id = $1', [p.body.mediaId]); // فایل نمونه چند ثانیه است
    await A(http().put(`/api/v1/me/progress/${p.body.mediaId}`), buyer).send({ position: 150 }).expect(204);
    const cont = await A(http().get('/api/v1/me/continue'), buyer).expect(200);
    expect(cont.body).toEqual([expect.objectContaining({ bookId, type: 'audio', position: 150, duration: 600, percent: 25 })]);
    expect(cont.body[0].coverUrl).toBeTruthy();
    expect((await A(http().get('/api/v1/me/continue'), stranger).expect(200)).body).toEqual([]);
    await A(http().put(`/api/v1/me/progress/${p.body.mediaId}`), buyer).send({ position: 590 }).expect(204);
    expect((await A(http().get('/api/v1/me/continue'), buyer)).body).toEqual([]);
    await http().get('/api/v1/me/continue').expect(401);

    // توکن‌های دستکاری‌شده، منقضی یا مال فایل دیگر
    const t = new URL(p.body.playlistUrl).searchParams.get('t')!;
    const mid = p.body.mediaId;
    await http().get(`/api/v1/stream/${mid}/key?t=${t.slice(0, -2)}xx`).expect(403);
    await http().get(`/api/v1/stream/${mid}/key`).expect(403);
    const expired = signStream(`${process.env.JWT_SECRET}:stream`, { u: buyerId, m: mid, p: 'play', e: Math.floor(Date.now() / 1000) - 5 });
    await http().get(`/api/v1/stream/${mid}/index.m3u8?t=${encodeURIComponent(expired)}`).expect(403);
    const { rows: [video] } = await pool.query("SELECT id FROM media_files WHERE book_id = $1 AND type = 'video'", [bookId]);
    await http().get(`/api/v1/stream/${video.id}/key?t=${encodeURIComponent(t)}`).expect(403);
    await http().get(`/api/v1/stream/${mid}/..%2F..%2Fraw?t=${encodeURIComponent(t)}`).expect(404);
    // توکن ساختگی برای ویدیو با امضای درست ولی بدون دسترسی: کلید داده نمی‌شود
    const forged = signStream(`${process.env.JWT_SECRET}:stream`, { u: buyerId, m: video.id, p: 'play', e: Math.floor(Date.now() / 1000) + 60 });
    await http().get(`/api/v1/stream/${video.id}/key?t=${encodeURIComponent(forged)}`).expect(403);

    // پایان دسترسی: لینک پخش هنوز معتبر است ولی کلید دیگر داده نمی‌شود
    await pool.query("UPDATE entitlements SET expires_at = now() - interval '1 second' WHERE user_id = $1", [buyerId]);
    const cut = await http().get(rel(keyUrl)).expect(403);
    expect(cut.body.message).toBe('دسترسی شما به این کتاب پایان یافته است');
    await pool.query('UPDATE entitlements SET expires_at = NULL WHERE user_id = $1', [buyerId]);
  });

  it('دانلود آفلاین: سقف ۳ دستگاه، مجوز با تاریخ انقضا، حذف دستگاه', async () => {
    const dl = (deviceKey: string) => A(http().post(`/api/v1/me/downloads/${bookId}`), buyer).send({ type: 'audio', deviceKey, label: 'مرورگر آزمایشی' });
    const r1 = await dl('device-aaaaaaaaaaaaaaaa').expect(200);
    const days = (new Date(r1.body.licenseExpiresAt).getTime() - Date.now()) / 86400_000;
    expect(Math.round(days)).toBe(30);
    expect((await http().get(rel(r1.body.playlistUrl))).status).toBe(200);
    await dl('device-aaaaaaaaaaaaaaaa').expect(200); // همان دستگاه دوباره
    await dl('device-bbbbbbbbbbbbbbbb').expect(200);
    await dl('device-cccccccccccccccc').expect(200);
    const over = await dl('device-dddddddddddddddd').expect(403);
    expect(over.body.message).toContain('حداکثر ۳ دستگاه');
    await A(http().post(`/api/v1/me/downloads/${bookId}`), buyer).send({ type: 'audio', deviceKey: 'bad key!' }).expect(400);
    await A(http().post(`/api/v1/me/downloads/${bookId}`), stranger).send({ type: 'audio', deviceKey: 'device-eeeeeeeeeeeeeeee' }).expect(403);
    const devs = (await A(http().get('/api/v1/me/devices'), buyer).expect(200)).body;
    expect(devs).toHaveLength(3);
    await A(http().delete(`/api/v1/me/devices/${devs[0].id}`), stranger).expect(404);
    await A(http().delete(`/api/v1/me/devices/${devs[0].id}`), buyer).expect(204);
    await dl('device-dddddddddddddddd').expect(200);

    // مجوز اشتراکی حداکثر تا پایان اشتراک
    const subUser = await loginAs(app, sms, pool, '09150000004');
    const subId = (await A(http().get('/api/v1/me'), subUser)).body.id;
    await pool.query("INSERT INTO entitlements (user_id, book_id, package, source, expires_at) VALUES ($1, $2, 'bundle', 'subscription', now() + interval '5 days')", [subId, bookId]);
    const s = await A(http().post(`/api/v1/me/downloads/${bookId}`), subUser).send({ type: 'video', deviceKey: 'device-ffffffffffffffff' }).expect(200);
    expect(Math.round((new Date(s.body.licenseExpiresAt).getTime() - Date.now()) / 86400_000)).toBe(5);
  });

  it('جایگزینی فایل: پردازش دوباره و پاک شدن خروجی قبلی', async () => {
    const { rows: [before] } = await pool.query("SELECT hls_path, preview_path FROM media_files WHERE book_id = $1 AND type = 'audio'", [bookId]);
    await A(http().post(`/api/v1/admin/books/${bookId}/media/audio`), admin).attach('file', fx('sample.mp3')).expect(200);
    await fs.access(path.join(STORAGE(), 'private', 'hls', before.hls_path)).then(() => { throw new Error('پوشه‌ی قبلی باید پاک شود'); }, () => undefined);
    await mediaIdle(app);
    const { rows: [after] } = await pool.query("SELECT status, hls_path FROM media_files WHERE book_id = $1 AND type = 'audio'", [bookId]);
    expect(after.status).toBe('ready');
    expect(after.hls_path).not.toBe(before.hls_path);
    expect((await fs.readdir(path.join(STORAGE(), 'private', 'preview'))).filter((f) => f === before.preview_path)).toEqual([]);
  });

  it('ویدیوی ۷۲۰p: سه کیفیت با یک کلید، فهرست اصلی بازنویسی‌شده و دانلود با ۴۸۰p', async () => {
    const b = await A(http().post('/api/v1/admin/books'), admin).send({ title: 'کتاب HD', authors: ['نویسنده'], narrators: ['گوینده'], priceAudio: 100000, priceBundle: 150000 }).expect(201);
    await A(http().post(`/api/v1/admin/books/${b.body.id}/cover`), admin).attach('file', fx('cover.png')).expect(200);
    await A(http().post(`/api/v1/admin/books/${b.body.id}/media/audio`), admin).attach('file', fx('sample.mp3')).expect(200);
    await A(http().post(`/api/v1/admin/books/${b.body.id}/media/video`), admin).attach('file', fx('hd.mp4')).expect(200);
    await mediaIdle(app);
    const adminView = (await A(http().get(`/api/v1/admin/books/${b.body.id}`), admin)).body;
    expect(adminView.video).toMatchObject({ status: 'ready', quality: '360p، 480p، 720p' });
    await A(http().post(`/api/v1/admin/books/${b.body.id}/publish`), admin).expect(200);
    await pool.query("INSERT INTO entitlements (user_id, book_id, package, source) VALUES ($1, $2, 'bundle', 'purchase')", [buyerId, b.body.id]);

    const p = await A(http().post(`/api/v1/me/play/${b.body.id}`), buyer).send({ type: 'video' }).expect(200);
    const master = (await http().get(rel(p.body.playlistUrl)).expect(200)).text;
    expect(master).toContain('#EXT-X-STREAM-INF');
    const variants = master.split('\n').filter((l) => l.includes('/v/'));
    expect(variants).toHaveLength(3);
    expect(master.match(/RESOLUTION=\d+x(\d+)/g)!.map((r) => r.split('x')[1]).sort()).toEqual(['360', '480', '720']);
    expect(variants.every((v) => v.includes('?t='))).toBe(true);

    const bin = (r: request.Test) => r.buffer(true).parse((res, cb) => { const c: Buffer[] = []; res.on('data', (x: Buffer) => c.push(x)); res.on('end', () => cb(null, Buffer.concat(c))); });
    const keys = new Set<string>();
    for (const v of variants) {
      const vp = (await http().get(rel(v)).expect(200)).text;
      const keyUrl = vp.match(/URI="([^"]+)"/)![1];
      const iv = Buffer.from(vp.match(/IV=0x([0-9a-f]{32})/)![1], 'hex');
      const key = (await bin(http().get(rel(keyUrl))).expect(200)).body as Buffer;
      keys.add(key.toString('hex'));
      const seg = (await bin(http().get(rel(vp.split('\n').find((l) => l.includes('/seg_'))!))).expect(200)).body as Buffer;
      const d = createDecipheriv('aes-128-cbc', key, iv);
      const plain = Buffer.concat([d.update(seg), d.final()]);
      expect(plain[0]).toBe(0x47);
    }
    expect(keys.size).toBe(1); // همه‌ی کیفیت‌ها یک کلید
    await http().get(`/api/v1/stream/${p.body.mediaId}/v/9/index.m3u8?t=${new URL(p.body.playlistUrl).searchParams.get('t')}`).expect(404);

    const dl = await A(http().post(`/api/v1/me/downloads/${b.body.id}`), buyer).send({ type: 'video', deviceKey: 'device-dddddddddddddddd' }).expect(200);
    expect(dl.body.quality).toBe('480p');
    expect(dl.body.playlistUrl).toMatch(/\/v\/1\/index\.m3u8\?t=/);
    const dlp = (await http().get(rel(dl.body.playlistUrl)).expect(200)).text;
    expect(dlp).toContain('#EXT-X-KEY');
    expect(dlp).not.toContain('#EXT-X-STREAM-INF');
  });
});
