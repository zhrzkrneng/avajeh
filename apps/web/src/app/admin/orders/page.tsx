'use client';
import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { formatToman } from '@avajeh/shared';
import { api } from '@/lib/api';
import { CHANNEL, dateTime, downloadFromApi, errText, fa, ORDER_STATUS, shortId } from '@/lib/admin';

interface Row { id: string; status: string; channel: string; total: number; createdAt: string; gifted: boolean; mobile: string; refId: string | null; itemCount: number; firstItem: string | null }
interface Page { items: Row[]; total: number; page: number; limit: number }
const KIND_FA: Record<string, string> = { audio: 'فقط صوتی', bundle: 'صوتی + تصویری', upgrade: 'ارتقا', subscription: 'اشتراک' };
const itemText = (r: Row) => {
  if (!r.firstItem) return '—';
  const [title, kind] = r.firstItem.split(' · ');
  return r.itemCount > 1 ? `${fa(r.itemCount)} قلم` : `${title} (${KIND_FA[kind] ?? kind})`;
};

function Orders() {
  const router = useRouter();
  const sp = useSearchParams();
  const [f, setF] = useState({ q: '', status: sp.get('status') ?? '', channel: '', range: '30d', page: 1 });
  const [data, setData] = useState<Page | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const qs = () => new URLSearchParams(Object.entries({ ...f, page: String(f.page) }).filter(([, v]) => v !== '' && v !== 'all')).toString();
  useEffect(() => {
    const t = setTimeout(() => api<Page>(`/admin/orders?${qs()}`).then((d) => { setData(d); setErr(null); }).catch((e) => setErr(errText(e))), 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [f]);
  const set = (k: keyof typeof f, v: string) => setF({ ...f, [k]: v, page: 1 });
  const pages = data ? Math.max(1, Math.ceil(data.total / data.limit)) : 1;

  return (
    <div className="stack">
      <div className="row between"><h1 className="section-title">سفارش‌ها و پرداخت‌ها</h1>
        <button className="btn btn-outline btn-sm" onClick={() => downloadFromApi(`/admin/orders/export?${qs()}`, 'avajeh-orders.csv').catch((e) => setErr(errText(e)))}>خروجی CSV</button></div>
      <section className="card stack">
        <div className="filters">
          <div className="field grow"><label htmlFor="q" className="sr-only">جستجو</label><input id="q" placeholder="شماره موبایل، کد پیگیری یا شماره سفارش" value={f.q} onChange={(e) => set('q', e.target.value)} /></div>
          <label className="sr-only" htmlFor="fs">وضعیت</label>
          <select id="fs" className="select" value={f.status} onChange={(e) => set('status', e.target.value)}><option value="">وضعیت: همه</option>{Object.entries(ORDER_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select>
          <label className="sr-only" htmlFor="fc">کانال</label>
          <select id="fc" className="select" value={f.channel} onChange={(e) => set('channel', e.target.value)}><option value="">کانال: همه</option>{Object.entries(CHANNEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          <label className="sr-only" htmlFor="fr">بازه</label>
          <select id="fr" className="select" value={f.range} onChange={(e) => set('range', e.target.value)}><option value="today">امروز</option><option value="7d">۷ روز اخیر</option><option value="30d">۳۰ روز اخیر</option><option value="all">همه‌ی زمان‌ها</option></select>
        </div>
        {err && <div className="alert alert-error" role="alert">{err}</div>}
        {!data ? <p className="muted">در حال بارگذاری…</p> : data.items.length === 0 ? <p className="muted">سفارشی با این فیلترها پیدا نشد.</p> : (
          <div className="table-wrap">
            <table className="table clickable">
              <thead><tr><th>سفارش</th><th>کاربر</th><th>اقلام</th><th>مبلغ</th><th>کانال</th><th>وضعیت</th><th>کد پیگیری</th><th>زمان</th></tr></thead>
              <tbody>{data.items.map((o) => (
                <tr key={o.id} onClick={() => router.push(`/admin/orders/${o.id}`)} tabIndex={0} onKeyDown={(e) => { if (e.key === 'Enter') router.push(`/admin/orders/${o.id}`); }}>
                  <td dir="ltr"><strong>{shortId(o.id)}</strong></td>
                  <td>{fa(o.mobile)}</td><td>{itemText(o)}</td><td>{formatToman(o.total)}</td>
                  <td><span className={`badge ${o.gifted ? 'badge-coral-soft' : o.channel === 'bazaar' || o.channel === 'myket' ? 'badge-teal' : 'badge-violet'}`}>{o.gifted ? CHANNEL.gift : CHANNEL[o.channel]}</span></td>
                  <td><span className={`badge ${ORDER_STATUS[o.status]?.cls}`}>{ORDER_STATUS[o.status]?.label}</span></td>
                  <td dir="ltr">{o.refId ?? '—'}</td><td>{dateTime(o.createdAt)}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
        {data && <div className="row between"><span className="muted small">{fa(data.total)} سفارش · صفحه‌ی {fa(data.page)} از {fa(pages)}</span>
          <span className="row"><button className="btn btn-ghost btn-sm" disabled={f.page <= 1} onClick={() => setF({ ...f, page: f.page - 1 })}>قبلی</button><button className="btn btn-ghost btn-sm" disabled={f.page >= pages} onClick={() => setF({ ...f, page: f.page + 1 })}>بعدی</button></span></div>}
      </section>
    </div>
  );
}

export default function OrdersPage() { return <Suspense fallback={<p className="muted">در حال بارگذاری…</p>}><Orders /></Suspense>; }
