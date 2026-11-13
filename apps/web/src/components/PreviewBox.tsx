'use client';
import { useState } from 'react';
import { API_ORIGIN } from '@/lib/config';
import { formatDuration } from '@avajeh/shared';

/** پیش‌نمایش کوتاه عمومی؛ سرور فقط چند دقیقه‌ی ابتدایی را بریده و فرستاده است. */
export function PreviewBox({ slug, audio, video, audioSeconds, videoSeconds }: { slug: string; audio: boolean; video: boolean; audioSeconds: number; videoSeconds: number }) {
  const [showVideo, setShowVideo] = useState(false);
  const base = `${API_ORIGIN}/api/v1/books/${encodeURIComponent(slug)}/preview`;
  if (!audio && !video) return null;
  return (
    <div className="card preview-note">
      <strong>پیش‌نمایش کوتاه</strong>
      {audio && (<><span className="muted small">صوت · {formatDuration(audioSeconds)} ابتدایی</span><audio controls preload="none" src={`${base}/audio`} controlsList="nodownload" className="preview-audio" aria-label="پیش‌نمایش صوت" /></>)}
      {video && (showVideo
        ? <video controls autoPlay playsInline src={`${base}/video`} controlsList="nodownload" className="preview-video" aria-label="پیش‌نمایش ویدیو" />
        : <button className="btn btn-outline btn-sm teal-outline" onClick={() => setShowVideo(true)}>تماشای پیش‌نمایش ویدیو ({formatDuration(videoSeconds)})</button>)}
      <span className="muted small">فایل کامل فقط پس از خرید یا دریافت با اشتراک باز می‌شود.</span>
    </div>
  );
}
