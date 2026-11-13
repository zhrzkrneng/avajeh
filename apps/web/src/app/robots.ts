import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/lib/config';

/** صفحه‌های شخصی و پنل مدیریت فهرست نمی‌شوند؛ کتاب‌ها، جستجو و اشتراک فهرست می‌شوند. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: '*', allow: '/', disallow: ['/admin', '/account', '/cart', '/checkout', '/library', '/orders', '/downloads', '/play', '/login', '/api/'] }],
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
