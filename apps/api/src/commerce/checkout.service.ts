import { BadRequestException, Inject, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { DB, Database } from '../db/database';
import { cartItems, coupons, entitlements, orderItems, orders, payments, subscriptionPlans } from '../db/schema';
import { ENV, Env } from '../config/env';
import { CartService } from './cart.service';
import { PAYMENT_GATEWAY, PaymentGateway } from './gateway';
import { SubscriptionService } from './subscription.service';

type Tx = Parameters<Parameters<Database['transaction']>[0]>[0];
interface Line { kind: 'audio' | 'bundle' | 'upgrade' | 'subscription'; bookId?: string; planId?: string; price: number }

@Injectable()
export class CheckoutService {
  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(ENV) private readonly env: Env,
    @Inject(PAYMENT_GATEWAY) private readonly gateway: PaymentGateway,
    private readonly cart: CartService,
    private readonly subs: SubscriptionService,
  ) {}

  private get webOrigin() { return this.env.WEB_ORIGIN.split(',')[0]; }
  resultUrl(orderId: string) { return `${this.webOrigin}/checkout/result?order=${orderId}`; }

  async checkoutCart(userId: string, couponCode?: string) {
    const view = await this.cart.view(userId);
    if (view.items.length === 0) throw new BadRequestException({ message: view.removed.length ? 'اقلام سبد دیگر قابل خرید نیستند' : 'سبد خرید خالی است', removed: view.removed });
    const coupon = couponCode ? await this.cart.coupon(couponCode) : null;
    return this.createOrder(userId, view.items.map((i) => ({ kind: i.kind, bookId: i.bookId, price: i.price })), coupon, 'خرید کتاب از آواژه');
  }

  async checkoutSubscription(userId: string, planId: string) {
    const [plan] = await this.db.select().from(subscriptionPlans).where(and(eq(subscriptionPlans.id, planId), eq(subscriptionPlans.active, true))).limit(1);
    if (!plan) throw new NotFoundException({ message: 'طرح اشتراک پیدا نشد' });
    return this.createOrder(userId, [{ kind: 'subscription', planId: plan.id, price: plan.price }], null, `اشتراک ${plan.title} آواژه`);
  }

  private async createOrder(userId: string, lines: Line[], coupon: { id: string; percent: number } | null, description: string) {
    const subtotal = lines.reduce((s, l) => s + l.price, 0);
    const discount = coupon ? Math.round((subtotal * coupon.percent) / 100) : 0;
    const total = subtotal - discount;
    const { orderId, paymentId } = await this.db.transaction(async (tx) => {
      const [o] = await tx.insert(orders).values({ userId, subtotal, discount, total, couponId: coupon?.id ?? null }).returning({ id: orders.id });
      await tx.insert(orderItems).values(lines.map((l) => ({ orderId: o.id, kind: l.kind, bookId: l.bookId ?? null, planId: l.planId ?? null, price: l.price })));
      if (total === 0) { await this.fulfill(tx, o.id); return { orderId: o.id, paymentId: null }; }
      const [p] = await tx.insert(payments).values({ orderId: o.id, gateway: this.gateway.name, amount: total }).returning({ id: payments.id });
      return { orderId: o.id, paymentId: p.id };
    });
    if (!paymentId) return { orderId, total, redirectUrl: this.resultUrl(orderId) };
    let started;
    try {
      started = await this.gateway.start({ paymentId, amount: total, description, callbackUrl: `${this.env.API_PUBLIC_URL}/api/v1/payments/callback/${paymentId}` });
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
    if (p.status !== 'initiated') return this.resultUrl(p.orderId);
    const v = await this.gateway.verify({ paymentId, amount: p.amount, authority: p.authority, query });
    await this.db.transaction(async (tx) => {
      const [claimed] = await tx.update(payments)
        .set({ status: v.ok ? 'succeeded' : 'failed', refId: v.refId ?? null, raw: v.raw ?? null, verifiedAt: new Date() })
        .where(and(eq(payments.id, paymentId), eq(payments.status, 'initiated'))).returning({ id: payments.id });
      if (!claimed) return;
      if (v.ok) await this.fulfill(tx, p.orderId);
      else await tx.update(orders).set({ status: 'failed' }).where(and(eq(orders.id, p.orderId), eq(orders.status, 'pending')));
    });
    return this.resultUrl(p.orderId);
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
