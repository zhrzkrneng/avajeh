'use client';
import Link from 'next/link';
import { Suspense, use, useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { assetUrl } from '@/lib/asset';
import { getDownload, offlineSource } from '@/lib/offline';
import { Player } from '@/components/player/Player';
import { watermarkText } from '@avajeh/shared';

interface Lib { bookId: string; title: string; coverUrl: string | null }

function PlayInner({ bookId }: { bookId: string }) {
  const type = useSearchParams().get('type') === 'video' ? 'video' : 'audio';
  const { me, loading } = useAuth();
  const [src, setSrc] = useState<{ url: string; mediaId: string | null; start: number; offline: boolean; watermark?: string } | null>(null);
  const [info, setInfo] = useState<Lib | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let revoke: (() => void) | undefined;
    (async () => {
      const local = await getDownload(bookId, type).catch(() => undefined);
      const goOffline = async () => {
        if (!local) throw new Error('برای پخش بدون اینترنت، ابتدا این فایل را دانلود کنید');
        const s = await offlineSource(local); revoke = s.revoke;
        setInfo({ bookId, title: local.title, coverUrl: null });
        setSrc({ url: s.url, mediaId: null, start: 0, offline: true, watermark: local.watermark });
      };
      try {
        if (!navigator.onLine || (!loading && !me)) return await goOffline();
        if (loading) return;
        const [p, lib] = await Promise.all([
          api<{ mediaId: string; playlistUrl: string; position: number }>(`/me/play/${bookId}`, { method: 'POST', body: JSON.stringify({ type }) }),
          api<Lib[]>('/me/library'),
        ]);
        setInfo(lib.find((l) => l.bookId === bookId) ?? null);
        setSrc({ url: p.playlistUrl, mediaId: p.mediaId, start: p.position, offline: false });
      } catch (e) {
        if (e instanceof ApiError && e.status === 0 && local) { try { await goOffline(); return; } catch (x) { setErr((x as Error).message); return; } }
        setErr(e instanceof Error ? e.message : 'خطا');
      }
    })();
    return () => revoke?.();
  }, [bookId, type, me, loading]);

  const saveProgress = useCallback((s: number) => {
    if (src?.mediaId) api(`/me/progress/${src.mediaId}`, { method: 'PUT', body: JSON.stringify({ position: s }) }).catch(() => undefined);
  }, [src?.mediaId]);

  if (err) return <div className="card stack"><div className="alert alert-error" role="alert">{err}</div><Link href="/library" className="btn btn-primary">بازگشت به کتابخانه</Link></div>;
  if (!src) return <p className="muted">در حال آماده‌سازی پخش…</p>;
  return (
    <div className="stack">
      {src.offline && <div className="alert alert-info" role="status">پخش از نسخه‌ی دانلودشده (بدون اینترنت)</div>}
      <Player src={src.url} type={type} title={info?.title ?? 'کتاب'} coverUrl={assetUrl(info?.coverUrl)} startAt={src.start} onProgress={saveProgress} watermark={src.watermark ?? (me ? watermarkText(me.mobile) : undefined)} />
      <Link href="/library" className="small strong">بازگشت به کتابخانه</Link>
    </div>
  );
}

export default function PlayPage({ params }: { params: Promise<{ bookId: string }> }) {
  const { bookId } = use(params);
  return <div className="container page"><Suspense><PlayInner bookId={bookId} /></Suspense></div>;
}
