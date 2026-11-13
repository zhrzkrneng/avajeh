export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';
/** مبدأ API بدون مسیر، برای ساخت آدرس فایل‌های عمومی */
export const API_ORIGIN = new URL(API_URL).origin;
/**
 * آدرس عمومی سایت برای نقشه‌ی سایت، robots.txt و آدرس‌های canonical.
 * در استقرار سایت و API روی یک دامنه‌اند، پس از روی آدرس API ساخته می‌شود؛ با NEXT_PUBLIC_SITE_URL می‌توان جدا تعیین کرد.
 */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || API_ORIGIN).replace(/\/+$/, '');
