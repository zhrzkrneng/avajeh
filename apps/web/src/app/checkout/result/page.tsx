'use client';
import Link from 'next/link';
import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { formatToman } from '@avajeh/shared';
import { api, ApiError } from '@/lib/api';
import { useCart } from '@/lib/cart';
import { useRequireAuth } from '@/lib/require-auth';

interface Order { id: string; status: 'pending' | 'paid' | 'failed' | 'cancelled'; total: number; refId: string | null; items: { kind: string }[] }

function ResultInner() {
  const { me } = useRequireAuth();
  const { refresh } = useCart();
  const id = useSearchParams().get('order');
  const [order, setOrder] = useState<Order | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (!me || !id) return;
    api<Order>(`/me/orders/${id}`).then((o) => { setOrder(o); refresh(); }).catch((e) => setErr(e instanceof ApiError ? e.message : 'خطا'));
  }, [me, id, refresh]);

  if (err) return <div className="alert alert-error" role="alert">{err}</div>;
  if (!order) return <p className="muted">در حال بررسی پرداخت…</p>;
  const isSub = order.items.some((i) => i.kind === 'subscription');
  return order.status === 'paid' ? (
    <div className="card result stack">
      <span className="result-icon ok" aria-hidden="true">✓</span>
      <h1>پرداخت موفق بود</h1>
      <p className="muted">مبلغ {formatToman(order.total)} تومان{order.refId ? ` · کد پیگیری ${order.refId}` : ''}</p>
      <p>{isSub ? 'اشتراک شما فعال شد. حالا می‌توانید از صفحه‌ی هر کتاب، آن را با اشتراک دریافت کنید.' : 'کتاب‌ها به کتابخانه‌ی شما اضافه شدند.'}</p>
      <Link href={isSub ? '/search' : '/library'} className="btn btn-primary">{isSub ? 'انتخاب کتاب' : 'رفتن به کتابخانه'}</Link>
    </div>
  ) : (
    <div className="card result stack">
      <span className="result-icon fail" aria-hidden="true">!</span>
      <h1>پرداخت انجام نشد</h1>
      <p className="muted">اگر مبلغی از حساب شما کم شده باشد، طبق قوانین بانکی حداکثر تا ۷۲ ساعت به حسابتان بازمی‌گردد.</p>
      <Link href={isSub ? '/subscription' : '/cart'} className="btn btn-primary">تلاش دوباره</Link>
    </div>
  );
}

export default function ResultPage() {
  return <div className="container page auth-page"><Suspense><ResultInner /></Suspense></div>;
}
