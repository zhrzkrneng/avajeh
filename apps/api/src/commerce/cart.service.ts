import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { and, asc, eq, sql } from 'drizzle-orm';
import { DB, Database } from '../db/database';
import { cartItems, coupons } from '../db/schema';
import { AccessService, Pkg } from './access.service';
import { loadShopBooks } from './books.repo';
import { finalAudio, finalBundle, upgradePrice } from './pricing';
import { StorageService } from '../storage/storage.service';

export interface CartLine {
  bookId: string; slug: string; title: string; coverUrl: string | null;
  package: Pkg; kind: 'audio' | 'bundle' | 'upgrade'; price: number;
}
export interface CartView { items: CartLine[]; removed: { title: string; reason: string }[]; subtotal: number }

@Injectable()
export class CartService {
  constructor(@Inject(DB) private readonly db: Database, private readonly access: AccessService, private readonly storage: StorageService) {}

  /** سبد با قیمت‌های لحظه‌ای؛ اقلامی که دیگر قابل خرید نیستند حذف و گزارش می‌شوند. */
  async view(userId: string): Promise<CartView> {
    const rows = await this.db.select().from(cartItems).where(eq(cartItems.userId, userId)).orderBy(asc(cartItems.createdAt));
    const ids = rows.map((r) => r.bookId);
    const [bookMap, accessMap] = await Promise.all([loadShopBooks(this.db, ids), this.access.forBooks(userId, ids)]);
    const items: CartLine[] = [];
    const removed: CartView['removed'] = [];
    for (const r of rows) {
      const b = bookMap.get(r.bookId);
      const a = accessMap.get(r.bookId);
      const drop = async (reason: string) => {
        removed.push({ title: b?.title ?? 'کتاب حذف‌شده', reason });
        await this.db.delete(cartItems).where(and(eq(cartItems.userId, userId), eq(cartItems.bookId, r.bookId)));
      };
      if (!b || b.status !== 'published') { await drop('این کتاب دیگر فروخته نمی‌شود'); continue; }
      if (r.package === 'bundle' && finalBundle(b) == null) { await drop('بسته‌ی صوتی + تصویری این کتاب دیگر فروخته نمی‌شود'); continue; }
      if (a?.purchase === 'bundle' || (a?.purchase === 'audio' && r.package === 'audio')) { await drop('این کتاب را قبلاً خریده‌اید'); continue; }
      const upgrade = a?.purchase === 'audio' && r.package === 'bundle';
      items.push({
        bookId: b.id, slug: b.slug, title: b.title, coverUrl: this.storage.coverUrl(b.coverPath, b.coverRemote),
        package: r.package, kind: upgrade ? 'upgrade' : r.package,
        price: upgrade ? upgradePrice(b)! : r.package === 'bundle' ? finalBundle(b)! : finalAudio(b),
      });
    }
    return { items, removed, subtotal: items.reduce((s, i) => s + i.price, 0) };
  }

/** قیمت لحظه‌ای خرید یک کتاب برای این کاربر (خرید، یا ارتقا اگر فقط صوتی را دارد)، با همان قوانین سبد. */
  async quote(userId: string, bookId: string, pkg: Pkg): Promise<{ kind: 'audio' | 'bundle' | 'upgrade'; price: number; title: string }> {
    const b = (await loadShopBooks(this.db, [bookId])).get(bookId);
    if (!b || b.status !== 'published') throw new NotFoundException({ message: 'کتاب پیدا نشد' });
    if (pkg === 'bundle' && finalBundle(b) == null) throw new BadRequestException({ message: 'این کتاب بسته‌ی صوتی + تصویری ندارد' });
    const a = await this.access.forBook(userId, bookId);
    if (a.purchase === 'bundle' || (a.purchase === 'audio' && pkg === 'audio')) throw new ConflictException({ message: 'این کتاب را قبلاً خریده‌اید' });
    const upgrade = a.purchase === 'audio' && pkg === 'bundle';
    return { kind: upgrade ? 'upgrade' : pkg, price: upgrade ? upgradePrice(b)! : pkg === 'bundle' ? finalBundle(b)! : finalAudio(b), title: b.title };
  }

  async add(userId: string, bookId: string, pkg: Pkg) {
    await this.quote(userId, bookId, pkg);
    await this.db.insert(cartItems).values({ userId, bookId, package: pkg })
      .onConflictDoUpdate({ target: [cartItems.userId, cartItems.bookId], set: { package: pkg } });
    return this.view(userId);
  }

  async remove(userId: string, bookId: string) {
    await this.db.delete(cartItems).where(and(eq(cartItems.userId, userId), eq(cartItems.bookId, bookId)));
    return this.view(userId);
  }

  /** اعتبارسنجی کد تخفیف (بدون مصرف). */
  async coupon(code: string) {
    const [c] = await this.db.select().from(coupons).where(eq(sql`lower(${coupons.code})`, code.trim().toLowerCase())).limit(1);
    if (!c || !c.active) throw new BadRequestException({ message: 'کد تخفیف معتبر نیست' });
    if (c.expiresAt && c.expiresAt <= new Date()) throw new BadRequestException({ message: 'مهلت این کد تخفیف تمام شده است' });
    if (c.maxUses != null && c.usedCount >= c.maxUses) throw new BadRequestException({ message: 'ظرفیت این کد تخفیف تمام شده است' });
    return c;
  }
}
