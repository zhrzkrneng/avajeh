/** ابزارهای مشترک بین API، وب و اپلیکیشن موبایل آواژه. */

const FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';

/** تبدیل ارقام لاتین به ارقام فارسی. */
export function toPersianDigits(input: string | number): string {
  return String(input).replace(/[0-9]/g, (d) => FA_DIGITS[Number(d)]);
}

/** تبدیل ارقام فارسی و عربی به لاتین (برای ورودی کاربر). */
export function toLatinDigits(input: string): string {
  return input
    .replace(/[۰-۹]/g, (d) => String(FA_DIGITS.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String(AR_DIGITS.indexOf(d)));
}

/** نمایش مبلغ با جداکننده‌ی هزارگان فارسی «٬» و ارقام فارسی، مثلاً ۱۵۰٬۰۰۰ */
export function formatToman(amount: number): string {
  if (!Number.isFinite(amount)) throw new Error('مبلغ نامعتبر است');
  const sign = amount < 0 ? '−' : '';
  const grouped = Math.abs(Math.round(amount)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '٬');
  return sign + toPersianDigits(grouped);
}

/**
 * نرمال‌سازی شماره موبایل ایران به قالب 09xxxxxxxxx.
 * ورودی‌های قابل قبول: 09123456789، 9123456789، +989123456789، 00989123456789، با ارقام فارسی یا فاصله.
 * در صورت نامعتبر بودن null برمی‌گرداند.
 */
export function normalizeIranMobile(input: string): string | null {
  let s = toLatinDigits(input).replace(/[\s\-()]/g, '');
  if (s.startsWith('+98')) s = '0' + s.slice(3);
  else if (s.startsWith('0098')) s = '0' + s.slice(4);
  else if (s.startsWith('98') && s.length === 12) s = '0' + s.slice(2);
  else if (s.startsWith('9') && s.length === 10) s = '0' + s;
  return /^09\d{9}$/.test(s) ? s : null;
}

export type PackageType = 'audio' | 'bundle';

/** قیمت پیش‌فرض طرح‌های اشتراک (تومان) — مقدار نهایی در پایگاه داده است و از پنل ادمین قابل تغییر است. */
export const DEFAULT_SUBSCRIPTION_PLANS = [
  { code: 'monthly', title: 'یک‌ماهه', months: 1, price: 300_000, monthlyQuota: 20 },
  { code: 'semiannual', title: '۶ ماهه', months: 6, price: 1_500_000, monthlyQuota: 20 },
  { code: 'annual', title: 'یک‌ساله', months: 12, price: 2_000_000, monthlyQuota: 20 },
] as const;

/** قیمت پس از تخفیف درصدی، گرد به نزدیک‌ترین تومان. */
export function applyDiscount(price: number, percent: number): number {
  const p = Math.min(Math.max(percent, 0), 100);
  return Math.round((price * (100 - p)) / 100);
}

/** مدت به فارسی: «۶ ساعت و ۱۲ دقیقه»، «۵۲ دقیقه»، «۴۵ ثانیه» */
export function formatDuration(seconds: number | null | undefined): string {
  if (seconds == null || !Number.isFinite(seconds) || seconds < 0) return '—';
  const s = Math.round(seconds);
  if (s < 60) return `${toPersianDigits(s)} ثانیه`;
  const h = Math.floor(s / 3600);
  const m = Math.round((s % 3600) / 60);
  if (h === 0) return `${toPersianDigits(m)} دقیقه`;
  return m === 0 ? `${toPersianDigits(h)} ساعت` : `${toPersianDigits(h)} ساعت و ${toPersianDigits(m)} دقیقه`;
}

/** حجم به فارسی: «۳۴۰ مگابایت»، «۱٫۲ گیگابایت» */
export function formatSize(bytes: number | null | undefined): string {
  if (bytes == null || !Number.isFinite(bytes) || bytes < 0) return '—';
  const mb = bytes / (1024 * 1024);
  if (mb < 1) return `${toPersianDigits(Math.max(1, Math.round(bytes / 1024)))} کیلوبایت`;
  if (mb < 1024) return `${toPersianDigits(Math.round(mb))} مگابایت`;
  return `${toPersianDigits((mb / 1024).toFixed(1)).replace('.', '٫')} گیگابایت`;
}

/** افزودن ماه تقویمی (میلادی، UTC)؛ اگر روز در ماه مقصد نباشد به آخرین روز آن ماه می‌رود (۳۱ ژانویه + ۱ ماه = ۲۸/۲۹ فوریه). */
export function addMonths(date: Date, months: number): Date {
  const d = new Date(date.getTime());
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return d;
}

/** شماره‌ی نیمه‌پوشیده برای واترمارک: ۰۹۱۲***۴۵۶۷ — برای ردیابی نشت کافی است و شماره‌ی کامل را فاش نمی‌کند. */
export function maskMobile(mobile: string): string {
  const m = normalizeIranMobile(mobile) ?? toLatinDigits(mobile);
  return toPersianDigits(m.length >= 8 ? `${m.slice(0, 4)}***${m.slice(-4)}` : m);
}

/** متن واترمارک ویدیو */
/** شماره در «جداساز چپ‌به‌راست» (U+2066…U+2069) قرار می‌گیرد تا ستاره‌ها ترتیب ارقام را در متن راست‌به‌چپ به‌هم نزنند. */
export const watermarkText = (mobile: string) => `آواژه · \u2066${maskMobile(mobile)}\u2069`;
