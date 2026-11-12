'use client';
import { useCallback, useEffect, useState } from 'react';
import { formatToman, toLatinDigits } from '@avajeh/shared';
import { api } from '@/lib/api';
import { errText, fa, saveBlob, toCsv } from '@/lib/admin';

interface Plan { id: string; code: string; title: string; months: number; price: number; monthlyQuota: number; active: boolean }
interface Skus { enabledStores: string[]; plans: { sku: string; price: number; title: string }[]; books: { sku: string; price: number; title: string; uses: number }[] }

function PlanRow({ p, onSaved, onError }: { p: Plan; onSaved: (m: string) => void; onError: (m: string) => void }) {
  const [edit, setEdit] = useState(false);
  const [price, setPrice] = useState(fa(p.price));
  const [quota, setQuota] = useState(fa(p.monthlyQuota));
  const save = async (body: Record<string, unknown>, ok: string) => {
    try { await api(`/admin/plans/${p.id}`, { method: 'PATCH', body: JSON.stringify(body) }); setEdit(false); onSaved(ok); } catch (e) { onError(errText(e)); }
  };
  return (
    <tr>
      <td><strong>{p.title}</strong></td><td>{fa(p.months)} ماه</td>
      <td>{edit ? <input aria-label={`قیمت ${p.title}`} className="input-sm" inputMode="numeric" value={price} onChange={(e) => setPrice(e.target.value)} /> : formatToman(p.price)}</td>
      <td>{edit ? <input aria-label={`سهمیه‌ی ${p.title}`} className="input-sm" style={{ width: 70 }} inputMode="numeric" value={quota} onChange={(e) => setQuota(e.target.value)} /> : fa(p.monthlyQuota)}</td>
      <td><button className={`badge ${p.active ? 'badge-ok' : 'badge-gray'}`} style={{ border: 0, cursor: 'pointer', font: 'inherit' }} title="تغییر وضعیت"
        onClick={() => window.confirm(p.active ? `طرح ${p.title} غیرفعال شود؟ دیگر قابل خرید نخواهد بود.` : `طرح ${p.title} فعال شود؟`) && save({ active: !p.active }, p.active ? 'طرح غیرفعال شد' : 'طرح فعال شد')}>{p.active ? 'فعال' : 'غیرفعال'}</button></td>
      <td>{edit
        ? <span className="row"><button className="btn btn-outline btn-sm" onClick={() => save({ price: Number(toLatinDigits(price).replace(/[^\d]/g, '')), monthlyQuota: Number(toLatinDigits(quota).replace(/[^\d]/g, '')) }, `طرح ${p.title} ذخیره شد`)}>ذخیره</button><button className="btn btn-ghost btn-sm" onClick={() => setEdit(false)}>انصراف</button></span>
        : <button className="btn btn-ghost btn-sm" onClick={() => setEdit(true)}>ویرایش</button>}</td>
    </tr>
  );
}

export default function PlansPage() {
  const [plans, setPlans] = useState<Plan[] | null>(null);
  const [skus, setSkus] = useState<Skus | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const load = useCallback(() => {
    api<Plan[]>('/admin/plans').then(setPlans).catch((e) => setMsg({ ok: false, text: errText(e) }));
    api<Skus>('/admin/store/skus').then(setSkus).catch((e) => setMsg({ ok: false, text: errText(e) }));
  }, []);
  useEffect(load, [load]);
  const rows = skus ? [...skus.plans.map((p) => ({ sku: p.sku, price: p.price, use: p.title })), ...skus.books.map((b) => ({ sku: b.sku, price: b.price, use: `${fa(b.uses)} مورد خرید کتاب یا ارتقا با این قیمت` }))] : [];
  const copy = (s: string) => navigator.clipboard?.writeText(s).then(() => setMsg({ ok: true, text: `شناسه‌ی ${s} کپی شد` })).catch(() => undefined);

  return (
    <div className="stack">
      <h1 className="section-title">طرح‌های اشتراک و فروشگاه‌ها</h1>
      {msg && <div className={`alert ${msg.ok ? 'alert-info' : 'alert-error'}`} role="status">{msg.text}</div>}
      <section className="card stack-sm">
        <h2 className="h3">طرح‌های اشتراک</h2>
        {!plans ? <p className="muted">در حال بارگذاری…</p> : (
          <div className="table-wrap"><table className="table narrow">
            <thead><tr><th>طرح</th><th>مدت</th><th>قیمت (تومان)</th><th>سهمیه‌ی ماهانه</th><th>وضعیت</th><th><span className="sr-only">عملیات</span></th></tr></thead>
            <tbody>{plans.map((p) => <PlanRow key={`${p.id}-${p.price}-${p.monthlyQuota}-${p.active}`} p={p} onSaved={(t) => { setMsg({ ok: true, text: t }); load(); }} onError={(t) => setMsg({ ok: false, text: t })} />)}</tbody>
          </table></div>
        )}
        <div className="note-coral">تغییر قیمت فقط روی خریدهای بعدی اثر دارد. اگر اپ در بازار یا مایکت منتشر شده، قیمت همان SKU را در پنل فروشگاه هم عوض کنید، وگرنه خرید از فروشگاه با قیمت قبلی انجام می‌شود. تغییر سهمیه روی ماه جاری مشترکان فعلی هم اثر دارد.</div>
      </section>
      <section className="card stack-sm">
        <div className="row between"><h2 className="h3">شناسه‌های محصول (SKU) برای پنل بازار و مایکت</h2>
          {skus && <span className="row">{(['bazaar', 'myket'] as const).map((s) => <span key={s} className={`badge ${skus.enabledStores.includes(s) ? 'badge-teal' : 'badge-gray'}`}>{s === 'bazaar' ? 'بازار' : 'مایکت'}: {skus.enabledStores.includes(s) ? 'فعال' : 'غیرفعال (توکن تنظیم نشده)'}</span>)}</span>}</div>
        <span className="muted small">همه را از نوع «مصرفی» (consumable) با همین شناسه و همین قیمت بسازید. فهرست از روی طرح‌های فعال و کتاب‌های منتشرشده خودکار ساخته می‌شود.</span>
        {!skus ? <p className="muted">در حال بارگذاری…</p> : (
          <div className="table-wrap"><table className="table narrow">
            <thead><tr><th>شناسه (SKU)</th><th>قیمت (تومان)</th><th>کاربرد</th><th><span className="sr-only">کپی</span></th></tr></thead>
            <tbody>{rows.map((r) => <tr key={r.sku}><td dir="ltr" style={{ textAlign: 'right' }}><code>{r.sku}</code></td><td>{formatToman(r.price)}</td><td>{r.use}</td><td><button className="btn btn-ghost btn-sm" onClick={() => copy(r.sku)}>کپی شناسه</button></td></tr>)}</tbody>
          </table></div>
        )}
        {skus && <div className="row end"><button className="btn btn-outline btn-sm" onClick={() => saveBlob(toCsv([['sku', 'price_toman', 'usage'], ...rows.map((r) => [r.sku, r.price, r.use])]), 'avajeh-store-skus.csv')}>دریافت فهرست کامل (CSV)</button></div>}
      </section>
    </div>
  );
}
