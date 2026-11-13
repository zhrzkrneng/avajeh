import { BadRequestException, Body, Controller, Delete, Get, HttpCode, Inject, Injectable, Module, NotFoundException, Param, ParseUUIDPipe, Patch, Put, Query, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import { and, count, desc, eq, sql } from 'drizzle-orm';
import { ZodPipe } from '../common/zod.pipe';
import { AuthModule } from '../auth/auth.module';
import { CommerceModule } from '../commerce/commerce.module';
import { AuthGuard, CurrentUser, Roles } from '../auth/auth.guard';
import { AuthUser } from '../auth/token.service';
import { DB, Database } from '../db/database';
import { books, entitlements, reviews, users } from '../db/schema';

const uuid = new ParseUUIDPipe({ exceptionFactory: () => new BadRequestException({ message: 'شناسه نامعتبر است' }) });
const reviewSchema = z.object({
  rating: z.number({ required_error: 'امتیاز را انتخاب کنید', invalid_type_error: 'امتیاز را انتخاب کنید' }).int().min(1, 'امتیاز ۱ تا ۵').max(5, 'امتیاز ۱ تا ۵'),
  body: z.string().trim().max(1000, 'نظر حداکثر ۱۰۰۰ نویسه').optional(),
});
const page = z.coerce.number().int().min(1).max(1000).default(1);
/** نام نمایشی: نام کاربر یا «کاربر آواژه»؛ شماره‌ی موبایل هرگز نمایش داده نمی‌شود */
const displayName = (n: string | null) => n?.trim() || 'کاربر آواژه';

@Injectable()
export class ReviewsService {
  constructor(@Inject(DB) private readonly db: Database) {}

  private async publishedBook(where: ReturnType<typeof eq>) {
    const [b] = await this.db.select({ id: books.id }).from(books).where(and(where, eq(books.status, 'published'))).limit(1);
    if (!b) throw new NotFoundException({ message: 'کتاب پیدا نشد' });
    return b.id;
  }

  /** فقط نظرهای تأییدشده؛ میانگین و تعداد هم فقط از همان‌ها */
  async list(slug: string, p: number) {
    const bookId = await this.publishedBook(eq(books.slug, slug));
    const ok = and(eq(reviews.bookId, bookId), eq(reviews.approved, true));
    const [items, [sum]] = await Promise.all([
      this.db.select({ id: reviews.id, rating: reviews.rating, body: reviews.body, isBuyer: reviews.isBuyer, createdAt: reviews.createdAt, name: users.name })
        .from(reviews).innerJoin(users, eq(users.id, reviews.userId)).where(ok).orderBy(desc(reviews.createdAt)).limit(10).offset((p - 1) * 10),
      this.db.select({ count: count(), avg: sql<string | null>`round(avg(${reviews.rating})::numeric, 1)` }).from(reviews).where(ok),
    ]);
    return {
      summary: { count: sum.count, average: sum.avg == null ? null : Number(sum.avg) },
      items: items.map(({ name, ...r }) => ({ ...r, name: displayName(name) })), page: p,
    };
  }

  async mine(userId: string, bookId: string) {
    const [r] = await this.db.select({ rating: reviews.rating, body: reviews.body, approved: reviews.approved, isBuyer: reviews.isBuyer })
      .from(reviews).where(and(eq(reviews.userId, userId), eq(reviews.bookId, bookId))).limit(1);
    return r ?? null;
  }

  /** ثبت یا ویرایش نظر؛ هر ویرایش دوباره به صف بررسی می‌رود. برچسب «خریدار» از روی خرید واقعی تعیین می‌شود. */
  async upsert(userId: string, bookId: string, input: { rating: number; body?: string }) {
    const b = { rating: input.rating, body: input.body || null };
    await this.publishedBook(eq(books.id, bookId));
    const [bought] = await this.db.select({ id: entitlements.id }).from(entitlements)
      .where(and(eq(entitlements.userId, userId), eq(entitlements.bookId, bookId), eq(entitlements.source, 'purchase'))).limit(1);
    await this.db.insert(reviews).values({ userId, bookId, rating: b.rating, body: b.body, isBuyer: !!bought, approved: false })
      .onConflictDoUpdate({ target: [reviews.userId, reviews.bookId], set: { rating: b.rating, body: b.body, isBuyer: !!bought, approved: false, createdAt: new Date() } });
    return this.mine(userId, bookId);
  }

  async remove(userId: string, bookId: string) { await this.db.delete(reviews).where(and(eq(reviews.userId, userId), eq(reviews.bookId, bookId))); }

  async adminList(status: 'pending' | 'approved', p: number) {
    const where = eq(reviews.approved, status === 'approved');
    const [items, [{ total }]] = await Promise.all([
      this.db.select({ id: reviews.id, rating: reviews.rating, body: reviews.body, isBuyer: reviews.isBuyer, approved: reviews.approved, createdAt: reviews.createdAt, bookId: books.id, bookTitle: books.title, userId: users.id, mobile: users.mobile, name: users.name })
        .from(reviews).innerJoin(users, eq(users.id, reviews.userId)).innerJoin(books, eq(books.id, reviews.bookId))
        .where(where).orderBy(status === 'pending' ? reviews.createdAt : desc(reviews.createdAt)).limit(20).offset((p - 1) * 20),
      this.db.select({ total: count() }).from(reviews).where(where),
    ]);
    return { items, total, page: p, limit: 20 };
  }

  async moderate(id: string, approved: boolean) {
    const [r] = await this.db.update(reviews).set({ approved }).where(eq(reviews.id, id)).returning({ id: reviews.id });
    if (!r) throw new NotFoundException({ message: 'نظر پیدا نشد' });
    return { id, approved };
  }

  async adminDelete(id: string) {
    const [r] = await this.db.delete(reviews).where(eq(reviews.id, id)).returning({ id: reviews.id });
    if (!r) throw new NotFoundException({ message: 'نظر پیدا نشد' });
  }
}

@Controller()
export class ReviewsController {
  constructor(private readonly svc: ReviewsService) {}

  @Get('books/:slug/reviews')
  list(@Param('slug') slug: string, @Query('page', new ZodPipe(page)) p: number) { return this.svc.list(slug, p); }

  @Get('me/reviews/:bookId') @UseGuards(AuthGuard)
  mine(@CurrentUser() u: AuthUser, @Param('bookId', uuid) bookId: string) { return this.svc.mine(u.id, bookId).then((r) => ({ review: r })); }

  @Put('me/reviews/:bookId') @UseGuards(AuthGuard)
  upsert(@CurrentUser() u: AuthUser, @Param('bookId', uuid) bookId: string, @Body(new ZodPipe(reviewSchema)) b: z.infer<typeof reviewSchema>) { return this.svc.upsert(u.id, bookId, b); }

  @Delete('me/reviews/:bookId') @HttpCode(204) @UseGuards(AuthGuard)
  remove(@CurrentUser() u: AuthUser, @Param('bookId', uuid) bookId: string) { return this.svc.remove(u.id, bookId); }
}

@Controller('admin/reviews')
@UseGuards(AuthGuard)
@Roles('admin')
export class AdminReviewsController {
  constructor(private readonly svc: ReviewsService) {}
  @Get() list(@Query('status', new ZodPipe(z.enum(['pending', 'approved']).default('pending'))) s: 'pending' | 'approved', @Query('page', new ZodPipe(page)) p: number) { return this.svc.adminList(s, p); }
  @Patch(':id') moderate(@Param('id', uuid) id: string, @Body(new ZodPipe(z.object({ approved: z.boolean() }))) b: { approved: boolean }) { return this.svc.moderate(id, b.approved); }
  @Delete(':id') @HttpCode(204) del(@Param('id', uuid) id: string) { return this.svc.adminDelete(id); }
}

@Module({ imports: [AuthModule, CommerceModule], controllers: [ReviewsController, AdminReviewsController], providers: [ReviewsService] })
export class ReviewsModule {}
