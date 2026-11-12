'use client';
import { useEffect, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import type { Category } from '@/lib/types';
import { useAuth } from '@/lib/auth';

export default function CategoriesPage() {
  const { me } = useAuth();
  const [cats, setCats] = useState<Category[]>([]);
  const [title, setTitle] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const load = () => api<Category[]>('/admin/categories').then(setCats).catch(() => undefined);
  useEffect(() => { load(); }, []);

  async function add(e: React.FormEvent) {
    e.preventDefault(); setMsg(null);
    try { await api('/admin/categories', { method: 'POST', body: JSON.stringify({ title, sortOrder: cats.length }) }); setTitle(''); setMsg({ ok: true, text: 'دسته افزوده شد' }); load(); }
    catch (x) { setMsg({ ok: false, text: x instanceof ApiError ? x.message : 'خطا' }); }
  }
  async function remove(c: Category) {
    if (!confirm(`دسته‌ی «${c.title}» حذف شود؟ کتاب‌های آن بدون دسته می‌شوند.`)) return;
    try { await api(`/admin/categories/${c.id}`, { method: 'DELETE' }); load(); }
    catch (x) { setMsg({ ok: false, text: x instanceof ApiError ? x.message : 'خطا' }); }
  }

  return (
    <div className="stack">
      <h1 className="section-title">دسته‌بندی‌ها</h1>
      <form className="card row" onSubmit={add}>
        <div className="field grow"><label htmlFor="ct">عنوان دسته‌ی جدید</label><input id="ct" value={title} onChange={(e) => setTitle(e.target.value)} /></div>
        <button className="btn btn-primary align-end">افزودن</button>
      </form>
      {msg && <div className={`alert ${msg.ok ? 'alert-info' : 'alert-error'}`} role="status">{msg.text}</div>}
      <div className="card stack-sm">
        {cats.length === 0 ? <p className="muted">هنوز دسته‌ای ساخته نشده است.</p> : cats.map((c) => (
          <div key={c.id} className="row between list-row"><span><strong>{c.title}</strong> <span className="muted small">/{c.slug}</span></span>{me?.role === 'admin' && <button className="btn btn-ghost btn-sm danger-text" onClick={() => remove(c)}>حذف</button>}</div>
        ))}
      </div>
    </div>
  );
}
