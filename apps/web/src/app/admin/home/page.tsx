'use client';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { errText, fa } from '@/lib/admin';

interface Block { kind: string; title: string; visible: boolean }
const INFO: Record<string, { label: string; editable: boolean; note: string }> = {
  hero: { label: 'بنر و کاشی‌های ویژه', editable: false, note: 'بنر اصلی با کاشی‌های «عضویت» و «صوتی + تصویری»' },
  latest: { label: 'تازه‌ها', editable: true, note: 'آخرین کتاب‌های منتشرشده' },
  bestselling: { label: 'پرفروش‌ها', editable: true, note: 'پرفروش‌های ۳۰ روز اخیر؛ تا فروشی نباشد نمایش داده نمی‌شود' },
  discounted: { label: 'تخفیف‌دارها', editable: true, note: 'کتاب‌هایی که تخفیف دارند؛ اگر نباشند نمایش داده نمی‌شود' },
  categories: { label: 'دسته‌بندی‌ها', editable: true, note: 'کاشی دسته‌ها' },
  features: { label: 'نوار اعتماد', editable: false, note: 'پرداخت امن، دسترسی فوری، دانلود امن، همگام‌سازی' },
};

/** ترتیب، نمایش و عنوان بخش‌های صفحه‌ی اصلی سایت. */
export default function AdminHome() {
  const [list, setList] = useState<Block[] | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [dirty, setDirty] = useState(false);
  useEffect(() => { api<Block[]>('/admin/home-blocks').then(setList).catch((e) => setMsg({ ok: false, text: errText(e) })); }, []);
  const update = (next: Block[]) => { setList(next); setDirty(true); setMsg(null); };
  const move = (i: number, d: -1 | 1) => { if (!list) return; const n = [...list]; [n[i], n[i + d]] = [n[i + d], n[i]]; update(n); };
  async function save() {
    try { setList(await api<Block[]>('/admin/home-blocks', { method: 'PUT', body: JSON.stringify(list!.map(({ kind, title, visible }) => ({ kind, title, visible }))) })); setDirty(false); setMsg({ ok: true, text: 'صفحه‌ی اصلی ذخیره شد؛ حدود یک دقیقه طول می‌کشد تا در سایت دیده شود.' }); }
    catch (e) { setMsg({ ok: false, text: errText(e) }); }
  }
  return (
    <div className="stack">
      <div className="row between"><h1 className="section-title">صفحه‌ی اصلی</h1><a href="/" target="_blank" rel="noopener" className="btn btn-ghost btn-sm">دیدن صفحه‌ی اصلی</a></div>
      <p className="muted small">ترتیب بخش‌ها را با دکمه‌های بالا و پایین تغییر دهید، بخش‌های ناخواسته را پنهان کنید و عنوان ردیف‌ها را بنویسید. تغییرات پس از «ذخیره» اعمال می‌شود.</p>
      {msg && <div className={`alert ${msg.ok ? 'alert-info' : 'alert-error'}`} role="status">{msg.text}</div>}
      <section className="card stack">
        {!list ? <p className="muted">در حال بارگذاری…</p> : (
          <ol className="block-list">{list.map((b, i) => {
            const info = INFO[b.kind] ?? { label: b.kind, editable: false, note: '' };
            return (
              <li key={b.kind} className={`block-item ${b.visible ? '' : 'off'}`}>
                <span className="block-num" aria-hidden="true">{fa(i + 1)}</span>
                <div className="grow-text">
                  <strong>{info.label}</strong>
                  <span className="muted small">{info.note}</span>
                  {info.editable && <label className="row tight small">عنوان ردیف: <input className="input-sm" style={{ width: 220 }} value={b.title} maxLength={60} onChange={(e) => update(list.map((x) => (x.kind === b.kind ? { ...x, title: e.target.value } : x)))} /></label>}
                </div>
                <label className="row tight small"><input type="checkbox" checked={b.visible} onChange={(e) => update(list.map((x) => (x.kind === b.kind ? { ...x, visible: e.target.checked } : x)))} /> نمایش</label>
                <span className="row tight">
                  <button className="btn btn-ghost btn-sm" aria-label={`بالا بردن ${info.label}`} disabled={i === 0} onClick={() => move(i, -1)}>▲</button>
                  <button className="btn btn-ghost btn-sm" aria-label={`پایین بردن ${info.label}`} disabled={i === list.length - 1} onClick={() => move(i, 1)}>▼</button>
                </span>
              </li>
            );
          })}</ol>
        )}
        <div className="row end"><button className="btn btn-primary btn-sm" disabled={!dirty} onClick={save}>ذخیره</button></div>
      </section>
    </div>
  );
}
