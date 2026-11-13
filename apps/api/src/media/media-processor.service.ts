import { Inject, Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { execFile } from 'node:child_process';
import { promises as fs } from 'node:fs';
import { randomBytes, randomUUID } from 'node:crypto';
import path from 'node:path';
import { eq, inArray } from 'drizzle-orm';
import { DB, Database } from '../db/database';
import { books, mediaFiles } from '../db/schema';
import { ENV, Env } from '../config/env';
import { StorageService } from '../storage/storage.service';
import { probeMedia } from '../storage/probe';
import { encryptKey } from './key-crypto';

export const KEY_URI_PLACEHOLDER = 'avajeh-key';

async function removeLocalSegments(dir: string): Promise<void> {
  for (const e of await fs.readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) await removeLocalSegments(full);
    else if (e.name.endsWith('.ts')) await fs.rm(full, { force: true });
  }
}

export interface Rendition { height: number; bitrate: string; maxrate: string; bufsize: string }
const LADDER: Rendition[] = [
  { height: 360, bitrate: '700k', maxrate: '750k', bufsize: '1400k' },
  { height: 480, bitrate: '1200k', maxrate: '1300k', bufsize: '2400k' },
  { height: 720, bitrate: '2500k', maxrate: '2700k', bufsize: '5000k' },
];
/** کیفیت‌های قابل ساخت: هیچ کیفیتی بزرگ‌تر از منبع ساخته نمی‌شود؛ منبع کوچک‌تر از ۳۶۰p با ارتفاع خودش. */
export function videoLadder(sourceHeight: number | null): Rendition[] {
  const h = sourceHeight ?? 720;
  const fit = LADDER.filter((r) => r.height <= h);
  if (fit.length) return fit;
  const even = Math.max(2, h - (h % 2));
  return [{ ...LADDER[0], height: even }];
}

function run(args: string[], timeoutMs: number): Promise<void> {
  return new Promise((resolve, reject) => {
    execFile('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { timeout: timeoutMs, maxBuffer: 8 * 1024 * 1024 }, (err, _o, stderr) => {
      if (err) reject(new Error(`ffmpeg: ${String(stderr || err.message).slice(-500)}`)); else resolve();
    });
  });
}

/**
 * صف پردازش در همان فرایند (هم‌زمانی ۱). کار: تبدیل فایل خام به HLS رمزگذاری‌شده‌ی AES-128 و ساخت پیش‌نمایش.
 * پس از راه‌اندازی دوباره‌ی سرور، فایل‌های نیمه‌کاره دوباره در صف قرار می‌گیرند.
 * (در مقیاس بزرگ، این صف به یک صف جدا مثل BullMQ روی Redis منتقل می‌شود.)
 */
@Injectable()
export class MediaProcessorService implements OnApplicationBootstrap {
  private readonly logger = new Logger('Media');
  private queue: { mediaId: string; previewOnly: boolean }[] = [];
  private running = false;
  private idleWaiters: (() => void)[] = [];

  constructor(@Inject(DB) private readonly db: Database, @Inject(ENV) private readonly env: Env, private readonly storage: StorageService) {}

  async onApplicationBootstrap() {
    const pending = await this.db.select({ id: mediaFiles.id }).from(mediaFiles).where(inArray(mediaFiles.status, ['uploaded', 'processing']));
    pending.forEach((m) => this.enqueue(m.id));
  }

  enqueue(mediaId: string, previewOnly = false) {
    if (!this.queue.some((q) => q.mediaId === mediaId && q.previewOnly === previewOnly)) this.queue.push({ mediaId, previewOnly });
    void this.drain();
  }

  /** برای تست‌ها: صبر تا خالی شدن صف */
  idle(): Promise<void> {
    if (!this.running && this.queue.length === 0) return Promise.resolve();
    return new Promise((r) => this.idleWaiters.push(r));
  }

  private async drain() {
    if (this.running) return;
    this.running = true;
    try {
      while (this.queue.length) {
        const job = this.queue.shift()!;
        try { await this.process(job.mediaId, job.previewOnly); }
        catch (e) { this.logger.error(`پردازش ${job.mediaId} ناموفق: ${(e as Error).message}`); }
      }
    } finally {
      this.running = false;
      this.idleWaiters.splice(0).forEach((r) => r());
    }
  }

  private async process(mediaId: string, previewOnly: boolean) {
    const [row] = await this.db.select({ m: mediaFiles, pa: books.previewAudioSeconds, pv: books.previewVideoSeconds })
      .from(mediaFiles).innerJoin(books, eq(books.id, mediaFiles.bookId)).where(eq(mediaFiles.id, mediaId)).limit(1);
    if (!row) return; // در این فاصله حذف شده
    const m = row.m;
    const src = this.storage.rawPath(m.sourcePath);
    const isVideo = m.type === 'video';
    const previewSeconds = isVideo ? row.pv : row.pa;
    if (!previewOnly) await this.db.update(mediaFiles).set({ status: 'processing', error: null }).where(eq(mediaFiles.id, mediaId));

    const previewName = `${mediaId}-${randomUUID().slice(0, 8)}.${isVideo ? 'mp4' : 'm4a'}`;
    const previewArgs = isVideo
      ? ['-i', src, '-t', String(previewSeconds), '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '26', '-vf', "scale=-2:'min(480,ih)'", '-c:a', 'aac', '-b:a', '96k', '-movflags', '+faststart', this.storage.previewPath(previewName)]
      : ['-i', src, '-t', String(previewSeconds), '-vn', '-c:a', 'aac', '-b:a', '96k', '-movflags', '+faststart', this.storage.previewPath(previewName)];

    try {
      if (previewOnly) {
        await run(previewArgs, 10 * 60_000);
        if (this.storage.remote.enabled) {
          await this.storage.remote.putFile(`previews/${previewName}`, this.storage.previewPath(previewName), isVideo ? 'video/mp4' : 'audio/mp4', 'public, max-age=86400');
          await fs.rm(this.storage.previewPath(previewName), { force: true });
        }
        await this.db.update(mediaFiles).set({ previewPath: previewName, updatedAt: new Date() }).where(eq(mediaFiles.id, mediaId));
        await this.storage.removePreview(m.previewPath);
        return;
      }
      const dirName = `${mediaId}-${randomUUID().slice(0, 8)}`;
      const dir = this.storage.hlsPath(dirName);
      await fs.mkdir(dir, { recursive: true });
      const probeSrc = await probeMedia(src);
      // اگر ffprobe روی سرور کار نکند (نصب نشده یا اجازه‌ی اجرا ندارد)، با پیام روشن متوقف می‌شویم
      if (probeSrc.durationSeconds == null) throw new Error('ffprobe نتوانست فایل را بخواند؛ نصب ffmpeg/ffprobe و اجازه‌ی اجرای آن‌ها را روی سرور بررسی کنید');
      const key = randomBytes(16);
      const keyFile = path.join(this.storage.tmpDir, `${randomUUID()}.key`);
      const infoFile = `${keyFile}info`;
      await fs.writeFile(keyFile, key, { mode: 0o600 });
      await fs.writeFile(infoFile, `${KEY_URI_PLACEHOLDER}\n${keyFile}\n${randomBytes(16).toString('hex')}\n`, { mode: 0o600 });
      try {
        if (isVideo) {
          // چند کیفیت (ABR): فقط کیفیت‌هایی که از منبع بزرگ‌تر نیستند؛ همه با همان کلید رمز می‌شوند
          const ladder = videoLadder(probeSrc.height);
          await Promise.all(ladder.map((_, i) => fs.mkdir(path.join(dir, `v${i}`), { recursive: true })));
          const split = `[0:v]split=${ladder.length}${ladder.map((_, i) => `[s${i}]`).join('')};` + ladder.map((r, i) => `[s${i}]scale=-2:${r.height}[o${i}]`).join(';');
          // صدا فقط وقتی نگاشت می‌شود که probe آن را دیده باشد؛ وگرنه var_stream_map با نگاشت‌ها نمی‌خواند و ffmpeg خطای مبهم می‌دهد
          const maps = ladder.flatMap((_, i) => ['-map', `[o${i}]`, ...(probeSrc.hasAudio ? ['-map', '0:a:0'] : [])]);
          const rates = ladder.flatMap((r, i) => [`-b:v:${i}`, r.bitrate, `-maxrate:v:${i}`, r.maxrate, `-bufsize:v:${i}`, r.bufsize]);
          await run(['-i', src, '-filter_complex', split, ...maps, '-c:v', 'libx264', '-preset', 'veryfast', '-g', '48', '-sc_threshold', '0', ...rates, '-c:a', 'aac', '-b:a', '128k', '-ac', '2',
            '-f', 'hls', '-hls_time', '6', '-hls_playlist_type', 'vod', '-hls_key_info_file', infoFile,
            '-hls_segment_filename', path.join(dir, 'v%v', 'seg_%05d.ts'), '-master_pl_name', 'master.m3u8',
            '-var_stream_map', ladder.map((_, i) => (probeSrc.hasAudio ? `v:${i},a:${i}` : `v:${i}`)).join(' '), path.join(dir, 'v%v', 'index.m3u8')], 6 * 3600_000);
        } else {
          await run(['-i', src, '-vn', '-c:a', 'aac', '-b:a', '96k', '-hls_time', '10', '-f', 'hls', '-hls_playlist_type', 'vod', '-hls_key_info_file', infoFile, '-hls_segment_filename', path.join(dir, 'seg_%05d.ts'), path.join(dir, 'index.m3u8')], 6 * 3600_000);
        }
      } finally {
        await Promise.all([fs.rm(keyFile, { force: true }), fs.rm(infoFile, { force: true })]); // کلید خام روی دیسک نمی‌ماند
      }
      await run(previewArgs, 10 * 60_000);
      const probe = probeSrc;
      // اگر در این فاصله فایل جایگزین یا حذف شده باشد، خروجی کهنه را دور می‌ریزیم
      const [still] = await this.db.select({ sourcePath: mediaFiles.sourcePath, hlsPath: mediaFiles.hlsPath, previewPath: mediaFiles.previewPath }).from(mediaFiles).where(eq(mediaFiles.id, mediaId)).limit(1);
      if (!still || still.sourcePath !== m.sourcePath) { await this.storage.removeHls(dirName); await this.storage.removePreview(previewName); return; }
      // فضای ابری: تکه‌های رمزگذاری‌شده و پیش‌نمایش بارگذاری و از دیسک پاک می‌شوند؛ فهرست‌های پخش روی سرور می‌مانند
      let cdnPrefix: string | null = null;
      if (this.storage.remote.enabled) {
        const n = await this.storage.remote.putSegments(dir, `hls/${dirName}`);
        await this.storage.remote.putFile(`previews/${previewName}`, this.storage.previewPath(previewName), isVideo ? 'video/mp4' : 'audio/mp4', 'public, max-age=86400');
        await removeLocalSegments(dir);
        await fs.rm(this.storage.previewPath(previewName), { force: true });
        cdnPrefix = `hls/${dirName}`;
        this.logger.log(`${n} تکه به فضای ابری رفت`);
      }
      await this.db.update(mediaFiles).set({
        status: 'ready', hlsPath: dirName, previewPath: previewName, cdnPrefix, keyId: randomUUID(), keyEnc: encryptKey(this.env.MEDIA_KEY_SECRET, key),
        durationSeconds: probe.durationSeconds ?? m.durationSeconds, error: null, updatedAt: new Date(),
        ...(isVideo ? { quality: videoLadder(probe.height).map((r) => `${r.height}p`).join('، ') } : {}),
      }).where(eq(mediaFiles.id, mediaId));
      await Promise.all([this.storage.removeHls(still.hlsPath), this.storage.removePreview(still.previewPath)]);
      this.logger.log(`پردازش ${m.type} ${mediaId} انجام شد`);
    } catch (e) {
      await this.db.update(mediaFiles).set({ status: 'failed', error: 'پردازش فایل ناموفق بود؛ فایل را بررسی و دوباره بارگذاری کنید' }).where(eq(mediaFiles.id, mediaId));
      throw e;
    }
  }
}
