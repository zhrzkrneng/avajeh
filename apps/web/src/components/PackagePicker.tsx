'use client';
import { useState } from 'react';
import { formatToman } from '@avajeh/shared';
import Link from 'next/link';

interface Props { priceAudio: number; finalPriceAudio: number; priceBundle: number | null; finalPriceBundle: number | null }

/** انتخاب بسته (فقط صوتی / صوتی + تصویری). افزودن به سبد در گام ۳ فعال می‌شود. */
export function PackagePicker({ priceAudio, finalPriceAudio, priceBundle, finalPriceBundle }: Props) {
  const options = [
    { key: 'audio' as const, name: 'فقط فایل صوتی', note: 'پخش و دانلود رمزگذاری‌شده‌ی صوت', price: priceAudio, final: finalPriceAudio },
    ...(priceBundle != null && finalPriceBundle != null ? [{ key: 'bundle' as const, name: 'صوتی + تصویری', note: 'فایل صوتی و ویدیو با هم', price: priceBundle, final: finalPriceBundle }] : []),
  ];
  const [pick, setPick] = useState<'audio' | 'bundle'>('audio');
  const chosen = options.find((o) => o.key === pick)!;
  return (
    <aside className="card buy-box" aria-label="خرید">
      <strong>انتخاب بسته</strong>
      <div role="radiogroup" aria-label="بسته" className="stack-sm">
        {options.map((o) => (
          <button key={o.key} type="button" role="radio" aria-checked={pick === o.key} className={`pack ${pick === o.key ? 'on' : ''}`} onClick={() => setPick(o.key)}>
            <span className="dot" aria-hidden="true" />
            <span className="pack-text"><strong>{o.name}</strong><span className="muted small">{o.note}</span></span>
            <span className="pack-price">{o.final < o.price && <s className="muted small">{formatToman(o.price)}</s>}<strong>{formatToman(o.final)}</strong></span>
          </button>
        ))}
      </div>
      <div className="row between total"><span className="muted">قیمت بسته</span><span><strong className="big">{formatToman(chosen.final)}</strong> تومان</span></div>
      <button className="btn btn-primary btn-block" disabled title="سبد خرید در گام ۳ فعال می‌شود">افزودن به سبد خرید</button>
      <p className="muted small">سبد خرید و پرداخت به‌زودی فعال می‌شود.</p>
      <div className="sub-box">
        <strong>عضو آواژه هستید؟</strong>
        <span className="small">اعضا هر ماه تا ۲۰ کتاب را با صوت و ویدیو دریافت می‌کنند.</span>
        <Link href="/subscription" className="small strong">طرح‌های اشتراک</Link>
      </div>
    </aside>
  );
}
