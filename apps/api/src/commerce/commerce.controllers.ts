import { BadRequestException, Body, Controller, Delete, Get, HttpCode, Inject, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Put, Query, Res, UseGuards } from '@nestjs/common';
import { Response } from 'express';
import { z } from 'zod';
import { and, desc, eq, gt, inArray, isNull, or } from 'drizzle-orm';
import { formatToman } from '@avajeh/shared';
import { ZodPipe } from '../common/zod.pipe';
import { AuthGuard, CurrentUser, Roles } from '../auth/auth.guard';
import { AuthUser } from '../auth/token.service';
import { DB, Database } from '../db/database';
import { books, coupons, entitlements, payments } from '../db/schema';
import { CartService } from './cart.service';
import { CheckoutService } from './checkout.service';
import { SubscriptionService } from './subscription.service';
import { AccessService } from './access.service';
import { DevGateway, PAYMENT_GATEWAY, PaymentGateway } from './gateway';
import { loadShopBooks } from './books.repo';
import { finalBundle, upgradePrice } from './pricing';
import { StoreBillingService } from './store.service';
import { StorageService } from '../storage/storage.service';

const uuid = new ParseUUIDPipe({ exceptionFactory: () => new BadRequestException({ message: 'شناسه نامعتبر است' }) });
const addSchema = z.object({ package: z.enum(['audio', 'bundle'], { errorMap: () => ({ message: 'بسته باید audio یا bundle باشد' }) }) });
const channel = z.enum(['web', 'app']).default('web');
const checkoutSchema = z.object({ couponCode: z.string().trim().max(40).optional(), client: channel });
const couponCheck = z.object({ code: z.string({ required_error: 'کد را وارد کنید' }).trim().min(1, 'کد را وارد کنید').max(40) });
const subCheckout = z.object({ planId: z.string().uuid('طرح نامعتبر است'), client: channel });
const storeEnum = z.enum(['bazaar', 'myket'], { errorMap: () => ({ message: 'فروشگاه باید bazaar یا myket باشد' }) });
const storeOrderSchema = z.union([
  z.object({ store: storeEnum, bookId: z.string().uuid('کتاب نامعتبر است'), package: z.enum(['audio', 'bundle'], { errorMap: () => ({ message: 'بسته باید audio یا bundle باشد' }) }) }),
  z.object({ store: storeEnum, planId: z.string().uuid('طرح نامعتبر است') }),
], { errorMap: () => ({ message: 'کتاب و بسته، یا طرح اشتراک را مشخص کنید' }) });
const storeVerifySchema = z.object({
  store: storeEnum,
  orderId: z.string().uuid('سفارش نامعتبر است'),
  sku: z.string().regex(/^[a-z0-9_]{3,64}$/, 'شناسه‌ی محصول نامعتبر است'),
  purchaseToken: z.string().min(4, 'توکن خرید نامعتبر است').max(512),
});
const couponSchema = z.object({
  code: z.string().trim().regex(/^[A-Za-z0-9_-]{3,40}$/, 'کد فقط حروف لاتین، عدد، خط تیره؛ ۳ تا ۴۰ نویسه'),
  percent: z.number().int().min(1, 'درصد دست‌کم ۱').max(100, 'درصد حداکثر ۱۰۰'),
  maxUses: z.number().int().positive().nullish(),
  expiresAt: z.coerce.date().nullish(),
});

@Controller('cart')
@UseGuards(AuthGuard)
export class CartController {
  constructor(private readonly cart: CartService, private readonly checkout: CheckoutService) {}

  @Get() view(@CurrentUser() u: AuthUser) { return this.cart.view(u.id); }

  @Put('items/:bookId')
  add(@CurrentUser() u: AuthUser, @Param('bookId', uuid) bookId: string, @Body(new ZodPipe(addSchema)) b: z.infer<typeof addSchema>) { return this.cart.add(u.id, bookId, b.package); }

  @Delete('items/:bookId')
  remove(@CurrentUser() u: AuthUser, @Param('bookId', uuid) bookId: string) { return this.cart.remove(u.id, bookId); }

  @Post('coupon') @HttpCode(200)
  async coupon(@Body(new ZodPipe(couponCheck)) b: z.infer<typeof couponCheck>) { const c = await this.cart.coupon(b.code); return { code: c.code, percent: c.percent }; }

  @Post('checkout') @HttpCode(200)
  pay(@CurrentUser() u: AuthUser, @Body(new ZodPipe(checkoutSchema)) b: z.infer<typeof checkoutSchema>) { return this.checkout.checkoutCart(u.id, b.couponCode || undefined, b.client); }
}

@Controller('subscriptions')
@UseGuards(AuthGuard)
export class SubscriptionsController {
  constructor(private readonly subs: SubscriptionService, private readonly checkout: CheckoutService) {}

  @Post('checkout') @HttpCode(200)
  buy(@CurrentUser() u: AuthUser, @Body(new ZodPipe(subCheckout)) b: z.infer<typeof subCheckout>) { return this.checkout.checkoutSubscription(u.id, b.planId, b.client); }

  @Post('redeem/:bookId') @HttpCode(200)
  redeem(@CurrentUser() u: AuthUser, @Param('bookId', uuid) bookId: string) { return this.subs.redeem(u.id, bookId); }
}

@Controller('me')
@UseGuards(AuthGuard)
export class MyCommerceController {
  constructor(@Inject(DB) private readonly db: Database, private readonly subs: SubscriptionService, private readonly checkout: CheckoutService, private readonly access: AccessService, private readonly storage: StorageService) {}

  @Get('subscription') subscription(@CurrentUser() u: AuthUser) { return this.subs.status(u.id); }
  @Get('orders') orders(@CurrentUser() u: AuthUser) { return this.checkout.listOrders(u.id); }
  @Get('orders/:id') order(@CurrentUser() u: AuthUser, @Param('id', uuid) id: string) { return this.checkout.getOrder(u.id, id); }

  /** کتابخانه: همه‌ی کتاب‌هایی که الان دسترسی دارد (خرید همیشگی یا اشتراک فعال). */
  @Get('library')
  async library(@CurrentUser() u: AuthUser) {
    const rows = await this.db.select({ bookId: entitlements.bookId }).from(entitlements)
      .where(and(eq(entitlements.userId, u.id), or(isNull(entitlements.expiresAt), gt(entitlements.expiresAt, new Date()))))
      .orderBy(desc(entitlements.createdAt));
    const ids = [...new Set(rows.map((r) => r.bookId))];
    if (ids.length === 0) return [];
    const [acc, list] = await Promise.all([this.access.forBooks(u.id, ids), this.db.select({ id: books.id, slug: books.slug, title: books.title, coverPath: books.coverPath, coverRemote: books.coverRemote }).from(books).where(inArray(books.id, ids))]);
    return ids.map((id) => {
      const b = list.find((x) => x.id === id)!;
      const a = acc.get(id)!;
      return { bookId: id, slug: b.slug, title: b.title, coverUrl: this.storage.coverUrl(b.coverPath, b.coverRemote), package: a.effective, purchase: a.purchase, viaSubscription: a.subscription, subscriptionExpiresAt: a.subscriptionExpiresAt };
    });
  }

  /** وضعیت کاربر نسبت به یک کتاب، برای جعبه‌ی خرید صفحه‌ی کتاب. */
  @Get('access/:bookId')
  async bookAccess(@CurrentUser() u: AuthUser, @Param('bookId', uuid) bookId: string) {
    const b = (await loadShopBooks(this.db, [bookId])).get(bookId);
    if (!b || b.status !== 'published') throw new NotFoundException({ message: 'کتاب پیدا نشد' });
    const [a, s] = await Promise.all([this.access.forBook(u.id, bookId), this.subs.status(u.id)]);
    return {
      ...a,
      canUpgrade: a.purchase === 'audio' && finalBundle(b) != null && a.effective !== 'bundle',
      upgradePrice: a.purchase === 'audio' ? upgradePrice(b) : null,
      subscription: s.active && { remaining: s.active.remaining, quota: s.active.quota, periodEnd: s.active.periodEnd },
      canRedeem: !!s.active && s.active.remaining > 0 && a.effective !== 'bundle',
    };
  }
}

@Controller('payments')
export class PaymentsController {
  constructor(private readonly checkout: CheckoutService, @Inject(PAYMENT_GATEWAY) private readonly gateway: PaymentGateway, @Inject(DB) private readonly db: Database) {}

  @Get('callback')
  async callback(@Query() q: Record<string, string>, @Res() res: Response) {
    res.redirect(302, await this.checkout.callback(q));
  }

  /** آدرس بازگشت با شناسه در مسیر (برای درگاه‌هایی که پارامتر به آدرس اضافه می‌کنند، مثل زرین‌پال) */
  @Get('callback/:paymentId')
  async callbackPath(@Param('paymentId') paymentId: string, @Query() q: Record<string, string>, @Res() res: Response) {
    res.redirect(302, await this.checkout.callback({ ...q, paymentId }));
  }

  /** صفحه‌ی درگاه آزمایشی (فقط وقتی PAYMENT_GATEWAY=dev). */
  @Get('dev/:paymentId')
  async devPage(@Param('paymentId', uuid) paymentId: string, @Res() res: Response) {
    if (!(this.gateway instanceof DevGateway)) throw new NotFoundException();
    const [p] = await this.db.select().from(payments).where(eq(payments.id, paymentId)).limit(1);
    if (!p || p.status !== 'initiated') throw new NotFoundException({ message: 'پرداخت پیدا نشد یا قبلاً انجام شده است' });
    const cb = (r: 'ok' | 'fail') => `/api/v1/payments/callback?paymentId=${paymentId}&devToken=${this.gateway instanceof DevGateway ? this.gateway.sign(paymentId, p.amount, r) : ''}`;
    res.type('html').send(`<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>درگاه آزمایشی</title>
<style>body{font-family:Vazirmatn,Tahoma,sans-serif;background:#F6F5F9;color:#2D3036;display:flex;min-height:100vh;align-items:center;justify-content:center;margin:0;padding:16px}main{background:#fff;border:1px solid #E6E6EA;border-radius:20px;padding:28px;max-width:420px;width:100%;text-align:center}h1{font-size:22px}p{color:#5F6368;line-height:2}a{display:block;min-height:48px;line-height:48px;border-radius:12px;font-weight:700;text-decoration:none;margin-top:12px}.ok{background:#7C3AED;color:#fff}.no{background:#F0F0F3;color:#B91C1C}.warn{background:#FFEDE6;color:#B93A17;border-radius:12px;padding:10px;font-size:14px}</style></head>
<body><main><h1>درگاه پرداخت آزمایشی</h1><p class="warn">این درگاه فقط برای آزمایش است و پولی جابه‌جا نمی‌شود.</p><p>مبلغ: <strong>${formatToman(p.amount)} تومان</strong></p>
<a class="ok" href="${cb('ok')}">پرداخت موفق</a><a class="no" href="${cb('fail')}">انصراف / پرداخت ناموفق</a></main></body></html>`);
  }
}

@Controller('admin/coupons')
@UseGuards(AuthGuard)
@Roles('admin')
export class AdminCouponsController {
  constructor(@Inject(DB) private readonly db: Database) {}

  @Get() list() { return this.db.select().from(coupons).orderBy(desc(coupons.id)); }

  @Post()
  async create(@Body(new ZodPipe(couponSchema)) b: z.infer<typeof couponSchema>) {
    const [row] = await this.db.insert(coupons).values({ code: b.code, percent: b.percent, maxUses: b.maxUses ?? null, expiresAt: b.expiresAt ?? null }).onConflictDoNothing().returning();
    if (!row) throw new BadRequestException({ message: 'این کد تخفیف قبلاً ساخته شده است' });
    return row;
  }

  @Patch(':id')
  async toggle(@Param('id', uuid) id: string, @Body(new ZodPipe(z.object({ active: z.boolean() }))) b: { active: boolean }) {
    const [row] = await this.db.update(coupons).set({ active: b.active }).where(eq(coupons.id, id)).returning();
    if (!row) throw new NotFoundException({ message: 'کد تخفیف پیدا نشد' });
    return row;
  }
}

/** پرداخت درون‌برنامه‌ای بازار و مایکت (فقط نسخه‌های فروشگاهی اپ). */
@Controller('store')
@UseGuards(AuthGuard)
export class StoreBillingController {
  constructor(private readonly store: StoreBillingService) {}

  @Post('orders')
  order(@CurrentUser() u: AuthUser, @Body(new ZodPipe(storeOrderSchema)) b: z.infer<typeof storeOrderSchema>) {
    return this.store.createOrder(u.id, b.store, 'planId' in b ? { planId: b.planId } : { bookId: b.bookId, package: b.package });
  }

  @Post('verify') @HttpCode(200)
  verify(@CurrentUser() u: AuthUser, @Body(new ZodPipe(storeVerifySchema)) b: z.infer<typeof storeVerifySchema>) { return this.store.verify(u.id, b); }
}

@Controller('admin/store')
@UseGuards(AuthGuard)
@Roles('admin')
export class AdminStoreController {
  constructor(private readonly store: StoreBillingService) {}
  @Get('skus') skus() { return this.store.skuList(); }
}
