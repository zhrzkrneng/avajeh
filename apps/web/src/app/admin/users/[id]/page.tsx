'use client';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { formatToman } from '@avajeh/shared';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { AUDIT, CHANNEL, dateOnly, dateTime, errText, fa, KIND, ORDER_STATUS, ROLE, shortId } from '@/lib/admin';

interface Detail {
  user: { id: string; mobile: string; name: string | null; role: string; createdAt: string };
  stats: { purchases: number; spent: number };
  subscription: { active: { plan: { title: string }; endsAt: string; quota: number; used: number; remaining: number } | null; paidUntil: string | null };
  library: { bookId: string; title: string; package: string; source: string; expiresAt: string | null }[];
  orders: { id: string; status: string; channel: string; total: number; createdAt: string; gifted: boolean }[];
  devices: { id: string; label: string | null; lastSeenAt: string }[];
  audit: { action: string; data: Record<string, any>; createdAt: string; admin: string | null }[];
}
interface Plan { id: string; title: string; active: boolean }
interface BookOpt { id: string; title: string; priceBundle: number | null }

function auditText(a: Detail['audit'][number]) {
  const d = a.data;
  if (a.action === 'gift') return d.plan ? `اهدای اشتراک ${d.plan} — ${d.reason}` : `اهدای «${d.book}» (${KIND[d.package] ?? d.package}) — ${d.reason}`;
  if (a.action === 'role') return `تغییر نقش از ${ROLE[d.from]} به ${ROLE[d.to]}`;
  if (a.action === 'device_removed') return `حذف دستگاه ${d.device ?? ''}`;
  if (a.action === 'logout_all') return `خروج از ${fa(d.sessions)} نشست`;
  return AUDIT[a.action] ?? a.action;
}

/** اهدای دستی کتاب یا اشتراک؛ دلیل اجباری است و در گزارش تغییرات ثبت می‌شود. */
function GiftForm({ userId, onDone }: { userId: string; onDone: (m: string) => void }) {
  const [kind, setKind] = useState<'book' | 'plan'>('book');
  const [q, setQ] = useState('');
  const [opts, setOpts] = useState<BookOpt[]>([]);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [bookId, setBookId] = useState('');
  const [pkg, setPkg] = useState<'audio' | 'bundle'>('bundle');
  const [planId, setPlanId] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { api<Plan[]>('/admin/plans').then((p) => { setPlans(p); setPlanId(p[0]?.id ?? ''); }).catch(() => undefined); }, []);
  useEffect(() => { const t = setTimeout(() => api<BookOpt[]>(`/admin/book-options?q=${encodeURIComponent(q)}`).then((o) => { setOpts(o); if (!o.find((b) => b.id === bookId)) setBookId(o[0]?.id ?? ''); }).catch(() => undefined), 250); return () => clearTimeout(t); }, [q]); // eslint-disable-line react-hooks/exhaustive-deps
  const book = opts.find((b) => b.id === bookId);

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setErr(null);
    const body = kind === 'book' ? { bookId, package: book?.priceBundle == null ? 'audio' : pkg, reason } : { planId, reason };
    const label = kind === 'book' ? `«${book?.title}»` : `اشتراک ${plans.find((p) => p.id === planId)?.title}`;
    if (!window.confirm(`${label} به این کاربر اهدا شود؟ این کار برگشت‌پذیر نیست.`)) return;
    setBusy(true);
    try { await api(`/admin/users/${userId}/gifts`, { method: 'POST', body: JSON.stringify(body) }); setReason(''); onDone(`${label} اهدا شد`); }
    catch (x) { setErr(errText(x)); } finally { setBusy(false); }
  }
  return (
    <form className="stack-sm" onSubmit={submit}>
      <div className="chips" role="radiogroup" aria-label="نوع اهدا">
        <button type="button" role="radio" aria-checked={kind === 'book'} className={`chip ${kind === 'book' ? 'on' : ''}`} onClick={() => setKind('book')}>کتاب</button>
        <button type="button" role="radio" aria-checked={kind === 'plan'} className={`chip ${kind === 'plan' ? 'on' : ''}`} onClick={() => setKind('plan')}>اشتراک</button>
      </div>
      {kind === 'book' ? (<>
        <div className="field"><label htmlFor="gq">جستجوی کتاب</label><input id="gq" value={q} onChange={(e) => setQ(e.target.value)} placeholder="عنوان کتاب" /></div>
        <label className="sr-only" htmlFor="gb">کتاب</label>
        <select id="gb" className="select" value={bookId} onChange={(e) => setBookId(e.target.value)}>{opts.length === 0 && <option value="">کتابی پیدا نشد</option>}{opts.map((b) => <option key={b.id} value={b.id}>{b.title}</option>)}</select>
        {book?.priceBundle != null && <select aria-label="بسته" className="select" value={pkg} onChange={(e) => setPkg(e.target.value as 'audio' | 'bundle')}><option value="bundle">صوتی + تصویری</option><option value="audio">فقط صوتی</option></select>}
      </>) : (
        <select aria-label="طرح اشتراک" className="select" value={planId} onChange={(e) => setPlanId(e.target.value)}>{plans.map((p) => <option key={p.id} value={p.id}>{p.title}{p.active ? '' : ' (غیرفعال)'}</option>)}</select>
      )}
      <div className="field"><label htmlFor="gr">دلیل اهدا (اجباری)</label><input id="gr" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="مثلاً جبران خطای پخش" maxLength={300} /></div>
      {err && <div className="alert alert-error" role="alert">{err}</div>}
      <button className="btn btn-coral btn-sm" disabled={busy || reason.trim().length < 3 || (kind === 'book' ? !bookId : !planId)}>اهدا</button>
      <span className="muted small">اهدا مثل خرید در کتابخانه‌ی کاربر قرار می‌گیرد، ولی در گزارش فروش شمرده نمی‌شود. اشتراک اهدایی از پایان اشتراک فعلی شروع می‌شود.</span>
    </form>
  );
}

export default function UserDetail() {
  const { id } = useParams<{ id: string }>();
  const { me } = useAuth();
  const [d, setD] = useState<Detail | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const load = useCallback(() => api<Detail>(`/admin/users/${id}`).then((x) => { setD(x); setErr(null); }).catch((e) => setErr(errText(e))), [id]);
  useEffect(() => { load(); }, [load]);
  const act = async (fn: () => Promise<unknown>, ok: string) => { setMsg(null); try { await fn(); setMsg(ok); load(); } catch (e) { setErr(errText(e)); } };

  if (err && !d) return <div className="alert alert-error" role="alert">{err}</div>;
  if (!d) return <p className="muted">در حال بارگذاری…</p>;
  const self = me?.id === d.user.id;
  const sub = d.subscription.active;
  return (
    <div className="stack">
      <Link href="/admin/users" className="muted">← همه‌ی کاربران</Link>
      {msg && <div className="alert alert-info" role="status">{msg}</div>}
      {err && <div className="alert alert-error" role="alert">{err}</div>}
      <div className="split">
        <div className="stack">
          <section className="card stack-sm">
            <div className="row between">
              <div><h1 className="section-title" style={{ fontSize: 24 }}>{fa(d.user.mobile)}{d.user.name ? ` · ${d.user.name}` : ''}</h1>
                <span className="muted small">عضو از {dateOnly(d.user.createdAt)} · {fa(d.stats.purchases)} خرید · {formatToman(d.stats.spent)} تومان</span></div>
              <label className="sr-only" htmlFor="role">نقش</label>
              <select id="role" className="select" value={d.user.role} disabled={self} title={self ? 'نقش خودتان را نمی‌توانید تغییر دهید' : undefined}
                onChange={(e) => { const r = e.target.value; if (window.confirm(`نقش به «${ROLE[r]}» تغییر کند؟ کاربر باید دوباره وارد شود.`)) act(() => api(`/admin/users/${id}/role`, { method: 'PATCH', body: JSON.stringify({ role: r }) }), 'نقش تغییر کرد؛ حداکثر تا ۱۵ دقیقه‌ی دیگر کامل اعمال می‌شود'); }}>
                {Object.entries(ROLE).map(([k, v]) => <option key={k} value={k}>نقش: {v}</option>)}
              </select>
            </div>
            {sub ? <div className="note-coral"><strong>اشتراک {sub.plan.title} فعال</strong> تا {dateOnly(sub.endsAt)} · این ماه {fa(sub.used)} از {fa(sub.quota)} کتاب دریافت شده</div>
              : <span className="muted">اشتراک فعالی ندارد{d.subscription.paidUntil ? ` (پیش‌خرید تا ${dateOnly(d.subscription.paidUntil)})` : ''}.</span>}
            <div className="row">
              <button className="btn btn-ghost btn-sm" onClick={() => window.confirm('کاربر از همه‌ی دستگاه‌ها خارج شود؟') && act(() => api(`/admin/users/${id}/logout-all`, { method: 'POST' }), 'کاربر از همه‌ی نشست‌ها خارج شد')}>خروج از همه‌ی نشست‌ها</button>
            </div>
          </section>
          <section className="card stack-sm">
            <h2 className="h3">اهدای دستی</h2>
            <GiftForm userId={d.user.id} onDone={(m) => { setMsg(m); load(); }} />
          </section>
          <section className="card stack-sm">
            <h2 className="h3">گزارش تغییرات مدیران</h2>
            {d.audit.length === 0 ? <p className="muted">تغییری ثبت نشده است.</p> : <ul className="timeline">{d.audit.map((a, i) => <li key={i}>{dateTime(a.createdAt)} — {auditText(a)} <span className="muted">(توسط {fa(a.admin)})</span></li>)}</ul>}
          </section>
        </div>
        <div className="stack">
          <section className="card stack-sm">
            <h2 className="h3">کتابخانه</h2>
            {d.library.length === 0 ? <p className="muted">کتابی ندارد.</p> : (
              <table className="table narrow" style={{ minWidth: 0 }}><thead><tr><th>کتاب</th><th>بسته</th><th>منبع</th></tr></thead>
                <tbody>{d.library.map((l, i) => <tr key={i}><td>{l.title}</td><td>{KIND[l.package]}</td><td>{l.source === 'purchase' ? 'خرید یا اهدا' : `اشتراک (تا ${dateOnly(l.expiresAt)})`}</td></tr>)}</tbody></table>
            )}
          </section>
          <section className="card stack-sm">
            <h2 className="h3">دستگاه‌های دانلود آفلاین ({fa(d.devices.length)})</h2>
            {d.devices.length === 0 ? <p className="muted">دستگاهی ثبت نشده است.</p> : (
              <table className="table narrow" style={{ minWidth: 0 }}><thead><tr><th>دستگاه</th><th>آخرین استفاده</th><th><span className="sr-only">عملیات</span></th></tr></thead>
                <tbody>{d.devices.map((v) => <tr key={v.id}><td>{v.label ?? 'بی‌نام'}</td><td>{dateOnly(v.lastSeenAt)}</td>
                  <td><button className="btn btn-sm" style={{ background: '#FEF2F2', color: 'var(--danger)' }} onClick={() => window.confirm('این دستگاه حذف و مجوزهای آفلاین آن باطل شود؟') && act(() => api(`/admin/users/${id}/devices/${v.id}`, { method: 'DELETE' }), 'دستگاه حذف شد')}>حذف دستگاه</button></td></tr>)}</tbody></table>
            )}
          </section>
          <section className="card stack-sm">
            <h2 className="h3">سفارش‌ها</h2>
            {d.orders.length === 0 ? <p className="muted">سفارشی ندارد.</p> : (
              <table className="table narrow" style={{ minWidth: 0 }}><thead><tr><th>سفارش</th><th>مبلغ</th><th>کانال</th><th>وضعیت</th><th>زمان</th></tr></thead>
                <tbody>{d.orders.map((o) => <tr key={o.id}><td dir="ltr"><Link href={`/admin/orders/${o.id}`}>{shortId(o.id)}</Link></td><td>{formatToman(o.total)}</td><td>{o.gifted ? CHANNEL.gift : CHANNEL[o.channel]}</td><td><span className={`badge ${ORDER_STATUS[o.status]?.cls}`}>{ORDER_STATUS[o.status]?.label}</span></td><td>{dateTime(o.createdAt)}</td></tr>)}</tbody></table>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
