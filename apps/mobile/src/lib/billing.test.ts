import { describe, expect, it, jest } from '@jest/globals';
import { ApiError } from './api';
import { NativeBilling, StoreCheckout, StorePurchase } from './billing';

/** فروشگاه ساختگی: خرید، مصرف و فهرست خریدهای مصرف‌نشده */
function fakeStore(opts: { cancel?: boolean } = {}) {
  const owned: StorePurchase[] = []; const consumed: string[] = []; let n = 0;
  const native: NativeBilling = {
    connect: jest.fn(async () => undefined),
    purchase: jest.fn(async (sku: string, payload: string) => {
      if (opts.cancel) throw new Error('USER_CANCELED');
      const p = { sku, token: `tok-${++n}`, payload, native: null }; owned.push(p); return p;
    }),
    consume: jest.fn(async (p: StorePurchase) => { consumed.push(p.token); owned.splice(owned.findIndex((x) => x.token === p.token), 1); }),
    owned: jest.fn(async () => [...owned]),
  };
  return { native, owned, consumed };
}

const ORDER = '11111111-2222-4333-8444-555555555555';
function fakeApi(verify: () => unknown) {
  const calls: { path: string; body: any }[] = [];
  const fn = jest.fn(async (path: string, init?: RequestInit) => {
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ path, body });
    if (path === '/store/orders') return { orderId: ORDER, sku: 'book_100000' };
    if (path === '/store/verify') return verify();
    throw new Error(path);
  });
  return { api: fn as unknown as <T>(p: string, i?: RequestInit) => Promise<T>, calls };
}

describe('خرید از بازار/مایکت در اپ', () => {
  it('سفارش ← پرداخت با payload = orderId ← تأیید سرور ← مصرف', async () => {
    const st = fakeStore(); const a = fakeApi(() => ({ status: 'paid', orderId: ORDER }));
    const r = await new StoreCheckout('bazaar', st.native, a.api).buy({ bookId: 'b1', package: 'audio' });
    expect(r).toEqual({ status: 'paid', orderId: ORDER });
    expect(a.calls[0].body).toEqual({ store: 'bazaar', bookId: 'b1', package: 'audio' });
    expect(st.native.purchase).toHaveBeenCalledWith('book_100000', ORDER);
    expect(a.calls[1].body).toEqual({ store: 'bazaar', orderId: ORDER, sku: 'book_100000', purchaseToken: 'tok-1' });
    expect(st.consumed).toEqual(['tok-1']);
  });

  it('انصراف کاربر: بدون تأیید و بدون مصرف', async () => {
    const st = fakeStore({ cancel: true }); const a = fakeApi(() => ({}));
    expect(await new StoreCheckout('myket', st.native, a.api).buy({ planId: 'p' })).toEqual({ status: 'cancelled' });
    expect(a.calls.map((c) => c.path)).toEqual(['/store/orders']);
  });

  it('قطعی سرور پس از پرداخت: مصرف نمی‌شود و recover بعداً تمامش می‌کند', async () => {
    let down = true;
    const st = fakeStore();
    const a = fakeApi(() => { if (down) throw new ApiError(503, 'x'); return { status: 'paid', orderId: ORDER }; });
    const c = new StoreCheckout('bazaar', st.native, a.api);
    const r = await c.buy({ bookId: 'b1', package: 'bundle' });
    expect(r.status).toBe('pending');
    expect(st.consumed).toEqual([]);
    down = false;
    expect(await c.recover()).toBe(1);
    expect(st.consumed).toEqual(['tok-1']);
  });

  it('رد خرید توسط سرور (۴۰۳/۴۰۹): خطا نشان داده می‌شود و خرید مصرف نمی‌شود تا پول کاربر گم نشود', async () => {
    const st = fakeStore(); const a = fakeApi(() => { throw new ApiError(409, 'این خرید قبلاً برای سفارش دیگری ثبت شده است'); });
    await expect(new StoreCheckout('bazaar', st.native, a.api).buy({ bookId: 'b1', package: 'audio' })).rejects.toThrow('سفارش دیگری');
    expect(st.consumed).toEqual([]);
  });

  it('recover خریدهایی را که از این روند نیامده‌اند (payload غیر شناسه) نادیده می‌گیرد', async () => {
    const st = fakeStore(); st.owned.push({ sku: 'x', token: 't', payload: 'something', native: null });
    const a = fakeApi(() => ({ status: 'paid', orderId: ORDER }));
    expect(await new StoreCheckout('myket', st.native, a.api).recover()).toBe(0);
    expect(a.calls).toEqual([]);
  });
});
