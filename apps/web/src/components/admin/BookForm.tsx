'use client';
import { useEffect, useState } from 'react';
import { formatToman, toLatinDigits, toPersianDigits } from '@avajeh/shared';
import { api, ApiError } from '@/lib/api';
import type { AdminBook, Category } from '@/lib/types';

/** ورودی عدد با پذیرش ارقام فارسی و جداکننده. */
function parseNumber(s: string): number | null {
  const n = toLatinDigits(s).replace(/[,٬\s]/g, '');
  if (n === '') return null;
  return /^\d+$/.test(n) ? Number(n) : NaN;
}
const list = (s: string) => s.split(/[،,]/).map((x) => x.trim()).filter(Boolean);

export function BookForm({ book, onSaved }: { book?: AdminBook; onSaved: (b: AdminBook) => void }) {
  const [cats, setCats] = useState<Category[]>([]);
  const [f, setF] = useState({
    title: book?.title ?? '', description: book?.description ?? '', categoryId: book?.categoryId ?? '', publisherName: book?.publisher ?? '',
    authors: book?.authors.join('، ') ?? '', narrators: book?.narrators.join('، ') ?? '', translators: book?.translators.join('، ') ?? '',
    priceAudio: book ? toPersianDigits(book.priceAudio) : '', priceBundle: book?.priceBundle != null ? toPersianDigits(book.priceBundle) : '',
    discountPercent: toPersianDigits(book?.discountPercent ?? 0), previewAudioSeconds: toPersianDigits(book?.previewAudioSeconds ?? 120), previewVideoSeconds: toPersianDigits(book?.previewVideoSeconds ?? 60),
  });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => { api<Category[]>('/admin/categories').then(setCats).catch(() => setCats([])); }, []);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    const nums = { priceAudio: parseNumber(f.priceAudio), priceBundle: parseNumber(f.priceBundle), discountPercent: parseNumber(f.discountPercent) ?? 0, previewAudioSeconds: parseNumber(f.previewAudioSeconds) ?? 120, previewVideoSeconds: parseNumber(f.previewVideoSeconds) ?? 60 };
    if (nums.priceAudio === null) { setMsg({ ok: false, text: 'قیمت بسته‌ی فقط صوتی را وارد کنید' }); return; }
    if (Object.values(nums).some((v) => Number.isNaN(v))) { setMsg({ ok: false, text: 'قیمت‌ها و اعداد باید فقط رقم باشند' }); return; }
    setBusy(true);
    try {
      const body = { title: f.title, description: f.description || null, categoryId: f.categoryId || null, publisherName: f.publisherName || null, authors: list(f.authors), narrators: list(f.narrators), translators: list(f.translators), ...nums };
      const saved = await api<AdminBook>(book ? `/admin/books/${book.id}` : '/admin/books', { method: book ? 'PUT' : 'POST', body: JSON.stringify(body) });
      setMsg({ ok: true, text: 'ذخیره شد' });
      onSaved(saved);
    } catch (err) {
      setMsg({ ok: false, text: err instanceof ApiError ? err.message : 'خطا در ذخیره' });
    } finally { setBusy(false); }
  }

  const pa = parseNumber(f.priceAudio), pb = parseNumber(f.priceBundle);
  return (
    <form className="card form-grid" onSubmit={submit} noValidate>
      <div className="field span-2"><label htmlFor="title">عنوان کتاب</label><input id="title" value={f.title} onChange={set('title')} required /></div>
      <div className="field"><label htmlFor="authors">نویسنده</label><input id="authors" value={f.authors} onChange={set('authors')} /><span className="hint">چند نام را با «،» جدا کنید</span></div>
      <div className="field"><label htmlFor="narrators">گوینده</label><input id="narrators" value={f.narrators} onChange={set('narrators')} /></div>
      <div className="field"><label htmlFor="translators">مترجم (اختیاری)</label><input id="translators" value={f.translators} onChange={set('translators')} /></div>
      <div className="field"><label htmlFor="publisher">ناشر (اختیاری)</label><input id="publisher" value={f.publisherName} onChange={set('publisherName')} /></div>
      <div className="field"><label htmlFor="cat">دسته‌بندی</label>
        <select id="cat" className="select" value={f.categoryId} onChange={set('categoryId')}><option value="">بدون دسته</option>{cats.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}</select>
      </div>
      <div className="field"><label htmlFor="disc">درصد تخفیف</label><input id="disc" inputMode="numeric" value={f.discountPercent} onChange={set('discountPercent')} /></div>
      <div className="field"><label htmlFor="pa">قیمت بسته‌ی فقط صوتی (تومان)</label><input id="pa" inputMode="numeric" value={f.priceAudio} onChange={set('priceAudio')} />{pa != null && !Number.isNaN(pa) && <span className="hint">{formatToman(pa)} تومان</span>}</div>
      <div className="field"><label htmlFor="pb">قیمت بسته‌ی صوتی + تصویری (تومان)</label><input id="pb" inputMode="numeric" value={f.priceBundle} onChange={set('priceBundle')} /><span className="hint">{pb != null && !Number.isNaN(pb) ? `${formatToman(pb)} تومان` : 'خالی بگذارید اگر کتاب ویدیو ندارد'}</span></div>
      <div className="field"><label htmlFor="pas">مدت پیش‌نمایش صوت (ثانیه)</label><input id="pas" inputMode="numeric" value={f.previewAudioSeconds} onChange={set('previewAudioSeconds')} /></div>
      <div className="field"><label htmlFor="pvs">مدت پیش‌نمایش ویدیو (ثانیه)</label><input id="pvs" inputMode="numeric" value={f.previewVideoSeconds} onChange={set('previewVideoSeconds')} /></div>
      <div className="field span-2"><label htmlFor="desc">معرفی کتاب</label><textarea id="desc" rows={5} value={f.description} onChange={set('description')} /></div>
      {msg && <div className={`alert span-2 ${msg.ok ? 'alert-info' : 'alert-error'}`} role="status">{msg.text}</div>}
      <div className="span-2 row end"><button className="btn btn-primary" disabled={busy}>{busy ? 'در حال ذخیره…' : book ? 'ذخیره‌ی تغییرات' : 'ساخت پیش‌نویس'}</button></div>
    </form>
  );
}
