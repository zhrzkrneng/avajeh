'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { useAuth } from '@/lib/auth';

const NAV = [
  { href: '/admin', label: 'کتاب‌ها' },
  { href: '/admin/books/new', label: 'افزودن کتاب' },
  { href: '/admin/categories', label: 'دسته‌بندی‌ها' },
  { href: '/admin/coupons', label: 'کدهای تخفیف' },
];
const SOON = ['سفارش‌ها و پرداخت‌ها', 'طرح‌های اشتراک', 'کاربران', 'نظرات'];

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
        {NAV.map((n) => <Link key={n.href} href={n.href} className={path === n.href ? 'on' : ''} aria-current={path === n.href ? 'page' : undefined}>{n.label}</Link>)}
        {SOON.map((s) => <span key={s} className="soon">{s} (به‌زودی)</span>)}
      </nav>
      <div className="admin-main">{children}</div>
    </div>
  );
}
