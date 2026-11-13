'use client';
import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { errText, fa } from '@/lib/admin';

interface Row { id: string; name: string; books: number; roles?: string[] }
const ROLE_FA: Record<string, string> = { author: 'نویسنده', narrator: 'گوینده', translator: 'مترجم' };

function EditRow({ r, kind, onDone, onError }: { r: Row; kind: 'people' | 'publishers'; onDone: (m: string) => void; onError: (m: string) => void }) {
  const [edit, setEdit] = useState(false);
  const [name, setName] = useState(r.name);
  async function save() {
    try {
      const res = await api<{ merged: boolean; name: string }>(`/admin/${kind}/${r.id}`, { method: 'PATCH', body: JSON.stringify({ name }) });
      setEdit(false);
      onDone(res.merged ? `«${r.name}» با «${res.name}» ادغام شد` : `نام به «${res.name}» تغییر کرد`);
    } catch (e) { onError(errText(e)); }
  }
  return (
    <tr>
      <td>{edit
        ? <input aria-label="نام تازه" className="input-sm" style={{ width: 260 }} value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') save(); }} autoFocus />
        : <strong>{r.name}</strong>}</td>
      {kind === 'people' && <td>{(r.roles ?? []).map((x) => ROLE_FA[x] ?? x).join('، ') || '—'}</td>}
      <td>{fa(r.books)}</td>
      <td><span className="row">{edit
        ? <><button className="btn btn-outline btn-sm" onClick={save}>ذخیره</button><button className="btn btn-ghost btn-sm" onClick={() => { setEdit(false); setName(r.name); }}>انصراف</button></>
        : <><button className="btn btn-ghost btn-sm" onClick={() => setEdit(true)}>ویرایش نام</button>
          {r.books === 0 && <button className="btn btn-sm" style={{ background: '#FEF2F2', color: 'var(--danger)' }} onClick={async () => { if (!window.confirm(`«${r.name}» حذف شود؟`)) return; try { await api(`/admin/${kind}/${r.id}`, { method: 'DELETE' }); onDone('حذف شد'); } catch (e) { onError(errText(e)); } }}>حذف</button>}</>}
      </span></td>
    </tr>
  );
}

/** نویسندگان، گویندگان، مترجمان و ناشران: اصلاح نام و ادغام موارد تکراری (با ذخیره‌ی کتاب ساخته می‌شوند). */
export default function PeoplePage() {
  const [kind, setKind] = useState<'people' | 'publishers'>('people');
  const [q, setQ] = useState('');
  const [rows, setRows] = useState<Row[] | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const load = useCallback(() => api<Row[]>(`/admin/${kind}${q ? `?q=${encodeURIComponent(q)}` : ''}`).then(setRows).catch((e) => setMsg({ ok: false, text: errText(e) })), [kind, q]);
  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); }, [load]);
  return (
    <div className="stack">
      <h1 className="section-title">نویسندگان، گویندگان و ناشران</h1>
      <div className="chips" role="tablist" aria-label="نوع">
        <button role="tab" aria-selected={kind === 'people'} className={`chip ${kind === 'people' ? 'on' : ''}`} onClick={() => { setKind('people'); setRows(null); }}>نویسندگان، گویندگان و مترجمان</button>
        <button role="tab" aria-selected={kind === 'publishers'} className={`chip ${kind === 'publishers' ? 'on' : ''}`} onClick={() => { setKind('publishers'); setRows(null); }}>ناشران</button>
      </div>
      <p className="muted small">نام‌ها هنگام ذخیره‌ی کتاب خودکار ساخته می‌شوند. برای اصلاح غلط تایپی، نام را ویرایش کنید؛ اگر نام تازه از قبل وجود داشته باشد، دو مورد ادغام می‌شوند و کتاب‌ها به مورد موجود منتقل می‌شوند.</p>
      {msg && <div className={`alert ${msg.ok ? 'alert-info' : 'alert-error'}`} role="status">{msg.text}</div>}
      <section className="card stack">
        <div className="field"><label htmlFor="pq" className="sr-only">جستجو</label><input id="pq" placeholder="جستجوی نام" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        {!rows ? <p className="muted">در حال بارگذاری…</p> : rows.length === 0 ? <p className="muted">موردی پیدا نشد.</p> : (
          <div className="table-wrap"><table className="table narrow">
            <thead><tr><th>نام</th>{kind === 'people' && <th>نقش</th>}<th>تعداد کتاب</th><th><span className="sr-only">عملیات</span></th></tr></thead>
            <tbody>{rows.map((r) => <EditRow key={`${kind}-${r.id}-${r.name}`} r={r} kind={kind} onDone={(t) => { setMsg({ ok: true, text: t }); load(); }} onError={(t) => setMsg({ ok: false, text: t })} />)}</tbody>
          </table></div>
        )}
      </section>
    </div>
  );
}
