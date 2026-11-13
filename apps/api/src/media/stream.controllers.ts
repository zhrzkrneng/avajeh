import { BadRequestException, Body, ConflictException, Controller, Delete, ForbiddenException, Get, HttpCode, Inject, NotFoundException, Param, ParseUUIDPipe, Post, Put, Query, Res, UseGuards } from '@nestjs/common';
import { Response } from 'express';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { toPersianDigits } from '@avajeh/shared';
import { and, asc, desc, eq, gt } from 'drizzle-orm';
import { ZodPipe } from '../common/zod.pipe';
import { AuthGuard, CurrentUser } from '../auth/auth.guard';
import { AuthUser } from '../auth/token.service';
import { DB, Database } from '../db/database';
import { books, devices, listeningProgress, mediaFiles } from '../db/schema';
import { ENV, Env, publicBase } from '../config/env';
import { StorageService } from '../storage/storage.service';
import { AccessService } from '../commerce/access.service';
import { decryptKey } from './key-crypto';
import { KEY_URI_PLACEHOLDER } from './media-processor.service';
import { signStream, verifyStream } from './stream-token';

const uuid = new ParseUUIDPipe({ exceptionFactory: () => new BadRequestException({ message: 'شناسه نامعتبر است' }) });
const typeSchema = z.object({ type: z.enum(['audio', 'video'], { errorMap: () => ({ message: 'نوع باید audio یا video باشد' }) }) });
const progressSchema = z.object({ position: z.number().min(0).max(24 * 3600 * 10) });
const downloadSchema = typeSchema.extend({
  deviceKey: z.string().regex(/^[A-Za-z0-9_-]{16,80}$/, 'شناسه‌ی دستگاه نامعتبر است'),
  label: z.string().trim().max(80).optional(),
});
const SEGMENT = /^seg_\d{5}\.ts$/;

/** آیا کاربر الان به این نوع فایلِ این کتاب دسترسی دارد؟ صوت: هر بسته؛ ویدیو: فقط صوتی + تصویری. */
async function canAccess(access: AccessService, userId: string, bookId: string, type: 'audio' | 'video') {
  const a = await access.forBook(userId, bookId);
  return type === 'audio' ? a.effective !== null : a.effective === 'bundle';
}

@Controller()
export class StreamController {
  private readonly secret: string;
  constructor(@Inject(DB) private readonly db: Database, @Inject(ENV) private readonly env: Env, private readonly storage: StorageService, private readonly access: AccessService) {
    this.secret = `${env.JWT_SECRET}:stream`;
  }

  private async readyMedia(bookId: string, type: 'audio' | 'video') {
    const [m] = await this.db.select().from(mediaFiles).where(and(eq(mediaFiles.bookId, bookId), eq(mediaFiles.type, type))).limit(1);
    if (!m) throw new NotFoundException({ message: type === 'audio' ? 'این کتاب فایل صوتی ندارد' : 'این کتاب ویدیو ندارد' });
    if (m.status !== 'ready') throw new ConflictLike('این فایل هنوز آماده‌ی پخش نیست؛ کمی بعد دوباره تلاش کنید');
    return m;
  }

  private playlistUrl(mediaId: string, token: string) { return `${publicBase(this.env)}/api/v1/stream/${mediaId}/index.m3u8?t=${encodeURIComponent(token)}`; }

  /** شروع پخش: بررسی دسترسی، لینک امضاشده و محل توقف قبلی. */
  @Post('me/play/:bookId') @HttpCode(200) @UseGuards(AuthGuard)
  async play(@CurrentUser() u: AuthUser, @Param('bookId', uuid) bookId: string, @Body(new ZodPipe(typeSchema)) b: z.infer<typeof typeSchema>) {
    if (!(await canAccess(this.access, u.id, bookId, b.type))) throw new ForbiddenException({ message: b.type === 'video' ? 'ویدیوی این کتاب برای شما باز نیست' : 'این کتاب در کتابخانه‌ی شما نیست' });
    const m = await this.readyMedia(bookId, b.type);
    const token = signStream(this.secret, { u: u.id, m: m.id, p: 'play', e: Math.floor(Date.now() / 1000) + this.env.STREAM_TOKEN_TTL });
    const [pos] = await this.db.select({ p: listeningProgress.positionSeconds }).from(listeningProgress)
      .where(and(eq(listeningProgress.userId, u.id), eq(listeningProgress.mediaId, m.id))).limit(1);
    return { mediaId: m.id, playlistUrl: this.playlistUrl(m.id, token), durationSeconds: m.durationSeconds, position: pos?.p ?? 0 };
  }

/**
   * «ادامه‌ی شنیدن»: آخرین فایل‌هایی که کاربر نیمه‌کاره رها کرده و هنوز به آن‌ها دسترسی دارد.
   * تمام‌شده‌ها (۳۰ ثانیه‌ی پایانی) و شروع‌نشده‌ها (کمتر از ۵ ثانیه) نمایش داده نمی‌شوند.
   */
  @Get('me/continue') @UseGuards(AuthGuard)
  async continueListening(@CurrentUser() u: AuthUser) {
    const rows = await this.db.select({
      bookId: books.id, slug: books.slug, title: books.title, coverPath: books.coverPath, coverRemote: books.coverRemote,
      type: mediaFiles.type, position: listeningProgress.positionSeconds, duration: mediaFiles.durationSeconds, updatedAt: listeningProgress.updatedAt,
    }).from(listeningProgress)
      .innerJoin(mediaFiles, eq(mediaFiles.id, listeningProgress.mediaId))
      .innerJoin(books, eq(books.id, mediaFiles.bookId))
      .where(and(eq(listeningProgress.userId, u.id), gt(listeningProgress.positionSeconds, 5), eq(books.status, 'published')))
      .orderBy(desc(listeningProgress.updatedAt)).limit(20);
    const out = [];
    const seen = new Set<string>();
    for (const r of rows) {
      if (seen.has(r.bookId)) continue; // هر کتاب یک بار (آخرین صوت یا ویدیو)
      if (r.duration && r.position >= r.duration - 30) continue;
      if (!(await canAccess(this.access, u.id, r.bookId, r.type))) continue;
      seen.add(r.bookId);
      out.push({ bookId: r.bookId, slug: r.slug, title: r.title, coverUrl: this.storage.coverUrl(r.coverPath, r.coverRemote), type: r.type, position: r.position, duration: r.duration, percent: r.duration ? Math.min(99, Math.round((r.position / r.duration) * 100)) : null, updatedAt: r.updatedAt });
      if (out.length >= 5) break;
    }
    return out;
  }

  @Put('me/progress/:mediaId') @HttpCode(204) @UseGuards(AuthGuard)
  async progress(@CurrentUser() u: AuthUser, @Param('mediaId', uuid) mediaId: string, @Body(new ZodPipe(progressSchema)) b: z.infer<typeof progressSchema>) {
    const [m] = await this.db.select({ bookId: mediaFiles.bookId, type: mediaFiles.type }).from(mediaFiles).where(eq(mediaFiles.id, mediaId)).limit(1);
    if (!m || !(await canAccess(this.access, u.id, m.bookId, m.type))) throw new ForbiddenException({ message: 'دسترسی ندارید' });
    await this.db.insert(listeningProgress).values({ userId: u.id, mediaId, positionSeconds: Math.floor(b.position) })
      .onConflictDoUpdate({ target: [listeningProgress.userId, listeningProgress.mediaId], set: { positionSeconds: Math.floor(b.position), updatedAt: new Date() } });
  }

  private claims(mediaId: string, t: string) {
    const c = verifyStream(this.secret, t);
    if (!c || c.m !== mediaId) throw new ForbiddenException({ message: 'لینک پخش نامعتبر یا منقضی است' });
    return c;
  }

  private async mediaDir(mediaId: string) {
    const [m] = await this.db.select({ hlsPath: mediaFiles.hlsPath, cdnPrefix: mediaFiles.cdnPrefix }).from(mediaFiles).where(eq(mediaFiles.id, mediaId)).limit(1);
    if (!m?.hlsPath) throw new NotFoundException({ message: 'فایل پیدا نشد' });
    return m as { hlsPath: string; cdnPrefix: string | null };
  }

  /** بازنویسی فهرست پخش: کلید ← نقطه‌ی پایانی کلید (با بررسی دسترسی)، تکه‌ها ← API امضاشده یا CDN (تکه‌ها رمزشده‌اند). */
  private rewrite(raw: string, mediaId: string, t: string, segBase: string) {
    const q = `?t=${encodeURIComponent(t)}`;
    const base = `${publicBase(this.env)}/api/v1/stream/${mediaId}`;
    return raw.split('\n').map((line) => {
      if (line.startsWith('#EXT-X-KEY')) return line.replace(`URI="${KEY_URI_PLACEHOLDER}"`, `URI="${base}/key${q}"`);
      const l = line.trim();
      if (SEGMENT.test(l)) return !/^https?:\/\//.test(segBase) || segBase.startsWith(this.env.API_PUBLIC_URL) ? `${segBase}/${l}${q}` : `${segBase}/${l}`;
      const v = l.match(/^v(\d+)\/index\.m3u8$/);
      if (v) return `${base}/v/${v[1]}/index.m3u8${q}`;
      return line;
    }).join('\n');
  }

  private segBase(mediaId: string, m: { hlsPath: string; cdnPrefix: string | null }, variant?: string) {
    if (m.cdnPrefix && this.env.CDN_BASE_URL) return `${this.env.CDN_BASE_URL}/${m.cdnPrefix}${variant !== undefined ? `/v${variant}` : ''}`;
    return `${publicBase(this.env)}/api/v1/stream/${mediaId}${variant !== undefined ? `/v/${variant}` : ''}`;
  }

  private sendPlaylist(res: Response, body: string) {
    res.set({ 'Content-Type': 'application/vnd.apple.mpegurl', 'Cache-Control': 'private, no-store' }).send(body);
  }

  /** فهرست اصلی: برای ویدیو فهرست کیفیت‌ها (master)، برای صوت فهرست تکه‌ها. */
  @Get('stream/:mediaId/index.m3u8')
  async playlist(@Param('mediaId', uuid) mediaId: string, @Query('t') t: string, @Res() res: Response) {
    this.claims(mediaId, t);
    const m = await this.mediaDir(mediaId);
    const master = this.storage.hlsPath(m.hlsPath, 'master.m3u8');
    const isMaster = await fs.access(master).then(() => true, () => false);
    const raw = await fs.readFile(isMaster ? master : this.storage.hlsPath(m.hlsPath, 'index.m3u8'), 'utf8');
    this.sendPlaylist(res, this.rewrite(raw, mediaId, t, this.segBase(mediaId, m)));
  }

  /** فهرست تکه‌های یک کیفیت ویدیو */
  @Get('stream/:mediaId/v/:variant/index.m3u8')
  async variantPlaylist(@Param('mediaId', uuid) mediaId: string, @Param('variant') variant: string, @Query('t') t: string, @Res() res: Response) {
    this.claims(mediaId, t);
    if (!/^\d{1,2}$/.test(variant)) throw new NotFoundException();
    const m = await this.mediaDir(mediaId);
    const raw = await fs.readFile(path.join(this.storage.hlsPath(m.hlsPath), `v${variant}`, 'index.m3u8'), 'utf8').catch(() => { throw new NotFoundException(); });
    this.sendPlaylist(res, this.rewrite(raw, mediaId, t, this.segBase(mediaId, m, variant)));
  }

  /** کلید رمزگشایی: در هر درخواست دسترسی دوباره از پایگاه داده بررسی می‌شود (پایان اشتراک = قطع فوری). */
  @Get('stream/:mediaId/key')
  async key(@Param('mediaId', uuid) mediaId: string, @Query('t') t: string, @Res() res: Response) {
    const c = verifyStream(this.secret, t);
    if (!c || c.m !== mediaId) throw new ForbiddenException({ message: 'لینک پخش نامعتبر یا منقضی است' });
    const [m] = await this.db.select().from(mediaFiles).where(eq(mediaFiles.id, mediaId)).limit(1);
    if (!m?.keyEnc) throw new NotFoundException({ message: 'فایل پیدا نشد' });
    if (!(await canAccess(this.access, c.u, m.bookId, m.type))) throw new ForbiddenException({ message: 'دسترسی شما به این کتاب پایان یافته است' });
    res.set({ 'Content-Type': 'application/octet-stream', 'Cache-Control': 'private, no-store' }).send(decryptKey(this.env.MEDIA_KEY_SECRET, m.keyEnc));
  }

  /** تکه‌های رمزگذاری‌شده (بدون کلید قابل پخش نیستند). اگر روی CDN باشند به آن هدایت می‌شود. */
  @Get('stream/:mediaId/v/:variant/:segment')
  async variantSegment(@Param('mediaId', uuid) mediaId: string, @Param('variant') variant: string, @Param('segment') segment: string, @Query('t') t: string, @Res() res: Response) {
    if (!/^\d{1,2}$/.test(variant)) throw new NotFoundException();
    return this.sendSegment(mediaId, segment, t, res, variant);
  }

  @Get('stream/:mediaId/:segment')
  async segment(@Param('mediaId', uuid) mediaId: string, @Param('segment') segment: string, @Query('t') t: string, @Res() res: Response) {
    return this.sendSegment(mediaId, segment, t, res);
  }

  private async sendSegment(mediaId: string, segment: string, t: string, res: Response, variant?: string) {
    this.claims(mediaId, t);
    if (!SEGMENT.test(segment)) throw new NotFoundException();
    const m = await this.mediaDir(mediaId);
    if (m.cdnPrefix && this.env.CDN_BASE_URL) return res.redirect(302, `${this.segBase(mediaId, m, variant)}/${segment}`);
    res.set({ 'Content-Type': 'video/mp2t', 'Cache-Control': 'private, max-age=86400' });
    const file = variant !== undefined ? path.join(this.storage.hlsPath(m.hlsPath), `v${variant}`, segment) : this.storage.hlsPath(m.hlsPath, segment);
    res.sendFile(file, (err) => { if (err && !res.headersSent) res.status(404).json({ message: 'تکه پیدا نشد' }); });
  }

  /** پیش‌نمایش عمومی کوتاه؛ فقط برای کتاب منتشرشده. */
  @Get('books/:slug/preview/:type')
  async preview(@Param('slug') slug: string, @Param('type') type: string, @Res() res: Response) {
    if (type !== 'audio' && type !== 'video') throw new NotFoundException();
    const [row] = await this.db.select({ previewPath: mediaFiles.previewPath, cdnPrefix: mediaFiles.cdnPrefix }).from(mediaFiles).innerJoin(books, eq(books.id, mediaFiles.bookId))
      .where(and(eq(books.slug, slug), eq(books.status, 'published'), eq(mediaFiles.type, type), eq(mediaFiles.status, 'ready'))).limit(1);
    if (!row?.previewPath) throw new NotFoundException({ message: 'پیش‌نمایش پیدا نشد' });
    if (row.cdnPrefix && this.env.CDN_BASE_URL) return res.redirect(302, `${this.env.CDN_BASE_URL}/previews/${row.previewPath}`);
    res.set({ 'Cache-Control': 'public, max-age=3600' });
    res.sendFile(this.storage.previewPath(row.previewPath), { headers: { 'Content-Type': type === 'audio' ? 'audio/mp4' : 'video/mp4' } });
  }

  /**
   * مجوز دانلود آفلاین: ثبت دستگاه (با سقف)، لینک دریافت تکه‌های رمزگذاری‌شده و تاریخ انقضای مجوز.
   * انقضا: برای خرید OFFLINE_LICENSE_DAYS روز (با اتصال دوباره تمدید می‌شود)؛ برای اشتراک حداکثر تا پایان اشتراک.
   */
  @Post('me/downloads/:bookId') @HttpCode(200) @UseGuards(AuthGuard)
  async download(@CurrentUser() u: AuthUser, @Param('bookId', uuid) bookId: string, @Body(new ZodPipe(downloadSchema)) b: z.infer<typeof downloadSchema>) {
    if (!(await canAccess(this.access, u.id, bookId, b.type))) throw new ForbiddenException({ message: b.type === 'video' ? 'ویدیوی این کتاب برای شما باز نیست' : 'این کتاب در کتابخانه‌ی شما نیست' });
    const m = await this.readyMedia(bookId, b.type);
    const existing = await this.db.select({ id: devices.id, deviceKey: devices.deviceKey }).from(devices).where(eq(devices.userId, u.id));
    if (!existing.some((d) => d.deviceKey === b.deviceKey) && existing.length >= this.env.MAX_DOWNLOAD_DEVICES) {
      throw new ForbiddenException({ message: `حداکثر ${toPersianDigits(this.env.MAX_DOWNLOAD_DEVICES)} دستگاه می‌توانند دانلود کنند؛ از بخش «دانلودها و دستگاه‌ها» یک دستگاه را حذف کنید` });
    }
    await this.db.insert(devices).values({ userId: u.id, deviceKey: b.deviceKey, label: b.label ?? null })
      .onConflictDoUpdate({ target: [devices.userId, devices.deviceKey], set: { lastSeenAt: new Date(), ...(b.label ? { label: b.label } : {}) } });
    const a = await this.access.forBook(u.id, bookId);
    const byPurchase = b.type === 'audio' ? a.purchase !== null : a.purchase === 'bundle';
    const days = new Date(Date.now() + this.env.OFFLINE_LICENSE_DAYS * 86400_000);
    const licenseExpiresAt = byPurchase || !a.subscriptionExpiresAt ? days : new Date(Math.min(days.getTime(), a.subscriptionExpiresAt.getTime()));
    const token = signStream(this.secret, { u: u.id, m: m.id, p: 'dl', e: Math.floor(Date.now() / 1000) + 24 * 3600 });
    const variant = m.hlsPath ? await this.downloadVariant(m.hlsPath) : null;
    const playlistUrl = variant ? `${publicBase(this.env)}/api/v1/stream/${m.id}/v/${variant.index}/index.m3u8?t=${encodeURIComponent(token)}` : this.playlistUrl(m.id, token);
    return { mediaId: m.id, playlistUrl, licenseExpiresAt, durationSeconds: m.durationSeconds, quality: variant?.quality ?? null };
  }

  /** برای دانلود ویدیو: کیفیت ۴۸۰p یا بزرگ‌ترین کیفیت کمتر از آن (صرفه‌جویی در حجم گوشی و اینترنت). */
  private async downloadVariant(hlsPath: string): Promise<{ index: number; quality: string } | null> {
    const master = await fs.readFile(this.storage.hlsPath(hlsPath, 'master.m3u8'), 'utf8').catch(() => null);
    if (!master) return null;
    const lines = master.split('\n');
    const variants: { index: number; height: number }[] = [];
    lines.forEach((l, i) => {
      const h = l.match(/RESOLUTION=\d+x(\d+)/);
      const v = lines[i + 1]?.trim().match(/^v(\d+)\/index\.m3u8$/);
      if (h && v) variants.push({ index: Number(v[1]), height: Number(h[1]) });
    });
    if (!variants.length) return null;
    const pick = [...variants].sort((a, b) => b.height - a.height).find((v) => v.height <= 480) ?? variants.sort((a, b) => a.height - b.height)[0];
    return { index: pick.index, quality: `${pick.height}p` };
  }

  @Get('me/devices') @UseGuards(AuthGuard)
  listDevices(@CurrentUser() u: AuthUser) {
    return this.db.select({ id: devices.id, label: devices.label, lastSeenAt: devices.lastSeenAt, createdAt: devices.createdAt }).from(devices).where(eq(devices.userId, u.id)).orderBy(asc(devices.createdAt));
  }

  @Delete('me/devices/:id') @HttpCode(204) @UseGuards(AuthGuard)
  async removeDevice(@CurrentUser() u: AuthUser, @Param('id', uuid) id: string) {
    const r = await this.db.delete(devices).where(and(eq(devices.id, id), eq(devices.userId, u.id))).returning({ id: devices.id });
    if (r.length === 0) throw new NotFoundException({ message: 'دستگاه پیدا نشد' });
  }
}

class ConflictLike extends ConflictException {
  constructor(message: string) { super({ message }); }
}
