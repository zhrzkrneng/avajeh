/**
 * نقطه‌ی واحد خرید در اپ؛ صفحه‌ها نمی‌دانند نسخه‌ی اپ کدام است.
 * - نسخه‌ی مستقیم (direct): سبد ← زرین‌پال در مرورگر امن داخل اپ ← بازگشت خودکار به اپ با avajeh://checkout/result
 * - نسخه‌ی بازار/مایکت: پنجره‌ی پرداخت خود فروشگاه (بدون هیچ لینک پرداخت بیرونی، طبق قوانین فروشگاه)
 */
import * as WebBrowser from 'expo-web-browser';
import { api } from './api';
import { absUrl, STORE } from './config';
import { BuyItem, BuyResult, StoreCheckout } from './billing';
import { bazaarNative, myketNative } from './billing-native';

export const RETURN_URL = 'avajeh://checkout/result';
export const usesStoreBilling = STORE !== 'direct';

let store: StoreCheckout | null = null;
/** فقط در نسخه‌های فروشگاهی ساخته می‌شود؛ کلید RSA عمومی است و از پنل فروشگاه برداشته می‌شود. */
export function storeCheckout(): StoreCheckout | null {
  if (STORE === 'direct') return null;
  store ??= new StoreCheckout(STORE, STORE === 'bazaar'
    ? bazaarNative(process.env.EXPO_PUBLIC_BAZAAR_RSA ?? '')
    : myketNative(process.env.EXPO_PUBLIC_MYKET_RSA ?? ''), api);
  return store;
}

/** پرداخت با درگاه (نسخه‌ی مستقیم): صفحه‌ی درگاه در مرورگر امن داخل اپ؛ نتیجه همیشه از سرور خوانده می‌شود، نه از آدرس بازگشت. */
export async function payInBrowser(redirectUrl: string) {
  await WebBrowser.openAuthSessionAsync(absUrl(redirectUrl), RETURN_URL);
}

/** خرید اشتراک: در نسخه‌ی مستقیم با زرین‌پال، در نسخه‌های فروشگاهی با پرداخت فروشگاه. */
export async function buyPlan(planId: string): Promise<BuyResult> {
  const s = storeCheckout();
  if (s) return s.buy({ planId });
  const r = await api<{ orderId: string; redirectUrl: string }>('/subscriptions/checkout', { method: 'POST', body: JSON.stringify({ planId, client: 'app' }) });
  await payInBrowser(r.redirectUrl);
  return { status: 'paid', orderId: r.orderId }; // وضعیت واقعی در صفحه‌ی نتیجه از سرور خوانده می‌شود
}

/** خرید کتاب در نسخه‌های فروشگاهی (در نسخه‌ی مستقیم، کتاب به سبد می‌رود). */
export async function buyBookFromStore(item: Extract<BuyItem, { bookId: string }>): Promise<BuyResult> {
  return storeCheckout()!.buy(item);
}

/** پرداخت سبد (نسخه‌ی مستقیم) */
export async function payCart(couponCode?: string) {
  const r = await api<{ orderId: string; redirectUrl: string; total: number }>('/cart/checkout', { method: 'POST', body: JSON.stringify({ couponCode: couponCode || undefined, client: 'app' }) });
  if (r.total > 0) await payInBrowser(r.redirectUrl);
  return r.orderId;
}
