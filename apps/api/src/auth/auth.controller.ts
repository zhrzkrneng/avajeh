import { Body, Controller, Get, Headers, HttpCode, Inject, NotFoundException, Patch, Post, Req, Res, UnauthorizedException, UseGuards } from '@nestjs/common';
import type { Request, Response } from 'express';
import { ENV, Env } from '../config/env';
import { clearRefreshCookie, readRefreshCookie, setRefreshCookie, wantsCookie } from './refresh-cookie';
import { z } from 'zod';
import { eq } from 'drizzle-orm';
import { ZodPipe } from '../common/zod.pipe';
import { DB, Database } from '../db/database';
import { users } from '../db/schema';
import { OtpService } from './otp.service';
import { AuthUser, TokenService } from './token.service';
import { AuthGuard, CurrentUser } from './auth.guard';

const requestSchema = z.object({ mobile: z.string({ required_error: 'شماره موبایل را وارد کنید' }).min(1, 'شماره موبایل را وارد کنید') });
const verifySchema = requestSchema.extend({ code: z.string({ required_error: 'کد را وارد کنید' }).min(1, 'کد را وارد کنید') });
/** توکن در بدنه (اپ موبایل، یا انتقال یک‌باره‌ی توکن قدیمی وب) یا در کوکی (وب) */
const refreshSchema = z.object({ refreshToken: z.string().min(10, 'توکن نامعتبر است').max(200).optional() });
const profileSchema = z.object({ name: z.string().trim().min(2, 'نام دست‌کم ۲ حرف باشد').max(80, 'نام طولانی است') });

@Controller('auth')
export class AuthController {
  constructor(private readonly otp: OtpService, private readonly tokens: TokenService, @Inject(DB) private readonly db: Database, @Inject(ENV) private readonly env: Env) {}

  private get secureCookie() { return this.env.NODE_ENV === 'production'; }

  /** در حالت کوکی، توکن بازیابی در کوکی HttpOnly می‌رود و در پاسخ نمی‌آید. */
  private respond<T extends { refreshToken: string }>(req: Request, res: Response, pair: T) {
    if (!wantsCookie(req)) return pair;
    setRefreshCookie(res, pair.refreshToken, this.secureCookie);
    const { refreshToken: _rt, ...rest } = pair;
    return rest;
  }

  private tokenFrom(req: Request, body: { refreshToken?: string }) {
    // کوکی فقط همراه سربرگ X-Auth-Mode پذیرفته می‌شود (CSRF)
    return body.refreshToken ?? (wantsCookie(req) ? readRefreshCookie(req) : undefined);
  }

  @Post('otp/request')
  @HttpCode(200)
  request(@Body(new ZodPipe(requestSchema)) body: z.infer<typeof requestSchema>, @Req() req: Request) {
    return this.otp.request(body.mobile, req.ip);
  }

  @Post('otp/verify')
  @HttpCode(200)
  async verify(@Body(new ZodPipe(verifySchema)) body: z.infer<typeof verifySchema>, @Req() req: Request, @Res({ passthrough: true }) res: Response, @Headers('user-agent') ua?: string) {
    const mobile = await this.otp.verify(body.mobile, body.code, req.ip);
    const [user] = await this.db.insert(users).values({ mobile })
      .onConflictDoUpdate({ target: users.mobile, set: { updatedAt: new Date() } })
      .returning({ id: users.id, role: users.role, name: users.name });
    const tokens = await this.tokens.issue({ id: user.id, role: user.role }, ua);
    return this.respond(req, res, { ...tokens, isNewUser: !user.name });
  }

  @Post('refresh')
  @HttpCode(200)
  async refresh(@Body(new ZodPipe(refreshSchema)) body: z.infer<typeof refreshSchema>, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const token = this.tokenFrom(req, body);
    if (!token) throw new UnauthorizedException({ message: 'وارد نشده‌اید' });
    try {
      return this.respond(req, res, await this.tokens.refresh(token));
    } catch (e) {
      if (wantsCookie(req)) clearRefreshCookie(res, this.secureCookie);
      throw e;
    }
  }

  @Post('logout')
  @HttpCode(204)
  async logout(@Body(new ZodPipe(refreshSchema)) body: z.infer<typeof refreshSchema>, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const token = this.tokenFrom(req, body);
    if (wantsCookie(req)) clearRefreshCookie(res, this.secureCookie);
    // خروج همیشه موفق است؛ توکن نامعتبر یا منقضی چیزی برای باطل کردن ندارد
    if (token) await this.tokens.revoke(token).catch(() => undefined);
  }
}

@Controller('me')
@UseGuards(AuthGuard)
export class MeController {
  constructor(@Inject(DB) private readonly db: Database) {}

  @Get()
  async me(@CurrentUser() u: AuthUser) {
    const [row] = await this.db.select({ id: users.id, mobile: users.mobile, name: users.name, role: users.role })
      .from(users).where(eq(users.id, u.id)).limit(1);
    if (!row) throw new NotFoundException({ message: 'کاربر پیدا نشد' });
    return row;
  }

  @Patch()
  async update(@CurrentUser() u: AuthUser, @Body(new ZodPipe(profileSchema)) body: z.infer<typeof profileSchema>) {
    const [row] = await this.db.update(users).set({ name: body.name, updatedAt: new Date() }).where(eq(users.id, u.id))
      .returning({ id: users.id, mobile: users.mobile, name: users.name, role: users.role });
    return row;
  }
}
