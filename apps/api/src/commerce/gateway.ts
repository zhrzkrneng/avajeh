import { createHmac, timingSafeEqual } from 'node:crypto';

export const PAYMENT_GATEWAY = Symbol('PAYMENT_GATEWAY');

export interface StartResult { authority: string; redirectUrl: string }
export interface VerifyResult { ok: boolean; refId?: string; raw?: Record<string, unknown> }

/**
 * رابط مشترک درگاه‌ها. هر درگاه واقعی (مثلاً زرین‌پال) همین دو تابع را پیاده می‌کند:
 * start: ساخت تراکنش در درگاه و گرفتن آدرس هدایت کاربر
 * verify: استعلام سمت سرور از درگاه پس از بازگشت کاربر — نتیجه هرگز از روی پارامترهای مرورگر پذیرفته نمی‌شود.
 */
export interface PaymentGateway {
  readonly name: string;
  start(p: { paymentId: string; amount: number; description: string; callbackUrl: string }): Promise<StartResult>;
  verify(p: { paymentId: string; amount: number; authority: string | null; query: Record<string, string | undefined> }): Promise<VerifyResult>;
}

/**
 * درگاه آزمایشی برای توسعه: یک صفحه با دو دکمه‌ی «موفق/ناموفق» نشان می‌دهد.
 * نتیجه با HMAC امضا می‌شود تا با دستکاری آدرس بازگشت نتوان پرداخت را موفق جلوه داد.
 * در production با loadEnv ممنوع است.
 */
export class DevGateway implements PaymentGateway {
  readonly name = 'dev';
  constructor(private readonly secret: string, private readonly apiPublicUrl: string) {}

  sign(paymentId: string, amount: number, result: 'ok' | 'fail'): string {
    return createHmac('sha256', this.secret).update(`dev-gateway:${paymentId}:${amount}:${result}`).digest('hex');
  }

  async start(p: { paymentId: string; amount: number }): Promise<StartResult> {
    return { authority: `DEV-${p.paymentId}`, redirectUrl: `${this.apiPublicUrl}/api/v1/payments/dev/${p.paymentId}` };
  }

  async verify(p: { paymentId: string; amount: number; query: Record<string, string | undefined> }): Promise<VerifyResult> {
    const token = p.query.devToken ?? '';
    const expected = this.sign(p.paymentId, p.amount, 'ok');
    const ok = token.length === expected.length && timingSafeEqual(Buffer.from(token), Buffer.from(expected));
    return ok ? { ok: true, refId: `DEV-${p.paymentId.slice(0, 8).toUpperCase()}`, raw: { gateway: 'dev' } } : { ok: false, raw: { gateway: 'dev' } };
  }
}
