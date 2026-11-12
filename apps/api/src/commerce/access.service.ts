import { Inject, Injectable } from '@nestjs/common';
import { and, eq, gt, inArray, isNull, or } from 'drizzle-orm';
import { DB, Database } from '../db/database';
import { entitlements } from '../db/schema';

export type Pkg = 'audio' | 'bundle';
export interface Access { purchase: Pkg | null; subscription: boolean; effective: Pkg | null; subscriptionExpiresAt: Date | null }

const rank = (p: Pkg | null) => (p === 'bundle' ? 2 : p === 'audio' ? 1 : 0);
export const better = (a: Pkg | null, b: Pkg | null): Pkg | null => (rank(a) >= rank(b) ? a : b);

/** خلاصه‌ی دسترسی کاربر به کتاب‌ها؛ تنها منبع تصمیم، جدول entitlements است. */
@Injectable()
export class AccessService {
  constructor(@Inject(DB) private readonly db: Database) {}

  async forBooks(userId: string, bookIds: string[]): Promise<Map<string, Access>> {
    const out = new Map<string, Access>();
    if (bookIds.length === 0) return out;
    const rows = await this.db.select().from(entitlements).where(and(
      eq(entitlements.userId, userId), inArray(entitlements.bookId, bookIds),
      or(isNull(entitlements.expiresAt), gt(entitlements.expiresAt, new Date())),
    ));
    for (const id of bookIds) out.set(id, { purchase: null, subscription: false, effective: null, subscriptionExpiresAt: null });
    for (const r of rows) {
      const a = out.get(r.bookId)!;
      if (r.source === 'purchase') a.purchase = better(a.purchase, r.package);
      else { a.subscription = true; a.subscriptionExpiresAt = r.expiresAt; }
      a.effective = better(a.effective, r.source === 'purchase' ? r.package : 'bundle');
    }
    return out;
  }

  async forBook(userId: string, bookId: string): Promise<Access> {
    return (await this.forBooks(userId, [bookId])).get(bookId)!;
  }
}
