import { Controller, Get, Inject } from '@nestjs/common';
import { asc, eq } from 'drizzle-orm';
import { DB, Database } from '../db/database';
import { subscriptionPlans } from '../db/schema';

@Controller('subscription-plans')
export class PlansController {
  constructor(@Inject(DB) private readonly db: Database) {}

  @Get()
  list() {
    return this.db.select({ id: subscriptionPlans.id, code: subscriptionPlans.code, title: subscriptionPlans.title, months: subscriptionPlans.months, price: subscriptionPlans.price, monthlyQuota: subscriptionPlans.monthlyQuota })
      .from(subscriptionPlans).where(eq(subscriptionPlans.active, true)).orderBy(asc(subscriptionPlans.months));
  }
}
