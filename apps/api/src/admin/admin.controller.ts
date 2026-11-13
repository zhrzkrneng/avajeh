import { BadRequestException, Body, Controller, Delete, Get, Header, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import { ZodPipe } from '../common/zod.pipe';
import { AuthGuard, CurrentUser, Roles } from '../auth/auth.guard';
import { AuthUser } from '../auth/token.service';
import { AdminService } from './admin.service';

const uuid = new ParseUUIDPipe({ exceptionFactory: () => new BadRequestException({ message: 'شناسه نامعتبر است' }) });
const page = z.coerce.number().int().min(1).max(10_000).optional();
const orderFilter = z.object({
  q: z.string().trim().max(60).optional(),
  status: z.enum(['pending', 'paid', 'failed', 'cancelled']).optional(),
  channel: z.enum(['web', 'app', 'bazaar', 'myket', 'gift']).optional(),
  range: z.enum(['today', '7d', '30d', 'all']).optional(),
  page,
});
const userFilter = z.object({ q: z.string().trim().max(60).optional(), role: z.enum(['customer', 'editor', 'admin']).optional(), page });
const roleSchema = z.object({ role: z.enum(['customer', 'editor', 'admin'], { errorMap: () => ({ message: 'نقش نامعتبر است' }) }) });
const reason = z.string({ required_error: 'دلیل اهدا را بنویسید' }).trim().min(3, 'دلیل اهدا را بنویسید (دست‌کم ۳ نویسه)').max(300);
const giftSchema = z.union([
  z.object({ bookId: z.string().uuid('کتاب نامعتبر است'), package: z.enum(['audio', 'bundle']), reason }),
  z.object({ planId: z.string().uuid('طرح نامعتبر است'), reason }),
], { errorMap: (i, ctx) => ({ message: i.code === 'invalid_union' ? 'کتاب و بسته، یا طرح اشتراک را انتخاب کنید و دلیل اهدا را بنویسید' : ctx.defaultError }) });
const planSchema = z.object({
  price: z.number().int().min(1000, 'قیمت دست‌کم ۱٬۰۰۰ تومان').max(100_000_000).optional(),
  monthlyQuota: z.number().int().min(1, 'سهمیه دست‌کم ۱').max(500).optional(),
  active: z.boolean().optional(),
}).refine((v) => Object.keys(v).length > 0, { message: 'تغییری فرستاده نشده است' });

/** گزارش‌ها، سفارش‌ها، کاربران و طرح‌ها: فقط نقش «مدیر» (ویراستار فقط کتاب‌ها و دسته‌ها). */
@Controller('admin')
@UseGuards(AuthGuard)
@Roles('admin')
export class AdminController {
  constructor(private readonly admin: AdminService) {}

  @Get('dashboard') dashboard() { return this.admin.dashboard(); }

  @Get('orders') orders(@Query(new ZodPipe(orderFilter)) f: z.infer<typeof orderFilter>) { return this.admin.listOrders(f); }
  @Get('orders/export') @Header('Content-Type', 'text/csv; charset=utf-8') @Header('Content-Disposition', 'attachment; filename="avajeh-orders.csv"')
  exportOrders(@Query(new ZodPipe(orderFilter)) f: z.infer<typeof orderFilter>) { return this.admin.exportOrdersCsv(f); }
  @Get('orders/:id') order(@Param('id', uuid) id: string) { return this.admin.orderDetail(id); }

  @Get('users') users(@Query(new ZodPipe(userFilter)) f: z.infer<typeof userFilter>) { return this.admin.listUsers(f); }
  @Get('users/:id') user(@Param('id', uuid) id: string) { return this.admin.userDetail(id); }
  @Patch('users/:id/role')
  role(@CurrentUser() me: AuthUser, @Param('id', uuid) id: string, @Body(new ZodPipe(roleSchema)) b: z.infer<typeof roleSchema>) { return this.admin.setRole(me.id, id, b.role); }
  @Delete('users/:id/devices/:deviceId')
  removeDevice(@CurrentUser() me: AuthUser, @Param('id', uuid) id: string, @Param('deviceId', uuid) deviceId: string) { return this.admin.removeDevice(me.id, id, deviceId); }
  @Post('users/:id/logout-all') @HttpCode(200)
  logoutAll(@CurrentUser() me: AuthUser, @Param('id', uuid) id: string) { return this.admin.logoutAll(me.id, id); }
  @Post('users/:id/gifts')
  gift(@CurrentUser() me: AuthUser, @Param('id', uuid) id: string, @Body(new ZodPipe(giftSchema)) b: z.infer<typeof giftSchema>) { return this.admin.gift(me.id, id, b); }

  @Get('plans') plans() { return this.admin.plans(); }
  @Patch('plans/:id')
  plan(@CurrentUser() me: AuthUser, @Param('id', uuid) id: string, @Body(new ZodPipe(planSchema)) b: z.infer<typeof planSchema>) { return this.admin.updatePlan(me.id, id, b); }

  @Get('book-options') bookOptions(@Query('q') q?: string) { return this.admin.bookOptions(String(q ?? '').slice(0, 60)); }
}
