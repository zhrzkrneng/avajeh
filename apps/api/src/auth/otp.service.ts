import { BadRequestException, HttpException, HttpStatus, Inject, Injectable } from '@nestjs/common';
import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import { and, desc, eq, gt, isNull, sql } from 'drizzle-orm';
import { normalizeIranMobile } from '@avajeh/shared';
import { DB, Database } from '../db/database';
import { otpCodes } from '../db/schema';
import { ENV, Env } from '../config/env';
import { SMS_PROVIDER, SmsProvider } from './sms/sms.provider';

export const OTP_TTL_SECONDS = 120;
export const OTP_RESEND_SECONDS = 60;
export const OTP_MAX_PER_HOUR = 5;
export const OTP_MAX_ATTEMPTS = 5;

@Injectable()
export class OtpService {
  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(ENV) private readonly env: Env,
    @Inject(SMS_PROVIDER) private readonly sms: SmsProvider,
  ) {}

  normalize(raw: string): string {
    const mobile = normalizeIranMobile(raw);
    if (!mobile) throw new BadRequestException({ message: 'شماره موبایل نامعتبر است' });
    return mobile;
  }

  private hash(mobile: string, code: string): string {
    return createHmac('sha256', this.env.OTP_SECRET).update(`${mobile}:${code}`).digest('hex');
  }

  async request(rawMobile: string): Promise<{ mobile: string; expiresIn: number; resendIn: number }> {
    const mobile = this.normalize(rawMobile);
    const now = Date.now();

    const [last] = await this.db.select({ createdAt: otpCodes.createdAt }).from(otpCodes)
      .where(eq(otpCodes.mobile, mobile)).orderBy(desc(otpCodes.createdAt)).limit(1);
    if (last) {
      const wait = OTP_RESEND_SECONDS - Math.floor((now - last.createdAt.getTime()) / 1000);
      if (wait > 0) throw new HttpException({ message: `لطفاً ${wait} ثانیه دیگر دوباره تلاش کنید`, retryAfter: wait }, HttpStatus.TOO_MANY_REQUESTS);
    }
    const [{ count }] = await this.db.select({ count: sql<number>`count(*)::int` }).from(otpCodes)
      .where(and(eq(otpCodes.mobile, mobile), gt(otpCodes.createdAt, new Date(now - 3600_000))));
    if (count >= OTP_MAX_PER_HOUR) throw new HttpException({ message: 'تعداد درخواست کد بیش از حد مجاز است؛ یک ساعت دیگر تلاش کنید' }, HttpStatus.TOO_MANY_REQUESTS);

    const code = String(randomInt(10000, 100000));
    const [row] = await this.db.insert(otpCodes).values({ mobile, codeHash: this.hash(mobile, code), expiresAt: new Date(now + OTP_TTL_SECONDS * 1000) }).returning({ id: otpCodes.id });
    try {
      await this.sms.sendOtp(mobile, code);
    } catch (e) {
      // پیامک نرفت: کد حذف می‌شود تا کاربر پشت محدودیت ۶۰ ثانیه و سقف ساعتی گیر نکند
      await this.db.delete(otpCodes).where(eq(otpCodes.id, row.id));
      throw e;
    }
    return { mobile, expiresIn: OTP_TTL_SECONDS, resendIn: OTP_RESEND_SECONDS };
  }

  /** در صورت درست بودن کد، شماره‌ی نرمال‌شده را برمی‌گرداند؛ در غیر این صورت خطا. */
  async verify(rawMobile: string, rawCode: string): Promise<string> {
    const mobile = this.normalize(rawMobile);
    const code = rawCode.replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).trim();
    const [row] = await this.db.select().from(otpCodes)
      .where(and(eq(otpCodes.mobile, mobile), isNull(otpCodes.consumedAt), gt(otpCodes.expiresAt, new Date())))
      .orderBy(desc(otpCodes.createdAt)).limit(1);
    if (!row) throw new BadRequestException({ message: 'کد منقضی شده است؛ کد جدید بگیرید' });
    if (row.attempts >= OTP_MAX_ATTEMPTS) throw new HttpException({ message: 'تلاش ناموفق بیش از حد؛ کد جدید بگیرید' }, HttpStatus.TOO_MANY_REQUESTS);

    const expected = Buffer.from(row.codeHash, 'hex');
    const actual = Buffer.from(this.hash(mobile, code), 'hex');
    if (!/^\d{5}$/.test(code) || !timingSafeEqual(expected, actual)) {
      await this.db.update(otpCodes).set({ attempts: sql`${otpCodes.attempts} + 1` }).where(eq(otpCodes.id, row.id));
      throw new BadRequestException({ message: 'کد واردشده درست نیست' });
    }
    // مصرف اتمی: اگر هم‌زمان مصرف شده باشد، ردیفی برنمی‌گردد
    const consumed = await this.db.update(otpCodes).set({ consumedAt: new Date() })
      .where(and(eq(otpCodes.id, row.id), isNull(otpCodes.consumedAt))).returning({ id: otpCodes.id });
    if (consumed.length === 0) throw new BadRequestException({ message: 'این کد قبلاً استفاده شده است' });
    return mobile;
  }
}
