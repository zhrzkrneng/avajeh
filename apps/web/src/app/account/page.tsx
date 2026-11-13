'use client';
import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { toPersianDigits } from '@avajeh/shared';
import { api, ApiError } from '@/lib/api';
import { Me, useAuth } from '@/lib/auth';

function AccountInner() {
  const { me, loading, logout, setMe } = useAuth();
  const router = useRouter();
  const welcome = useSearchParams().get('welcome') === '1';
  const [name, setName] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => { if (!loading && !me) router.replace('/login'); }, [loading, me, router]);
  useEffect(() => { if (me?.name) setName(me.name); }, [me?.name]);

  if (loading || !me) return <div className="container page"><p className="muted">در حال بارگذاری…</p></div>;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setMsg(null);
    try {
      const m = await api<Me>('/me', { method: 'PATCH', body: JSON.stringify({ name }) });
      setMe(m); setMsg({ ok: true, text: 'نام ذخیره شد' });
    } catch (err) {
      setMsg({ ok: false, text: err instanceof ApiError ? err.message : 'خطایی رخ داد' });
    } finally { setBusy(false); }
  }

  return (
    <div className="container page account">
      <nav className="card account-nav" aria-label="حساب کاربری">
        <a className="active" href="/account">اطلاعات حساب</a>
        <a href="/library">کتابخانه من</a>
        <a href="/orders">خریدها و فاکتورها</a>
        <a href="/subscription">اشتراک من</a>
        <button className="link-btn danger" onClick={async () => { await logout(); router.push('/'); }}>خروج</button>
      </nav>
      <section className="card stack account-main">
        {welcome && !me.name && <div className="alert alert-info">به آواژه خوش آمدید! نام خود را وارد کنید.</div>}
        <h1>اطلاعات حساب</h1>
        <p className="muted">شماره موبایل: <bdi dir="ltr">{toPersianDigits(me.mobile)}</bdi></p>
        <form className="stack" onSubmit={save}>
          <div className="field">
            <label htmlFor="name">نام و نام خانوادگی</label>
            <input id="name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
          </div>
          {msg && <div className={`alert ${msg.ok ? 'alert-info' : 'alert-error'}`} role="status">{msg.text}</div>}
          <button className="btn btn-primary" disabled={busy}>{busy ? 'در حال ذخیره…' : 'ذخیره'}</button>
        </form>
      </section>
    </div>
  );
}

export default function AccountPage() {
  return <Suspense><AccountInner /></Suspense>;
}
