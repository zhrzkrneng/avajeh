'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { useAuth } from '@/lib/auth';

/** منوی مدیر؛ ویراستار فقط کتاب‌ها و دسته‌ها را می‌بیند (گزارش فروش، سفارش‌ها، کاربران و قیمت‌ها فقط برای مدیر). */
const NAV: { href: string; label: string; adminOnly?: boolean }[] = [
  { href: '/admin', label: 'داشبورد', adminOnly: true },
  { href: '/admin/books', label: 'کتاب‌ها' },
  { href: '/admin/categories', label: 'دسته‌بندی‌ها' },
  { href: '/admin/people', label: 'نویسندگان، گویندگان و ناشران' },
  { href: '/admin/orders', label: 'سفارش‌ها و پرداخت‌ها', adminOnly: true },
  { href: '/admin/users', label: 'کاربران', adminOnly: true },
  { href: '/admin/home', label: 'صفحه‌ی اصلی', adminOnly: true },
  { href: '/admin/reviews', label: 'نظرات', adminOnly: true },
  { href: '/admin/plans', label: 'طرح‌های اشتراک و فروشگاه‌ها', adminOnly: true },
  { href: '/admin/coupons', label: 'کدهای تخفیف', adminOnly: true },
];
const isOn = (path: string, href: string) => (href === '/admin' ? path === href : path === href || path.startsWith(href + '/'));

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const { me, loading } = useAuth();
  const router = useRouter();
  const path = usePathname();
  const allowed = me && (me.role === 'admin' || me.role === 'editor');

  useEffect(() => { if (!loading && !me) router.replace('/login'); }, [loading, me, router]);

  if (loading || !me) return <div className="container page"><p className="muted">در حال بارگذاری…</p></div>;
  if (!allowed) return <div className="container page"><div className="alert alert-error" role="alert">این بخش فقط برای مدیران سایت است.</div></div>;

  return (
    <div className="admin">
      <nav className="admin-nav" aria-label="منوی مدیریت">
        <strong className="brand admin-brand">مدیریت آواژه</strong>
        {NAV.filter((n) => !n.adminOnly || me.role === 'admin').map((n) => <Link key={n.href} href={n.href} className={isOn(path, n.href) ? 'on' : ''} aria-current={isOn(path, n.href) ? 'page' : undefined}>{n.label}</Link>)}
      </nav>
      <div className="admin-main">{children}</div>
    </div>
  );
}
