import { Logger } from '@nestjs/common';
import { PaymentGateway, StartResult, VerifyResult } from './gateway';

/**
 * درگاه زرین‌پال (REST نسخه‌ی ۴).
 * منبع: https://www.zarinpal.com/docs/paymentGateway/connectToGateway
 * - درخواست: POST {base}/pg/v4/payment/request.json → data.code = 100 و data.authority
 * - هدایت کاربر: {base}/pg/StartPay/{authority}
 * - بازگشت: آدرس callback با پارامترهای Authority و Status (OK/NOK)
 * - تأیید: POST {base}/pg/v4/payment/verify.json → data.code = 100 (موفق) یا 101 (قبلاً تأیید شده) و data.ref_id
 * مبلغ همیشه به «ریال» (واحد پیش‌فرض زرین‌پال) فرستاده می‌شود: تومان × ۱۰.
 */
export class ZarinpalGateway implements PaymentGateway {
  readonly name = 'zarinpal';
  private readonly logger = new Logger('Zarinpal');

  constructor(private readonly merchantId: string, private readonly base: string) {}

  private async post(path: string, body: Record<string, unknown>) {
    const res = await fetch(`${this.base}${path}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(body), signal: AbortSignal.timeout(20_000),
    });
    const json = (await res.json().catch(() => ({}))) as { data?: Record<string, unknown> | unknown[]; errors?: unknown };
    const data = Array.isArray(json.data) ? {} : (json.data ?? {});
    return { data: data as Record<string, unknown>, errors: json.errors, http: res.status };
  }

  async start(p: { paymentId: string; amount: number; description: string; callbackUrl: string }): Promise<StartResult> {
    const r = await this.post('/pg/v4/payment/request.json', {
      merchant_id: this.merchantId, amount: p.amount * 10, callback_url: p.callbackUrl, description: p.description,
    });
    if (r.data.code !== 100 || typeof r.data.authority !== 'string') {
      this.logger.error(`درخواست پرداخت رد شد: ${JSON.stringify(r.errors ?? r.data).slice(0, 300)}`);
      throw new Error('اتصال به درگاه پرداخت ممکن نشد؛ چند دقیقه‌ی دیگر دوباره تلاش کنید');
    }
    return { authority: r.data.authority, redirectUrl: `${this.base}/pg/StartPay/${r.data.authority}` };
  }

  async verify(p: { paymentId: string; amount: number; authority: string | null; query: Record<string, string | undefined> }): Promise<VerifyResult> {
    const authority = p.query.Authority;
    if (p.query.Status !== 'OK' || !authority || authority !== p.authority) return { ok: false, raw: { status: p.query.Status ?? null } };
    try {
      const r = await this.post('/pg/v4/payment/verify.json', { merchant_id: this.merchantId, amount: p.amount * 10, authority });
      const code = r.data.code;
      if (code === 100 || code === 101) return { ok: true, refId: String(r.data.ref_id), raw: { code, card: r.data.card_pan ?? null } };
      return { ok: false, raw: { code: code ?? null, errors: r.errors ?? null } };
    } catch (e) {
      this.logger.error(`تأیید پرداخت ناموفق: ${(e as Error).message}`);
      return { ok: false, raw: { error: 'verify-request-failed' } };
    }
  }
}
