'use client';
import { useEffect, useRef, useState } from 'react';
import { formatDuration, formatSize, toPersianDigits } from '@avajeh/shared';
import { api, ApiError } from '@/lib/api';
import { uploadFile } from '@/lib/upload';
import type { AdminBook } from '@/lib/types';
import { BookCover } from '@/components/BookCover';

type Kind = 'cover' | 'audio' | 'video';
const STATUS: Record<string, [string, string]> = { uploaded: ['در صف پردازش', 'badge-gray'], processing: ['در حال رمزگذاری…', 'badge-violet'], ready: ['رمزگذاری‌شده و آماده‌ی پخش', 'badge-ok'], failed: ['پردازش ناموفق', 'badge-fail'] };
const META: Record<Kind, { title: string; accept: string; hint: string; path: string }> = {
  cover: { title: 'تصویر جلد', accept: 'image/jpeg,image/png,image/webp', hint: 'JPG، PNG یا WebP، مربع، حداکثر ۵ مگابایت', path: 'cover' },
  audio: { title: 'فایل صوتی کتاب (یک فایل)', accept: 'audio/mpeg,audio/mp4,.mp3,.m4a', hint: 'MP3 یا M4A', path: 'media/audio' },
  video: { title: 'فایل ویدیو (یک فایل، اختیاری)', accept: 'video/mp4,.mp4', hint: 'MP4 — بسته‌ی صوتی + تصویری فقط با ویدیو فروخته می‌شود', path: 'media/video' },
};

function Slot({ book, kind, onChange }: { book: AdminBook; kind: Kind; onChange: (b: AdminBook) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const m = META[kind];
  const media = kind === 'cover' ? null : book[kind];
  const has = kind === 'cover' ? !!book.coverUrl : !!media;

  async function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErr(null); setProgress(0);
    try { onChange(await uploadFile<AdminBook>(`/admin/books/${book.id}/${m.path}`, file, setProgress)); }
    catch (x) { setErr(x instanceof ApiError ? x.message : 'بارگذاری ناموفق بود'); }
    finally { setProgress(null); }
  }
  async function remove() {
    if (kind === 'cover' || !confirm('این فایل حذف شود؟')) return;
    setErr(null);
    try { onChange(await api<AdminBook>(`/admin/books/${book.id}/media/${kind}`, { method: 'DELETE' })); }
    catch (x) { setErr(x instanceof ApiError ? x.message : 'حذف ناموفق بود'); }
  }

  return (
    <div className="slot">
      <div className="row between"><strong>{m.title}</strong>{has && <span className="badge badge-ok">بارگذاری شد</span>}</div>
      {kind === 'cover' ? <BookCover title={book.title} coverUrl={book.coverUrl} size="md" /> : media && (
        <p className="small">{formatDuration(media.durationSeconds)} · {formatSize(media.sizeBytes)}{media.quality ? ` · ${media.quality}` : ''}<br /><span className={`badge small-badge ${STATUS[media.status]?.[1] ?? 'badge-gray'}`}>{STATUS[media.status]?.[0] ?? media.status}</span>{media.error && <span className="err small"> {media.error}</span>}</p>
      )}
      <span className="muted small">{m.hint}</span>
      {progress !== null && (
        <div className="progress" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100} aria-label={`بارگذاری ${m.title}`}>
          <span style={{ width: `${progress}%` }} /><em>{toPersianDigits(progress)}٪</em>
        </div>
      )}
      {err && <div className="alert alert-error" role="alert">{err}</div>}
      <input ref={input} type="file" accept={m.accept} hidden onChange={pick} aria-label={m.title} />
      <div className="row tight">
        <button type="button" className="btn btn-outline btn-sm" disabled={progress !== null} onClick={() => input.current?.click()}>{has ? 'جایگزینی' : 'انتخاب فایل'}</button>
        {kind !== 'cover' && has && <button type="button" className="btn btn-ghost btn-sm danger-text" onClick={remove}>حذف</button>}
      </div>
    </div>
  );
}

export function MediaPanel({ book, onChange }: { book: AdminBook; onChange: (b: AdminBook) => void }) {
  const busy = [book.audio, book.video].some((x) => x && (x.status === 'uploaded' || x.status === 'processing'));
  // تا پایان پردازش، وضعیت هر ۳ ثانیه تازه می‌شود
  useEffect(() => {
    if (!busy) return;
    const t = setInterval(() => api<AdminBook>(`/admin/books/${book.id}`).then(onChange).catch(() => undefined), 3000);
    return () => clearInterval(t);
  }, [busy, book.id, onChange]);
  return (
    <section className="card stack">
      <h2 className="h-sub">فایل‌ها</h2>
      <div className="slots">{(['cover', 'audio', 'video'] as Kind[]).map((k) => <Slot key={k} book={book} kind={k} onChange={onChange} />)}</div>
    </section>
  );
}
