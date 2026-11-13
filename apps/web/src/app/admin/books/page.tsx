'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { formatToman, toPersianDigits } from '@avajeh/shared';
import { api, ApiError } from '@/lib/api';
import type { AdminBook, Paged } from '@/lib/types';
import { BookCover } from '@/components/BookCover';

export default function AdminBooksPage() {
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [data, setData] = useState<Paged<AdminBook> | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const t = setTimeout(() => {
      const sp = new URLSearchParams({ limit: '50', ...(q ? { q } : {}), ...(status ? { status } : {}) });
      api<Paged<AdminBook>>(`/admin/books?${sp}`).then((d) => { setData(d); setError(null); }).catch((e) => setError(e instanceof ApiError ? e.message : 'خطا'));
    }, 250);
    return () => clearTimeout(t);
  }, [q, status]);

  return (
    <div className="stack">
      <div className="row between"><h1 className="section-title">کتاب‌ها</h1><Link href="/admin/books/new" className="btn btn-primary">+ افزودن کتاب</Link></div>
      <div className="card row">
        <div className="field grow"><label htmlFor="q" className="sr-only">جستجو</label><input id="q" placeholder="جستجو با عنوان" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <div className="field"><label htmlFor="st" className="sr-only">وضعیت</label>
          <select id="st" className="select" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">همه‌ی وضعیت‌ها</option><option value="published">منتشرشده</option><option value="draft">پیش‌نویس</option></select>
        </div>
      </div>
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      {data && (data.items.length === 0 ? <div className="card empty"><p>کتابی پیدا نشد.</p></div> : (
        <div className="card table-wrap">
          <table className="table">
            <thead><tr><th>کتاب</th><th>دسته</th><th>فقط صوتی</th><th>صوتی + تصویری</th><th>تخفیف</th><th>فایل‌ها</th><th>وضعیت</th><th><span className="sr-only">عملیات</span></th></tr></thead>
            <tbody>
              {data.items.map((b) => (
                <tr key={b.id}>
                  <td><div className="row tight nowrap"><BookCover title={b.title} coverUrl={b.coverUrl} size="sm" /><strong>{b.title}</strong></div></td>
                  <td>{b.category?.title ?? '—'}</td>
                  <td>{formatToman(b.priceAudio)}</td>
                  <td>{b.priceBundle != null ? formatToman(b.priceBundle) : '—'}</td>
                  <td>{b.discountPercent ? `${toPersianDigits(b.discountPercent)}٪` : '—'}</td>
                  <td className="nowrap">{b.audio ? 'صوت ✓' : 'بدون صوت'}{' · '}{b.video ? 'ویدیو ✓' : 'بدون ویدیو'}</td>
                  <td><span className={`badge ${b.status === 'published' ? 'badge-ok' : 'badge-gray'}`}>{b.status === 'published' ? 'منتشرشده' : 'پیش‌نویس'}</span></td>
                  <td><Link href={`/admin/books/${b.id}`} className="btn btn-ghost btn-sm">ویرایش</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
      {data && <p className="muted small">{toPersianDigits(data.total)} کتاب</p>}
    </div>
  );
}
