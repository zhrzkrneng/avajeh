import { BadRequestException, HttpException, HttpStatus, Inject, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import { and, desc, eq, gt, isNull, sql } from 'drizzle-orm';
import { normalizeIranMobile } from '@avajeh/shared';
import { DB, Database } from '../db/database';
import { otpCodes } from '../db/schema';
import { ENV, Env } from '../config/env';
import { SMS_PROVIDER, SmsProvider } from './sms/sms.provider';
import { RATE_LIMITER, RateLimiter, tooMany } from '../common/rate-limiter';

export const OTP_TTL_SECONDS = 120;
export const OTP_MAX_ATTEMPTS = 5;

@Injectable()
export class OtpService {
  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(ENV) private readonly env: Env,
    @Inject(SMS_PROVIDER) private readonly sms: SmsProvider,
    @Inject(RATE_LIMITER) private readonly limiter: RateLimiter,
  ) {}
  private readonly log = new Logger('Otp');

  private limit(key: string, max: number, windowMs: number) {
    const r = this.limiter.hit(key, max, windowMs);
    if (!r.ok) throw new HttpException(tooMany(r.retryAfter), HttpStatus.TOO_MANY_REQUESTS);
  }

  normalize(raw: string): string {
    const mobile = normalizeIranMobile(raw);
    if (!mobile) throw new BadRequestException({ message: 'شماره موبایل نامعتبر است' });
    return mobile;
  }

  private hash(mobile: string, code: string): string {
    return createHmac('sha256', this.env.OTP_SECRET).update(`${mobile}:${code}`).digest('hex');
  }

  /**
   * محدودیت‌ها به ترتیب: هر IP (۱۰ دقیقه و روزانه)، هر شماره (۶۰ ثانیه و ساعتی)، و سقف کل پیامک‌ها در ساعت.
   * سقف کل جلوی هزینه‌ی ناخواسته‌ی پیامک را حتی در حمله با IPها و شماره‌های زیاد می‌گیرد.
   */
  async request(rawMobile: string, ip = 'unknown'): Promise<{ mobile: string; expiresIn: number; resendIn: number; devCode?: string }> {
    const mobile = this.normalize(rawMobile);
    const now = Date.now();
    this.limit(`otp:ip10:${ip}`, this.env.OTP_IP_PER_10MIN, 600_000);
    this.limit(`otp:ipday:${ip}`, this.env.OTP_IP_PER_DAY, 86_400_000);

    const [last] = await this.db.select({ createdAt: otpCodes.createdAt }).from(otpCodes)
      .where(eq(otpCodes.mobile, mobile)).orderBy(desc(otpCodes.createdAt)).limit(1);
    if (last) {
      const wait = this.env.OTP_RESEND_SECONDS - Math.floor((now - last.createdAt.getTime()) / 1000);
      if (wait > 0) throw new HttpException({ message: `لطفاً ${wait} ثانیه دیگر دوباره تلاش کنید`, retryAfter: wait }, HttpStatus.TOO_MANY_REQUESTS);
    }
    const [{ count }] = await this.db.select({ count: sql<number>`count(*)::int` }).from(otpCodes)
      .where(and(eq(otpCodes.mobile, mobile), gt(otpCodes.createdAt, new Date(now - 3600_000))));
    if (count >= this.env.OTP_NUMBER_PER_HOUR) throw new HttpException({ message: 'تعداد درخواست کد بیش از حد مجاز است؛ یک ساعت دیگر تلاش کنید' }, HttpStatus.TOO_MANY_REQUESTS);

    const [{ total }] = await this.db.select({ total: sql<number>`count(*)::int` }).from(otpCodes).where(gt(otpCodes.createdAt, new Date(now - 3600_000)));
    if (total >= this.env.OTP_GLOBAL_PER_HOUR) {
      this.log.error(`سقف کل پیامک ورود (${this.env.OTP_GLOBAL_PER_HOUR} در ساعت) پر شد؛ احتمال حمله یا نیاز به افزایش OTP_GLOBAL_PER_HOUR`);
      throw new ServiceUnavailableException({ message: 'ارسال کد ورود موقتاً محدود شده است؛ چند دقیقه‌ی دیگر دوباره تلاش کنید' });
    }

    const code = String(randomInt(10000, 100000));
    const [row] = await this.db.insert(otpCodes).values({ mobile, codeHash: this.hash(mobile, code), expiresAt: new Date(now + OTP_TTL_SECONDS * 1000) }).returning({ id: otpCodes.id });
    try {
      await this.sms.sendOtp(mobile, code);
    } catch (e) {
      // پیامک نرفت: کد حذف می‌شود تا کاربر پشت محدودیت ۶۰ ثانیه و سقف ساعتی گیر نکند
      await this.db.delete(otpCodes).where(eq(otpCodes.id, row.id));
      throw e;
    }
    // فقط حالت نمایشی (DEMO_MODE، که در production ممنوع است): پیامک واقعی نیست، پس کد روی صفحه نشان داده می‌شود
    return { mobile, expiresIn: OTP_TTL_SECONDS, resendIn: this.env.OTP_RESEND_SECONDS, ...(this.env.DEMO_MODE ? { devCode: code } : {}) };
  }

  /** در صورت درست بودن کد، شماره‌ی نرمال‌شده را برمی‌گرداند؛ در غیر این صورت خطا. */
  async verify(rawMobile: string, rawCode: string, ip = 'unknown'): Promise<string> {
    // جلوی امتحان کد روی شماره‌های زیاد از یک IP را می‌گیرد (سقف هر شماره جداگانه در OTP_MAX_ATTEMPTS است)
    this.limit(`otp:verify:${ip}`, this.env.OTP_VERIFY_IP_PER_10MIN, 600_000);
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
