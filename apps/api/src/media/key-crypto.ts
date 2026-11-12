import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

/** کلید هر فایل (۱۶ بایت) با AES-256-GCM و کلید اصلی برگرفته از MEDIA_KEY_SECRET رمز و ذخیره می‌شود. */
const master = (secret: string) => createHash('sha256').update(`avajeh-media-key:${secret}`).digest();

export function encryptKey(secret: string, key: Buffer): string {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', master(secret), iv);
  const ct = Buffer.concat([c.update(key), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), ct]).toString('base64');
}

export function decryptKey(secret: string, enc: string): Buffer {
  const raw = Buffer.from(enc, 'base64');
  const d = createDecipheriv('aes-256-gcm', master(secret), raw.subarray(0, 12));
  d.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([d.update(raw.subarray(28)), d.final()]);
}
