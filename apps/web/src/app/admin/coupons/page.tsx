'use client';
import { useEffect, useState } from 'react';
import { toLatinDigits, toPersianDigits } from '@avajeh/shared';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';

interface Coupon { id: string; code: string; percent: number; maxUses: number | null; usedCount: number; expiresAt: string | null; active: boolean }

export default function CouponsPage() {
  const { me } = useAuth();
  const [list, setList] = useState<Coupon[]>([]);
  const [f, setF] = useState({ code: '', percent: '', maxUses: '', expiresAt: '' });
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const load = () => api<Coupon[]>('/admin/coupons').then(setList).catch((e) => setMsg({ ok: false, text: e instanceof ApiError ? e.message : 'خطا' }));
  useEffect(() => { if (me?.role === 'admin') load(); }, [me]);
  if (me?.role !== 'admin') return <div className="alert alert-error" role="alert">مدیریت کدهای تخفیف فقط برای نقش ادمین است.</div>;

  async function create(e: React.FormEvent) {
    e.preventDefault(); setMsg(null);
    const num = (s: string) => (s.trim() ? Number(toLatinDigits(s)) : null);
    try {
      await api('/admin/coupons', { method: 'POST', body: JSON.stringify({ code: f.code, percent: num(f.percent), maxUses: num(f.maxUses), expiresAt: f.expiresAt || null }) });
      setF({ code: '', percent: '', maxUses: '', expiresAt: '' }); setMsg({ ok: true, text: 'کد تخفیف ساخته شد' }); load();
    } catch (x) { setMsg({ ok: false, text: x instanceof ApiError ? x.message : 'خطا' }); }
  }
  async function toggle(c: Coupon) { await api(`/admin/coupons/${c.id}`, { method: 'PATCH', body: JSON.stringify({ active: !c.active }) }); load(); }

  return (
    <div className="stack">
      <h1 className="section-title">کدهای تخفیف</h1>
      <form className="card form-grid" onSubmit={create}>
        <div className="field"><label htmlFor="cc">کد (حروف لاتین و عدد)</label><input id="cc" dir="ltr" value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} /></div>
        <div className="field"><label htmlFor="cp">درصد تخفیف</label><input id="cp" inputMode="numeric" value={f.percent} onChange={(e) => setF({ ...f, percent: e.target.value })} /></div>
        <div className="field"><label htmlFor="cm">حداکثر دفعات استفاده (اختیاری)</label><input id="cm" inputMode="numeric" value={f.maxUses} onChange={(e) => setF({ ...f, maxUses: e.target.value })} /></div>
        <div className="field"><label htmlFor="ce">تاریخ انقضا (اختیاری)</label><input id="ce" type="date" value={f.expiresAt} onChange={(e) => setF({ ...f, expiresAt: e.target.value })} /></div>
        {msg && <div className={`alert span-2 ${msg.ok ? 'alert-info' : 'alert-error'}`} role="status">{msg.text}</div>}
        <div className="span-2 row end"><button className="btn btn-primary">ساخت کد</button></div>
      </form>
      <div className="card table-wrap">
        <table className="table narrow">
          <thead><tr><th>کد</th><th>درصد</th><th>استفاده</th><th>انقضا</th><th>وضعیت</th><th><span className="sr-only">عملیات</span></th></tr></thead>
          <tbody>{list.map((c) => (
            <tr key={c.id}>
              <td dir="ltr"><strong>{c.code}</strong></td><td>{toPersianDigits(c.percent)}٪</td>
              <td>{toPersianDigits(c.usedCount)}{c.maxUses != null ? ` از ${toPersianDigits(c.maxUses)}` : ''}</td>
              <td>{c.expiresAt ? new Intl.DateTimeFormat('fa-IR', { dateStyle: 'medium' }).format(new Date(c.expiresAt)) : '—'}</td>
              <td><span className={`badge ${c.active ? 'badge-ok' : 'badge-gray'}`}>{c.active ? 'فعال' : 'غیرفعال'}</span></td>
              <td><button className="btn btn-ghost btn-sm" onClick={() => toggle(c)}>{c.active ? 'غیرفعال کردن' : 'فعال کردن'}</button></td>
            </tr>
          ))}</tbody>
        </table>
      </div>
    </div>
  );
}
