export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';
/** مبدأ API بدون مسیر، برای ساخت آدرس فایل‌های عمومی */
// آدرس نسبی (مثل /api/v1) یعنی API روی همان مبدأ سایت است (حالت نمایشی پشت یک درگاه)
export const API_ORIGIN = API_URL.startsWith('/') ? '' : new URL(API_URL).origin;
/**
 * آدرس عمومی سایت برای نقشه‌ی سایت، robots.txt و آدرس‌های canonical.
 * در استقرار سایت و API روی یک دامنه‌اند، پس از روی آدرس API ساخته می‌شود؛ با NEXT_PUBLIC_SITE_URL می‌توان جدا تعیین کرد.
 */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || API_ORIGIN || 'http://localhost:3000').replace(/\/+$/, '');
