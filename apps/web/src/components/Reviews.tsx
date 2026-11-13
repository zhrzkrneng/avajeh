'use client';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { toPersianDigits } from '@avajeh/shared';
import { api, ApiError, publicApi } from '@/lib/api';
import { useAuth } from '@/lib/auth';

interface Review { id: string; name: string; rating: number; body: string | null; isBuyer: boolean; createdAt: string }
interface Page { summary: { count: number; average: number | null }; items: Review[]; page: number }
interface Mine { rating: number; body: string | null; approved: boolean; isBuyer: boolean }
const date = new Intl.DateTimeFormat('fa-IR', { dateStyle: 'medium' });

function Stars({ value, label }: { value: number; label: string }) {
  return <span className="stars" role="img" aria-label={label}>{[1, 2, 3, 4, 5].map((i) => <span key={i} aria-hidden="true" className={i <= Math.round(value) ? 'on' : ''}>★</span>)}</span>;
}

/** نظرات کاربران (طرح تأییدشده‌ی صفحه‌ی کتاب): فقط نظرهای تأییدشده نمایش داده می‌شوند؛ خریداران برچسب «خریدار» دارند. */
export function Reviews({ bookId, slug }: { bookId: string; slug: string }) {
  const { me } = useAuth();
  const [data, setData] = useState<Page | null>(null);
  const [mine, setMine] = useState<Mine | null>(null);
  const [rating, setRating] = useState(0);
  const [body, setBody] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => publicApi<Page>(`/books/${encodeURIComponent(slug)}/reviews`).then(setData).catch(() => setData(null)), [slug]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (!me) { setMine(null); return; }
    api<{ review: Mine | null }>(`/me/reviews/${bookId}`).then((r) => { setMine(r.review); if (r.review) { setRating(r.review.rating); setBody(r.review.body ?? ''); } }).catch(() => undefined);
  }, [me, bookId]);

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setMsg(null);
    if (!rating) { setMsg({ ok: false, text: 'امتیاز را انتخاب کنید' }); return; }
    setBusy(true);
    try { setMine(await api<Mine>(`/me/reviews/${bookId}`, { method: 'PUT', body: JSON.stringify({ rating, body: body.trim() || undefined }) })); setMsg({ ok: true, text: 'نظر شما ثبت شد و پس از تأیید منتشر می‌شود.' }); }
    catch (x) { setMsg({ ok: false, text: x instanceof ApiError ? x.message : 'ثبت نظر ممکن نشد' }); }
    finally { setBusy(false); }
  }

  return (
    <section className="card stack" aria-labelledby="reviews-h">
      <div className="row between">
        <h2 id="reviews-h" className="h-sub">نظرات کاربران</h2>
        {data?.summary.average != null && <span className="row tight"><Stars value={data.summary.average} label={`میانگین ${toPersianDigits(data.summary.average)} از ۵`} /><span className="muted">{toPersianDigits(data.summary.average)} از ۵ ({toPersianDigits(data.summary.count)} نظر)</span></span>}
      </div>
      {!data ? <p className="muted">در حال بارگذاری…</p> : data.items.length === 0 ? <p className="muted">هنوز نظری منتشر نشده است.</p> : (
        <ul className="review-list">{data.items.map((r) => (
          <li key={r.id} className="review">
            <div className="row tight"><strong>{r.name}</strong>{r.isBuyer && <span className="badge badge-ok">خریدار</span>}<Stars value={r.rating} label={`${toPersianDigits(r.rating)} از ۵`} /><span className="muted small">{date.format(new Date(r.createdAt))}</span></div>
            {r.body && <p className="prose">{r.body}</p>}
          </li>
        ))}</ul>
      )}
      <p className="muted small">نظر خریداران با برچسب «خریدار» مشخص می‌شود و هر نظر پیش از انتشار توسط ادمین تأیید می‌شود.</p>
      <div className="review-form">
        <h3 className="h3">نظر شما</h3>
        {!me ? <p className="muted">برای ثبت نظر <Link href={`/login?next=${encodeURIComponent(`/books/${slug}`)}`}>وارد شوید</Link>.</p> : (
          <form className="stack-sm" onSubmit={submit}>
            {mine && !mine.approved && <div className="alert alert-info" role="status">نظر شما در انتظار تأیید است.</div>}
            <fieldset className="star-pick">
              <legend>امتیاز شما</legend>
              {[1, 2, 3, 4, 5].map((i) => (
                <label key={i} className={i <= rating ? 'on' : ''}>
                  <input type="radio" name="rating" value={i} checked={rating === i} onChange={() => setRating(i)} />
                  <span aria-hidden="true">★</span><span className="sr-only">{toPersianDigits(i)} از ۵</span>
                </label>
              ))}
            </fieldset>
            <div className="field"><label htmlFor="rv">متن نظر (اختیاری)</label><textarea id="rv" rows={3} maxLength={1000} value={body} onChange={(e) => setBody(e.target.value)} /></div>
            {msg && <div className={`alert ${msg.ok ? 'alert-info' : 'alert-error'}`} role="status">{msg.text}</div>}
            <div className="row"><button className="btn btn-primary btn-sm" disabled={busy}>{mine ? 'ویرایش نظر' : 'ثبت نظر'}</button>
              {mine && <button type="button" className="btn btn-ghost btn-sm" onClick={async () => { await api(`/me/reviews/${bookId}`, { method: 'DELETE' }).catch(() => undefined); setMine(null); setRating(0); setBody(''); setMsg({ ok: true, text: 'نظر شما حذف شد' }); load(); }}>حذف نظر</button>}</div>
          </form>
        )}
      </div>
    </section>
  );
}
