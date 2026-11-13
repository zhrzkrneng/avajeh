import { BadRequestException, Inject, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { DB, Database } from '../db/database';
import { cartItems, coupons, entitlements, orderItems, orders, payments, storePurchases, subscriptionPlans } from '../db/schema';
import { ENV, Env, publicBase, webBase } from '../config/env';
import { CartService } from './cart.service';
import { PAYMENT_GATEWAY, PaymentGateway } from './gateway';
import { SubscriptionService } from './subscription.service';

type Tx = Parameters<Parameters<Database['transaction']>[0]>[0];
export type Channel = 'web' | 'app' | 'bazaar' | 'myket';
export interface Line { kind: 'audio' | 'bundle' | 'upgrade' | 'subscription'; bookId?: string; planId?: string; price: number }

@Injectable()
export class CheckoutService {
  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(ENV) private readonly env: Env,
    @Inject(PAYMENT_GATEWAY) private readonly gateway: PaymentGateway,
    private readonly cart: CartService,
    private readonly subs: SubscriptionService,
  ) {}

  private get webOrigin() { return webBase(this.env); }
  /** پس از درگاه: خرید از اپ به خود اپ برمی‌گردد (avajeh://checkout/result)، خرید از سایت به صفحه‌ی نتیجه‌ی سایت. */
  resultUrl(orderId: string, channel: Channel = 'web') {
    return channel === 'app' ? `${this.env.APP_SCHEME}://checkout/result?order=${orderId}` : `${this.webOrigin}/checkout/result?order=${orderId}`;
  }

  async checkoutCart(userId: string, couponCode?: string, channel: 'web' | 'app' = 'web') {
    const view = await this.cart.view(userId);
    if (view.items.length === 0) throw new BadRequestException({ message: view.removed.length ? 'اقلام سبد دیگر قابل خرید نیستند' : 'سبد خرید خالی است', removed: view.removed });
    const coupon = couponCode ? await this.cart.coupon(couponCode) : null;
    return this.createOrder(userId, view.items.map((i) => ({ kind: i.kind, bookId: i.bookId, price: i.price })), coupon, 'خرید کتاب از آواژه', channel);
  }

  async checkoutSubscription(userId: string, planId: string, channel: 'web' | 'app' = 'web') {
    const [plan] = await this.db.select().from(subscriptionPlans).where(and(eq(subscriptionPlans.id, planId), eq(subscriptionPlans.active, true))).limit(1);
    if (!plan) throw new NotFoundException({ message: 'طرح اشتراک پیدا نشد' });
    return this.createOrder(userId, [{ kind: 'subscription', planId: plan.id, price: plan.price }], null, `اشتراک ${plan.title} آواژه`, channel);
  }

  private async createOrder(userId: string, lines: Line[], coupon: { id: string; percent: number } | null, description: string, channel: 'web' | 'app') {
    const subtotal = lines.reduce((s, l) => s + l.price, 0);
    const discount = coupon ? Math.round((subtotal * coupon.percent) / 100) : 0;
    const total = subtotal - discount;
    const { orderId, paymentId } = await this.db.transaction(async (tx) => {
      const [o] = await tx.insert(orders).values({ userId, subtotal, discount, total, couponId: coupon?.id ?? null, channel }).returning({ id: orders.id });
      await tx.insert(orderItems).values(lines.map((l) => ({ orderId: o.id, kind: l.kind, bookId: l.bookId ?? null, planId: l.planId ?? null, price: l.price })));
      if (total === 0) { await this.fulfill(tx, o.id); return { orderId: o.id, paymentId: null }; }
      const [p] = await tx.insert(payments).values({ orderId: o.id, gateway: this.gateway.name, amount: total }).returning({ id: payments.id });
      return { orderId: o.id, paymentId: p.id };
    });
    if (!paymentId) return { orderId, total, redirectUrl: this.resultUrl(orderId, channel) };
    let started;
    try {
      started = await this.gateway.start({ paymentId, amount: total, description, callbackUrl: `${publicBase(this.env)}/api/v1/payments/callback/${paymentId}` });
    } catch {
      await this.db.update(payments).set({ status: 'failed' }).where(eq(payments.id, paymentId));
      await this.db.update(orders).set({ status: 'failed' }).where(eq(orders.id, orderId));
      throw new ServiceUnavailableException({ message: 'اتصال به درگاه پرداخت ممکن نشد؛ چند دقیقه‌ی دیگر دوباره تلاش کنید' });
    }
    await this.db.update(payments).set({ authority: started.authority }).where(eq(payments.id, paymentId));
    return { orderId, total, redirectUrl: started.redirectUrl };
  }

  /**
   * بازگشت از درگاه. نتیجه فقط با استعلام سمت سرور (gateway.verify) و با مبلغ ذخیره‌شده پذیرفته می‌شود.
   * تغییر وضعیت شرطی است (فقط از initiated)، پس بازگشت دوباره یا هم‌زمان، دوبار تحویل نمی‌دهد.
   */
  async callback(query: Record<string, string | undefined>): Promise<string> {
    const paymentId = query.paymentId ?? '';
    if (!/^[0-9a-f-]{36}$/.test(paymentId)) throw new BadRequestException({ message: 'پرداخت نامعتبر است' });
    const [p] = await this.db.select().from(payments).where(eq(payments.id, paymentId)).limit(1);
    if (!p) throw new NotFoundException({ message: 'پرداخت پیدا نشد' });
    const [o] = await this.db.select({ channel: orders.channel }).from(orders).where(eq(orders.id, p.orderId)).limit(1);
    if (o.channel === 'bazaar' || o.channel === 'myket') throw new BadRequestException({ message: 'پرداخت نامعتبر است' });
    if (p.status !== 'initiated') return this.resultUrl(p.orderId, o.channel);
    const v = await this.gateway.verify({ paymentId, amount: p.amount, authority: p.authority, query });
    await this.db.transaction((tx) => this.settle(tx, paymentId, p.orderId, v));
    return this.resultUrl(p.orderId, o.channel);
  }

  /** ثبت نتیجه‌ی پرداخت به‌صورت شرطی (فقط از initiated) و تحویل در صورت موفقیت. برمی‌گرداند که آیا همین فراخوانی نتیجه را ثبت کرد. */
  private async settle(tx: Tx, paymentId: string, orderId: string, v: { ok: boolean; refId?: string | null; raw?: Record<string, unknown> | null }) {
    const [claimed] = await tx.update(payments)
      .set({ status: v.ok ? 'succeeded' : 'failed', refId: v.refId ?? null, raw: v.raw ?? null, verifiedAt: new Date() })
      .where(and(eq(payments.id, paymentId), eq(payments.status, 'initiated'))).returning({ id: payments.id });
    if (!claimed) return false;
    if (v.ok) await this.fulfill(tx, orderId);
    else await tx.update(orders).set({ status: 'failed' }).where(and(eq(orders.id, orderId), eq(orders.status, 'pending')));
    return true;
  }

  /**
   * اهدای دستی توسط مدیر: سفارش با مبلغ صفر و gifted_by، و تحویل با همان مسیر خرید
   * (کتاب همیشگی مثل خرید؛ اشتراک با همان تمدید پیوسته). در گزارش فروش شمرده نمی‌شود.
   */
  async gift(adminId: string, userId: string, line: Line, note: string) {
    return this.db.transaction(async (tx) => {
      const [o] = await tx.insert(orders).values({ userId, subtotal: 0, discount: 0, total: 0, giftedBy: adminId, note }).returning({ id: orders.id });
      await tx.insert(orderItems).values({ orderId: o.id, kind: line.kind, bookId: line.bookId ?? null, planId: line.planId ?? null, price: 0 });
      await this.fulfill(tx, o.id);
      return { orderId: o.id };
    });
  }

  // ---------- پرداخت درون‌برنامه‌ای بازار/مایکت ----------

  /** سفارش تک‌قلمی برای خرید از فروشگاه؛ شناسه‌ی محصول (sku) مورد انتظار در authority پرداخت نگه داشته می‌شود. */
  async createStoreOrder(userId: string, store: 'bazaar' | 'myket', line: Line, sku: string) {
    return this.db.transaction(async (tx) => {
      const [o] = await tx.insert(orders).values({ userId, subtotal: line.price, discount: 0, total: line.price, channel: store }).returning({ id: orders.id });
      await tx.insert(orderItems).values({ orderId: o.id, kind: line.kind, bookId: line.bookId ?? null, planId: line.planId ?? null, price: line.price });
      await tx.insert(payments).values({ orderId: o.id, gateway: store, amount: line.price, authority: sku });
      return { orderId: o.id };
    });
  }

  /** سفارش فروشگاهی کاربر با پرداخت آن (برای تأیید). */
  async storeOrder(userId: string, orderId: string) {
    const [row] = await this.db.select({ o: orders, p: payments }).from(orders).innerJoin(payments, eq(payments.orderId, orders.id))
      .where(and(eq(orders.id, orderId), eq(orders.userId, userId))).orderBy(desc(payments.createdAt)).limit(1);
    return row ?? null;
  }

  async storePurchaseByToken(store: 'bazaar' | 'myket', token: string) {
    const [row] = await this.db.select().from(storePurchases).where(and(eq(storePurchases.store, store), eq(storePurchases.purchaseToken, token))).limit(1);
    return row ?? null;
  }

  /**
   * ثبت خرید تأییدشده‌ی فروشگاه و تحویل، در یک تراکنش. یکتایی توکن در پایگاه داده تضمین می‌کند
   * یک خرید واقعی دو بار (برای دو سفارش) استفاده نشود.
   */
  async completeStorePurchase(p: { store: 'bazaar' | 'myket'; userId: string; orderId: string; paymentId: string; sku: string; purchaseToken: string; raw: Record<string, unknown> }) {
    return this.db.transaction(async (tx) => {
      const [ins] = await tx.insert(storePurchases).values({
        store: p.store, purchaseToken: p.purchaseToken, sku: p.sku, orderId: p.orderId, userId: p.userId,
        storeOrderId: typeof p.raw.orderId === 'string' ? p.raw.orderId : null, raw: p.raw,
      }).onConflictDoNothing().returning({ id: storePurchases.id });
      if (!ins) return false;
      return this.settle(tx, p.paymentId, p.orderId, { ok: true, refId: `${p.store.toUpperCase()}-${p.purchaseToken.slice(0, 16)}`, raw: p.raw });
    });
  }

  /** تحویل سفارش: دسترسی‌ها، اشتراک، مصرف کد تخفیف، خالی کردن سبد. */
  private async fulfill(tx: Tx, orderId: string) {
    const [o] = await tx.update(orders).set({ status: 'paid', paidAt: new Date() })
      .where(and(eq(orders.id, orderId), eq(orders.status, 'pending'))).returning();
    if (!o) return;
    const items = await tx.select().from(orderItems).where(eq(orderItems.orderId, orderId));
    for (const it of items) {
      if (it.kind === 'subscription') { await this.subs.grant(tx, o.userId, it.planId!, orderId); continue; }
      const pkg = it.kind === 'audio' ? 'audio' : 'bundle';
      await tx.insert(entitlements).values({ userId: o.userId, bookId: it.bookId!, package: pkg, source: 'purchase' })
        .onConflictDoUpdate({
          target: [entitlements.userId, entitlements.bookId, entitlements.source],
          set: { package: sql`case when ${entitlements.package} = 'bundle' or excluded.package = 'bundle' then 'bundle'::package_type else 'audio'::package_type end` },
        });
    }
    const bookIds = items.filter((i) => i.bookId).map((i) => i.bookId!);
    if (bookIds.length) await tx.delete(cartItems).where(and(eq(cartItems.userId, o.userId), inArray(cartItems.bookId, bookIds)));
    if (o.couponId) await tx.update(coupons).set({ usedCount: sql`${coupons.usedCount} + 1` }).where(eq(coupons.id, o.couponId));
  }

  async getOrder(userId: string, orderId: string) {
    const [o] = await this.db.select().from(orders).where(and(eq(orders.id, orderId), eq(orders.userId, userId))).limit(1);
    if (!o) throw new NotFoundException({ message: 'سفارش پیدا نشد' });
    const [items, [pay]] = await Promise.all([
      this.db.select().from(orderItems).where(eq(orderItems.orderId, orderId)),
      this.db.select({ status: payments.status, refId: payments.refId }).from(payments).where(eq(payments.orderId, orderId)).orderBy(desc(payments.createdAt)).limit(1),
    ]);
    return { id: o.id, status: o.status, subtotal: o.subtotal, discount: o.discount, total: o.total, createdAt: o.createdAt, paidAt: o.paidAt, refId: pay?.refId ?? null, items: items.map((i) => ({ kind: i.kind, bookId: i.bookId, planId: i.planId, price: i.price })) };
  }

  async listOrders(userId: string) {
    return this.db.select({ id: orders.id, status: orders.status, total: orders.total, createdAt: orders.createdAt, paidAt: orders.paidAt })
      .from(orders).where(eq(orders.userId, userId)).orderBy(desc(orders.createdAt)).limit(100);
  }
}
