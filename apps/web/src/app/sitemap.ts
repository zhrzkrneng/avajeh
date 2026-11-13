import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/lib/config';
import { getBooks, getCategories } from '@/lib/server-api';
import { hasAbout, hasPartners } from '@/content/site-info';

// هنگام ساخت Docker، API در دسترس نیست؛ نقشه هنگام درخواست ساخته می‌شود (پاسخ‌های API خودشان کش می‌شوند)
export const dynamic = 'force-dynamic';

/** نقشه‌ی سایت: صفحه‌ی اصلی، اشتراک، دسته‌ها و همه‌ی کتاب‌های منتشرشده. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const out: MetadataRoute.Sitemap = [
    { url: `${SITE_URL}/`, changeFrequency: 'daily', priority: 1 },
    { url: `${SITE_URL}/subscription`, changeFrequency: 'weekly', priority: 0.8 },
    { url: `${SITE_URL}/search`, changeFrequency: 'daily', priority: 0.6 },
    { url: `${SITE_URL}/help`, changeFrequency: 'monthly', priority: 0.5 },
  ];
  if (hasAbout()) out.push({ url: `${SITE_URL}/about`, changeFrequency: 'monthly', priority: 0.3 });
  if (hasPartners()) out.push({ url: `${SITE_URL}/partners`, changeFrequency: 'monthly', priority: 0.3 });
  for (const c of (await getCategories()) ?? []) out.push({ url: `${SITE_URL}/search?category=${encodeURIComponent(c.slug)}`, changeFrequency: 'weekly', priority: 0.5 });
  // صفحه‌به‌صفحه، حداکثر ۵۰٬۰۰۰ آدرس (سقف یک فایل نقشه‌ی سایت)
  for (let page = 1; page <= 800; page++) {
    const r = await getBooks({ page, limit: 60 });
    if (!r || r.items.length === 0) break;
    for (const b of r.items) out.push({ url: `${SITE_URL}/books/${encodeURIComponent(b.slug)}`, lastModified: b.publishedAt ? new Date(b.publishedAt) : undefined, changeFrequency: 'weekly', priority: 0.9 });
    if (page * 60 >= r.total) break;
  }
  return out;
}
