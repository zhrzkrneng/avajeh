import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useVideoPlayer, VideoPlayer, VideoSource } from 'expo-video';
import { useEvent } from 'expo';
import { api } from './api';

/**
 * یک پخش‌کننده‌ی مشترک برای کل اپ (در ریشه‌ی چیدمان). با رفتن از صفحه‌ی پخش به صفحه‌های دیگر پخش قطع نمی‌شود
 * و «پخش‌کننده‌ی کوچک» بالای منوی پایین همان را کنترل می‌کند.
 * ذخیره‌ی محل توقف، پرش به محل قبلی، سرعت و زمان‌سنج خواب هم این‌جاست تا با بسته شدن صفحه‌ی پخش از بین نروند.
 */
export interface NowPlaying {
  /** شناسه‌ی یکتا: کتاب + نوع + آنلاین/آفلاین */
  key: string;
  bookId: string; type: 'audio' | 'video'; title: string; cover: string | null;
  mediaId: string | null; offline: boolean; watermark?: string;
}

interface PlayerState {
  player: VideoPlayer;
  now: NowPlaying | null;
  start: (np: NowPlaying, source: VideoSource, startAt: number, cleanup?: () => void) => void;
  stop: () => void;
  speed: number; setSpeed: (s: number) => void;
  sleepMin: number; setSleepMin: (m: number) => void;
}

const Ctx = createContext<PlayerState | null>(null);
export const playKey = (bookId: string, type: string, offline: boolean) => `${bookId}:${type}:${offline ? 'off' : 'on'}`;

export function PlayerProvider({ children }: { children: React.ReactNode }) {
  const player = useVideoPlayer(null, (p) => {
    p.timeUpdateEventInterval = 1;
    p.staysActiveInBackground = true;
    p.showNowPlayingNotification = true;
  });
  const [now, setNow] = useState<NowPlaying | null>(null);
  const [speed, setSpeed] = useState(1);
  const [sleepMin, setSleepMin] = useState(0);
  const cleanupRef = useRef<(() => void) | undefined>(undefined);
  const pendingSeek = useRef(0);
  const lastSaved = useRef(0);
  const mediaRef = useRef<string | null>(null);

  const save = useCallback((t: number) => {
    const m = mediaRef.current;
    if (m && t > 0) api(`/me/progress/${m}`, { method: 'PUT', body: JSON.stringify({ position: t }) }).catch(() => undefined);
  }, []);

  const start = useCallback((np: NowPlaying, source: VideoSource, startAt: number, cleanup?: () => void) => {
    if (mediaRef.current) save(player.currentTime); // محل توقف کتاب قبلی
    cleanupRef.current?.();
    cleanupRef.current = cleanup;
    mediaRef.current = np.mediaId;
    pendingSeek.current = startAt;
    lastSaved.current = startAt;
    player.replace(source);
    player.playbackRate = speed;
    setNow(np);
  }, [player, save, speed]);

  const stop = useCallback(() => {
    save(player.currentTime);
    player.pause();
    player.replace(null);
    cleanupRef.current?.(); cleanupRef.current = undefined;
    mediaRef.current = null;
    setNow(null); setSleepMin(0);
  }, [player, save]);

  const { status } = useEvent(player, 'statusChange', { status: player.status });
  const { isPlaying } = useEvent(player, 'playingChange', { isPlaying: player.playing });
  const time = useEvent(player, 'timeUpdate', { currentTime: 0, currentLiveTimestamp: null, currentOffsetFromLive: null, bufferedPosition: 0 });

  // پرش به محل قبلی، یک بار پس از آماده شدن
  useEffect(() => { if (status === 'readyToPlay' && pendingSeek.current > 0) { player.currentTime = pendingSeek.current; pendingSeek.current = 0; } }, [status, player]);
  // ذخیره هر ۱۰ ثانیه و هنگام مکث
  useEffect(() => { const t = time?.currentTime ?? 0; if (Math.abs(t - lastSaved.current) >= 10) { lastSaved.current = t; save(t); } }, [time?.currentTime, save]);
  useEffect(() => { if (!isPlaying && now) save(player.currentTime); }, [isPlaying]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { player.playbackRate = speed; }, [speed, player]);
  useEffect(() => {
    if (!sleepMin) return;
    const t = setTimeout(() => { player.pause(); setSleepMin(0); }, sleepMin * 60_000);
    return () => clearTimeout(t);
  }, [sleepMin, player]);

  // مقدار ثابت تا به‌روزرسانی زمان (هر ثانیه) همه‌ی صفحه‌ها را دوباره رسم نکند
  const value = useMemo(() => ({ player, now, start, stop, speed, setSpeed, sleepMin, setSleepMin }), [player, now, start, stop, speed, sleepMin]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function usePlayer(): PlayerState {
  const v = useContext(Ctx);
  if (!v) throw new Error('usePlayer باید داخل PlayerProvider استفاده شود');
  return v;
}
