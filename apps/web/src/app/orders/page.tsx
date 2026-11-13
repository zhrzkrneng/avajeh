'use client';
import { useEffect, useState } from 'react';
import { formatToman } from '@avajeh/shared';
import { api } from '@/lib/api';
import { useRequireAuth } from '@/lib/require-auth';

interface O { id: string; status: string; total: number; createdAt: string }
const STATUS: Record<string, [string, string]> = { paid: ['پرداخت‌شده', 'badge-ok'], pending: ['در انتظار پرداخت', 'badge-gray'], failed: ['ناموفق', 'badge-fail'], cancelled: ['لغوشده', 'badge-gray'] };

export default function OrdersPage() {
  const { me } = useRequireAuth();
  const [list, setList] = useState<O[] | null>(null);
  useEffect(() => { if (me) api<O[]>('/me/orders').then(setList).catch(() => setList([])); }, [me]);
  return (
    <div className="container page">
      <h1 className="section-title">خریدها و فاکتورها</h1>
      {list === null ? <p className="muted">در حال بارگذاری…</p> : list.length === 0 ? <div className="card empty"><p>هنوز سفارشی ثبت نکرده‌اید.</p></div> : (
        <div className="card table-wrap">
          <table className="table narrow">
            <thead><tr><th>تاریخ</th><th>مبلغ</th><th>وضعیت</th><th>شماره‌ی سفارش</th></tr></thead>
            <tbody>{list.map((o) => (
              <tr key={o.id}>
                <td>{new Intl.DateTimeFormat('fa-IR', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(o.createdAt))}</td>
                <td>{formatToman(o.total)} تومان</td>
                <td><span className={`badge ${STATUS[o.status]?.[1] ?? 'badge-gray'}`}>{STATUS[o.status]?.[0] ?? o.status}</span></td>
                <td dir="ltr" className="muted small">{o.id.slice(0, 8)}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </div>
  );
}
