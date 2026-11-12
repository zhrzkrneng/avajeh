export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';
/** مبدأ API بدون مسیر، برای ساخت آدرس فایل‌های عمومی */
export const API_ORIGIN = new URL(API_URL).origin;
