'use client';
import { useEffect, useRef, useState } from 'react';
import Hls from 'hls.js';
import { toPersianDigits } from '@avajeh/shared';

const SPEEDS = [1, 1.25, 1.5, 2, 0.75];
const SLEEP = [0, 15, 30, 60];
const fmt = (s: number) => {
  if (!Number.isFinite(s)) return '۰۰:۰۰';
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = Math.floor(s % 60);
  const p = (n: number) => String(n).padStart(2, '0');
  return toPersianDigits(h ? `${h}:${p(m)}:${p(sec)}` : `${p(m)}:${p(sec)}`);
};

interface Props {
  src: string; type: 'audio' | 'video'; title: string; subtitle?: string; coverUrl?: string | null;
  startAt?: number; onProgress?: (seconds: number) => void;
  /** متن واترمارک روی ویدیو (شماره‌ی نیمه‌پوشیده‌ی کاربر) */
  watermark?: string;
}

/** جایگاه‌های واترمارک؛ هر ۲۰ ثانیه جابه‌جا می‌شود تا با برش یک گوشه حذف نشود. */
const SPOTS = [{ top: '8%', right: '6%' }, { bottom: '14%', left: '6%' }, { top: '40%', left: '30%' }, { bottom: '10%', right: '8%' }, { top: '12%', left: '10%' }];

/** پخش‌کننده‌ی صوت و ویدیو (HLS رمزگذاری‌شده) با کنترل‌های فارسی. */
export function Player({ src, type, title, subtitle, coverUrl, startAt = 0, onProgress, watermark }: Props) {
  const [spot, setSpot] = useState(0);
  useEffect(() => { if (!watermark) return; const t = setInterval(() => setSpot((s) => (s + 1) % SPOTS.length), 20_000); return () => clearInterval(t); }, [watermark]);
  const el = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [dur, setDur] = useState(0);
  const [speed, setSpeed] = useState(1);
  const [sleep, setSleep] = useState(0);
  const [sleepLeft, setSleepLeft] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const lastSaved = useRef(0);

  useEffect(() => {
    const v = el.current!;
    let hls: Hls | null = null;
    const seek = () => { if (startAt > 0 && startAt < (v.duration || Infinity) - 2) v.currentTime = startAt; };
    if (Hls.isSupported()) {
      hls = new Hls({ enableWorker: true });
      hls.on(Hls.Events.ERROR, (_e, d) => { if (d.fatal) setError(d.type === Hls.ErrorTypes.NETWORK_ERROR ? 'اتصال برقرار نشد یا دسترسی شما پایان یافته است' : 'پخش این فایل ممکن نشد'); });
      hls.loadSource(src);
      hls.attachMedia(v);
    } else if (v.canPlayType('application/vnd.apple.mpegurl')) {
      v.src = src;
    } else {
      setError('مرورگر شما از پخش این فایل پشتیبانی نمی‌کند');
    }
    v.addEventListener('loadedmetadata', seek, { once: true });
    return () => { hls?.destroy(); };
  }, [src, startAt]);

  useEffect(() => { if (el.current) el.current.playbackRate = speed; }, [speed]);

  // زمان‌سنج خواب
  useEffect(() => {
    if (!sleep) { setSleepLeft(0); return; }
    setSleepLeft(sleep * 60);
    const t = setInterval(() => setSleepLeft((s) => { if (s <= 1) { el.current?.pause(); setSleep(0); return 0; } return s - 1; }), 1000);
    return () => clearInterval(t);
  }, [sleep]);

  // کنترل از صفحه‌ی قفل و هدفون
  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    navigator.mediaSession.metadata = new MediaMetadata({ title, artist: subtitle ?? 'آواژه', artwork: coverUrl ? [{ src: coverUrl, sizes: '512x512' }] : [] });
    navigator.mediaSession.setActionHandler('seekbackward', () => jump(-15));
    navigator.mediaSession.setActionHandler('seekforward', () => jump(15));
  }, [title, subtitle, coverUrl]);

  const jump = (d: number) => { const v = el.current; if (v) v.currentTime = Math.max(0, Math.min((v.duration || 0) - 0.5, v.currentTime + d)); };
  const toggle = () => { const v = el.current!; if (v.paused) v.play().catch(() => setError('پخش ممکن نشد')); else v.pause(); };
  const save = (force = false) => {
    const v = el.current; if (!v || !onProgress) return;
    if (force || Math.abs(v.currentTime - lastSaved.current) >= 10) { lastSaved.current = v.currentTime; onProgress(v.currentTime); }
  };

  return (
    <section className={`player player-kind-${type} ${type === 'video' ? 'player-video-mode' : ''}`} aria-label={`پخش‌کننده‌ی ${title}`}>
      <div className="player-stage">
        <video
          ref={el} playsInline preload="metadata" className={type === 'audio' ? 'sr-only' : 'player-video'}
          controlsList="nodownload noplaybackrate" disablePictureInPicture={type === 'audio'} onContextMenu={(e) => e.preventDefault()}
          onPlay={() => setPlaying(true)} onPause={() => { setPlaying(false); save(true); }}
          onTimeUpdate={(e) => { setTime(e.currentTarget.currentTime); save(); }}
          onDurationChange={(e) => setDur(e.currentTarget.duration)} onEnded={() => save(true)}
        />
        {type === 'video' && watermark && <span className="watermark" style={SPOTS[spot]} aria-hidden="true">{watermark}</span>}
        {type === 'audio' && (coverUrl ? <img src={coverUrl} alt="" className="player-cover" /> : <div className="player-cover" aria-hidden="true" />)}
      </div>
      <div className="player-body">
        <div><span className="muted-light small">{type === 'audio' ? 'در حال پخش صوت' : 'در حال پخش ویدیو'}</span><h1 className="player-title">{title}</h1>{subtitle && <span className="muted-light">{subtitle}</span>}</div>
        <div className="player-seek">
          <span>{fmt(time)}</span>
          <input type="range" min={0} max={dur || 0} step={1} value={Math.min(time, dur || 0)} aria-label="جابه‌جایی در فایل" onChange={(e) => { if (el.current) el.current.currentTime = Number(e.target.value); }} />
          <span>{fmt(dur)}</span>
        </div>
        <div className="player-controls">
          <button className="pbtn" aria-label="۱۵ ثانیه عقب" onClick={() => jump(-15)}>−۱۵</button>
          <button className="pbtn pbtn-main" aria-label={playing ? 'مکث' : 'پخش'} onClick={toggle}>
            {playing
              ? <svg aria-hidden="true" width="26" height="26" viewBox="0 0 24 24" fill="#2D3036"><rect x="6" y="5" width="4" height="14" /><rect x="14" y="5" width="4" height="14" /></svg>
              : <svg aria-hidden="true" width="26" height="26" viewBox="0 0 24 24" fill="#2D3036"><path d="M8 5v14l11-7z" /></svg>}
          </button>
          <button className="pbtn" aria-label="۱۵ ثانیه جلو" onClick={() => jump(15)}>+۱۵</button>
        </div>
        <div className="row tight">
          <button className="chip-dark" onClick={() => setSpeed(SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length])}>سرعت {toPersianDigits(speed)}×</button>
          <button className="chip-dark" onClick={() => setSleep(SLEEP[(SLEEP.indexOf(sleep) + 1) % SLEEP.length])}>{sleep ? `خواب: ${fmt(sleepLeft)}` : 'زمان‌سنج خواب'}</button>
        </div>
        {error && <div className="alert alert-error" role="alert">{error}</div>}
      </div>
    </section>
  );
}
