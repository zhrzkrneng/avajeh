import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useVideoPlayer, VideoView, VideoSource } from 'expo-video';
import { useEvent } from 'expo';
import { toPersianDigits } from '@avajeh/shared';
import { BookCover } from './BookCover';
import { Btn, ErrorBox, H, Row, Txt } from './ui';
import { C, F } from '@/lib/theme';

const SPEEDS = [1, 1.25, 1.5, 2, 0.75];
const fmt = (s: number) => {
  if (!Number.isFinite(s) || s < 0) return '۰۰:۰۰';
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = Math.floor(s % 60);
  const p = (n: number) => String(n).padStart(2, '0');
  return toPersianDigits(h ? `${h}:${p(m)}:${p(x)}` : `${p(m)}:${p(x)}`);
};

/**
 * پخش‌کننده‌ی اپ با expo-video (ExoPlayer در اندروید، AVPlayer در iOS) که HLS رمزگذاری‌شده‌ی AES-128 را
 * به‌صورت بومی پشتیبانی می‌کنند. پخش در پس‌زمینه و کنترل از صفحه‌ی قفل فعال است.
 */
const SPOTS = [{ top: '8%', right: '6%' }, { bottom: '14%', left: '6%' }, { top: '42%', left: '28%' }, { bottom: '10%', right: '8%' }, { top: '12%', left: '10%' }] as const;

export function PlayerView({ source, type, title, coverUrl, startAt = 0, onProgress, watermark }: { source: VideoSource; type: 'audio' | 'video'; title: string; coverUrl: string | null; startAt?: number; onProgress?: (s: number) => void; watermark?: string }) {
  const [spot, setSpot] = useState(0);
  useEffect(() => { if (!watermark) return; const t = setInterval(() => setSpot((x) => (x + 1) % SPOTS.length), 20_000); return () => clearInterval(t); }, [watermark]);
  const player = useVideoPlayer(source, (p) => {
    p.timeUpdateEventInterval = 1;
    p.staysActiveInBackground = true;
    p.showNowPlayingNotification = true;
  });
  const { isPlaying } = useEvent(player, 'playingChange', { isPlaying: player.playing });
  const { status, error } = useEvent(player, 'statusChange', { status: player.status });
  const time = useEvent(player, 'timeUpdate', { currentTime: 0, currentLiveTimestamp: null, currentOffsetFromLive: null, bufferedPosition: 0 });
  const now = time?.currentTime ?? 0;
  const [speed, setSpeed] = useState(1);
  const [sleepMin, setSleepMin] = useState(0);
  const seeked = useRef(false);
  const lastSaved = useRef(0);

  useEffect(() => { if (status === 'readyToPlay' && !seeked.current && startAt > 0) { player.currentTime = startAt; seeked.current = true; } }, [status, startAt, player]);
  useEffect(() => { player.playbackRate = speed; }, [speed, player]);
  useEffect(() => {
    const t = now;
    if (onProgress && Math.abs(t - lastSaved.current) >= 10) { lastSaved.current = t; onProgress(t); }
  }, [now, onProgress]);
  useEffect(() => { if (!isPlaying && onProgress && player.currentTime > 0) onProgress(player.currentTime); }, [isPlaying]); // ذخیره هنگام مکث
  useEffect(() => {
    if (!sleepMin) return;
    const t = setTimeout(() => { player.pause(); setSleepMin(0); }, sleepMin * 60_000);
    return () => clearTimeout(t);
  }, [sleepMin, player]);

  const dur = player.duration || 0;
  const pct = dur > 0 ? Math.min(1, now / dur) : 0;
  return (
    <View style={s.wrap}>
      {type === 'video'
        ? (
          <View style={s.videoBox}>
            <VideoView player={player} style={s.video} contentFit="contain" nativeControls={false} allowsPictureInPicture={false} />
            {watermark && <Text pointerEvents="none" accessible={false} style={[s.wm, SPOTS[spot]]}>{watermark}</Text>}
          </View>
        )
        : <View style={{ alignItems: 'center' }}><BookCover title={title} coverUrl={coverUrl} size={220} /><VideoView player={player} style={{ width: 1, height: 1, opacity: 0 }} /></View>}
      <View style={{ gap: 4 }}>
        <Txt small style={{ color: '#C9CACF' }}>{type === 'audio' ? 'در حال پخش صوت' : 'در حال پخش ویدیو'}</Txt>
        <H size={24} style={{ color: C.white }}>{title}</H>
      </View>
      <View accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: Math.round(dur), now: Math.round(now) }} style={s.track}><View style={[s.fill, { width: `${pct * 100}%` }]} /></View>
      <Row style={{ justifyContent: 'space-between', direction: 'ltr' }}><Txt small style={{ color: '#C9CACF' }}>{fmt(now)}</Txt><Txt small style={{ color: '#C9CACF' }}>{fmt(dur)}</Txt></Row>
      <Row style={{ justifyContent: 'center', gap: 16 }}>
        <Btn kind="ghost" title="+۱۵" onPress={() => player.seekBy(15)} style={s.round} />
        <Btn title={isPlaying ? 'مکث' : 'پخش'} onPress={() => (isPlaying ? player.pause() : player.play())} disabled={status === 'loading'} style={s.main} />
        <Btn kind="ghost" title="−۱۵" onPress={() => player.seekBy(-15)} style={s.round} />
      </Row>
      <Row style={{ justifyContent: 'center' }}>
        <Btn kind="ghost" title={`سرعت ${toPersianDigits(speed)}×`} onPress={() => setSpeed(SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length])} />
        <Btn kind="ghost" title={sleepMin ? `خواب: ${toPersianDigits(sleepMin)} دقیقه` : 'زمان‌سنج خواب'} onPress={() => setSleepMin([0, 15, 30, 60][([0, 15, 30, 60].indexOf(sleepMin) + 1) % 4])} />
      </Row>
      {status === 'error' && <ErrorBox text={error?.message ? 'پخش ممکن نشد؛ اتصال یا دسترسی را بررسی کنید' : 'پخش ممکن نشد'} />}
    </View>
  );
}
const s = StyleSheet.create({
  wrap: { backgroundColor: C.charcoal, borderRadius: 24, padding: 20, gap: 16 },
  videoBox: { width: '100%', aspectRatio: 16 / 9, borderRadius: 14, overflow: 'hidden', backgroundColor: '#000' },
  video: { width: '100%', height: '100%' },
  wm: { position: 'absolute', color: 'rgba(255,255,255,0.55)', fontFamily: F.bold, fontSize: 13, textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 3 },
  // خط زمان مثل همه‌ی پخش‌کننده‌ها چپ‌به‌راست است
  track: { height: 6, borderRadius: 3, backgroundColor: '#3F3F46', overflow: 'hidden', flexDirection: 'row', direction: 'ltr' },
  fill: { height: 6, backgroundColor: '#C4B5FD' },
  round: { width: 60, borderRadius: 30, paddingHorizontal: 0 },
  main: { width: 96, borderRadius: 30 },
});
