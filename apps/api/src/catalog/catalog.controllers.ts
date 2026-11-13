import {
  BadRequestException, Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query,
  UploadedFile, UseGuards, UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { diskStorage, memoryStorage } from 'multer';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { ZodPipe } from '../common/zod.pipe';
import { AuthGuard, Roles } from '../auth/auth.guard';
import { CatalogService } from './catalog.service';
import { StorageService } from '../storage/storage.service';
import { AUDIO_TYPES, COVER_TYPES, VIDEO_TYPES, detectFileType } from '../storage/file-signature';
import { probeMedia } from '../storage/probe';

const MB = 1024 * 1024;
const uuid = new ParseUUIDPipe({ exceptionFactory: () => new BadRequestException({ message: 'شناسه نامعتبر است' }) });
const names = z.array(z.string().trim().min(2, 'هر نام دست‌کم ۲ حرف باشد').max(80)).max(10).default([]);
const money = (label: string) => z.number({ invalid_type_error: `${label} باید عدد باشد`, required_error: `${label} را وارد کنید` }).int(`${label} باید عدد صحیح باشد`).min(0, `${label} نمی‌تواند منفی باشد`).max(100_000_000, `${label} بیش از حد بزرگ است`);

const bookSchema = z.object({
  title: z.string({ required_error: 'عنوان را وارد کنید' }).trim().min(2, 'عنوان دست‌کم ۲ حرف باشد').max(200, 'عنوان طولانی است'),
  description: z.string().trim().max(5000, 'معرفی طولانی است').nullish(),
  categoryId: z.string().uuid('دسته‌بندی نامعتبر است').nullish(),
  publisherName: z.string().trim().max(120).nullish(),
  authors: names, narrators: names, translators: names,
  priceAudio: money('قیمت بسته‌ی فقط صوتی'),
  priceBundle: money('قیمت بسته‌ی صوتی + تصویری').nullish(),
  discountPercent: z.number().int().min(0, 'تخفیف نمی‌تواند منفی باشد').max(90, 'تخفیف حداکثر ۹۰ درصد است').default(0),
  previewAudioSeconds: z.number().int().min(10, 'پیش‌نمایش صوت دست‌کم ۱۰ ثانیه').max(600, 'پیش‌نمایش صوت حداکثر ۶۰۰ ثانیه').default(120),
  previewVideoSeconds: z.number().int().min(10, 'پیش‌نمایش ویدیو دست‌کم ۱۰ ثانیه').max(600, 'پیش‌نمایش ویدیو حداکثر ۶۰۰ ثانیه').default(60),
}).refine((b) => b.priceBundle == null || b.priceBundle >= b.priceAudio, { message: 'قیمت بسته‌ی صوتی + تصویری نباید کمتر از بسته‌ی فقط صوتی باشد' });

const listSchema = z.object({
  q: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(60).default(24),
});
const adminListSchema = listSchema.extend({ status: z.enum(['draft', 'published']).optional() });
const publicListSchema = listSchema.extend({
  category: z.string().trim().max(100).optional(),
  /** bestselling = پرفروش‌های ۳۰ روز اخیر (بدون اهداها) */
  sort: z.enum(['new', 'bestselling']).default('new'),
  /** فقط کتاب‌های تخفیف‌دار */
  discounted: z.enum(['1']).optional(),
});
const categorySchema = z.object({
  title: z.string({ required_error: 'عنوان دسته را وارد کنید' }).trim().min(2, 'عنوان دسته دست‌کم ۲ حرف باشد').max(60),
  slug: z.string().trim().regex(/^[\p{L}\p{N}-]+$/u, 'نامک فقط حروف، عدد و خط تیره').max(60).optional(),
  sortOrder: z.number().int().min(0).max(1000).default(0),
});

const mediaUpload = (type: 'audio' | 'video') => FileInterceptor('file', {
  storage: diskStorage({
    destination: path.resolve(process.env.STORAGE_DIR ?? 'storage', 'private', 'tmp'),
    filename: (_req, _f, cb) => cb(null, randomUUID()),
  }),
  limits: { fileSize: Number(process.env.MAX_MEDIA_MB ?? 2048) * MB, files: 1 },
});

// ---------- عمومی ----------
@Controller()
export class PublicCatalogController {
  constructor(private readonly catalog: CatalogService) {}

  @Get('categories')
  categories() { return this.catalog.listCategories(); }

  @Get('books')
  list(@Query(new ZodPipe(publicListSchema)) q: z.infer<typeof publicListSchema>) { return this.catalog.listPublic(q); }

  @Get('books/:slug')
  get(@Param('slug') slug: string) { return this.catalog.getPublicBySlug(slug); }
}

// ---------- ادمین ----------
@Controller('admin/books')
@UseGuards(AuthGuard)
@Roles('admin', 'editor')
export class AdminBooksController {
  constructor(private readonly catalog: CatalogService, private readonly storage: StorageService) {}

  @Get()
  list(@Query(new ZodPipe(adminListSchema)) q: z.infer<typeof adminListSchema>) { return this.catalog.adminList(q); }

  @Get(':id')
  get(@Param('id', uuid) id: string) { return this.catalog.adminGet(id); }

  @Post()
  create(@Body(new ZodPipe(bookSchema)) body: z.infer<typeof bookSchema>) { return this.catalog.create(body); }

  @Put(':id')
  update(@Param('id', uuid) id: string, @Body(new ZodPipe(bookSchema)) body: z.infer<typeof bookSchema>) { return this.catalog.update(id, body); }

  @Post(':id/publish') @HttpCode(200)
  publish(@Param('id', uuid) id: string) { return this.catalog.publish(id); }

  @Post(':id/unpublish') @HttpCode(200)
  unpublish(@Param('id', uuid) id: string) { return this.catalog.unpublish(id); }

  @Delete(':id') @HttpCode(204)
  @Roles('admin')
  async remove(@Param('id', uuid) id: string) { await this.catalog.remove(id); }

  @Post(':id/cover') @HttpCode(200)
  @UseInterceptors(FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: Number(process.env.MAX_COVER_MB ?? 5) * MB, files: 1 } }))
  async cover(@Param('id', uuid) id: string, @UploadedFile() file?: Express.Multer.File) {
    if (!file) throw new BadRequestException({ message: 'فایل تصویر جلد را انتخاب کنید' });
    const t = detectFileType(file.buffer.subarray(0, 32));
    if (!COVER_TYPES.has(t)) throw new BadRequestException({ message: 'جلد باید تصویر JPG، PNG یا WebP باشد' });
    await this.catalog.adminGet(id);
    const saved = await this.storage.saveCover(file.buffer, t === 'jpeg' ? 'jpg' : t!);
    return this.catalog.setCover(id, saved.name, saved.remote);
  }

  @Post(':id/media/audio') @HttpCode(200)
  @UseInterceptors(mediaUpload('audio'))
  audio(@Param('id', uuid) id: string, @UploadedFile() file?: Express.Multer.File) { return this.handleMedia(id, 'audio', file); }

  @Post(':id/media/video') @HttpCode(200)
  @UseInterceptors(mediaUpload('video'))
  video(@Param('id', uuid) id: string, @UploadedFile() file?: Express.Multer.File) { return this.handleMedia(id, 'video', file); }

  @Delete(':id/media/:type') @HttpCode(200)
  removeMedia(@Param('id', uuid) id: string, @Param('type') type: string) {
    if (type !== 'audio' && type !== 'video') throw new BadRequestException({ message: 'نوع فایل نامعتبر است' });
    return this.catalog.removeMedia(id, type);
  }

  private async handleMedia(id: string, type: 'audio' | 'video', file?: Express.Multer.File) {
    if (!file) throw new BadRequestException({ message: type === 'audio' ? 'فایل صوتی را انتخاب کنید' : 'فایل ویدیو را انتخاب کنید' });
    try {
      const t = detectFileType(await this.storage.readHeader(file.path));
      const allowed = type === 'audio' ? AUDIO_TYPES : VIDEO_TYPES;
      if (!allowed.has(t)) throw new BadRequestException({ message: type === 'audio' ? 'فایل صوتی باید MP3 یا M4A باشد' : 'فایل ویدیو باید MP4 باشد' });
      await this.catalog.adminGet(id);
      const probe = await probeMedia(file.path);
      const name = await this.storage.commitRaw(file.path, t!);
      return await this.catalog.setMedia(id, type, {
        sourcePath: name, sizeBytes: file.size, durationSeconds: probe.durationSeconds,
        quality: type === 'video' && probe.height ? `${probe.height}p` : null,
      });
    } finally {
      await this.storage.removeTmp(file.path); // اگر منتقل شده باشد، کاری نمی‌کند
    }
  }
}

@Controller('admin/categories')
@UseGuards(AuthGuard)
@Roles('admin', 'editor')
export class AdminCategoriesController {
  constructor(private readonly catalog: CatalogService) {}

  @Get()
  list() { return this.catalog.listCategories(); }

  @Post()
  create(@Body(new ZodPipe(categorySchema)) b: z.infer<typeof categorySchema>) { return this.catalog.createCategory(b.title, b.slug, b.sortOrder); }

  @Patch(':id')
  update(@Param('id', uuid) id: string, @Body(new ZodPipe(categorySchema)) b: z.infer<typeof categorySchema>) { return this.catalog.updateCategory(id, b.title, b.sortOrder); }

  @Delete(':id') @HttpCode(204)
  @Roles('admin')
  async remove(@Param('id', uuid) id: string) { await this.catalog.removeCategory(id); }
}
