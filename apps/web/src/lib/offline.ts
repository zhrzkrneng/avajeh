'use client';
import { api, tokens } from './api';
import { idbAll, idbDelete, idbGet, idbPut, STORES } from './idb';

/**
 * دانلود رمزگذاری‌شده برای پخش آفلاین در مرورگر.
 * - تکه‌ها همان‌طور رمزگذاری‌شده (AES-128) در IndexedDB ذخیره می‌شوند؛ هیچ فایل MP3/MP4 ساخته نمی‌شود.
 * - کلید رمزگشایی با یک کلید دستگاه AES-GCM «غیرقابل‌استخراج» (WebCrypto) دوباره رمز و ذخیره می‌شود.
 * - مجوز آفلاین تاریخ انقضا دارد؛ با اتصال به اینترنت تمدید می‌شود.
 * محدودیت صادقانه: در مرورگر، کلید هنگام پخش در حافظه‌ی صفحه باز می‌شود؛ این روش جلوی کپی ساده را می‌گیرد، نه مهاجم حرفه‌ای را.
 */
export interface DownloadRecord {
  mediaId: string; bookId: string; type: 'audio' | 'video'; title: string;
  playlist: string; segments: string[]; wrappedKey: ArrayBuffer; wrapIv: Uint8Array<ArrayBuffer>;
  licenseExpiresAt: string; bytes: number; savedAt: string;
  /** واترمارک صاحب دانلود، برای پخش آفلاین */
  watermark?: string;
}
const rid = (bookId: string, type: string) => `${bookId}:${type}`;

async function deviceKey(): Promise<{ id: string; key: CryptoKey }> {
  let rec = await idbGet<{ id: string; key: CryptoKey }>(STORES.keys, 'device');
  if (!rec) {
    const bytes = crypto.getRandomValues(new Uint8Array(24));
    const id = btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    rec = { id, key };
    await idbPut(STORES.keys, 'device', rec);
  }
  return rec;
}

const deviceLabel = () => {
  const ua = navigator.userAgent;
  const os = /Android/.test(ua) ? 'اندروید' : /iPhone|iPad/.test(ua) ? 'iOS' : /Windows/.test(ua) ? 'ویندوز' : /Mac/.test(ua) ? 'مک' : /Linux/.test(ua) ? 'لینوکس' : 'دستگاه';
  return `مرورگر روی ${os}`;
};

async function fetchBin(url: string): Promise<ArrayBuffer> {
  const r = await fetch(url, { cache: 'no-store' });
  if (!r.ok) throw new Error(r.status === 403 ? 'دسترسی شما به این فایل پایان یافته است' : 'دریافت فایل ناموفق بود');
  return r.arrayBuffer();
}

export async function getDownload(bookId: string, type: 'audio' | 'video') {
  return idbGet<DownloadRecord>(STORES.downloads, rid(bookId, type));
}
export async function listDownloads() { return idbAll<DownloadRecord>(STORES.downloads); }

export async function download(bookId: string, type: 'audio' | 'video', title: string, onProgress: (p: number) => void, watermark?: string): Promise<DownloadRecord> {
  if (!tokens.access) throw new Error('ابتدا وارد شوید');
  const dev = await deviceKey();
  const lic = await api<{ mediaId: string; playlistUrl: string; licenseExpiresAt: string }>(`/me/downloads/${bookId}`, { method: 'POST', body: JSON.stringify({ type, deviceKey: dev.id, label: deviceLabel() }) });
  const text = await (await fetch(lic.playlistUrl, { cache: 'no-store' })).text();
  const lines = text.split('\n');
  const keyUrl = text.match(/URI="([^"]+)"/)?.[1];
  if (!keyUrl) throw new Error('فهرست پخش نامعتبر است');
  const segUrls = lines.filter((l) => /\/seg_\d{5}\.ts\?/.test(l));
  const rawKey = await fetchBin(keyUrl);
  const wrapIv = crypto.getRandomValues(new Uint8Array(new ArrayBuffer(12)));
  const wrappedKey = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: wrapIv }, dev.key, rawKey);
  const names: string[] = [];
  let bytes = 0;
  for (let i = 0; i < segUrls.length; i++) {
    const name = segUrls[i].match(/(seg_\d{5}\.ts)/)![1];
    const data = await fetchBin(segUrls[i]);
    await idbPut(STORES.segments, `${lic.mediaId}/${name}`, data);
    names.push(name); bytes += data.byteLength;
    onProgress(Math.round(((i + 1) / segUrls.length) * 100));
  }
  // فهرست پخش بدون هیچ توکن یا آدرس سرور ذخیره می‌شود
  const playlist = lines.map((l) => (l.startsWith('#EXT-X-KEY') ? l.replace(/URI="[^"]+"/, 'URI="KEY"') : /\/seg_\d{5}\.ts\?/.test(l) ? l.match(/(seg_\d{5}\.ts)/)![1] : l)).join('\n');
  const rec: DownloadRecord = { mediaId: lic.mediaId, bookId, type, title, playlist, segments: names, wrappedKey, wrapIv, licenseExpiresAt: lic.licenseExpiresAt, bytes, savedAt: new Date().toISOString(), watermark };
  await idbPut(STORES.downloads, rid(bookId, type), rec);
  return rec;
}

/** تمدید مجوز آفلاین (نیازمند اینترنت و دسترسی معتبر). */
export async function renewLicense(rec: DownloadRecord): Promise<DownloadRecord> {
  const dev = await deviceKey();
  const lic = await api<{ licenseExpiresAt: string }>(`/me/downloads/${rec.bookId}`, { method: 'POST', body: JSON.stringify({ type: rec.type, deviceKey: dev.id, label: deviceLabel() }) });
  const next = { ...rec, licenseExpiresAt: lic.licenseExpiresAt };
  await idbPut(STORES.downloads, rid(rec.bookId, rec.type), next);
  return next;
}

export async function removeDownload(rec: DownloadRecord) {
  for (const s of rec.segments) await idbDelete(STORES.segments, `${rec.mediaId}/${s}`);
  await idbDelete(STORES.downloads, rid(rec.bookId, rec.type));
}

/** ساخت منبع پخش آفلاین از داده‌های ذخیره‌شده؛ اگر مجوز منقضی باشد خطا می‌دهد. */
export async function offlineSource(rec: DownloadRecord): Promise<{ url: string; revoke: () => void }> {
  if (new Date(rec.licenseExpiresAt).getTime() < Date.now()) throw new Error('مجوز آفلاین این فایل منقضی شده است؛ با اتصال به اینترنت آن را تمدید کنید');
  const dev = await deviceKey();
  const rawKey = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: rec.wrapIv }, dev.key, rec.wrappedKey);
  const urls: string[] = [];
  const mk = (b: Blob) => { const u = URL.createObjectURL(b); urls.push(u); return u; };
  const keyUrl = mk(new Blob([rawKey]));
  const segMap = new Map<string, string>();
  for (const s of rec.segments) {
    const data = await idbGet<ArrayBuffer>(STORES.segments, `${rec.mediaId}/${s}`);
    if (!data) throw new Error('بخشی از فایل دانلودشده پیدا نشد؛ آن را دوباره دانلود کنید');
    segMap.set(s, mk(new Blob([data], { type: 'video/mp2t' })));
  }
  const text = rec.playlist.split('\n').map((l) => (l.startsWith('#EXT-X-KEY') ? l.replace('URI="KEY"', `URI="${keyUrl}"`) : segMap.get(l.trim()) ?? l)).join('\n');
  const url = mk(new Blob([text], { type: 'application/vnd.apple.mpegurl' }));
  return { url, revoke: () => urls.forEach((u) => URL.revokeObjectURL(u)) };
}
