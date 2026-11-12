import { useCallback, useEffect, useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { api, ApiError } from '@/lib/api';
import { getDownload, offlineSource } from '@/lib/offline';
import { PlayerView } from '@/components/PlayerView';
import { ErrorBox, InfoBox, Loading, Screen } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { watermarkText } from '@avajeh/shared';

/** پخش آنلاین با لینک امضاشده؛ اگر اینترنت نباشد و فایل دانلود شده باشد، از نسخه‌ی رمزگذاری‌شده‌ی محلی پخش می‌شود. */
export default function Player() {
  const { bookId, type: t, title, cover, offline } = useLocalSearchParams<{ bookId: string; type?: string; title?: string; cover?: string; offline?: string }>();
  const type = t === 'video' ? 'video' : 'audio';
  const { me } = useAuth();
  const [src, setSrc] = useState<{ uri: string; mediaId: string | null; start: number; offline: boolean; watermark?: string } | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let cleanup: (() => void) | undefined;
    const goOffline = async () => {
      const rec = await getDownload(bookId, type);
      if (!rec) throw new Error('برای پخش بدون اینترنت، ابتدا این فایل را دانلود کنید');
      const s = await offlineSource(rec); cleanup = s.cleanup;
      setSrc({ uri: s.uri, mediaId: null, start: 0, offline: true, watermark: rec.watermark });
    };
    (async () => {
      try {
        if (offline === '1') return await goOffline();
        const p = await api<{ mediaId: string; playlistUrl: string; position: number }>(`/me/play/${bookId}`, { method: 'POST', body: JSON.stringify({ type }) });
        setSrc({ uri: p.playlistUrl, mediaId: p.mediaId, start: p.position, offline: false });
      } catch (e) {
        if (e instanceof ApiError && e.status === 0) { try { await goOffline(); return; } catch (x) { setErr((x as Error).message); return; } }
        setErr((e as Error).message);
      }
    })();
    return () => cleanup?.();
  }, [bookId, type, offline]);

  const save = useCallback((s: number) => { if (src?.mediaId) api(`/me/progress/${src.mediaId}`, { method: 'PUT', body: JSON.stringify({ position: s }) }).catch(() => undefined); }, [src?.mediaId]);

  if (err) return <Screen><ErrorBox text={err} /></Screen>;
  if (!src) return <Loading />;
  return (
    <Screen>
      {src.offline && <InfoBox text="پخش از نسخه‌ی دانلودشده (بدون اینترنت)" />}
      <PlayerView source={{ uri: src.uri, contentType: 'hls', metadata: { title: title ?? 'آواژه', artist: 'آواژه' } }} type={type} title={title ?? 'کتاب'} coverUrl={cover ?? null} startAt={src.start} onProgress={save} watermark={src.watermark ?? (me ? watermarkText(me.mobile) : undefined)} />
    </Screen>
  );
}
