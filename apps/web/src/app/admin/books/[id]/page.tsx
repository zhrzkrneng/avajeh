'use client';
import Link from 'next/link';
import { use, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api, ApiError } from '@/lib/api';
import type { AdminBook } from '@/lib/types';
import { BookForm } from '@/components/admin/BookForm';
import { MediaPanel } from '@/components/admin/MediaPanel';
import { useAuth } from '@/lib/auth';

export default function EditBookPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const { me } = useAuth();
  const [book, setBook] = useState<AdminBook | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [problems, setProblems] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => { api<AdminBook>(`/admin/books/${id}`).then(setBook).catch((e) => setError(e instanceof ApiError ? e.message : 'خطا')); }, [id]);

  async function act(kind: 'publish' | 'unpublish' | 'delete') {
    if (kind === 'delete' && !confirm('این کتاب و همه‌ی فایل‌هایش برای همیشه حذف شود؟')) return;
    setBusy(true); setError(null); setProblems([]);
    try {
      if (kind === 'delete') { await api(`/admin/books/${id}`, { method: 'DELETE' }); router.push('/admin/books'); return; }
      setBook(await api<AdminBook>(`/admin/books/${id}/${kind}`, { method: 'POST' }));
    } catch (e) {
      if (e instanceof ApiError) { setError(e.message); if (Array.isArray(e.data?.problems)) setProblems(e.data.problems as string[]); }
      else setError('خطا');
    } finally { setBusy(false); }
  }

  if (!book) return error ? <div className="alert alert-error" role="alert">{error}</div> : <p className="muted">در حال بارگذاری…</p>;
  const published = book.status === 'published';
  return (
    <div className="stack">
      <div className="row between">
        <div className="stack-sm">
          <h1 className="section-title">{book.title}</h1>
          <div className="row tight">
            <span className={`badge ${published ? 'badge-ok' : 'badge-gray'}`}>{published ? 'منتشرشده' : 'پیش‌نویس'}</span>
            {published && <Link href={`/books/${encodeURIComponent(book.slug)}`} className="small strong" target="_blank">مشاهده در سایت</Link>}
          </div>
        </div>
        <div className="row tight">
          {published
            ? <button className="btn btn-ghost" disabled={busy} onClick={() => act('unpublish')}>خروج از انتشار</button>
            : <button className="btn btn-primary" disabled={busy} onClick={() => act('publish')}>انتشار در سایت</button>}
          {me?.role === 'admin' && <button className="btn btn-ghost danger-text" disabled={busy} onClick={() => act('delete')}>حذف کتاب</button>}
        </div>
      </div>
      {error && <div className="alert alert-error" role="alert"><strong>{error}</strong>{problems.length > 0 && <ul className="problems">{problems.map((p) => <li key={p}>{p}</li>)}</ul>}</div>}
      <MediaPanel book={book} onChange={setBook} />
      <h2 className="h-sub">مشخصات</h2>
      <BookForm key={book.updatedAt} book={book} onSaved={setBook} />
    </div>
  );
}
