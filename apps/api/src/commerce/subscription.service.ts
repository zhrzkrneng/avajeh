import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { and, asc, count, desc, eq, gt, lte, sql } from 'drizzle-orm';
import { addMonths } from '@avajeh/shared';
import { DB, Database } from '../db/database';
import { books, entitlements, subscriptionPlans, subscriptionRedemptions, subscriptions } from '../db/schema';
import { AccessService } from './access.service';

/** دوره‌ی ماهانه‌ی جاری: [شروع + k ماه، شروع + k+1 ماه) — سهمیه‌ی هر دوره مستقل است و منتقل نمی‌شود. */
export function currentPeriod(startsAt: Date, endsAt: Date, now = new Date()) {
  let k = 0;
  while (addMonths(startsAt, k + 1) <= now && addMonths(startsAt, k + 1) < endsAt) k++;
  const periodEnd = addMonths(startsAt, k + 1);
  return { period: k, periodStart: addMonths(startsAt, k), periodEnd: periodEnd < endsAt ? periodEnd : endsAt };
}

@Injectable()
export class SubscriptionService {
  constructor(@Inject(DB) private readonly db: Database, private readonly access: AccessService) {}

  private async activeRow(userId: string, now = new Date()) {
    const [row] = await this.db.select({ s: subscriptions, plan: subscriptionPlans }).from(subscriptions)
      .innerJoin(subscriptionPlans, eq(subscriptionPlans.id, subscriptions.planId))
      .where(and(eq(subscriptions.userId, userId), lte(subscriptions.startsAt, now), gt(subscriptions.endsAt, now)))
      .orderBy(asc(subscriptions.startsAt)).limit(1);
    return row ?? null;
  }

  async status(userId: string) {
    const now = new Date();
    const row = await this.activeRow(userId, now);
    const [latest] = await this.db.select({ endsAt: subscriptions.endsAt }).from(subscriptions)
      .where(eq(subscriptions.userId, userId)).orderBy(desc(subscriptions.endsAt)).limit(1);
    if (!row) return { active: null, paidUntil: latest && latest.endsAt > now ? latest.endsAt : null };
    const p = currentPeriod(row.s.startsAt, row.s.endsAt, now);
    const [{ used }] = await this.db.select({ used: count() }).from(subscriptionRedemptions)
      .where(and(eq(subscriptionRedemptions.subscriptionId, row.s.id), eq(subscriptionRedemptions.period, p.period)));
    return {
      active: {
        id: row.s.id, plan: { code: row.plan.code, title: row.plan.title }, startsAt: row.s.startsAt, endsAt: row.s.endsAt,
        periodStart: p.periodStart, periodEnd: p.periodEnd, quota: row.plan.monthlyQuota, used, remaining: Math.max(0, row.plan.monthlyQuota - used),
      },
      paidUntil: latest.endsAt,
    };
  }

  /** دریافت یک کتاب با اشتراک: صوت + ویدیو، یک عدد از سهمیه‌ی همین ماه. قفل ردیف اشتراک از عبور هم‌زمان از سقف جلوگیری می‌کند. */
  async redeem(userId: string, bookId: string) {
    await this.db.transaction(async (tx) => {
      const now = new Date();
      const [row] = await tx.select({ s: subscriptions, quota: subscriptionPlans.monthlyQuota }).from(subscriptions)
        .innerJoin(subscriptionPlans, eq(subscriptionPlans.id, subscriptions.planId))
        .where(and(eq(subscriptions.userId, userId), lte(subscriptions.startsAt, now), gt(subscriptions.endsAt, now)))
        .orderBy(asc(subscriptions.startsAt)).limit(1).for('update', { of: subscriptions });
      if (!row) throw new ConflictException({ message: 'اشتراک فعالی ندارید' });
      const [b] = await tx.select({ id: books.id }).from(books).where(and(eq(books.id, bookId), eq(books.status, 'published'))).limit(1);
      if (!b) throw new NotFoundException({ message: 'کتاب پیدا نشد' });
      const a = await this.access.forBook(userId, bookId);
      if (a.effective === 'bundle') throw new ConflictException({ message: 'صوت و ویدیوی این کتاب از قبل در کتابخانه‌ی شماست' });
      const p = currentPeriod(row.s.startsAt, row.s.endsAt, now);
      const [{ used }] = await tx.select({ used: count() }).from(subscriptionRedemptions)
        .where(and(eq(subscriptionRedemptions.subscriptionId, row.s.id), eq(subscriptionRedemptions.period, p.period)));
      if (used >= row.quota) throw new ConflictException({ message: 'سهمیه‌ی این ماه تمام شده است؛ سهمیه‌ی تازه از ابتدای ماه بعدِ اشتراک فعال می‌شود' });
      await tx.insert(subscriptionRedemptions).values({ subscriptionId: row.s.id, userId, bookId, period: p.period })
        .onConflictDoUpdate({ target: [subscriptionRedemptions.subscriptionId, subscriptionRedemptions.bookId], set: { period: p.period, createdAt: now } });
      await tx.insert(entitlements).values({ userId, bookId, package: 'bundle', source: 'subscription', expiresAt: row.s.endsAt })
        .onConflictDoUpdate({ target: [entitlements.userId, entitlements.bookId, entitlements.source], set: { package: 'bundle', expiresAt: row.s.endsAt } });
    });
    return this.status(userId);
  }

  /** ساخت اشتراک پس از پرداخت؛ اگر اشتراک فعال/پیش‌خرید دارد، از پایان آن شروع می‌شود و کتاب‌های اشتراکی تمدید می‌شوند. */
  async grant(tx: Parameters<Parameters<Database['transaction']>[0]>[0], userId: string, planId: string, orderId: string) {
    const now = new Date();
    const [plan] = await tx.select().from(subscriptionPlans).where(eq(subscriptionPlans.id, planId)).limit(1);
    const [latest] = await tx.select({ endsAt: subscriptions.endsAt }).from(subscriptions)
      .where(and(eq(subscriptions.userId, userId), gt(subscriptions.endsAt, now))).orderBy(desc(subscriptions.endsAt)).limit(1);
    const startsAt = latest ? latest.endsAt : now;
    const endsAt = addMonths(startsAt, plan.months);
    await tx.insert(subscriptions).values({ userId, planId, orderId, startsAt, endsAt });
    await tx.update(entitlements).set({ expiresAt: endsAt })
      .where(and(eq(entitlements.userId, userId), eq(entitlements.source, 'subscription'), gt(entitlements.expiresAt, now), sql`${entitlements.expiresAt} <= ${startsAt}`));
  }
}
