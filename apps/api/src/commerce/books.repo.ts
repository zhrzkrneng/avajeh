import { and, eq, inArray } from 'drizzle-orm';
import { Database } from '../db/database';
import { books, mediaFiles } from '../db/schema';
import { PricedBook } from './pricing';

export interface ShopBook extends PricedBook { id: string; slug: string; title: string; coverPath: string | null; coverRemote: boolean; status: 'draft' | 'published' }

/** کتاب‌ها با اطلاعات لازم برای قیمت‌گذاری (وجود ویدیو). */
export async function loadShopBooks(db: Database, ids: string[]): Promise<Map<string, ShopBook>> {
  const out = new Map<string, ShopBook>();
  if (ids.length === 0) return out;
  const [rows, vids] = await Promise.all([
    db.select({ id: books.id, slug: books.slug, title: books.title, coverPath: books.coverPath, coverRemote: books.coverRemote, status: books.status, priceAudio: books.priceAudio, priceBundle: books.priceBundle, discountPercent: books.discountPercent })
      .from(books).where(inArray(books.id, ids)),
    db.select({ bookId: mediaFiles.bookId }).from(mediaFiles).where(and(inArray(mediaFiles.bookId, ids), eq(mediaFiles.type, 'video'), eq(mediaFiles.status, 'ready'))),
  ]);
  const hasVideo = new Set(vids.map((v) => v.bookId));
  for (const r of rows) out.set(r.id, { ...r, hasVideo: hasVideo.has(r.id) });
  return out;
}
