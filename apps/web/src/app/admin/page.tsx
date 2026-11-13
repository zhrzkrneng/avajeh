'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { formatToman } from '@avajeh/shared';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { CHANNEL, errText, fa } from '@/lib/admin';

interface Dashboard {
  today: { total: number; orders: number }; last30: { total: number; orders: number };
  activeSubscribers: number; newSubscriptions7d: number; paymentsToday: { failed: number; total: number };
  daily: { day: string; total: number }[]; channels: { channel: string; count: number; total: number }[];
  topBooks: { bookId: string; title: string; sold: number; redeemed: number }[];
  attention: { pendingOrders: number; failedMedia: number; pendingReviews: number; stores: string[] };
}
const weekday = new Intl.DateTimeFormat('fa-IR', { weekday: 'long', timeZone: 'UTC' });
const million = (v: number) => (v / 1_000_000).toLocaleString('fa-IR', { maximumFractionDigits: 1 });

/** داشبورد مدیر؛ همه‌ی اعداد از پایگاه داده (فقط پرداخت‌های موفق، بدون اهداها). ویراستار به کتاب‌ها هدایت می‌شود. */
export default function AdminDashboard() {
  const { me } = useAuth();
  const router = useRouter();
  const [d, setD] = useState<Dashboard | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (!me) return;
    if (me.role !== 'admin') { router.replace('/admin/books'); return; }
    api<Dashboard>('/admin/dashboard').then(setD).catch((e) => setErr(errText(e)));
  }, [me, router]);

  if (err) return <div className="alert alert-error" role="alert">{err}</div>;
  if (!d) return <p className="muted">در حال بارگذاری…</p>;
  const max = Math.max(1, ...d.daily.map((x) => x.total));
  const attention = [
    d.attention.pendingOrders > 0 && { tone: 'badge-gray', tag: 'در انتظار', text: `${fa(d.attention.pendingOrders)} سفارش بیش از ۳۰ دقیقه در انتظار پرداخت مانده‌اند`, href: '/admin/orders?status=pending' },
    d.attention.pendingReviews > 0 && { tone: 'badge-violet', tag: 'نظرات', text: `${fa(d.attention.pendingReviews)} نظر در انتظار تأیید است`, href: '/admin/reviews' },
    d.attention.failedMedia > 0 && { tone: 'badge-coral-soft', tag: 'پردازش', text: `${fa(d.attention.failedMedia)} فایل در پردازش با خطا روبه‌رو شده`, href: '/admin/books' },
    d.attention.stores.length === 0 && { tone: 'badge-teal', tag: 'فروشگاه', text: 'پرداخت بازار و مایکت هنوز فعال نشده (توکن API سرور تنظیم نشده)', href: '/admin/plans' },
  ].filter(Boolean) as { tone: string; tag: string; text: string; href: string }[];

  return (
    <div className="stack">
      <h1 className="section-title">داشبورد</h1>
      <div className="stat-grid">
        <div className="stat"><span className="muted">فروش امروز</span><strong>{formatToman(d.today.total)} تومان</strong><span className="stat-sub">{fa(d.today.orders)} سفارش موفق</span></div>
        <div className="stat"><span className="muted">فروش ۳۰ روز اخیر</span><strong>{formatToman(d.last30.total)} تومان</strong><span className="stat-sub">{fa(d.last30.orders)} سفارش</span></div>
        <div className="stat"><span className="muted">مشترکان فعال</span><strong>{fa(d.activeSubscribers)}</strong><span className="stat-sub">{fa(d.newSubscriptions7d)} اشتراک خریده‌شده در ۷ روز</span></div>
        <div className="stat"><span className="muted">پرداخت‌های ناموفق امروز</span><strong>{fa(d.paymentsToday.failed)}</strong><span className="stat-sub">از {fa(d.paymentsToday.total)} تلاش</span></div>
      </div>
      <div className="dash-grid">
        <section className="card stack-sm">
          <h2 className="h3">فروش ۷ روز اخیر</h2>
          <div className="bars" role="img" aria-label="نمودار فروش ۷ روز اخیر">
            {d.daily.map((x) => (
              <div key={x.day} className="bar-col" title={`${formatToman(x.total)} تومان`}>
                <span className="bar-val">{x.total ? `${million(x.total)} م` : '۰'}</span>
                <div className="bar" style={{ height: `${Math.max(2, (x.total / max) * 150)}px` }} />
                <span className="bar-day">{weekday.format(new Date(`${x.day}T12:00:00Z`))}</span>
              </div>
            ))}
          </div>
          <span className="muted small">ارقام به میلیون تومان؛ فقط پرداخت‌های موفق؛ روزها به وقت تهران</span>
        </section>
        <section className="card stack-sm">
          <h2 className="h3">فروش ۳۰ روز به تفکیک کانال</h2>
          <table className="table narrow" style={{ minWidth: 0 }}>
            <thead><tr><th>کانال</th><th>سفارش</th><th>مبلغ (تومان)</th></tr></thead>
            <tbody>{d.channels.map((c) => <tr key={c.channel}><td><span className={`badge ${c.channel === 'bazaar' || c.channel === 'myket' ? 'badge-teal' : 'badge-violet'}`}>{CHANNEL[c.channel]}</span></td><td>{fa(c.count)}</td><td>{formatToman(c.total)}</td></tr>)}</tbody>
          </table>
          <span className="muted small">مبلغ بازار و مایکت پیش از کسر کارمزد فروشگاه است.</span>
        </section>
      </div>
      <div className="dash-grid even">
        <section className="card stack-sm">
          <h2 className="h3">پرفروش‌های ۳۰ روز</h2>
          {d.topBooks.length === 0 ? <p className="muted">هنوز فروشی ثبت نشده است.</p> : (
            <table className="table narrow" style={{ minWidth: 0 }}>
              <thead><tr><th>کتاب</th><th>فروش</th><th>دریافت با اشتراک</th></tr></thead>
              <tbody>{d.topBooks.map((b) => <tr key={b.bookId}><td><Link href={`/admin/books/${b.bookId}`}>{b.title}</Link></td><td>{fa(b.sold)}</td><td>{fa(b.redeemed)}</td></tr>)}</tbody>
            </table>
          )}
        </section>
        <section className="card stack-sm">
          <h2 className="h3">نیازمند توجه</h2>
          {attention.length === 0 ? <p className="muted">موردی نیست.</p> : attention.map((a) => (
            <Link key={a.tag} href={a.href} className="row between attention"><span>{a.text}</span><span className={`badge ${a.tone}`}>{a.tag}</span></Link>
          ))}
        </section>
      </div>
    </div>
  );
}
