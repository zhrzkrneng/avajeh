import { Inject, Injectable, Logger } from '@nestjs/common';
import { DeleteObjectCommand, DeleteObjectsCommand, ListObjectsV2Command, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { ENV, Env } from '../config/env';

/**
 * فضای ابری سازگار با S3 (ابرآروان، MinIO، …) برای فایل‌های عمومی:
 *   covers/<name>        جلدها
 *   previews/<name>      پیش‌نمایش‌های کوتاه
 *   hls/<dir>/...        تکه‌های رمزگذاری‌شده‌ی HLS (بدون کلید بی‌ارزش‌اند)
 * فایل‌های خام، فهرست‌های پخش و کلیدها هرگز به این فضا نمی‌روند.
 * اگر STORAGE_DRIVER=local باشد، همه‌ی توابع بی‌اثرند.
 */
@Injectable()
export class ObjectStoreService {
  private readonly logger = new Logger('ObjectStore');
  private readonly client: S3Client | null;
  private readonly bucket: string;
  readonly cdnBase: string | null;

  constructor(@Inject(ENV) env: Env) {
    this.bucket = env.S3_BUCKET ?? '';
    this.cdnBase = env.STORAGE_DRIVER === 's3' ? env.CDN_BASE_URL ?? null : null;
    this.client = env.STORAGE_DRIVER === 's3'
      ? new S3Client({
          endpoint: env.S3_ENDPOINT, region: env.S3_REGION, forcePathStyle: true,
          credentials: { accessKeyId: env.S3_ACCESS_KEY!, secretAccessKey: env.S3_SECRET_KEY! },
          // بسیاری از سرویس‌های سازگار با S3 هنوز سرآیندهای checksum جدید را نمی‌شناسند
          requestChecksumCalculation: 'WHEN_REQUIRED', responseChecksumValidation: 'WHEN_REQUIRED',
        })
      : null;
  }

  get enabled() { return this.client !== null; }
  url(key: string) { return `${this.cdnBase}/${key}`; }

  async putFile(key: string, file: string, contentType: string, cacheControl = 'public, max-age=31536000, immutable') {
    if (!this.client) return;
    const body = await fs.readFile(file);
    await this.client.send(new PutObjectCommand({ Bucket: this.bucket, Key: key, Body: body, ContentType: contentType, CacheControl: cacheControl, ContentLength: body.length }));
  }

  async putBuffer(key: string, body: Buffer, contentType: string) {
    if (!this.client) return;
    await this.client.send(new PutObjectCommand({ Bucket: this.bucket, Key: key, Body: body, ContentType: contentType, CacheControl: 'public, max-age=31536000, immutable', ContentLength: body.length }));
  }

  /** بارگذاری همه‌ی تکه‌های .ts یک پوشه (با زیرپوشه‌های کیفیت) زیر پیشوند داده‌شده؛ تعداد فایل‌ها را برمی‌گرداند. */
  async putSegments(localDir: string, prefix: string): Promise<number> {
    if (!this.client) return 0;
    let n = 0;
    const walk = async (dir: string, rel: string): Promise<void> => {
      for (const e of await fs.readdir(dir, { withFileTypes: true })) {
        const full = path.join(dir, e.name);
        if (e.isDirectory()) await walk(full, `${rel}${e.name}/`);
        else if (e.name.endsWith('.ts')) { await this.putFile(`${prefix}/${rel}${e.name}`, full, 'video/mp2t'); n++; }
      }
    };
    await walk(localDir, '');
    return n;
  }

  async delete(key: string) {
    if (!this.client) return;
    await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key })).catch((e) => this.logger.warn(`حذف ${key} ناموفق: ${e.message}`));
  }

  async deletePrefix(prefix: string) {
    if (!this.client) return;
    try {
      let token: string | undefined;
      do {
        const r = await this.client.send(new ListObjectsV2Command({ Bucket: this.bucket, Prefix: prefix, ContinuationToken: token }));
        const keys = (r.Contents ?? []).map((o) => ({ Key: o.Key! }));
        if (keys.length) await this.client.send(new DeleteObjectsCommand({ Bucket: this.bucket, Delete: { Objects: keys, Quiet: true } }));
        token = r.IsTruncated ? r.NextContinuationToken : undefined;
      } while (token);
    } catch (e) { this.logger.warn(`حذف ${prefix} ناموفق: ${(e as Error).message}`); }
  }
}
