'use client';
import { useEffect, useState } from 'react';
import { toPersianDigits } from '@avajeh/shared';
import { download, getDownload } from '@/lib/offline';
import { ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { watermarkText } from '@avajeh/shared';

export function DownloadButton({ bookId, type, title }: { bookId: string; type: 'audio' | 'video'; title: string }) {
  const [state, setState] = useState<'idle' | 'done' | number>('idle');
  const [err, setErr] = useState<string | null>(null);
  const { me } = useAuth();
  useEffect(() => { getDownload(bookId, type).then((r) => r && setState('done')).catch(() => undefined); }, [bookId, type]);
  async function go() {
    setErr(null); setState(0);
    try { await download(bookId, type, title, (p) => setState(p), me ? watermarkText(me.mobile) : undefined); setState('done'); }
    catch (e) { setState('idle'); setErr(e instanceof ApiError || e instanceof Error ? e.message : 'دانلود ناموفق بود'); }
  }
  const label = type === 'audio' ? 'صوت' : 'ویدیو';
  return (
    <span className="dl">
      {state === 'done' ? <span className="badge badge-ok">{label} دانلود شد ✓</span>
        : typeof state === 'number' ? <span className="badge badge-violet" aria-live="polite">دانلود {label}: {toPersianDigits(state)}٪</span>
        : <button className="btn btn-outline btn-sm" onClick={go}>دانلود رمزگذاری‌شده‌ی {label}</button>}
      {err && <span className="err small" role="alert">{err}</span>}
    </span>
  );
}
