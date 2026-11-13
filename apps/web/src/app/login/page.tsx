'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { safeNext } from '@/lib/next-path';
import { normalizeIranMobile, toLatinDigits, toPersianDigits } from '@avajeh/shared';
import { ApiError, publicApi, TokenPair } from '@/lib/api';
import { useAuth } from '@/lib/auth';

type Step = 'mobile' | 'code';

function LoginInner() {
  const router = useRouter();
  const next = safeNext(useSearchParams().get('next'), '');
  const { loginWith } = useAuth();
  const [step, setStep] = useState<Step>('mobile');
  const [mobile, setMobile] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [resendIn, setResendIn] = useState(0);
  // فقط حالت نمایشی سرور (DEMO_MODE): پیامک واقعی نیست و کد در پاسخ می‌آید
  const [devCode, setDevCode] = useState<string | null>(null);
  const codeRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (resendIn <= 0) return;
    const t = setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [resendIn]);

  useEffect(() => { if (step === 'code') codeRef.current?.focus(); }, [step]);

  async function requestCode(e?: React.FormEvent) {
    e?.preventDefault();
    setError(null);
    const normalized = normalizeIranMobile(mobile);
    if (!normalized) { setError('شماره موبایل را به شکل ۰۹۱۲۳۴۵۶۷۸۹ وارد کنید'); return; }
    setBusy(true);
    try {
      const r = await publicApi<{ mobile: string; resendIn: number; devCode?: string }>('/auth/otp/request', { method: 'POST', body: JSON.stringify({ mobile: normalized }) });
      setMobile(r.mobile);
      setResendIn(r.resendIn);
      setDevCode(r.devCode ?? null);
      setStep('code');
    } catch (err) {
      if (err instanceof ApiError && typeof err.data?.retryAfter === 'number') { setResendIn(err.data.retryAfter); setStep('code'); }
      setError(err instanceof ApiError ? err.message : 'خطایی رخ داد');
    } finally { setBusy(false); }
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const c = toLatinDigits(code).trim();
    if (!/^\d{5}$/.test(c)) { setError('کد ۵ رقمی را کامل وارد کنید'); return; }
    setBusy(true);
    try {
      const pair = await publicApi<TokenPair & { isNewUser: boolean }>('/auth/otp/verify', { method: 'POST', body: JSON.stringify({ mobile, code: c }) });
      await loginWith(pair);
      router.push(next || (pair.isNewUser ? '/account?welcome=1' : '/account'));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'خطایی رخ داد');
    } finally { setBusy(false); }
  }

  return (
    <div className="container page auth-page">
      <div className="card auth-card">
        {step === 'mobile' ? (
          <form className="stack" onSubmit={requestCode} noValidate>
            <h1>ورود یا ثبت‌نام</h1>
            <p className="muted">شماره موبایل خود را وارد کنید تا کد ورود برایتان پیامک شود.</p>
            <div className={`field ${error ? 'error' : ''}`}>
              <label htmlFor="mobile">شماره موبایل</label>
              <input id="mobile" inputMode="tel" autoComplete="tel" dir="ltr" placeholder="۰۹۱۲ ۳۴۵ ۶۷۸۹" value={mobile} onChange={(e) => setMobile(e.target.value)} aria-invalid={!!error} aria-describedby={error ? 'mobile-err' : undefined} />
              {error && <span id="mobile-err" className="err" role="alert">{error}</span>}
            </div>
            <button className="btn btn-primary btn-block" disabled={busy}>{busy ? 'در حال ارسال…' : 'دریافت کد'}</button>
            <p className="hint muted">با ورود، قوانین آواژه را می‌پذیرید.</p>
          </form>
        ) : (
          <form className="stack" onSubmit={verify} noValidate>
            <h1>کد تأیید</h1>
            <p className="muted">کد ۵ رقمی پیامک‌شده به <bdi dir="ltr">{toPersianDigits(mobile)}</bdi> را وارد کنید.</p>
            {devCode && <div className="alert alert-info" role="status">نسخه‌ی نمایشی است و پیامک واقعی فرستاده نمی‌شود. کد شما: <strong dir="ltr">{toPersianDigits(devCode)}</strong></div>}
            <div className={`field ${error ? 'error' : ''}`}>
              <label htmlFor="code">کد تأیید</label>
              <input id="code" ref={codeRef} inputMode="numeric" autoComplete="one-time-code" dir="ltr" maxLength={5} className="code-input" value={code} onChange={(e) => setCode(e.target.value)} aria-invalid={!!error} aria-describedby={error ? 'code-err' : undefined} />
              {error && <span id="code-err" className="err" role="alert">{error}</span>}
            </div>
            <button className="btn btn-primary btn-block" disabled={busy}>{busy ? 'در حال بررسی…' : 'ورود'}</button>
            <div className="row between">
              <button type="button" className="link-btn" onClick={() => { setStep('mobile'); setCode(''); setError(null); }}>ویرایش شماره</button>
              {resendIn > 0
                ? <span className="muted" aria-live="polite">ارسال دوباره تا {toPersianDigits(resendIn)} ثانیه</span>
                : <button type="button" className="link-btn" onClick={() => requestCode()} disabled={busy}>ارسال دوباره‌ی کد</button>}
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

export default function LoginPage() {
  return <Suspense><LoginInner /></Suspense>;
}
