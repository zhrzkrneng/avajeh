'use client';
import { toPersianDigits } from '@avajeh/shared';
import { API_URL, ApiError, tokens, tryRefresh } from './api';

export const CHANNEL: Record<string, string> = { web: 'سایت', app: 'اپ (زرین‌پال)', bazaar: 'بازار', myket: 'مایکت', gift: 'اهدایی' };
export const ORDER_STATUS: Record<string, { label: string; cls: string }> = {
  paid: { label: 'پرداخت‌شده', cls: 'badge-ok' }, pending: { label: 'در انتظار پرداخت', cls: 'badge-gray' },
  failed: { label: 'ناموفق', cls: 'badge-fail' }, cancelled: { label: 'لغوشده', cls: 'badge-gray' },
};
export const PAY_STATUS: Record<string, string> = { initiated: 'آغازشده', succeeded: 'موفق', failed: 'ناموفق' };
export const ROLE: Record<string, string> = { customer: 'مشتری', editor: 'ویراستار', admin: 'مدیر' };
export const KIND: Record<string, string> = { audio: 'فقط صوتی', bundle: 'صوتی + تصویری', upgrade: 'ارتقا به صوتی + تصویری', subscription: 'اشتراک' };
export const AUDIT: Record<string, string> = { gift: 'اهدا', role: 'تغییر نقش', device_removed: 'حذف دستگاه', logout_all: 'خروج از همه‌ی نشست‌ها', plan: 'تغییر طرح' };

const fmt = new Intl.DateTimeFormat('fa-IR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Tehran' });
const fmtD = new Intl.DateTimeFormat('fa-IR', { dateStyle: 'medium', timeZone: 'Asia/Tehran' });
export const dateTime = (d: string | null | undefined) => (d ? fmt.format(new Date(d)) : '—');
export const dateOnly = (d: string | null | undefined) => (d ? fmtD.format(new Date(d)) : '—');
export const shortId = (id: string) => `#${id.slice(0, 8).toUpperCase()}`;
export const fa = (v: string | number | null | undefined) => (v == null ? '—' : toPersianDigits(String(v)));
export const errText = (e: unknown) => (e instanceof ApiError ? e.message : 'خطایی رخ داد؛ دوباره تلاش کنید');

/** دانلود فایل از API با توکن (برای CSV). اگر توکن منقضی بود، یک بار تازه می‌شود. */
export async function downloadFromApi(path: string, filename: string) {
  const get = () => fetch(`${API_URL}${path}`, { headers: { Authorization: `Bearer ${tokens.access ?? ''}` } });
  let res = await get();
  if (res.status === 401 && (await tryRefresh())) res = await get();
  if (!res.ok) throw new ApiError(res.status, 'دریافت فایل ناموفق بود');
  saveBlob(await res.blob(), filename);
}

export function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** CSV با BOM تا اکسل فارسی را درست نشان دهد */
export function toCsv(rows: (string | number | null)[][]) {
  // جلوگیری از «تزریق فرمول» در اکسل
  const esc = (v: string | number | null) => { let s = v == null ? '' : String(v); if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`; return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return new Blob(['﻿' + rows.map((r) => r.map(esc).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
}
