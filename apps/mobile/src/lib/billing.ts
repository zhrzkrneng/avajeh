/**
 * پرداخت درون‌برنامه‌ای بازار و مایکت (فقط نسخه‌های فروشگاهی؛ EXPO_PUBLIC_STORE=bazaar|myket).
 *
 * روند امن:
 * ۱. سرور سفارش می‌سازد و شناسه‌ی محصول (sku) را تعیین می‌کند؛ اپ قیمت را تعیین نمی‌کند.
 * ۲. اپ پنجره‌ی پرداخت فروشگاه را با developerPayload = orderId باز می‌کند.
 * ۳. سرور توکن خرید را مستقیم از API فروشگاه استعلام می‌کند و فقط پس از تأیید، کتاب/اشتراک را تحویل می‌دهد.
 * ۴. فقط پس از تأیید سرور، خرید «مصرف» (consume) می‌شود. اگر اپ وسط کار بسته شود، recover() در اجرای بعدی کار را تمام می‌کند.
 *
 * کتابخانه‌ها (کد منبع خوانده شده): @cafebazaar/react-native-poolakey 3.1.2 و iab-myket-reactnative 2.2.0.
 * هیچ‌کدام اینجا روی گوشی واقعی آزموده نشده‌اند (docs/mobile-device-test.md).
 */
import { ApiError } from './api';

export type StoreName = 'bazaar' | 'myket';
export interface StorePurchase { sku: string; token: string; payload: string | null; native: unknown }

/** لایه‌ی نازک روی کتابخانه‌ی بومی هر فروشگاه؛ در تست با نسخه‌ی ساختگی جایگزین می‌شود. */
export interface NativeBilling {
  connect(): Promise<void>;
  purchase(sku: string, payload: string): Promise<StorePurchase>;
  consume(p: StorePurchase): Promise<void>;
  /** خریدهای مصرف‌نشده (مثلاً اگر اپ پیش از تأیید بسته شده) */
  owned(): Promise<StorePurchase[]>;
}

type Api = <T>(path: string, init?: RequestInit) => Promise<T>;
export type BuyItem = { bookId: string; package: 'audio' | 'bundle' } | { planId: string };
export type BuyResult = { status: 'paid'; orderId: string } | { status: 'pending'; message: string } | { status: 'cancelled' };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** خطای کتابخانه‌های فروشگاه هنگام انصراف کاربر */
function isCancel(e: unknown) {
  const m = String((e as Error)?.message ?? e).toLowerCase();
  return m.includes('cancel') || m.includes('canceled') || m.includes('user_canceled') || m.includes('-1005');
}

export class StoreCheckout {
  constructor(private readonly store: StoreName, private readonly native: NativeBilling, private readonly api: Api) {}

  async buy(item: BuyItem): Promise<BuyResult> {
    const order = await this.api<{ orderId: string; sku: string }>('/store/orders', { method: 'POST', body: JSON.stringify({ store: this.store, ...item }) });
    await this.native.connect();
    let p: StorePurchase;
    try { p = await this.native.purchase(order.sku, order.orderId); }
    catch (e) { if (isCancel(e)) return { status: 'cancelled' }; throw e; }
    return this.verifyAndConsume(order.orderId, p);
  }

  private async verifyAndConsume(orderId: string, p: StorePurchase): Promise<BuyResult> {
    let r: { orderId: string };
    try {
      r = await this.api<{ orderId: string }>('/store/verify', { method: 'POST', body: JSON.stringify({ store: this.store, orderId, sku: p.sku, purchaseToken: p.token }) });
    } catch (e) {
      // قطعی شبکه یا فروشگاه: پول کاربر گرفته شده؛ خرید مصرف نمی‌شود تا recover() بعداً تمامش کند
      if (e instanceof ApiError && (e.status === 0 || e.status >= 500)) return { status: 'pending', message: 'پرداخت انجام شد ولی تأیید آن فعلاً ممکن نشد. نگران نباشید؛ با اتصال دوباره، کتاب خودکار به کتابخانه اضافه می‌شود.' };
      throw e;
    }
    await this.native.consume(p).catch(() => undefined); // اگر مصرف نشد، recover() دوباره امتحان می‌کند (تأیید سرور تکراری امن است)
    return { status: 'paid', orderId: r.orderId };
  }

  /** تکمیل خریدهای نیمه‌کاره؛ هنگام باز شدن اپ و کتابخانه صدا زده می‌شود. تعداد خریدهای تکمیل‌شده را برمی‌گرداند. */
  async recover(): Promise<number> {
    await this.native.connect();
    let done = 0;
    for (const p of await this.native.owned()) {
      if (!p.payload || !UUID.test(p.payload)) continue; // خریدی که از این روند نیامده
      try { if ((await this.verifyAndConsume(p.payload, p)).status === 'paid') done++; } catch { /* بعداً */ }
    }
    return done;
  }
}
