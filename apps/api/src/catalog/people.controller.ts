import { BadRequestException, Body, ConflictException, Controller, Delete, Get, HttpCode, Inject, NotFoundException, Param, ParseUUIDPipe, Patch, Query, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import { and, asc, eq, ilike, ne, sql } from 'drizzle-orm';
import { ZodPipe } from '../common/zod.pipe';
import { AuthGuard, Roles } from '../auth/auth.guard';
import { DB, Database } from '../db/database';
import { bookPeople, books, people, publishers } from '../db/schema';

const uuid = new ParseUUIDPipe({ exceptionFactory: () => new BadRequestException({ message: 'شناسه نامعتبر است' }) });
const nameSchema = z.object({ name: z.string({ required_error: 'نام را وارد کنید' }).trim().min(2, 'نام دست‌کم ۲ حرف').max(120, 'نام طولانی است') });
const like = (q?: string) => `%${(q ?? '').trim().replace(/[%_\\]/g, '')}%`;

/**
 * نویسندگان، گویندگان، مترجمان و ناشران. هنگام ذخیره‌ی کتاب با نام ساخته می‌شوند؛ این‌جا غلط تایپی اصلاح
 * و موارد تکراری ادغام می‌شوند: تغییر نام به نامی که از قبل هست = ادغام (کتاب‌ها به مورد موجود منتقل می‌شوند).
 */
@Controller('admin')
@UseGuards(AuthGuard)
@Roles('admin', 'editor')
export class AdminPeopleController {
  constructor(@Inject(DB) private readonly db: Database) {}

  @Get('people')
  async listPeople(@Query('q') q?: string) {
    const rows = await this.db.select({
      id: people.id, name: people.name,
      books: sql<number>`(select count(distinct bp.book_id) from book_people bp where bp.person_id = "people"."id")`,
      roles: sql<string[]>`coalesce((select array_agg(distinct bp.role::text) from book_people bp where bp.person_id = "people"."id"), '{}')`,
    }).from(people).where(q ? ilike(people.name, like(q)) : undefined).orderBy(asc(people.name)).limit(200);
    return rows.map((r) => ({ ...r, books: Number(r.books) }));
  }

  @Patch('people/:id')
  async renamePerson(@Param('id', uuid) id: string, @Body(new ZodPipe(nameSchema)) b: z.infer<typeof nameSchema>) {
    return this.db.transaction(async (tx) => {
      const [p] = await tx.select().from(people).where(eq(people.id, id)).limit(1);
      if (!p) throw new NotFoundException({ message: 'پیدا نشد' });
      const [target] = await tx.select().from(people).where(and(eq(people.name, b.name), ne(people.id, id))).limit(1);
      if (!target) { await tx.update(people).set({ name: b.name }).where(eq(people.id, id)); return { id, name: b.name, merged: false }; }
      // ادغام: نقش‌های این فرد به فرد موجود منتقل می‌شود (تکراری‌ها نادیده گرفته می‌شوند) و این ردیف حذف می‌شود
      await tx.execute(sql`insert into book_people (book_id, person_id, role) select book_id, ${target.id}, role from book_people where person_id = ${id} on conflict do nothing`);
      await tx.delete(people).where(eq(people.id, id));
      return { id: target.id, name: target.name, merged: true };
    });
  }

  @Delete('people/:id') @HttpCode(204)
  async deletePerson(@Param('id', uuid) id: string) {
    const [{ c }] = await this.db.select({ c: sql<number>`count(*)` }).from(bookPeople).where(eq(bookPeople.personId, id));
    if (Number(c) > 0) throw new ConflictException({ message: 'این نام در کتاب‌هایی استفاده شده است؛ ابتدا از آن کتاب‌ها حذفش کنید یا با نام دیگری ادغامش کنید' });
    const [d] = await this.db.delete(people).where(eq(people.id, id)).returning({ id: people.id });
    if (!d) throw new NotFoundException({ message: 'پیدا نشد' });
  }

  @Get('publishers')
  async listPublishers(@Query('q') q?: string) {
    const rows = await this.db.select({ id: publishers.id, name: publishers.name, books: sql<number>`(select count(*) from books b where b.publisher_id = "publishers"."id")` })
      .from(publishers).where(q ? ilike(publishers.name, like(q)) : undefined).orderBy(asc(publishers.name)).limit(200);
    return rows.map((r) => ({ ...r, books: Number(r.books) }));
  }

  @Patch('publishers/:id')
  async renamePublisher(@Param('id', uuid) id: string, @Body(new ZodPipe(nameSchema)) b: z.infer<typeof nameSchema>) {
    return this.db.transaction(async (tx) => {
      const [p] = await tx.select().from(publishers).where(eq(publishers.id, id)).limit(1);
      if (!p) throw new NotFoundException({ message: 'پیدا نشد' });
      const [target] = await tx.select().from(publishers).where(and(eq(publishers.name, b.name), ne(publishers.id, id))).limit(1);
      if (!target) { await tx.update(publishers).set({ name: b.name }).where(eq(publishers.id, id)); return { id, name: b.name, merged: false }; }
      await tx.update(books).set({ publisherId: target.id }).where(eq(books.publisherId, id));
      await tx.delete(publishers).where(eq(publishers.id, id));
      return { id: target.id, name: target.name, merged: true };
    });
  }

  @Delete('publishers/:id') @HttpCode(204)
  async deletePublisher(@Param('id', uuid) id: string) {
    const [{ c }] = await this.db.select({ c: sql<number>`count(*)` }).from(books).where(eq(books.publisherId, id));
    if (Number(c) > 0) throw new ConflictException({ message: 'این ناشر در کتاب‌هایی استفاده شده است؛ ابتدا ناشر آن کتاب‌ها را عوض کنید یا ادغامش کنید' });
    const [d] = await this.db.delete(publishers).where(eq(publishers.id, id)).returning({ id: publishers.id });
    if (!d) throw new NotFoundException({ message: 'پیدا نشد' });
  }
}
