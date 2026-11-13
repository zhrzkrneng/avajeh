/**
 * آدرس API با متغیر EXPO_PUBLIC_API_URL تعیین می‌شود (در زمان ساخت در کد قرار می‌گیرد).
 * برای آزمایش روی گوشی، آدرس IP رایانه در شبکه‌ی محلی را بگذارید؛ مثلاً http://192.168.1.10:4000/api/v1
 */
export const API_URL = process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';
export const API_ORIGIN = API_URL.replace(/\/api\/v1\/?$/, '');
/** وب‌سایت، برای تکمیل خرید در مرورگر */
export const WEB_URL = process.env.EXPO_PUBLIC_WEB_URL ?? 'http://localhost:3000';
/** اگر آدرس از CDN (کامل) باشد همان، وگرنه روی مبدأ API */
export const assetUrl = (p: string | null | undefined) => (p ? (/^https?:\/\//.test(p) ? p : `${API_ORIGIN}${p}`) : null);

/** کانال انتشار: direct = فایل نصبی سایت (خرید در وب مجاز)؛ bazaar/myket = بدون هیچ هدایت به پرداخت بیرونی. docs/decisions/mobile-payments.md */
export const STORE = (process.env.EXPO_PUBLIC_STORE ?? 'direct') as 'direct' | 'bazaar' | 'myket';
export const canLinkToWebPurchase = STORE === 'direct';
