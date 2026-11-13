import { absUrl } from './config';
import { Platform } from 'react-native';
import { Directory, File, Paths } from 'expo-file-system';
import * as Crypto from 'expo-crypto';
import { api } from './api';
import { secure } from './secure';
import { bytesToBase64 } from './base64';
import { licenseValid, parsePlaylist, toLocalPlaylist, toStoredPlaylist } from './hls';

/**
 * دانلود رمزگذاری‌شده در اپ:
 * - تکه‌های HLS همان‌طور رمزگذاری‌شده (AES-128) در پوشه‌ی خصوصی اپ ذخیره می‌شوند؛ هیچ MP3/MP4 ساخته نمی‌شود.
 * - کلید رمزگشایی در SecureStore (Keychain در iOS، Keystore در اندروید)، فقط روی همین دستگاه.
 * - فهرست پخش محلی فقط هنگام پخش در پوشه‌ی موقت ساخته و پس از پخش پاک می‌شود.
 * - مجوز آفلاین تاریخ انقضا دارد و با اتصال به اینترنت تمدید می‌شود.
 */
export interface DownloadRecord { mediaId: string; bookId: string; type: 'audio' | 'video'; title: string; playlist: string; segments: string[]; licenseExpiresAt: string; bytes: number; savedAt: string; watermark?: string }

export const offlineSupported = Platform.OS !== 'web';
const root = () => new Directory(Paths.document, 'offline');
const indexFile = () => new File(root(), 'index.json');
const keyName = (mediaId: string) => `offline.key.${mediaId}`;
const rid = (bookId: string, type: string) => `${bookId}:${type}`;

async function readIndex(): Promise<Record<string, DownloadRecord>> {
  const f = indexFile();
  if (!f.exists) return {};
  try { return JSON.parse(await f.text()); } catch { return {}; }
}
async function writeIndex(ix: Record<string, DownloadRecord>) {
  const r = root(); if (!r.exists) r.create({ intermediates: true });
  await indexFile().write(JSON.stringify(ix));
}

async function deviceKey(): Promise<string> {
  let id = await secure.get('device.id');
  if (!id) {
    id = bytesToBase64(Crypto.getRandomBytes(24)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    await secure.set('device.id', id);
  }
  return id;
}
const deviceLabel = () => (Platform.OS === 'ios' ? 'اپ آواژه روی iOS' : 'اپ آواژه روی اندروید');

export async function listDownloads() { return Object.values(await readIndex()); }
export async function getDownload(bookId: string, type: 'audio' | 'video') { return (await readIndex())[rid(bookId, type)]; }

export async function download(bookId: string, type: 'audio' | 'video', title: string, onProgress: (p: number) => void, watermark?: string): Promise<DownloadRecord> {
  if (!offlineSupported) throw new Error('دانلود آفلاین فقط در اپلیکیشن موبایل در دسترس است');
  const lic = await api<{ mediaId: string; playlistUrl: string; licenseExpiresAt: string }>(`/me/downloads/${bookId}`, { method: 'POST', body: JSON.stringify({ type, deviceKey: await deviceKey(), label: deviceLabel() }) });
  const text = await (await fetch(absUrl(lic.playlistUrl))).text();
  const p = parsePlaylist(text);
  const keyRes = await fetch(absUrl(p.keyUrl));
  if (!keyRes.ok) throw new Error('دسترسی شما به این فایل پایان یافته است');
  const key = new Uint8Array(await keyRes.arrayBuffer());
  if (key.length !== 16) throw new Error('کلید نامعتبر است');
  const dir = new Directory(root(), lic.mediaId);
  if (!dir.exists) dir.create({ intermediates: true });
  let bytes = 0;
  for (let i = 0; i < p.segmentUrls.length; i++) {
    const f = await File.downloadFileAsync(absUrl(p.segmentUrls[i]), new File(dir, p.segmentNames[i]), { idempotent: true });
    bytes += f.size ?? 0;
    onProgress(Math.round(((i + 1) / p.segmentUrls.length) * 100));
  }
  await secure.set(keyName(lic.mediaId), bytesToBase64(key));
  const rec: DownloadRecord = { mediaId: lic.mediaId, bookId, type, title, playlist: toStoredPlaylist(text), segments: p.segmentNames, licenseExpiresAt: lic.licenseExpiresAt, bytes, savedAt: new Date().toISOString(), watermark };
  const ix = await readIndex(); ix[rid(bookId, type)] = rec; await writeIndex(ix);
  return rec;
}

export async function renewLicense(rec: DownloadRecord) {
  const lic = await api<{ licenseExpiresAt: string }>(`/me/downloads/${rec.bookId}`, { method: 'POST', body: JSON.stringify({ type: rec.type, deviceKey: await deviceKey(), label: deviceLabel() }) });
  const ix = await readIndex(); ix[rid(rec.bookId, rec.type)] = { ...rec, licenseExpiresAt: lic.licenseExpiresAt }; await writeIndex(ix);
}

export async function removeDownload(rec: DownloadRecord) {
  const dir = new Directory(root(), rec.mediaId);
  if (dir.exists) dir.delete();
  await secure.del(keyName(rec.mediaId));
  const ix = await readIndex(); delete ix[rid(rec.bookId, rec.type)]; await writeIndex(ix);
}

/**
 * منبع پخش آفلاین. فهرست محلی در پوشه‌ی موقت ساخته می‌شود و cleanup آن را پاک می‌کند.
 * اندروید (ExoPlayer) آدرس file:// برای تکه‌ها و data: برای کلید را پشتیبانی می‌کند.
 * iOS (AVPlayer): پخش HLS رمزگذاری‌شده‌ی محلی باید روی دستگاه آزموده شود؛ اگر پشتیبانی نشود، نیاز به ماژول بومی ResourceLoader است.
 */
export async function offlineSource(rec: DownloadRecord): Promise<{ uri: string; cleanup: () => void }> {
  if (!licenseValid(rec.licenseExpiresAt)) throw new Error('مجوز آفلاین این فایل منقضی شده است؛ با اتصال به اینترنت آن را تمدید کنید');
  const key = await secure.get(keyName(rec.mediaId));
  if (!key) throw new Error('کلید این دانلود پیدا نشد؛ آن را دوباره دانلود کنید');
  const dir = new Directory(root(), rec.mediaId);
  const local = toLocalPlaylist(rec.playlist, (n) => new File(dir, n).uri, `data:application/octet-stream;base64,${key}`);
  const tmp = new File(Paths.cache, `play-${rec.mediaId}-${Date.now()}.m3u8`);
  await tmp.write(local);
  return { uri: tmp.uri, cleanup: () => { try { if (tmp.exists) tmp.delete(); } catch { /* */ } } };
}
