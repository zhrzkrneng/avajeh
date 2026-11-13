import { sql } from 'drizzle-orm';
import type { Database } from '../db/database';

/** بخش‌های ثابت صفحه‌ی اصلی؛ مدیر ترتیب، نمایش و عنوان ردیف‌ها را تعیین می‌کند. */
export const HOME_BLOCK_DEFAULTS = [
  { kind: 'hero', title: 'بنر و کاشی‌های ویژه', visible: true },
  { kind: 'latest', title: 'تازه‌های آواژه', visible: true },
  { kind: 'bestselling', title: 'پرفروش‌ها', visible: true },
  { kind: 'discounted', title: 'تخفیف‌دارها', visible: true },
  { kind: 'categories', title: 'دسته‌بندی‌ها', visible: true },
  { kind: 'features', title: 'نوار اعتماد', visible: true },
] as const;

/** افزودن بخش‌هایی که هنوز در پایگاه داده نیستند (اجرای چندباره بی‌خطر است و تغییرات مدیر را عوض نمی‌کند). */
export async function seedHomeBlocks(db: Database) {
  for (const [i, b] of HOME_BLOCK_DEFAULTS.entries()) {
    await db.execute(sql`insert into home_blocks (kind, title, sort_order, visible) select ${b.kind}, ${b.title}, ${i}, ${b.visible} where not exists (select 1 from home_blocks where kind = ${b.kind})`);
  }
}
