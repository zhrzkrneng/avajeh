import { Logger, ServiceUnavailableException } from '@nestjs/common';
import { SmsProvider } from './sms.provider';

/**
 * ارسال کد ورود با «وب‌سرویس تأیید» کاوه‌نگار (Verify Lookup).
 * GET {base}/v1/{API_KEY}/verify/lookup.json?receptor=…&token=…&template=…
 * قالب (template) باید پیش‌تر در پنل کاوه‌نگار ساخته و تأیید شده باشد و %token را داشته باشد.
 * کلید API در مسیر آدرس است؛ برای همین آدرس هرگز در لاگ نوشته نمی‌شود.
 */
export class KavenegarSmsProvider implements SmsProvider {
  private readonly logger = new Logger('Kavenegar');
  constructor(private readonly apiKey: string, private readonly template: string, private readonly base: string) {}

  async sendOtp(mobile: string, code: string): Promise<void> {
    const qs = new URLSearchParams({ receptor: mobile, token: code, template: this.template });
    let status = 0;
    try {
      const res = await fetch(`${this.base}/v1/${encodeURIComponent(this.apiKey)}/verify/lookup.json?${qs}`, { signal: AbortSignal.timeout(15_000) });
      const body = (await res.json().catch(() => ({}))) as { return?: { status?: number; message?: string } };
      status = body.return?.status ?? res.status;
      if (status === 200) return;
      this.logger.error(`ارسال پیامک ناموفق؛ وضعیت ${status}: ${body.return?.message ?? ''}`.slice(0, 300));
    } catch (e) {
      this.logger.error(`اتصال به کاوه‌نگار ناموفق: ${(e as Error).name}`);
    }
    throw new ServiceUnavailableException({ message: 'ارسال پیامک ناموفق بود؛ کمی بعد دوباره تلاش کنید' });
  }
}
