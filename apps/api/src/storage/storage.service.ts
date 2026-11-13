import { Inject, Injectable, OnModuleInit } from '@nestjs/common';
import { promises as fs } from 'node:fs';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { ENV, Env } from '../config/env';
import { ObjectStoreService } from './object-store.service';

/**
 * ساختار پوشه‌ها:
 *   public/covers   ← جلدها؛ عمومی سرو می‌شود
 *   private/raw     ← فایل خام صوت و ویدیو؛ هرگز مستقیم سرو نمی‌شود
 *   private/tmp     ← بارگذاری‌های در حال بررسی
 */
@Injectable()
export class StorageService implements OnModuleInit {
  readonly root: string;
  constructor(@Inject(ENV) env: Env, readonly remote: ObjectStoreService) {
    this.root = path.resolve(env.STORAGE_DIR);
  }

  get coversDir() { return path.join(this.root, 'public', 'covers'); }
  get rawDir() { return path.join(this.root, 'private', 'raw'); }
  get tmpDir() { return path.join(this.root, 'private', 'tmp'); }
  /** تکه‌های رمزگذاری‌شده‌ی HLS، هر فایل در یک پوشه */
  get hlsDir() { return path.join(this.root, 'private', 'hls'); }
  /** پیش‌نمایش‌های کوتاه (بدون رمز؛ فقط چند دقیقه‌ی ابتدایی) */
  get previewDir() { return path.join(this.root, 'private', 'preview'); }
  hlsPath(dir: string, file = '') { return path.join(this.hlsDir, path.basename(dir), path.basename(file)); }
  previewPath(name: string) { return path.join(this.previewDir, path.basename(name)); }
  async removeHls(dir: string | null | undefined) { if (dir) { await fs.rm(path.join(this.hlsDir, path.basename(dir)), { recursive: true, force: true }); await this.remote.deletePrefix(`hls/${path.basename(dir)}/`); } }
  async removePreview(name: string | null | undefined) { if (name) { await fs.rm(this.previewPath(name), { force: true }); await this.remote.delete(`previews/${path.basename(name)}`); } }

  /** آدرس عمومی جلد: CDN یا مسیر محلی API */
  coverUrl(name: string | null, remote: boolean) { return name ? (remote && this.remote.cdnBase ? this.remote.url(`covers/${name}`) : `/api/v1/files/covers/${name}`) : null; }

  async onModuleInit() {
    await Promise.all([this.coversDir, this.rawDir, this.tmpDir, this.hlsDir, this.previewDir].map((d) => fs.mkdir(d, { recursive: true })));
  }

  async readHeader(file: string, bytes = 32): Promise<Buffer> {
    const fh = await fs.open(file, 'r');
    try {
      const buf = Buffer.alloc(bytes);
      const { bytesRead } = await fh.read(buf, 0, bytes, 0);
      return buf.subarray(0, bytesRead);
    } finally { await fh.close(); }
  }

  /** ذخیره‌ی جلد؛ اگر فضای ابری فعال باشد فقط آن‌جا ذخیره می‌شود. */
  async saveCover(buffer: Buffer, ext: string): Promise<{ name: string; remote: boolean }> {
    const name = `${randomUUID()}.${ext}`;
    if (this.remote.enabled) { await this.remote.putBuffer(`covers/${name}`, buffer, ext === 'jpg' ? 'image/jpeg' : `image/${ext}`); return { name, remote: true }; }
    await fs.writeFile(path.join(this.coversDir, name), buffer);
    return { name, remote: false };
  }

  /** انتقال فایل بررسی‌شده از tmp به private/raw و برگرداندن نام نسبی. */
  async commitRaw(tmpFile: string, ext: string): Promise<string> {
    const name = `${randomUUID()}.${ext}`;
    await fs.rename(tmpFile, path.join(this.rawDir, name));
    return name;
  }

  rawPath(name: string) { return path.join(this.rawDir, path.basename(name)); }

  async removeCover(name: string | null | undefined) { if (name) { await fs.rm(path.join(this.coversDir, path.basename(name)), { force: true }); await this.remote.delete(`covers/${path.basename(name)}`); } }
  async removeRaw(name: string | null | undefined) { if (name) await fs.rm(this.rawPath(name), { force: true }); }
  async removeTmp(file: string | undefined) { if (file) await fs.rm(file, { force: true }); }
}
