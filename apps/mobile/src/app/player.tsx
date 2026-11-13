import { useEffect, useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { api, ApiError } from '@/lib/api';
import { getDownload, offlineSource } from '@/lib/offline';
import { PlayerView } from '@/components/PlayerView';
import { ErrorBox, InfoBox, Loading, Screen } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { playKey, usePlayer } from '@/lib/player-context';
import { absUrl } from '@/lib/config';
import { watermarkText } from '@avajeh/shared';

/**
 * صفحه‌ی پخش. منبع (آنلاین با لینک امضاشده، یا نسخه‌ی رمزگذاری‌شده‌ی محلی بدون اینترنت) را به پخش‌کننده‌ی مشترک اپ
 * می‌دهد؛ با بستن این صفحه پخش ادامه پیدا می‌کند و از «پخش‌کننده‌ی کوچک» کنترل می‌شود.
 */
export default function Player() {
  const { bookId, type: t, title, cover, offline } = useLocalSearchParams<{ bookId: string; type?: string; title?: string; cover?: string; offline?: string }>();
  const type = t === 'video' ? 'video' : 'audio';
  const { me } = useAuth();
  const { now, start } = usePlayer();
  const [err, setErr] = useState<string | null>(null);
  const wantOffline = offline === '1';
  // اگر همین کتاب (آنلاین یا آفلاین) در حال پخش است، دوباره بارگذاری نمی‌شود
  const loaded = !!now && now.bookId === bookId && now.type === type && (!wantOffline || now.offline);

  useEffect(() => {
    if (loaded) return;
    let cancelled = false;
    const meta = { title: title ?? 'آواژه', artist: 'آواژه' };
    const goOffline = async () => {
      const rec = await getDownload(bookId, type);
      if (!rec) throw new Error('برای پخش بدون اینترنت، ابتدا این فایل را دانلود کنید');
      const s = await offlineSource(rec);
      if (cancelled) { s.cleanup?.(); return; }
      start({ key: playKey(bookId, type, true), bookId, type, title: title ?? 'کتاب', cover: cover || null, mediaId: null, offline: true, watermark: rec.watermark }, { uri: s.uri, contentType: 'hls', metadata: meta }, 0, s.cleanup);
    };
    (async () => {
      try {
        if (wantOffline) return await goOffline();
        const p = await api<{ mediaId: string; playlistUrl: string; position: number }>(`/me/play/${bookId}`, { method: 'POST', body: JSON.stringify({ type }) });
        if (cancelled) return;
        start({ key: playKey(bookId, type, false), bookId, type, title: title ?? 'کتاب', cover: cover || null, mediaId: p.mediaId, offline: false }, { uri: absUrl(p.playlistUrl), contentType: 'hls', metadata: meta }, p.position);
      } catch (e) {
        if (e instanceof ApiError && e.status === 0) { try { await goOffline(); return; } catch (x) { if (!cancelled) setErr((x as Error).message); return; } }
        if (!cancelled) setErr((e as Error).message);
      }
    })();
    return () => { cancelled = true; };
  }, [bookId, type, wantOffline, loaded]); // eslint-disable-line react-hooks/exhaustive-deps

  if (err) return <Screen><ErrorBox text={err} /></Screen>;
  if (!loaded || !now) return <Loading />;
  return (
    <Screen>
      {now.offline && <InfoBox text="پخش از نسخه‌ی دانلودشده (بدون اینترنت)" />}
      <PlayerView type={type} title={now.title} coverUrl={now.cover} watermark={now.watermark ?? (me ? watermarkText(me.mobile) : undefined)} />
    </Screen>
  );
}
