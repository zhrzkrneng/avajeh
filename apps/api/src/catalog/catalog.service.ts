import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { and, asc, count, desc, eq, ilike, inArray, or, sql, SQL, gt } from 'drizzle-orm';
import { applyDiscount } from '@avajeh/shared';
import { DB, Database } from '../db/database';
import { bookPeople, books, categories, entitlements, mediaFiles, orderItems, people, publishers } from '../db/schema';
import { slugify } from './slug';
import { StorageService } from '../storage/storage.service';
import { MediaProcessorService } from '../media/media-processor.service';

export type PersonRole = 'author' | 'narrator' | 'translator';
export interface BookInput {
  title: string;
  description?: string | null;
  categoryId?: string | null;
  publisherName?: string | null;
  authors: string[];
  narrators: string[];
  translators: string[];
  priceAudio: number;
  priceBundle?: number | null;
  discountPercent: number;
  previewAudioSeconds: number;
  previewVideoSeconds: number;
}


@Injectable()
export class CatalogService {
  constructor(@Inject(DB) private readonly db: Database, private readonly storage: StorageService, private readonly processor: MediaProcessorService) {}

  // ---------- ابزارها ----------
  private async uniqueSlug(title: string, exceptId?: string): Promise<string> {
    const base = slugify(title);
    for (let i = 0; i < 50; i++) {
      const candidate = i === 0 ? base : `${base}-${i + 1}`;
      const [hit] = await this.db.select({ id: books.id }).from(books).where(eq(books.slug, candidate)).limit(1);
      if (!hit || hit.id === exceptId) return candidate;
    }
    throw new ConflictException({ message: 'ساخت نامک یکتا ممکن نشد؛ عنوان را تغییر دهید' });
  }

  private async publisherId(name?: string | null): Promise<string | null> {
    const n = name?.trim();
    if (!n) return null;
    const [row] = await this.db.insert(publishers).values({ name: n })
      .onConflictDoUpdate({ target: publishers.name, set: { name: n } }).returning({ id: publishers.id });
    return row.id;
  }

  private async setPeople(bookId: string, input: Pick<BookInput, 'authors' | 'narrators' | 'translators'>) {
    await this.db.delete(bookPeople).where(eq(bookPeople.bookId, bookId));
    const entries: [PersonRole, string[]][] = [['author', input.authors], ['narrator', input.narrators], ['translator', input.translators]];
    for (const [role, names] of entries) {
      for (const raw of new Set(names.map((s) => s.trim()).filter(Boolean))) {
        let [p] = await this.db.select({ id: people.id }).from(people).where(eq(people.name, raw)).limit(1);
        if (!p) [p] = await this.db.insert(people).values({ name: raw }).returning({ id: people.id });
        await this.db.insert(bookPeople).values({ bookId, personId: p.id, role }).onConflictDoNothing();
      }
    }
  }

  private async assertCategory(id?: string | null) {
    if (!id) return;
    const [c] = await this.db.select({ id: categories.id }).from(categories).where(eq(categories.id, id)).limit(1);
    if (!c) throw new BadRequestException({ message: 'دسته‌بندی انتخاب‌شده وجود ندارد' });
  }

  private async getBookRow(id: string) {
    const [b] = await this.db.select().from(books).where(eq(books.id, id)).limit(1);
    if (!b) throw new NotFoundException({ message: 'کتاب پیدا نشد' });
    return b;
  }

  /** اطلاعات تکمیلی (افراد، دسته، ناشر، فایل‌ها) برای گروهی از کتاب‌ها با کمترین تعداد پرس‌وجو. */
  private async enrich(rows: (typeof books.$inferSelect)[]) {
    if (rows.length === 0) return [];
    const ids = rows.map((r) => r.id);
    const [ppl, media, cats, pubs] = await Promise.all([
      this.db.select({ bookId: bookPeople.bookId, role: bookPeople.role, name: people.name }).from(bookPeople)
        .innerJoin(people, eq(people.id, bookPeople.personId)).where(inArray(bookPeople.bookId, ids)).orderBy(asc(people.name)),
      this.db.select({ bookId: mediaFiles.bookId, type: mediaFiles.type, status: mediaFiles.status, durationSeconds: mediaFiles.durationSeconds, sizeBytes: mediaFiles.sizeBytes, quality: mediaFiles.quality, previewPath: mediaFiles.previewPath, error: mediaFiles.error })
        .from(mediaFiles).where(inArray(mediaFiles.bookId, ids)),
      this.db.select().from(categories),
      this.db.select().from(publishers),
    ]);
    return rows.map((b) => {
      const mine = ppl.filter((p) => p.bookId === b.id);
      const audio = media.find((m) => m.bookId === b.id && m.type === 'audio') ?? null;
      const video = media.find((m) => m.bookId === b.id && m.type === 'video') ?? null;
      const cat = cats.find((c) => c.id === b.categoryId) ?? null;
      const strip = (m: typeof audio) => m && { status: m.status, durationSeconds: m.durationSeconds, sizeBytes: m.sizeBytes, quality: m.quality, hasPreview: !!m.previewPath, error: m.error };
      return {
        ...b,
        coverUrl: this.storage.coverUrl(b.coverPath, b.coverRemote),
        category: cat && { id: cat.id, slug: cat.slug, title: cat.title },
        publisher: pubs.find((p) => p.id === b.publisherId)?.name ?? null,
        authors: mine.filter((p) => p.role === 'author').map((p) => p.name),
        narrators: mine.filter((p) => p.role === 'narrator').map((p) => p.name),
        translators: mine.filter((p) => p.role === 'translator').map((p) => p.name),
        audio: strip(audio),
        video: strip(video),
      };
    });
  }

  /** نمای عمومی: فقط فیلدهای لازم برای فروشگاه؛ مسیر فایل‌ها هرگز برنمی‌گردد. */
  private toPublic(b: Awaited<ReturnType<CatalogService['enrich']>>[number]) {
    const videoReady = b.video?.status === 'ready';
    const bundleOnSale = b.priceBundle != null && videoReady;
    return {
      id: b.id, slug: b.slug, title: b.title, description: b.description, coverUrl: b.coverUrl,
      category: b.category, publisher: b.publisher, authors: b.authors, narrators: b.narrators, translators: b.translators,
      discountPercent: b.discountPercent,
      priceAudio: b.priceAudio, finalPriceAudio: applyDiscount(b.priceAudio, b.discountPercent),
      priceBundle: bundleOnSale ? b.priceBundle : null,
      finalPriceBundle: bundleOnSale ? applyDiscount(b.priceBundle!, b.discountPercent) : null,
      hasVideo: videoReady,
      audio: b.audio && { durationSeconds: b.audio.durationSeconds, sizeBytes: b.audio.sizeBytes, hasPreview: b.audio.hasPreview },
      video: videoReady ? { durationSeconds: b.video!.durationSeconds, sizeBytes: b.video!.sizeBytes, quality: b.video!.quality, hasPreview: b.video!.hasPreview } : null,
      previewAudioSeconds: b.previewAudioSeconds, previewVideoSeconds: b.previewVideoSeconds,
      publishedAt: b.publishedAt,
    };
  }

  // ---------- عمومی ----------
  async listPublic(opts: { q?: string; category?: string; page: number; limit: number; sort?: 'new' | 'bestselling'; discounted?: '1' }) {
    const where: SQL[] = [eq(books.status, 'published')];
    if (opts.q) where.push(or(ilike(books.title, `%${opts.q}%`), sql`exists (select 1 from ${bookPeople} bp join ${people} p on p.id = bp.person_id where bp.book_id = ${books.id} and p.name ilike ${'%' + opts.q + '%'})`)!);
    if (opts.category) where.push(sql`${books.categoryId} = (select id from ${categories} where slug = ${opts.category})`);
    if (opts.discounted) where.push(gt(books.discountPercent, 0));
    // پرفروش: تعداد خرید ۳۰ روز اخیر؛ کتابی که فروشی نداشته در این فهرست نمی‌آید
    const sold = sql<number>`(select count(*) from order_items oi join orders o on o.id = oi.order_id where oi.book_id = "books"."id" and o.status = 'paid' and o.gifted_by is null and o.paid_at > now() - interval '30 days')`;
    if (opts.sort === 'bestselling') where.push(sql`${sold} > 0`);
    const cond = and(...where);
    const [rows, [{ total }]] = await Promise.all([
      this.db.select().from(books).where(cond).orderBy(...(opts.sort === 'bestselling' ? [desc(sold)] : []), desc(books.publishedAt), desc(books.createdAt)).limit(opts.limit).offset((opts.page - 1) * opts.limit),
      this.db.select({ total: count() }).from(books).where(cond),
    ]);
    return { items: (await this.enrich(rows)).map((b) => this.toPublic(b)), total, page: opts.page, limit: opts.limit };
  }

  async getPublicBySlug(slug: string) {
    const [row] = await this.db.select().from(books).where(and(eq(books.slug, slug), eq(books.status, 'published'))).limit(1);
    if (!row) throw new NotFoundException({ message: 'کتاب پیدا نشد' });
    const [b] = await this.enrich([row]);
    return this.toPublic(b);
  }

  listCategories() {
    return this.db.select({ id: categories.id, slug: categories.slug, title: categories.title }).from(categories).orderBy(asc(categories.sortOrder), asc(categories.title));
  }

  // ---------- ادمین ----------
  async adminList(opts: { q?: string; status?: 'draft' | 'published'; page: number; limit: number }) {
    const where: SQL[] = [];
    if (opts.status) where.push(eq(books.status, opts.status));
    if (opts.q) where.push(ilike(books.title, `%${opts.q}%`));
    const cond = where.length ? and(...where) : undefined;
    const [rows, [{ total }]] = await Promise.all([
      this.db.select().from(books).where(cond).orderBy(desc(books.updatedAt)).limit(opts.limit).offset((opts.page - 1) * opts.limit),
      this.db.select({ total: count() }).from(books).where(cond),
    ]);
    return { items: await this.enrich(rows), total, page: opts.page, limit: opts.limit };
  }

  async adminGet(id: string) {
    const [b] = await this.enrich([await this.getBookRow(id)]);
    return b;
  }

  async create(input: BookInput) {
    await this.assertCategory(input.categoryId);
    const [row] = await this.db.insert(books).values({
      slug: await this.uniqueSlug(input.title), title: input.title, description: input.description ?? null,
      categoryId: input.categoryId ?? null, publisherId: await this.publisherId(input.publisherName),
      priceAudio: input.priceAudio, priceBundle: input.priceBundle ?? null, discountPercent: input.discountPercent,
      previewAudioSeconds: input.previewAudioSeconds, previewVideoSeconds: input.previewVideoSeconds,
    }).returning({ id: books.id });
    await this.setPeople(row.id, input);
    return this.adminGet(row.id);
  }

  async update(id: string, input: BookInput) {
    const current = await this.getBookRow(id);
    await this.assertCategory(input.categoryId);
    if (current.status === 'published' && input.priceBundle != null) {
      const [v] = await this.db.select({ id: mediaFiles.id }).from(mediaFiles).where(and(eq(mediaFiles.bookId, id), eq(mediaFiles.type, 'video'))).limit(1);
      if (!v) throw new BadRequestException({ message: 'برای قیمت بسته‌ی صوتی + تصویری، ابتدا فایل ویدیو را بارگذاری کنید' });
    }
    await this.db.update(books).set({
      slug: current.title === input.title ? current.slug : await this.uniqueSlug(input.title, id),
      title: input.title, description: input.description ?? null, categoryId: input.categoryId ?? null,
      publisherId: await this.publisherId(input.publisherName), priceAudio: input.priceAudio, priceBundle: input.priceBundle ?? null,
      discountPercent: input.discountPercent, previewAudioSeconds: input.previewAudioSeconds, previewVideoSeconds: input.previewVideoSeconds,
      updatedAt: new Date(),
    }).where(eq(books.id, id));
    await this.setPeople(id, input);
    if (current.previewAudioSeconds !== input.previewAudioSeconds || current.previewVideoSeconds !== input.previewVideoSeconds) {
      const media = await this.db.select({ id: mediaFiles.id }).from(mediaFiles).where(and(eq(mediaFiles.bookId, id), eq(mediaFiles.status, 'ready')));
      media.forEach((m) => this.processor.enqueue(m.id, true));
    }
    return this.adminGet(id);
  }

  /** پیش از انتشار همه‌ی شرط‌ها بررسی و همه‌ی کمبودها یکجا گزارش می‌شوند. */
  async publish(id: string) {
    const b = await this.adminGet(id);
    const problems: string[] = [];
    if (!b.coverUrl) problems.push('تصویر جلد بارگذاری نشده است');
    const state = (m: typeof b.audio, label: string) => {
      if (m?.status === 'failed') problems.push(`پردازش فایل ${label} ناموفق بود؛ دوباره بارگذاری کنید`);
      else if (m && m.status !== 'ready') problems.push(`فایل ${label} هنوز در حال پردازش است؛ چند دقیقه‌ی دیگر دوباره تلاش کنید`);
    };
    if (!b.audio) problems.push('فایل صوتی بارگذاری نشده است'); else state(b.audio, 'صوتی');
    if (b.priceBundle != null && !b.video) problems.push('قیمت بسته‌ی صوتی + تصویری تعیین شده ولی فایل ویدیو بارگذاری نشده است');
    else if (b.priceBundle != null) state(b.video, 'ویدیو');
    if (b.authors.length === 0) problems.push('نام نویسنده وارد نشده است');
    if (b.narrators.length === 0) problems.push('نام گوینده وارد نشده است');
    if (problems.length) throw new BadRequestException({ message: 'کتاب هنوز آماده‌ی انتشار نیست', problems });
    await this.db.update(books).set({ status: 'published', publishedAt: b.publishedAt ?? new Date(), updatedAt: new Date() }).where(eq(books.id, id));
    return this.adminGet(id);
  }

  async unpublish(id: string) {
    await this.getBookRow(id);
    await this.db.update(books).set({ status: 'draft', updatedAt: new Date() }).where(eq(books.id, id));
    return this.adminGet(id);
  }

  async remove(id: string) {
    const b = await this.getBookRow(id);
    const [[sold], [owned]] = await Promise.all([
      this.db.select({ n: count() }).from(orderItems).where(eq(orderItems.bookId, id)),
      this.db.select({ n: count() }).from(entitlements).where(eq(entitlements.bookId, id)),
    ]);
    if (sold.n > 0 || owned.n > 0) throw new ConflictException({ message: 'این کتاب خریدار دارد و حذف نمی‌شود؛ به‌جای حذف، آن را از انتشار خارج کنید' });
    const media = await this.db.select({ sourcePath: mediaFiles.sourcePath, hlsPath: mediaFiles.hlsPath, previewPath: mediaFiles.previewPath }).from(mediaFiles).where(eq(mediaFiles.bookId, id));
    await this.db.delete(books).where(eq(books.id, id));
    await Promise.all([this.storage.removeCover(b.coverPath), ...media.flatMap((m) => [this.storage.removeRaw(m.sourcePath), this.storage.removeHls(m.hlsPath), this.storage.removePreview(m.previewPath)])]);
  }

  async setCover(id: string, file: string, remote: boolean) {
    const b = await this.getBookRow(id);
    await this.db.update(books).set({ coverPath: file, coverRemote: remote, updatedAt: new Date() }).where(eq(books.id, id));
    await this.storage.removeCover(b.coverPath);
    return this.adminGet(id);
  }

  async setMedia(id: string, type: 'audio' | 'video', data: { sourcePath: string; sizeBytes: number; durationSeconds: number | null; quality: string | null }) {
    await this.getBookRow(id);
    const [old] = await this.db.select({ sourcePath: mediaFiles.sourcePath, hlsPath: mediaFiles.hlsPath, previewPath: mediaFiles.previewPath }).from(mediaFiles).where(and(eq(mediaFiles.bookId, id), eq(mediaFiles.type, type))).limit(1);
    const [row] = await this.db.insert(mediaFiles).values({ bookId: id, type, status: 'uploaded', ...data })
      .onConflictDoUpdate({ target: [mediaFiles.bookId, mediaFiles.type], set: { ...data, status: 'uploaded', hlsPath: null, previewPath: null, keyId: null, keyEnc: null, cdnPrefix: null, error: null, updatedAt: new Date() } })
      .returning({ id: mediaFiles.id });
    if (old) await Promise.all([this.storage.removeRaw(old.sourcePath), this.storage.removeHls(old.hlsPath), this.storage.removePreview(old.previewPath)]);
    this.processor.enqueue(row.id);
    await this.db.update(books).set({ updatedAt: new Date() }).where(eq(books.id, id));
    return this.adminGet(id);
  }

  async removeMedia(id: string, type: 'audio' | 'video') {
    const b = await this.getBookRow(id);
    if (b.status === 'published') {
      if (type === 'audio') throw new BadRequestException({ message: 'کتاب منتشرشده باید فایل صوتی داشته باشد؛ ابتدا آن را از انتشار خارج کنید یا فایل جدید بارگذاری کنید' });
      if (b.priceBundle != null) throw new BadRequestException({ message: 'این کتاب با بسته‌ی صوتی + تصویری فروخته می‌شود؛ ابتدا قیمت آن بسته را حذف کنید' });
    }
    const [m] = await this.db.delete(mediaFiles).where(and(eq(mediaFiles.bookId, id), eq(mediaFiles.type, type))).returning({ sourcePath: mediaFiles.sourcePath, hlsPath: mediaFiles.hlsPath, previewPath: mediaFiles.previewPath });
    if (!m) throw new NotFoundException({ message: 'فایلی برای حذف وجود ندارد' });
    await Promise.all([this.storage.removeRaw(m.sourcePath), this.storage.removeHls(m.hlsPath), this.storage.removePreview(m.previewPath)]);
    return this.adminGet(id);
  }

  // ---------- دسته‌ها ----------
  async createCategory(title: string, slug?: string, sortOrder = 0) {
    const s = slug?.trim() || slugify(title);
    const [row] = await this.db.insert(categories).values({ title: title.trim(), slug: s, sortOrder }).onConflictDoNothing().returning();
    if (!row) throw new ConflictException({ message: 'دسته‌ای با این نامک وجود دارد' });
    return row;
  }

  async updateCategory(id: string, title: string, sortOrder: number) {
    const [row] = await this.db.update(categories).set({ title: title.trim(), sortOrder }).where(eq(categories.id, id)).returning();
    if (!row) throw new NotFoundException({ message: 'دسته پیدا نشد' });
    return row;
  }

  async removeCategory(id: string) {
    const [row] = await this.db.delete(categories).where(eq(categories.id, id)).returning({ id: categories.id });
    if (!row) throw new NotFoundException({ message: 'دسته پیدا نشد' });
  }
}
