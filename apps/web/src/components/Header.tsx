'use client';
import Link from 'next/link';
import { Logo } from './Logo';
import { useAuth } from '@/lib/auth';
import { useCart } from '@/lib/cart';
import { toPersianDigits } from '@avajeh/shared';

const CATEGORIES = ['رمان', 'روانشناسی', 'تاریخ', 'کودک و نوجوان', 'کسب‌وکار', 'شعر'];

export function Header() {
  const { me, loading } = useAuth();
  const { count } = useCart();
  return (
    <header className="site-header">
      <div className="container header-row">
        <Logo />
        <form className="search" role="search" action="/search">
          <label htmlFor="q" className="sr-only">جستجو</label>
          <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#5F6368" strokeWidth="2"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
          <input id="q" name="q" placeholder="جستجوی کتاب، نویسنده یا گوینده" />
        </form>
        <nav className="header-nav" aria-label="حساب">
          {me && (me.role === 'admin' || me.role === 'editor') && <Link href="/admin" className="btn btn-outline">پنل مدیریت</Link>}
          {me && <Link href="/library" className="btn btn-ghost">کتابخانه من</Link>}
          {me && (
            <Link href="/cart" className="cart-btn" aria-label={`سبد خرید، ${toPersianDigits(count)} کالا`}>
              <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#2D3036" strokeWidth="2" strokeLinecap="round"><path d="M3 4h2l2.4 11h11l2-8H6.2" /><circle cx="9" cy="20" r="1.4" /><circle cx="17" cy="20" r="1.4" /></svg>
              {count > 0 && <span className="cart-count">{toPersianDigits(count)}</span>}
            </Link>
          )}
          {loading ? null : me ? (
            <Link href="/account" className="btn btn-ghost">{me.name ?? 'حساب من'}</Link>
          ) : (
            <Link href="/login" className="btn btn-primary">ورود | ثبت‌نام</Link>
          )}
        </nav>
      </div>
      <nav className="container cats" aria-label="دسته‌ها">
        <Link href="/" className="cat active">همه</Link>
        {CATEGORIES.map((c) => <Link key={c} href={`/search?category=${encodeURIComponent(c)}`} className="cat">{c}</Link>)}
        <Link href="/subscription" className="cat cat-coral">عضویت</Link>
      </nav>
    </header>
  );
}
