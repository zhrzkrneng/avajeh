'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';

export function BuyPlanButton({ planId, primary }: { planId: string; primary: boolean }) {
  const { me } = useAuth();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  async function buy() {
    if (!me) { router.push('/login?next=/subscription'); return; }
    setBusy(true); setErr(null);
    try { const r = await api<{ redirectUrl: string }>('/subscriptions/checkout', { method: 'POST', body: JSON.stringify({ planId }) }); window.location.assign(r.redirectUrl); }
    catch (e) { setErr(e instanceof ApiError ? e.message : 'خطا'); setBusy(false); }
  }
  return (
    <>
      <button className={`btn btn-block ${primary ? 'btn-primary' : 'btn-outline'}`} disabled={busy} onClick={buy}>{busy ? 'در حال انتقال به درگاه…' : 'خرید اشتراک'}</button>
      {err && <span className="err small" role="alert">{err}</span>}
    </>
  );
}
