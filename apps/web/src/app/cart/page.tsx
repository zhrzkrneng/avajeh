'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { formatToman, toPersianDigits } from '@avajeh/shared';
import { api, ApiError } from '@/lib/api';
import { CartView, useCart } from '@/lib/cart';
import { useRequireAuth } from '@/lib/require-auth';
import { BookCover } from '@/components/BookCover';

const KIND: Record<string, string> = { audio: 'بسته‌ی فقط صوتی', bundle: 'بسته‌ی صوتی + تصویری', upgrade: 'افزودن ویدیو (مابه‌التفاوت)' };

export default function CartPage() {
  const { me } = useRequireAuth();
  const { setFrom } = useCart();
  const [cart, setCart] = useState<CartView | null>(null);
  const [code, setCode] = useState('');
  const [coupon, setCoupon] = useState<{ code: string; percent: number } | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => { if (me) api<CartView>('/cart').then((c) => { setCart(c); setFrom(c); }).catch((e) => setMsg(e instanceof ApiError ? e.message : 'خطا')); }, [me, setFrom]);

  async function remove(bookId: string) {
    const c = await api<CartView>(`/cart/items/${bookId}`, { method: 'DELETE' }); setCart(c); setFrom(c);
  }
  async function applyCoupon(e: React.FormEvent) {
    e.preventDefault(); setMsg(null);
    try { setCoupon(await api<{ code: string; percent: number }>('/cart/coupon', { method: 'POST', body: JSON.stringify({ code }) })); }
    catch (x) { setCoupon(null); setMsg(x instanceof ApiError ? x.message : 'خطا'); }
  }
  async function checkout() {
    setBusy(true); setMsg(null);
    try {
      const r = await api<{ redirectUrl: string }>('/cart/checkout', { method: 'POST', body: JSON.stringify({ couponCode: coupon?.code }) });
      window.location.assign(r.redirectUrl);
    } catch (x) { setMsg(x instanceof ApiError ? x.message : 'خطا'); setBusy(false); }
  }

  if (!cart) return <div className="container page"><p className="muted">{msg ?? 'در حال بارگذاری…'}</p></div>;
  const discount = coupon ? Math.round((cart.subtotal * coupon.percent) / 100) : 0;
  return (
    <div className="container page">
      <h1 className="section-title">سبد خرید</h1>
      {cart.removed.length > 0 && <div className="alert alert-info" role="status">{cart.removed.map((r) => `«${r.title}» از سبد برداشته شد: ${r.reason}`).join('؛ ')}</div>}
      {cart.items.length === 0 ? (
        <div className="card empty stack"><p>سبد خرید شما خالی است.</p><Link href="/search" className="btn btn-primary">مشاهده‌ی کتاب‌ها</Link></div>
      ) : (
        <div className="checkout">
          <section className="card stack checkout-items">
            {cart.items.map((i) => (
              <div key={i.bookId} className="cart-line">
                <BookCover title={i.title} coverUrl={i.coverUrl} size="sm" />
                <div className="grow-text"><Link href={`/books/${encodeURIComponent(i.slug)}`} className="strong dark">{i.title}</Link><span className="muted small">{KIND[i.kind]}</span></div>
                <strong className="nowrap">{formatToman(i.price)} تومان</strong>
                <button className="icon-btn" aria-label={`حذف ${i.title} از سبد`} onClick={() => remove(i.bookId)}>×</button>
              </div>
            ))}
            <p className="alert alert-info small">همه‌ی فایل‌های آواژه دیجیتال‌اند و بلافاصله پس از پرداخت موفق در «کتابخانه من» برای پخش و دانلود رمزگذاری‌شده باز می‌شوند.</p>
          </section>
          <aside className="card stack checkout-summary">
            <h2 className="h-sub">خلاصه‌ی سفارش</h2>
            <form className="row tight nowrap" onSubmit={applyCoupon}>
              <label htmlFor="cc" className="sr-only">کد تخفیف</label>
              <input id="cc" className="input" placeholder="کد تخفیف" value={code} onChange={(e) => setCode(e.target.value)} dir="ltr" />
              <button className="btn btn-ghost">اعمال</button>
            </form>
            {coupon && <span className="saving">کد {coupon.code}: {toPersianDigits(coupon.percent)}٪ تخفیف</span>}
            <div className="row between"><span className="muted">جمع ({toPersianDigits(cart.items.length)} کتاب)</span><span>{formatToman(cart.subtotal)} تومان</span></div>
            {discount > 0 && <div className="row between saving"><span>تخفیف</span><span>{formatToman(discount)} تومان</span></div>}
            <div className="row between total"><strong>مبلغ قابل پرداخت</strong><strong className="big">{formatToman(cart.subtotal - discount)} تومان</strong></div>
            {msg && <div className="alert alert-error" role="alert">{msg}</div>}
            <button className="btn btn-primary btn-block" disabled={busy} onClick={checkout}>{busy ? 'در حال انتقال به درگاه…' : 'پرداخت و ثبت سفارش'}</button>
          </aside>
        </div>
      )}
    </div>
  );
}
