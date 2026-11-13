import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { and, asc, eq } from 'drizzle-orm';
import { DB, Database } from '../db/database';
import { books, subscriptionPlans } from '../db/schema';
import { loadShopBooks } from './books.repo';
import { CartService } from './cart.service';
import { CheckoutService, Line } from './checkout.service';
import { finalAudio, finalBundle, upgradePrice } from './pricing';
import { StoreName, STORE_VALIDATORS, StoreUnavailableError, StoreValidators } from './store-validators';

/**
 * مدل شناسه‌ی محصول (SKU) در بازار و مایکت:
 * - کتاب‌ها «پله‌ی قیمت» دارند: book_<قیمت به تومان>، مثلاً book_100000. همه‌ی کتاب‌های هم‌قیمت یک SKU مشترک دارند،
 *   پس با افزودن کتاب تازه لازم نیست محصول تازه در پنل فروشگاه ساخته شود (مگر قیمت تازه باشد).
 * - اشتراک: plan_<code>، مثلاً plan_monthly. خرید یک‌باره‌ی مصرفی است (تمدید خودکار ندارد) و همان مدت اشتراک سایت را می‌دهد.
 * همه‌ی محصولات «مصرفی» (consumable) تعریف می‌شوند تا خرید دوباره ممکن باشد.
 */
export const bookSku = (price: number) => `book_${price}`;
export const planSku = (code: string) => `plan_${code}`;

@Injectable()
export class StoreBillingService {
  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(STORE_VALIDATORS) private readonly validators: StoreValidators,
    private readonly cart: CartService,
    private readonly checkout: CheckoutService,
  ) {}

  enabledStores(): StoreName[] { return (Object.keys(this.validators) as StoreName[]).filter((k) => this.validators[k]); }

  private validator(store: StoreName) {
    const v = this.validators[store];
    if (!v) throw new ServiceUnavailableException({ message: 'پرداخت از این فروشگاه هنوز فعال نشده است' });
    return v;
  }

  /** ساخت سفارش برای خرید از فروشگاه؛ اپ همین orderId را به‌عنوان developerPayload به فروشگاه می‌دهد. */
  async createOrder(userId: string, store: StoreName, item: { bookId: string; package: 'audio' | 'bundle' } | { planId: string }) {
    this.validator(store);
    let line: Line; let title: string;
    if ('planId' in item) {
      const [plan] = await this.db.select().from(subscriptionPlans).where(and(eq(subscriptionPlans.id, item.planId), eq(subscriptionPlans.active, true))).limit(1);
      if (!plan) throw new NotFoundException({ message: 'طرح اشتراک پیدا نشد' });
      line = { kind: 'subscription', planId: plan.id, price: plan.price };
      title = `اشتراک ${plan.title}`;
    } else {
      const q = await this.cart.quote(userId, item.bookId, item.package);
      line = { kind: q.kind, bookId: item.bookId, price: q.price };
      title = q.title;
    }
    if (line.price <= 0) throw new BadRequestException({ message: 'این مورد قیمتی ندارد که از فروشگاه پرداخت شود' });
    const sku = line.kind === 'subscription' ? planSku((await this.planCode(line.planId!))) : bookSku(line.price);
    const { orderId } = await this.checkout.createStoreOrder(userId, store, line, sku);
    return { orderId, sku, price: line.price, title, developerPayload: orderId };
  }

  private async planCode(planId: string) {
    const [p] = await this.db.select({ code: subscriptionPlans.code }).from(subscriptionPlans).where(eq(subscriptionPlans.id, planId)).limit(1);
    return p.code;
  }

  /**
   * تأیید خرید: سفارش متعلق به همین کاربر و همین فروشگاه، SKU همان که انتظار داشتیم، توکن تکراری نیست،
   * و API فروشگاه خرید را با developerPayload = orderId تأیید می‌کند. سپس تحویل در تراکنش.
   * تکرار درخواست برای خرید ثبت‌شده «موفق» برمی‌گرداند تا اپ بتواند خرید را مصرف (consume) کند.
   */
  async verify(userId: string, b: { store: StoreName; orderId: string; sku: string; purchaseToken: string }) {
    const validator = this.validator(b.store);
    const row = await this.checkout.storeOrder(userId, b.orderId);
    if (!row || row.o.channel !== b.store) throw new NotFoundException({ message: 'سفارش پیدا نشد' });
    const seen = await this.checkout.storePurchaseByToken(b.store, b.purchaseToken);
    if (seen) {
      // توکن قبلاً ثبت و تحویل شده: مصرف آن در فروشگاه بی‌خطر است. فقط برای همان کاربر.
      if (seen.userId === userId) return { status: 'paid' as const, orderId: seen.orderId, consume: true };
      throw new ConflictException({ message: 'این خرید قبلاً برای سفارش دیگری ثبت شده است' });
    }
    if (row.o.status !== 'pending' || row.p.status !== 'initiated') throw new ConflictException({ message: 'این سفارش دیگر قابل پرداخت نیست' });
    if (b.sku !== row.p.authority) throw new BadRequestException({ message: 'محصول خریداری‌شده با سفارش یکی نیست' });

    let v;
    try { v = await validator.validate({ sku: b.sku, purchaseToken: b.purchaseToken }); }
    catch (e) {
      if (e instanceof StoreUnavailableError) throw new ServiceUnavailableException({ message: 'تأیید خرید از فروشگاه فعلاً ممکن نشد؛ خرید شما محفوظ است و بعداً دوباره بررسی می‌شود', retry: true });
      throw e;
    }
    if (!v.ok) throw new ForbiddenException({ message: 'فروشگاه این خرید را تأیید نکرد' });
    if (v.developerPayload !== b.orderId) throw new ForbiddenException({ message: 'این خرید متعلق به این سفارش نیست' });

    const done = await this.checkout.completeStorePurchase({ store: b.store, userId, orderId: b.orderId, paymentId: row.p.id, sku: b.sku, purchaseToken: b.purchaseToken, raw: v.raw });
    if (!done) {
      // درخواست هم‌زمان دیگری همین خرید را ثبت کرد
      const again = await this.checkout.storePurchaseByToken(b.store, b.purchaseToken);
      if (again?.userId === userId) return { status: 'paid' as const, orderId: b.orderId, consume: true };
      throw new ConflictException({ message: 'این خرید قبلاً ثبت شده است' });
    }
    return { status: 'paid' as const, orderId: b.orderId, consume: true };
  }

  /** فهرست SKUهایی که مدیر باید در پنل بازار و مایکت بسازد (با قیمت دقیق). */
  async skuList() {
    const [plans, list] = await Promise.all([
      this.db.select().from(subscriptionPlans).where(eq(subscriptionPlans.active, true)).orderBy(asc(subscriptionPlans.months)),
      this.db.select({ id: books.id }).from(books).where(eq(books.status, 'published')),
    ]);
    // وجود ویدیو برای قیمت بسته لازم است؛ از همان منطق سبد استفاده می‌شود
    const shop = await loadShopBooks(this.db, list.map((x) => x.id));
    const prices = new Map<number, number>();
    const add = (p: number | null) => { if (p && p > 0) prices.set(p, (prices.get(p) ?? 0) + 1); };
    for (const b of shop.values()) { add(finalAudio(b)); add(finalBundle(b)); add(upgradePrice(b)); }
    return {
      note: 'همه را از نوع «مصرفی» (consumable) با همین شناسه و همین قیمت به تومان بسازید. قیمت در فروشگاه نباید با قیمت سایت فرق کند.',
      enabledStores: this.enabledStores(),
      plans: plans.map((p) => ({ sku: planSku(p.code), price: p.price, title: `اشتراک ${p.title} آواژه` })),
      books: [...prices.entries()].sort((a, b) => a[0] - b[0]).map(([price, uses]) => ({ sku: bookSku(price), price, title: `کتاب صوتی آواژه — ${price}`, uses })),
    };
  }

}
