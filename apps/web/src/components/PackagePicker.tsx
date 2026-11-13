'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { formatToman, toPersianDigits } from '@avajeh/shared';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { CartView, useCart } from '@/lib/cart';

interface Props { bookId: string; slug: string; priceAudio: number; finalPriceAudio: number; priceBundle: number | null; finalPriceBundle: number | null }
interface Access { purchase: 'audio' | 'bundle' | null; subscription: { remaining: number; quota: number } | null; effective: 'audio' | 'bundle' | null; canUpgrade: boolean; upgradePrice: number | null; canRedeem: boolean }

/** جعبه‌ی خرید صفحه‌ی کتاب؛ بسته به وضعیت کاربر: خرید، ارتقا، دریافت با اشتراک یا «در کتابخانه‌ی شماست». */
export function PackagePicker({ bookId, slug, priceAudio, finalPriceAudio, priceBundle, finalPriceBundle }: Props) {
  const router = useRouter();
  const { me } = useAuth();
  const { setFrom } = useCart();
  const [access, setAccess] = useState<Access | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const bundleOnSale = priceBundle != null && finalPriceBundle != null;
  const [pick, setPick] = useState<'audio' | 'bundle'>('audio');

  useEffect(() => { if (me) api<Access>(`/me/access/${bookId}`).then(setAccess).catch(() => setAccess(null)); else setAccess(null); }, [me, bookId]);

  const loginFirst = () => router.push(`/login?next=${encodeURIComponent(`/books/${slug}`)}`);
  async function addToCart(pkg: 'audio' | 'bundle') {
    if (!me) return loginFirst();
    setBusy(true); setErr(null);
    try { setFrom(await api<CartView>(`/cart/items/${bookId}`, { method: 'PUT', body: JSON.stringify({ package: pkg }) })); router.push('/cart'); }
    catch (e) { setErr(e instanceof ApiError ? e.message : 'خطا'); } finally { setBusy(false); }
  }
  async function redeem() {
    setBusy(true); setErr(null);
    try { await api(`/subscriptions/redeem/${bookId}`, { method: 'POST' }); router.push('/library'); }
    catch (e) { setErr(e instanceof ApiError ? e.message : 'خطا'); } finally { setBusy(false); }
  }

  if (access?.effective === 'bundle' || (access?.effective === 'audio' && !access.canUpgrade && !access.canRedeem)) {
    return (
      <aside className="card buy-box" aria-label="وضعیت کتاب">
        <span className="badge badge-ok self-start">در کتابخانه‌ی شماست</span>
        <p>{access.effective === 'bundle' ? 'صوت و ویدیوی این کتاب برای شما باز است.' : 'فایل صوتی این کتاب برای شما باز است.'}</p>
        <Link href="/library" className="btn btn-primary btn-block">رفتن به کتابخانه</Link>
      </aside>
    );
  }

  const options = [
    { key: 'audio' as const, name: 'فقط فایل صوتی', note: 'پخش و دانلود رمزگذاری‌شده‌ی صوت', price: priceAudio, final: finalPriceAudio },
    ...(bundleOnSale ? [{ key: 'bundle' as const, name: 'صوتی + تصویری', note: 'فایل صوتی و ویدیو با هم', price: priceBundle!, final: finalPriceBundle! }] : []),
  ];
  const chosen = options.find((o) => o.key === pick) ?? options[0];

  return (
    <aside className="card buy-box" aria-label="خرید">
      {access?.purchase === 'audio' && access.canUpgrade ? (
        <>
          <span className="badge badge-ok self-start">فایل صوتی را دارید</span>
          <p>ویدیوی این کتاب را با پرداخت مابه‌التفاوت اضافه کنید.</p>
          <div className="row between total"><span className="muted">مبلغ ارتقا</span><span><strong className="big">{formatToman(access.upgradePrice ?? 0)}</strong> تومان</span></div>
          <button className="btn btn-primary btn-block" disabled={busy} onClick={() => addToCart('bundle')}>افزودن ویدیو به سبد</button>
        </>
      ) : (
        <>
          <strong>انتخاب بسته</strong>
          <div role="radiogroup" aria-label="بسته" className="stack-sm">
            {options.map((o) => (
              <button key={o.key} type="button" role="radio" aria-checked={chosen.key === o.key} className={`pack ${chosen.key === o.key ? 'on' : ''}`} onClick={() => setPick(o.key)}>
                <span className="dot" aria-hidden="true" />
                <span className="pack-text"><strong>{o.name}</strong><span className="muted small">{o.note}</span></span>
                <span className="pack-price">{o.final < o.price && <s className="muted small">{formatToman(o.price)}</s>}<strong>{formatToman(o.final)}</strong></span>
              </button>
            ))}
          </div>
          <div className="row between total"><span className="muted">قیمت بسته</span><span><strong className="big">{formatToman(chosen.final)}</strong> تومان</span></div>
          <button className="btn btn-primary btn-block" disabled={busy} onClick={() => addToCart(chosen.key)}>{busy ? 'لطفاً صبر کنید…' : 'افزودن به سبد خرید'}</button>
        </>
      )}
      {err && <div className="alert alert-error" role="alert">{err}</div>}
      <div className="sub-box">
        {access?.subscription ? (
          <>
            <strong>عضو آواژه هستید</strong>
            <span className="small">این کتاب را با صوت و ویدیو دریافت کنید (۱ کتاب از سهمیه). باقی‌مانده‌ی این ماه: {toPersianDigits(access.subscription.remaining)} از {toPersianDigits(access.subscription.quota)}</span>
            <button className="btn btn-coral btn-block" disabled={busy || !access.canRedeem} onClick={redeem}>{access.canRedeem ? 'دریافت با اشتراک' : 'سهمیه‌ی این ماه تمام شده'}</button>
          </>
        ) : (
          <>
            <strong>عضو آواژه نیستید؟</strong>
            <span className="small">اعضا هر ماه تا ۲۰ کتاب را با صوت و ویدیو دریافت می‌کنند.</span>
            <Link href="/subscription" className="small strong">طرح‌های اشتراک</Link>
          </>
        )}
      </div>
    </aside>
  );
}
