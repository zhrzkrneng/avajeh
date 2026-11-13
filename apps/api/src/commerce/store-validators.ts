/**
 * اعتبارسنجی سمت سرور خریدهای درون‌برنامه‌ای بازار و مایکت.
 * نتیجه‌ی خرید هرگز از روی گفته‌ی اپ پذیرفته نمی‌شود؛ همیشه از API فروشگاه استعلام می‌شود.
 *
 * منابع:
 * - بازار: developers.cafebazaar.ir — «اعتبارسنجی خرید» (validate/<package>/inapp/<product_id>/purchases/<token>/)
 *   و «API پیشخان» (هدر CAFEBAZAAR-PISHKHAN-API-SECRET). جزئیات روش احراز هویت جدید هنوز با حساب واقعی آزموده نشده،
 *   برای همین نام هدر قابل تنظیم است (BAZAAR_AUTH_HEADER).
 * - مایکت: myket.ir/kb — «تأیید خرید سمت سرور» (applications/{package}/purchases/products/{sku}/tokens/{token}، هدر X-Access-Token).
 */
export type StoreName = 'bazaar' | 'myket';

export interface StoreValidation {
  /** خرید معتبر و بازگشت‌نخورده است */
  ok: boolean;
  developerPayload: string | null;
  /** پاسخ خام فروشگاه برای بایگانی */
  raw: Record<string, unknown>;
  /** دلیل رد، برای ثبت */
  reason?: string;
}

export interface StoreValidator {
  readonly store: StoreName;
  validate(p: { sku: string; purchaseToken: string }): Promise<StoreValidation>;
}

/** خطای ارتباط با فروشگاه (نه رد خرید)؛ اپ بعداً دوباره تلاش می‌کند. */
export class StoreUnavailableError extends Error {}

async function getJson(url: string, headers: Record<string, string>): Promise<{ status: number; body: Record<string, unknown> }> {
  let res: Response;
  try {
    res = await fetch(url, { headers: { Accept: 'application/json', ...headers }, signal: AbortSignal.timeout(15_000) });
  } catch (e) {
    throw new StoreUnavailableError(`اتصال به فروشگاه ممکن نشد: ${(e as Error).message}`);
  }
  if (res.status >= 500 || res.status === 401 || res.status === 403 || res.status === 429) {
    // ۴۰۱/۴۰۳ یعنی توکن سرور نادرست یا منقضی است، نه خرید جعلی؛ نباید خرید کاربر را «ناموفق» ثبت کرد.
    throw new StoreUnavailableError(`پاسخ ${res.status} از فروشگاه`);
  }
  let body: Record<string, unknown> = {};
  try { body = (await res.json()) as Record<string, unknown>; } catch { /* بدنه‌ی غیر JSON */ }
  return { status: res.status, body };
}

const enc = encodeURIComponent;

export class BazaarValidator implements StoreValidator {
  readonly store = 'bazaar' as const;
  constructor(private readonly o: { base: string; packageName: string; token: string; header: string }) {}

  async validate({ sku, purchaseToken }: { sku: string; purchaseToken: string }): Promise<StoreValidation> {
    const url = `${this.o.base}/devapi/v2/api/validate/${enc(this.o.packageName)}/inapp/${enc(sku)}/purchases/${enc(purchaseToken)}/`;
    const { status, body } = await getJson(url, { [this.o.header]: this.o.token });
    if (status !== 200) return { ok: false, developerPayload: null, raw: { status, ...body }, reason: 'not_found' };
    // purchaseState: 0 = خریداری‌شده، 1 = بازگشت وجه
    const ok = Number(body.purchaseState) === 0;
    return { ok, developerPayload: typeof body.developerPayload === 'string' ? body.developerPayload : null, raw: body, reason: ok ? undefined : 'refunded' };
  }
}

export class MyketValidator implements StoreValidator {
  readonly store = 'myket' as const;
  constructor(private readonly o: { base: string; packageName: string; token: string }) {}

  async validate({ sku, purchaseToken }: { sku: string; purchaseToken: string }): Promise<StoreValidation> {
    const url = `${this.o.base}/api/applications/${enc(this.o.packageName)}/purchases/products/${enc(sku)}/tokens/${enc(purchaseToken)}`;
    const { status, body } = await getJson(url, { 'X-Access-Token': this.o.token });
    if (status !== 200) return { ok: false, developerPayload: null, raw: { status, ...body }, reason: 'not_found' };
    // purchaseState: 0 = موفق
    const ok = Number(body.purchaseState) === 0;
    return { ok, developerPayload: typeof body.developerPayload === 'string' ? body.developerPayload : null, raw: body, reason: ok ? undefined : 'not_purchased' };
  }
}

export const STORE_VALIDATORS = Symbol('STORE_VALIDATORS');
export type StoreValidators = Partial<Record<StoreName, StoreValidator>>;
