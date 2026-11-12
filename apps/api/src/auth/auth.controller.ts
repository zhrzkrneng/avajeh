import { Body, Controller, Get, Headers, HttpCode, Inject, NotFoundException, Patch, Post, UseGuards } from '@nestjs/common';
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
const refreshSchema = z.object({ refreshToken: z.string({ required_error: 'توکن لازم است' }).min(10, 'توکن نامعتبر است') });
const profileSchema = z.object({ name: z.string().trim().min(2, 'نام دست‌کم ۲ حرف باشد').max(80, 'نام طولانی است') });

@Controller('auth')
export class AuthController {
  constructor(private readonly otp: OtpService, private readonly tokens: TokenService, @Inject(DB) private readonly db: Database) {}

  @Post('otp/request')
  @HttpCode(200)
  request(@Body(new ZodPipe(requestSchema)) body: z.infer<typeof requestSchema>) {
    return this.otp.request(body.mobile);
  }

  @Post('otp/verify')
  @HttpCode(200)
  async verify(@Body(new ZodPipe(verifySchema)) body: z.infer<typeof verifySchema>, @Headers('user-agent') ua?: string) {
    const mobile = await this.otp.verify(body.mobile, body.code);
    const [user] = await this.db.insert(users).values({ mobile })
      .onConflictDoUpdate({ target: users.mobile, set: { updatedAt: new Date() } })
      .returning({ id: users.id, role: users.role, name: users.name });
    const tokens = await this.tokens.issue({ id: user.id, role: user.role }, ua);
    return { ...tokens, isNewUser: !user.name };
  }

  @Post('refresh')
  @HttpCode(200)
  refresh(@Body(new ZodPipe(refreshSchema)) body: z.infer<typeof refreshSchema>) {
    return this.tokens.refresh(body.refreshToken);
  }

  @Post('logout')
  @HttpCode(204)
  async logout(@Body(new ZodPipe(refreshSchema)) body: z.infer<typeof refreshSchema>) {
    await this.tokens.revoke(body.refreshToken);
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
