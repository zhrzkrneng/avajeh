'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { formatToman } from '@avajeh/shared';
import { api } from '@/lib/api';
import { CHANNEL, dateTime, errText, fa, KIND, ORDER_STATUS, PAY_STATUS, shortId } from '@/lib/admin';

interface Detail {
  id: string; status: string; channel: string; subtotal: number; discount: number; total: number; createdAt: string; paidAt: string | null;
  user: { id: string; mobile: string }; coupon: { code: string; percent: number } | null; gift: { by: string | null; note: string | null } | null;
  items: { kind: string; price: number; title: string }[];
  payments: { id: string; gateway: string; amount: number; authority: string | null; refId: string | null; status: string; createdAt: string; verifiedAt: string | null }[];
  storePurchase: { store: string; sku: string; storeOrderId: string | null; createdAt: string } | null;
}
const GATEWAY: Record<string, string> = { zarinpal: 'زرین‌پال', dev: 'درگاه آزمایشی', bazaar: 'بازار', myket: 'مایکت' };

/** جزئیات سفارش — فقط خواندنی: وضعیت پرداخت را نمی‌توان دستی تغییر داد. */
export default function OrderDetail() {
  const { id } = useParams<{ id: string }>();
  const [o, setO] = useState<Detail | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { api<Detail>(`/admin/orders/${id}`).then(setO).catch((e) => setErr(errText(e))); }, [id]);
  if (err) return <div className="alert alert-error" role="alert">{err}</div>;
  if (!o) return <p className="muted">در حال بارگذاری…</p>;
  const st = ORDER_STATUS[o.status];
  return (
    <div className="stack">
      <Link href="/admin/orders" className="muted">← همه‌ی سفارش‌ها</Link>
      <section className="card stack">
        <div className="row between"><h1 className="section-title" dir="auto">سفارش <span dir="ltr">{shortId(o.id)}</span></h1><span className={`badge ${st?.cls}`}>{st?.label}</span></div>
        <div className="kv">
          <div><span className="muted">کاربر: </span><Link href={`/admin/users/${o.user.id}`}>{fa(o.user.mobile)}</Link></div>
          <div><span className="muted">کانال: </span>{o.gift ? CHANNEL.gift : CHANNEL[o.channel]}</div>
          <div><span className="muted">ثبت: </span>{dateTime(o.createdAt)}</div>
          <div><span className="muted">پرداخت: </span>{dateTime(o.paidAt)}</div>
          {o.coupon && <div><span className="muted">کد تخفیف: </span><span dir="ltr">{o.coupon.code}</span> ({fa(o.coupon.percent)}٪)</div>}
        </div>
        {o.gift && <div className="note-coral">اهدای دستی توسط {fa(o.gift.by)} — دلیل: {o.gift.note}</div>}
        <div className="table-wrap"><table className="table narrow">
          <thead><tr><th>قلم</th><th>نوع</th><th>قیمت لحظه‌ی خرید (تومان)</th></tr></thead>
          <tbody>
            {o.items.map((i, k) => <tr key={k}><td>{i.title}</td><td>{KIND[i.kind] ?? i.kind}</td><td>{formatToman(i.price)}</td></tr>)}
            {o.discount > 0 && <tr><td>تخفیف</td><td /><td>−{formatToman(o.discount)}</td></tr>}
            <tr><td><strong>مبلغ قابل پرداخت</strong></td><td /><td><strong>{formatToman(o.total)}</strong></td></tr>
          </tbody>
        </table></div>
        <h2 className="h3">تاریخچه‌ی پرداخت</h2>
        {o.payments.length === 0 ? <p className="muted">{o.gift ? 'اهدا پرداختی ندارد.' : o.total === 0 ? 'سفارش رایگان بود.' : 'پرداختی ثبت نشده است.'}</p> : (
          <ul className="timeline">{o.payments.map((p) => (
            <li key={p.id}>{dateTime(p.createdAt)} — آغاز پرداخت در {GATEWAY[p.gateway] ?? p.gateway} به مبلغ {formatToman(p.amount)} تومان
              {p.verifiedAt && <> · {dateTime(p.verifiedAt)} — نتیجه: <strong>{PAY_STATUS[p.status]}</strong>{p.refId && <> · کد پیگیری <span dir="ltr">{p.refId}</span></>}</>}
              {!p.verifiedAt && <> · وضعیت: {PAY_STATUS[p.status]}</>}
            </li>
          ))}</ul>
        )}
        {o.storePurchase && <p className="muted small">خرید فروشگاهی: {GATEWAY[o.storePurchase.store]} · SKU <span dir="ltr">{o.storePurchase.sku}</span>{o.storePurchase.storeOrderId && <> · شناسه‌ی فروشگاه <span dir="ltr">{o.storePurchase.storeOrderId}</span></>}</p>}
        <p className="muted small">سفارش‌ها و پرداخت‌ها فقط خواندنی‌اند؛ تغییر دستی وضعیت پرداخت ممکن نیست تا هیچ پرداختی بی‌سند تأیید نشود. برای جبران، از صفحه‌ی کاربر «اهدا» کنید.</p>
      </section>
    </div>
  );
}
