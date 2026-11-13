import { BadRequestException, Body, Controller, Get, Inject, Put, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import { asc, eq } from 'drizzle-orm';
import { ZodPipe } from '../common/zod.pipe';
import { AuthGuard, Roles } from '../auth/auth.guard';
import { DB, Database } from '../db/database';
import { homeBlocks } from '../db/schema';

import { HOME_BLOCK_DEFAULTS } from './home-blocks';
const KINDS = HOME_BLOCK_DEFAULTS.map((b) => b.kind) as unknown as [string, ...string[]];

const saveSchema = z.array(z.object({
  kind: z.enum(KINDS, { errorMap: () => ({ message: 'بخش ناشناخته' }) }),
  title: z.string().trim().min(2, 'عنوان دست‌کم ۲ حرف').max(60, 'عنوان طولانی است'),
  visible: z.boolean(),
})).min(1).max(20);

@Controller()
export class HomeBlocksController {
  constructor(@Inject(DB) private readonly db: Database) {}

  /** فقط بخش‌های نمایش‌داده‌شده، به ترتیب */
  @Get('home-blocks')
  async publicList() {
    const rows = await this.db.select({ kind: homeBlocks.kind, title: homeBlocks.title }).from(homeBlocks).where(eq(homeBlocks.visible, true)).orderBy(asc(homeBlocks.sortOrder));
    return rows.filter((r) => (KINDS as string[]).includes(r.kind));
  }

  @Get('admin/home-blocks') @UseGuards(AuthGuard) @Roles('admin')
  adminList() {
    return this.db.select({ kind: homeBlocks.kind, title: homeBlocks.title, visible: homeBlocks.visible, sortOrder: homeBlocks.sortOrder }).from(homeBlocks).orderBy(asc(homeBlocks.sortOrder));
  }

  /** ذخیره‌ی کل فهرست به همان ترتیبی که فرستاده شده */
  @Put('admin/home-blocks') @UseGuards(AuthGuard) @Roles('admin')
  async save(@Body(new ZodPipe(saveSchema)) list: z.infer<typeof saveSchema>) {
    if (new Set(list.map((b) => b.kind)).size !== list.length) throw new BadRequestException({ message: 'هر بخش فقط یک بار' });
    await this.db.transaction(async (tx) => {
      for (const [i, b] of list.entries()) await tx.update(homeBlocks).set({ title: b.title, visible: b.visible, sortOrder: i }).where(eq(homeBlocks.kind, b.kind));
    });
    return this.adminList();
  }
}
