import { DEFAULT_SUBSCRIPTION_PLANS } from '@avajeh/shared';
import { Database } from './database';
import { subscriptionPlans } from './schema';
import { seedHomeBlocks } from '../catalog/home-blocks';

/** داده‌های ضروری؛ اجرای چندباره بی‌خطر است و قیمت‌هایی را که ادمین تغییر داده بازنویسی نمی‌کند. */
export async function seedEssentials(db: Database): Promise<void> {
  await db
    .insert(subscriptionPlans)
    .values(DEFAULT_SUBSCRIPTION_PLANS.map((p) => ({ code: p.code, title: p.title, months: p.months, price: p.price, monthlyQuota: p.monthlyQuota })))
    .onConflictDoNothing({ target: subscriptionPlans.code });
  await seedHomeBlocks(db);
}
