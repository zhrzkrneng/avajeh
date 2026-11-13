import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { and, desc, eq, gt, ilike, isNull, or, sql, SQL } from 'drizzle-orm';
import { toLatinDigits } from '@avajeh/shared';
import { DB, Database } from '../db/database';
import {
  adminAudit, books, coupons, devices, entitlements, mediaFiles, orderItems, orders, payments, sessions,
  reviews, storePurchases, subscriptionPlans, subscriptions, subscriptionRedemptions, users,
} from '../db/schema';
import { CheckoutService } from '../commerce/checkout.service';
import { SubscriptionService } from '../commerce/subscription.service';
import { StoreBillingService } from '../commerce/store.service';
import { loadShopBooks } from '../commerce/books.repo';
import { finalBundle } from '../commerce/pricing';

/** آغاز امروز به وقت تهران (گزارش‌ها روز ایرانی را می‌شمارند، نه UTC). */
const TODAY = sql`(date_trunc('day', now() at time zone 'Asia/Tehran') at time zone 'Asia/Tehran')`;
/** سفارش «فروش» = پرداخت‌شده و اهدایی نیست */
const SOLD = and(eq(orders.status, 'paid'), isNull(orders.giftedBy));

export type OrderRange = 'today' | '7d' | '30d' | 'all';
export interface OrderFilter { q?: string; status?: 'pending' | 'paid' | 'failed' | 'cancelled'; channel?: 'web' | 'app' | 'bazaar' | 'myket' | 'gift'; range?: OrderRange; page?: number }

const n = (v: unknown) => Number(v ?? 0);

/** یک خانه‌ی CSV؛ جلوی «تزریق فرمول» در اکسل را می‌گیرد: متنی که با = + - @ یا tab شروع شود با ' آغاز می‌شود. */
export function csvCell(v: unknown): string {
  let s = v == null ? '' : String(v);
  if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

@Injectable()
export class AdminService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly checkout: CheckoutService,
    private readonly subs: SubscriptionService,
    private readonly store: StoreBillingService,
  ) {}

  audit(adminId: string, action: string, targetUserId: string | null, data: Record<string, unknown> = {}) {
    return this.db.insert(adminAudit).values({ adminId, action, targetUserId, data });
  }

  // ---------- داشبورد ----------
  async dashboard() {
    const now = new Date();
    const d30 = sql`now() - interval '30 days'`;
    const [[today], [month], [activeSubs], [newSubs], [payToday], daily, byChannel, top, redeemed, [pendingOld], [mediaFailed], [pendingReviews]] = await Promise.all([
      this.db.select({ total: sql<number>`coalesce(sum(${orders.total}),0)`, count: sql<number>`count(*)` }).from(orders).where(and(SOLD, sql`${orders.paidAt} >= ${TODAY}`)),
      this.db.select({ total: sql<number>`coalesce(sum(${orders.total}),0)`, count: sql<number>`count(*)` }).from(orders).where(and(SOLD, sql`${orders.paidAt} >= ${d30}`)),
      this.db.select({ c: sql<number>`count(distinct ${subscriptions.userId})` }).from(subscriptions).where(and(sql`${subscriptions.startsAt} <= now()`, gt(subscriptions.endsAt, now))),
      this.db.select({ c: sql<number>`count(*)` }).from(subscriptions).innerJoin(orders, eq(orders.id, subscriptions.orderId)).where(and(isNull(orders.giftedBy), sql`${subscriptions.createdAt} >= now() - interval '7 days'`)),
      this.db.select({ failed: sql<number>`count(*) filter (where ${payments.status} = 'failed')`, total: sql<number>`count(*)` }).from(payments).where(sql`${payments.createdAt} >= ${TODAY}`),
      this.db.execute<{ day: string; total: string }>(sql`
        select to_char(d, 'YYYY-MM-DD') as day, coalesce(sum(o.total), 0) as total
        from generate_series(date_trunc('day', now() at time zone 'Asia/Tehran') - interval '6 days', date_trunc('day', now() at time zone 'Asia/Tehran'), interval '1 day') d
        left join orders o on o.status = 'paid' and o.gifted_by is null and date_trunc('day', o.paid_at at time zone 'Asia/Tehran') = d
        group by d order by d`),
      this.db.select({ channel: orders.channel, count: sql<number>`count(*)`, total: sql<number>`coalesce(sum(${orders.total}),0)` }).from(orders).where(and(SOLD, sql`${orders.paidAt} >= ${d30}`)).groupBy(orders.channel),
      this.db.select({ bookId: orderItems.bookId, title: books.title, count: sql<number>`count(*)` }).from(orderItems)
        .innerJoin(orders, eq(orders.id, orderItems.orderId)).innerJoin(books, eq(books.id, orderItems.bookId))
        .where(and(SOLD, sql`${orders.paidAt} >= ${d30}`)).groupBy(orderItems.bookId, books.title).orderBy(desc(sql`count(*)`)).limit(5),
      this.db.select({ bookId: subscriptionRedemptions.bookId, count: sql<number>`count(*)` }).from(subscriptionRedemptions).where(sql`${subscriptionRedemptions.createdAt} >= ${d30}`).groupBy(subscriptionRedemptions.bookId),
      this.db.select({ c: sql<number>`count(*)` }).from(orders).where(and(eq(orders.status, 'pending'), sql`${orders.createdAt} < now() - interval '30 minutes'`, sql`${orders.createdAt} > now() - interval '1 day'`)),
      this.db.select({ c: sql<number>`count(*)` }).from(mediaFiles).where(eq(mediaFiles.status, 'failed')),
      this.db.select({ c: sql<number>`count(*)` }).from(reviews).where(eq(reviews.approved, false)),
    ]);
    const red = new Map(redeemed.map((r) => [r.bookId, n(r.count)]));
    const channels = (['web', 'app', 'bazaar', 'myket'] as const).map((c) => {
      const r = byChannel.find((x) => x.channel === c);
      return { channel: c, count: n(r?.count), total: n(r?.total) };
    });
    return {
      today: { total: n(today.total), orders: n(today.count) },
      last30: { total: n(month.total), orders: n(month.count) },
      activeSubscribers: n(activeSubs.c), newSubscriptions7d: n(newSubs.c),
      paymentsToday: { failed: n(payToday.failed), total: n(payToday.total) },
      daily: daily.rows.map((r) => ({ day: r.day, total: n(r.total) })),
      channels,
      topBooks: top.map((t) => ({ bookId: t.bookId, title: t.title, sold: n(t.count), redeemed: red.get(t.bookId!) ?? 0 })),
      attention: { pendingOrders: n(pendingOld.c), failedMedia: n(mediaFailed.c), pendingReviews: n(pendingReviews.c), stores: this.store.enabledStores() },
    };
  }

  // ---------- سفارش‌ها ----------
  private orderWhere(f: OrderFilter): SQL | undefined {
    const conds: (SQL | undefined)[] = [];
    if (f.status) conds.push(eq(orders.status, f.status));
    if (f.channel === 'gift') conds.push(sql`${orders.giftedBy} is not null`);
    else if (f.channel) conds.push(and(eq(orders.channel, f.channel), isNull(orders.giftedBy)));
    if (f.range === 'today') conds.push(sql`${orders.createdAt} >= ${TODAY}`);
    if (f.range === '7d') conds.push(sql`${orders.createdAt} >= now() - interval '7 days'`);
    if (f.range === '30d') conds.push(sql`${orders.createdAt} >= now() - interval '30 days'`);
    const q = toLatinDigits(f.q?.trim() ?? '');
    if (q) {
      const like = `%${q.replace(/[%_\\]/g, '')}%`;
      conds.push(or(
        ilike(users.mobile, like),
        sql`${orders.id}::text ilike ${q.replace(/[%_\\#]/g, '').toLowerCase() + '%'}`,
        sql`exists (select 1 from payments p where p.order_id = "orders"."id" and p.ref_id ilike ${like})`,
      ));
    }
    return conds.length ? and(...conds) : undefined;
  }

  async listOrders(f: OrderFilter, limit = 20) {
    const where = this.orderWhere(f);
    const page = Math.max(1, f.page ?? 1);
    const base = this.db.select({
      id: orders.id, status: orders.status, channel: orders.channel, total: orders.total, createdAt: orders.createdAt, paidAt: orders.paidAt,
      gifted: sql<boolean>`${orders.giftedBy} is not null`, mobile: users.mobile, userId: users.id,
      refId: sql<string | null>`(select p.ref_id from payments p where p.order_id = "orders"."id" order by p.created_at desc limit 1)`,
      itemCount: sql<number>`(select count(*) from order_items i where i.order_id = "orders"."id")`,
      firstItem: sql<string | null>`(select coalesce(b.title, sp.title) || ' · ' || i.kind from order_items i left join books b on b.id = i.book_id left join subscription_plans sp on sp.id = i.plan_id where i.order_id = "orders"."id" limit 1)`,
    }).from(orders).innerJoin(users, eq(users.id, orders.userId)).where(where);
    const [items, [{ total }]] = await Promise.all([
      base.orderBy(desc(orders.createdAt)).limit(limit).offset((page - 1) * limit),
      this.db.select({ total: sql<number>`count(*)` }).from(orders).innerJoin(users, eq(users.id, orders.userId)).where(where),
    ]);
    return { items: items.map((i) => ({ ...i, itemCount: n(i.itemCount) })), total: n(total), page, limit };
  }

  async exportOrdersCsv(f: OrderFilter) {
    const { items } = await this.listOrders({ ...f, page: 1 }, 10_000);
    const esc = csvCell;
    const head = ['شناسه سفارش', 'موبایل', 'اقلام', 'تعداد اقلام', 'مبلغ (تومان)', 'کانال', 'اهدایی', 'وضعیت', 'کد پیگیری', 'زمان ثبت', 'زمان پرداخت'];
    const rows = items.map((o) => [o.id, o.mobile, o.firstItem, o.itemCount, o.total, o.channel, o.gifted ? 'بله' : 'خیر', o.status, o.refId, o.createdAt.toISOString(), o.paidAt?.toISOString() ?? '']);
    // BOM برای نمایش درست فارسی در اکسل
    return '﻿' + [head, ...rows].map((r) => r.map(esc).join(',')).join('\r\n');
  }

  async orderDetail(id: string) {
    const [row] = await this.db.select({ o: orders, mobile: users.mobile, couponCode: coupons.code, couponPercent: coupons.percent })
      .from(orders).innerJoin(users, eq(users.id, orders.userId)).leftJoin(coupons, eq(coupons.id, orders.couponId)).where(eq(orders.id, id)).limit(1);
    if (!row) throw new NotFoundException({ message: 'سفارش پیدا نشد' });
    const [items, pays, sp, giftedBy] = await Promise.all([
      this.db.select({ kind: orderItems.kind, price: orderItems.price, bookId: orderItems.bookId, bookTitle: books.title, planTitle: subscriptionPlans.title })
        .from(orderItems).leftJoin(books, eq(books.id, orderItems.bookId)).leftJoin(subscriptionPlans, eq(subscriptionPlans.id, orderItems.planId)).where(eq(orderItems.orderId, id)),
      this.db.select({ id: payments.id, gateway: payments.gateway, amount: payments.amount, authority: payments.authority, refId: payments.refId, status: payments.status, createdAt: payments.createdAt, verifiedAt: payments.verifiedAt })
        .from(payments).where(eq(payments.orderId, id)).orderBy(payments.createdAt),
      this.db.select({ store: storePurchases.store, sku: storePurchases.sku, storeOrderId: storePurchases.storeOrderId, createdAt: storePurchases.createdAt }).from(storePurchases).where(eq(storePurchases.orderId, id)),
      row.o.giftedBy ? this.db.select({ mobile: users.mobile }).from(users).where(eq(users.id, row.o.giftedBy)).limit(1) : Promise.resolve([]),
    ]);
    const o = row.o;
    return {
      id: o.id, status: o.status, channel: o.channel, subtotal: o.subtotal, discount: o.discount, total: o.total, createdAt: o.createdAt, paidAt: o.paidAt,
      user: { id: o.userId, mobile: row.mobile },
      coupon: row.couponCode ? { code: row.couponCode, percent: row.couponPercent } : null,
      gift: o.giftedBy ? { by: giftedBy[0]?.mobile ?? null, note: o.note } : null,
      items: items.map((i) => ({ kind: i.kind, price: i.price, title: i.bookTitle ?? i.planTitle ?? '—' })),
      payments: pays, storePurchase: sp[0] ?? null,
    };
  }

  // ---------- کاربران ----------
  async listUsers(f: { q?: string; role?: 'customer' | 'editor' | 'admin'; page?: number }, limit = 20) {
    const conds: (SQL | undefined)[] = [];
    if (f.role) conds.push(eq(users.role, f.role));
    const q = toLatinDigits(f.q?.trim() ?? '').replace(/[%_\\]/g, '');
    if (q) conds.push(or(ilike(users.mobile, `%${q}%`), ilike(users.name, `%${q}%`)));
    const where = conds.length ? and(...conds) : undefined;
    const page = Math.max(1, f.page ?? 1);
    const [items, [{ total }]] = await Promise.all([
      this.db.select({
        id: users.id, mobile: users.mobile, name: users.name, role: users.role, createdAt: users.createdAt,
        subscriptionUntil: sql<Date | null>`(select max(s.ends_at) from subscriptions s where s.user_id = "users"."id" and s.ends_at > now())`,
        purchases: sql<number>`(select count(*) from orders o where o.user_id = "users"."id" and o.status = 'paid' and o.gifted_by is null)`,
      }).from(users).where(where).orderBy(desc(users.createdAt)).limit(limit).offset((page - 1) * limit),
      this.db.select({ total: sql<number>`count(*)` }).from(users).where(where),
    ]);
    return { items: items.map((u) => ({ ...u, purchases: n(u.purchases) })), total: n(total), page, limit };
  }

  private async user(id: string) {
    const [u] = await this.db.select().from(users).where(eq(users.id, id)).limit(1);
    if (!u) throw new NotFoundException({ message: 'کاربر پیدا نشد' });
    return u;
  }

  async userDetail(id: string) {
    const u = await this.user(id);
    const [sub, lib, ords, devs, [spent], log] = await Promise.all([
      this.subs.status(id),
      this.db.select({ bookId: entitlements.bookId, title: books.title, package: entitlements.package, source: entitlements.source, expiresAt: entitlements.expiresAt })
        .from(entitlements).innerJoin(books, eq(books.id, entitlements.bookId))
        .where(and(eq(entitlements.userId, id), or(isNull(entitlements.expiresAt), gt(entitlements.expiresAt, new Date())))).orderBy(desc(entitlements.createdAt)),
      this.db.select({ id: orders.id, status: orders.status, channel: orders.channel, total: orders.total, createdAt: orders.createdAt, gifted: sql<boolean>`${orders.giftedBy} is not null` })
        .from(orders).where(eq(orders.userId, id)).orderBy(desc(orders.createdAt)).limit(50),
      this.db.select({ id: devices.id, label: devices.label, lastSeenAt: devices.lastSeenAt, createdAt: devices.createdAt }).from(devices).where(eq(devices.userId, id)).orderBy(desc(devices.lastSeenAt)),
      this.db.select({ total: sql<number>`coalesce(sum(${orders.total}),0)`, count: sql<number>`count(*)` }).from(orders).where(and(eq(orders.userId, id), SOLD)),
      this.db.select({ action: adminAudit.action, data: adminAudit.data, createdAt: adminAudit.createdAt, admin: users.mobile })
        .from(adminAudit).leftJoin(users, eq(users.id, adminAudit.adminId)).where(eq(adminAudit.targetUserId, id)).orderBy(desc(adminAudit.createdAt)).limit(30),
    ]);
    return {
      user: { id: u.id, mobile: u.mobile, name: u.name, role: u.role, createdAt: u.createdAt },
      stats: { purchases: n(spent.count), spent: n(spent.total) },
      subscription: sub, library: lib, orders: ords, devices: devs, audit: log,
    };
  }

  async setRole(adminId: string, userId: string, role: 'customer' | 'editor' | 'admin') {
    if (adminId === userId) throw new BadRequestException({ message: 'نقش خودتان را نمی‌توانید تغییر دهید' });
    const u = await this.user(userId);
    if (u.role === role) return { role };
    await this.db.transaction(async (tx) => {
      await tx.update(users).set({ role }).where(eq(users.id, userId));
      // نقش در توکن دسترسی است؛ با باطل کردن نشست‌ها، نقش تازه حداکثر پس از عمر توکن (۱۵ دقیقه) اعمال می‌شود
      await tx.update(sessions).set({ revokedAt: new Date() }).where(and(eq(sessions.userId, userId), isNull(sessions.revokedAt)));
      await tx.insert(adminAudit).values({ adminId, action: 'role', targetUserId: userId, data: { from: u.role, to: role } });
    });
    return { role };
  }

  async removeDevice(adminId: string, userId: string, deviceId: string) {
    const [d] = await this.db.delete(devices).where(and(eq(devices.id, deviceId), eq(devices.userId, userId))).returning({ label: devices.label });
    if (!d) throw new NotFoundException({ message: 'دستگاه پیدا نشد' });
    await this.audit(adminId, 'device_removed', userId, { device: d.label });
    return { ok: true };
  }

  async logoutAll(adminId: string, userId: string) {
    await this.user(userId);
    const r = await this.db.update(sessions).set({ revokedAt: new Date() }).where(and(eq(sessions.userId, userId), isNull(sessions.revokedAt))).returning({ id: sessions.id });
    await this.audit(adminId, 'logout_all', userId, { sessions: r.length });
    return { revoked: r.length };
  }

  /** اهدای دستی کتاب یا اشتراک، با دلیل؛ در گزارش تغییرات ثبت می‌شود. */
  async gift(adminId: string, userId: string, g: { bookId: string; package: 'audio' | 'bundle'; reason: string } | { planId: string; reason: string }) {
    await this.user(userId);
    let detail: Record<string, unknown>;
    let res;
    if ('planId' in g) {
      const [plan] = await this.db.select().from(subscriptionPlans).where(eq(subscriptionPlans.id, g.planId)).limit(1);
      if (!plan) throw new NotFoundException({ message: 'طرح اشتراک پیدا نشد' });
      res = await this.checkout.gift(adminId, userId, { kind: 'subscription', planId: plan.id, price: 0 }, g.reason);
      detail = { plan: plan.title, reason: g.reason };
    } else {
      const b = (await loadShopBooks(this.db, [g.bookId])).get(g.bookId);
      if (!b) throw new NotFoundException({ message: 'کتاب پیدا نشد' });
      if (g.package === 'bundle' && finalBundle(b) == null) throw new BadRequestException({ message: 'این کتاب بسته‌ی صوتی + تصویری ندارد' });
      const [have] = await this.db.select({ p: entitlements.package }).from(entitlements)
        .where(and(eq(entitlements.userId, userId), eq(entitlements.bookId, g.bookId), eq(entitlements.source, 'purchase'))).limit(1);
      if (have && (have.p === 'bundle' || g.package === 'audio')) throw new ConflictException({ message: 'کاربر این بسته را از قبل دارد' });
      res = await this.checkout.gift(adminId, userId, { kind: have ? 'upgrade' : g.package, bookId: g.bookId, price: 0 }, g.reason);
      detail = { book: b.title, package: g.package, reason: g.reason };
    }
    await this.audit(adminId, 'gift', userId, { ...detail, orderId: res.orderId });
    return res;
  }

  // ---------- طرح‌ها ----------
  plans() { return this.db.select().from(subscriptionPlans).orderBy(subscriptionPlans.months); }

  async updatePlan(adminId: string, id: string, p: { price?: number; monthlyQuota?: number; active?: boolean }) {
    const [before] = await this.db.select().from(subscriptionPlans).where(eq(subscriptionPlans.id, id)).limit(1);
    if (!before) throw new NotFoundException({ message: 'طرح اشتراک پیدا نشد' });
    const [row] = await this.db.update(subscriptionPlans).set(p).where(eq(subscriptionPlans.id, id)).returning();
    await this.audit(adminId, 'plan', null, { plan: before.code, from: { price: before.price, monthlyQuota: before.monthlyQuota, active: before.active }, to: p });
    return row;
  }

  /** فهرست کتاب‌های منتشرشده برای انتخاب در فرم اهدا */
  bookOptions(q: string) {
    const like = `%${q.replace(/[%_\\]/g, '')}%`;
    return this.db.select({ id: books.id, title: books.title, priceBundle: books.priceBundle }).from(books)
      .where(and(eq(books.status, 'published'), q ? ilike(books.title, like) : undefined)).orderBy(books.title).limit(20);
  }
}

