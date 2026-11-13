'use client';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { dateTime, errText, fa } from '@/lib/admin';

interface Row { id: string; rating: number; body: string | null; isBuyer: boolean; approved: boolean; createdAt: string; bookId: string; bookTitle: string; userId: string; mobile: string; name: string | null }
interface Page { items: Row[]; total: number; page: number; limit: number }

/** بررسی نظرها: نظر فقط پس از تأیید در صفحه‌ی کتاب منتشر می‌شود. */
export default function AdminReviews() {
  const [status, setStatus] = useState<'pending' | 'approved'>('pending');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Page | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const load = useCallback(() => api<Page>(`/admin/reviews?status=${status}&page=${page}`).then(setData).catch((e) => setMsg({ ok: false, text: errText(e) })), [status, page]);
  useEffect(() => { load(); }, [load]);
  const act = async (fn: () => Promise<unknown>, text: string) => { try { await fn(); setMsg({ ok: true, text }); load(); } catch (e) { setMsg({ ok: false, text: errText(e) }); } };
  const pages = data ? Math.max(1, Math.ceil(data.total / data.limit)) : 1;

  return (
    <div className="stack">
      <h1 className="section-title">نظرات</h1>
      <div className="chips" role="tablist" aria-label="وضعیت نظرها">
        {(['pending', 'approved'] as const).map((s) => <button key={s} role="tab" aria-selected={status === s} className={`chip ${status === s ? 'on' : ''}`} onClick={() => { setStatus(s); setPage(1); }}>{s === 'pending' ? 'در انتظار تأیید' : 'منتشرشده'}</button>)}
      </div>
      {msg && <div className={`alert ${msg.ok ? 'alert-info' : 'alert-error'}`} role="status">{msg.text}</div>}
      <section className="card stack">
        {!data ? <p className="muted">در حال بارگذاری…</p> : data.items.length === 0 ? <p className="muted">{status === 'pending' ? 'نظری در انتظار تأیید نیست.' : 'نظری منتشر نشده است.'}</p> : data.items.map((r) => (
          <article key={r.id} className="review">
            <div className="row between">
              <div className="row tight">
                <strong>{r.name || 'کاربر آواژه'}</strong>
                <Link href={`/admin/users/${r.userId}`} className="muted small">{fa(r.mobile)}</Link>
                {r.isBuyer && <span className="badge badge-ok">خریدار</span>}
                <span className="stars" role="img" aria-label={`${fa(r.rating)} از ۵`}>{[1, 2, 3, 4, 5].map((i) => <span key={i} aria-hidden="true" className={i <= r.rating ? 'on' : ''}>★</span>)}</span>
              </div>
              <span className="muted small">{dateTime(r.createdAt)}</span>
            </div>
            <span className="muted small">کتاب: <Link href={`/admin/books/${r.bookId}`}>{r.bookTitle}</Link></span>
            {r.body ? <p className="prose">{r.body}</p> : <p className="muted small">(فقط امتیاز، بدون متن)</p>}
            <div className="row">
              {r.approved
                ? <button className="btn btn-ghost btn-sm" onClick={() => act(() => api(`/admin/reviews/${r.id}`, { method: 'PATCH', body: JSON.stringify({ approved: false }) }), 'نظر از انتشار خارج شد')}>خارج کردن از انتشار</button>
                : <button className="btn btn-primary btn-sm" onClick={() => act(() => api(`/admin/reviews/${r.id}`, { method: 'PATCH', body: JSON.stringify({ approved: true }) }), 'نظر منتشر شد')}>تأیید و انتشار</button>}
              <button className="btn btn-sm" style={{ background: '#FEF2F2', color: 'var(--danger)' }} onClick={() => window.confirm('این نظر حذف شود؟') && act(() => api(`/admin/reviews/${r.id}`, { method: 'DELETE' }), 'نظر حذف شد')}>حذف</button>
            </div>
          </article>
        ))}
        {data && data.total > data.limit && <div className="row between"><span className="muted small">{fa(data.total)} نظر</span><span className="row"><button className="btn btn-ghost btn-sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>قبلی</button><button className="btn btn-ghost btn-sm" disabled={page >= pages} onClick={() => setPage(page + 1)}>بعدی</button></span></div>}
      </section>
    </div>
  );
}
