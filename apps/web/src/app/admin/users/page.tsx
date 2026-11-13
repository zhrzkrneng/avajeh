'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import { dateOnly, errText, fa, ROLE } from '@/lib/admin';

interface Row { id: string; mobile: string; name: string | null; role: string; createdAt: string; subscriptionUntil: string | null; purchases: number }
interface Page { items: Row[]; total: number; page: number; limit: number }

export default function UsersPage() {
  const router = useRouter();
  const [f, setF] = useState({ q: '', role: '', page: 1 });
  const [data, setData] = useState<Page | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    const qs = new URLSearchParams(Object.entries({ ...f, page: String(f.page) }).filter(([, v]) => v !== '')).toString();
    const t = setTimeout(() => api<Page>(`/admin/users?${qs}`).then((d) => { setData(d); setErr(null); }).catch((e) => setErr(errText(e))), 250);
    return () => clearTimeout(t);
  }, [f]);
  const pages = data ? Math.max(1, Math.ceil(data.total / data.limit)) : 1;
  return (
    <div className="stack">
      <h1 className="section-title">کاربران</h1>
      <section className="card stack">
        <div className="filters">
          <div className="field grow"><label htmlFor="uq" className="sr-only">جستجو</label><input id="uq" placeholder="جستجو با شماره موبایل یا نام" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value, page: 1 })} /></div>
          <label className="sr-only" htmlFor="ur">نقش</label>
          <select id="ur" className="select" value={f.role} onChange={(e) => setF({ ...f, role: e.target.value, page: 1 })}><option value="">نقش: همه</option>{Object.entries(ROLE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        </div>
        {err && <div className="alert alert-error" role="alert">{err}</div>}
        {!data ? <p className="muted">در حال بارگذاری…</p> : data.items.length === 0 ? <p className="muted">کاربری پیدا نشد.</p> : (
          <div className="table-wrap"><table className="table clickable">
            <thead><tr><th>موبایل</th><th>نام</th><th>نقش</th><th>اشتراک</th><th>خرید</th><th>عضویت</th></tr></thead>
            <tbody>{data.items.map((u) => (
              <tr key={u.id} tabIndex={0} onClick={() => router.push(`/admin/users/${u.id}`)} onKeyDown={(e) => { if (e.key === 'Enter') router.push(`/admin/users/${u.id}`); }}>
                <td><strong>{fa(u.mobile)}</strong></td><td>{u.name ?? '—'}</td><td>{ROLE[u.role]}</td>
                <td>{u.subscriptionUntil ? <span className="badge badge-coral-soft">تا {dateOnly(u.subscriptionUntil)}</span> : <span className="badge badge-gray">ندارد</span>}</td>
                <td>{fa(u.purchases)}</td><td>{dateOnly(u.createdAt)}</td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
        {data && <div className="row between"><span className="muted small">{fa(data.total)} کاربر · صفحه‌ی {fa(data.page)} از {fa(pages)}</span>
          <span className="row"><button className="btn btn-ghost btn-sm" disabled={f.page <= 1} onClick={() => setF({ ...f, page: f.page - 1 })}>قبلی</button><button className="btn btn-ghost btn-sm" disabled={f.page >= pages} onClick={() => setF({ ...f, page: f.page + 1 })}>بعدی</button></span></div>}
      </section>
    </div>
  );
}
