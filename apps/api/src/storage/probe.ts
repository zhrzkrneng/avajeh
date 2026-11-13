import { execFile } from 'node:child_process';

export interface ProbeResult { durationSeconds: number | null; height: number | null; hasAudio: boolean }

/** خواندن مدت و ارتفاع تصویر با ffprobe؛ اگر ffprobe نباشد یا فایل خراب باشد null برمی‌گرداند. */
export function probeMedia(file: string): Promise<ProbeResult> {
  return new Promise((resolve) => {
    execFile('ffprobe', ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', file], { timeout: 30_000, maxBuffer: 4 * 1024 * 1024 }, (err, stdout) => {
      if (err) return resolve({ durationSeconds: null, height: null, hasAudio: false });
      try {
        const j = JSON.parse(stdout);
        const d = Number(j.format?.duration);
        const v = (j.streams ?? []).find((s: { codec_type?: string }) => s.codec_type === 'video');
        const hasAudio = (j.streams ?? []).some((s: { codec_type?: string }) => s.codec_type === 'audio');
        resolve({ durationSeconds: Number.isFinite(d) ? Math.round(d) : null, height: v?.height ? Number(v.height) : null, hasAudio });
      } catch { resolve({ durationSeconds: null, height: null, hasAudio: false }); }
    });
  });
}
