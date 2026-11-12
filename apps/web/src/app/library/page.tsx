'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { toPersianDigits } from '@avajeh/shared';
import { api } from '@/lib/api';
import { useRequireAuth } from '@/lib/require-auth';
import { BookCover } from '@/components/BookCover';

interface Item { bookId: string; slug: string; title: string; coverUrl: string | null; package: 'audio' | 'bundle'; purchase: 'audio' | 'bundle' | null; viaSubscription: boolean; subscriptionExpiresAt: string | null }
interface Sub { active: { plan: { title: string }; endsAt: string; periodEnd: string; quota: number; used: number; remaining: number } | null; paidUntil: string | null }

const faDate = (d: string) => new Intl.DateTimeFormat('fa-IR', { dateStyle: 'medium' }).format(new Date(d));

export default function LibraryPage() {
  const { me } = useRequireAuth();
  const [items, setItems] = useState<Item[] | null>(null);
  const [sub, setSub] = useState<Sub | null>(null);
  useEffect(() => {
    if (!me) return;
    api<Item[]>('/me/library').then(setItems).catch(() => setItems([]));
    api<Sub>('/me/subscription').then(setSub).catch(() => setSub(null));
  }, [me]);

  return (
    <div className="container page">
      <h1 className="section-title">کتابخانه من</h1>
      {sub?.active ? (
        <Link href="/subscription" className="card sub-bar">
          <strong>{sub.active.plan.title} · فعال تا {faDate(sub.paidUntil ?? sub.active.endsAt)}</strong>
          <span className="meter" aria-hidden="true"><span style={{ width: `${(sub.active.used / sub.active.quota) * 100}%` }} /></span>
          <span className="muted small">{toPersianDigits(sub.active.used)} از {toPersianDigits(sub.active.quota)} کتاب این ماه دریافت شده · سهمیه‌ی تازه از {faDate(sub.active.periodEnd)}</span>
        </Link>
      ) : (
        <Link href="/subscription" className="card sub-bar"><strong>عضو نیستید</strong><span className="muted small">با اشتراک، هر ماه ۲۰ کتاب با صوت و ویدیو دریافت کنید.</span></Link>
      )}
      {items === null ? <p className="muted">در حال بارگذاری…</p> : items.length === 0 ? (
        <div className="card empty stack"><p>هنوز کتابی در کتابخانه‌ی شما نیست.</p><Link href="/search" className="btn btn-primary">مشاهده‌ی کتاب‌ها</Link></div>
      ) : (
        <div className="lib-grid">
          {items.map((i) => (
            <div key={i.bookId} className="card lib-card">
              <div className="row nowrap">
                <BookCover title={i.title} coverUrl={i.coverUrl} size="sm" />
                <div className="grow-text">
                  <Link href={`/books/${encodeURIComponent(i.slug)}`} className="strong dark">{i.title}</Link>
                  <span className={`badge small-badge self-start ${i.viaSubscription && !i.purchase ? 'badge-coral-soft' : i.package === 'bundle' ? 'badge-teal' : 'badge-violet'}`}>
                    {i.purchase === 'bundle' ? 'خرید صوتی + تصویری' : i.purchase === 'audio' && i.viaSubscription ? 'خرید صوتی · ویدیو با اشتراک' : i.purchase === 'audio' ? 'خرید فقط صوتی' : 'دریافت با اشتراک'}
                  </span>
                </div>
              </div>
              <div className="row tight">
                <button className="btn btn-primary btn-sm" disabled title="پخش در گام ۴">پخش صوت</button>
                {i.package === 'bundle' && <button className="btn btn-teal btn-sm" disabled title="پخش در گام ۴">پخش ویدیو</button>}
                <button className="btn btn-outline btn-sm" disabled title="دانلود در گام ۴">دانلود رمزگذاری‌شده</button>
              </div>
              <span className="muted small">پخش و دانلود به‌زودی فعال می‌شود.</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
