import { Injectable, Logger } from '@nestjs/common';

export const SMS_PROVIDER = Symbol('SMS_PROVIDER');

export interface SmsProvider {
  sendOtp(mobile: string, code: string): Promise<void>;
}

/**
 * فقط برای توسعه و تست: کد را در لاگ چاپ می‌کند و پیامکی نمی‌فرستد.
 * در production با loadEnv ممنوع شده است. ارسال واقعی (مثلاً کاوه‌نگار) پس از دریافت کلید API اضافه می‌شود.
 */
@Injectable()
export class ConsoleSmsProvider implements SmsProvider {
  private readonly logger = new Logger('SMS');
  readonly sent: { mobile: string; code: string }[] = [];

  async sendOtp(mobile: string, code: string): Promise<void> {
    this.sent.push({ mobile, code });
    if (process.env.NODE_ENV !== 'test') this.logger.log(`کد ورود ${mobile}: ${code}`);
  }

  lastCodeFor(mobile: string): string | undefined {
    return [...this.sent].reverse().find((s) => s.mobile === mobile)?.code;
  }
}
