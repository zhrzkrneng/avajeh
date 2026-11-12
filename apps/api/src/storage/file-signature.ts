/**
 * تشخیص نوع فایل از «امضای» بایت‌های ابتدایی، نه از پسوند یا Content-Type که کاربر می‌تواند جعل کند.
 */
export type DetectedType = 'jpeg' | 'png' | 'webp' | 'mp3' | 'm4a' | 'mp4' | null;

export function detectFileType(h: Buffer): DetectedType {
  if (h.length < 12) return null;
  if (h[0] === 0xff && h[1] === 0xd8 && h[2] === 0xff) return 'jpeg';
  if (h.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (h.toString('ascii', 0, 4) === 'RIFF' && h.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  if (h.toString('ascii', 0, 3) === 'ID3') return 'mp3';
  // فریم MPEG audio بدون تگ: 11 بیت همگام‌سازی
  if (h[0] === 0xff && (h[1] & 0xe0) === 0xe0) return 'mp3';
  if (h.toString('ascii', 4, 8) === 'ftyp') {
    const brand = h.toString('ascii', 8, 12);
    if (brand.startsWith('M4A') || brand.startsWith('M4B')) return 'm4a';
    return 'mp4';
  }
  return null;
}

export const COVER_TYPES = new Set<DetectedType>(['jpeg', 'png', 'webp']);
export const AUDIO_TYPES = new Set<DetectedType>(['mp3', 'm4a']);
export const VIDEO_TYPES = new Set<DetectedType>(['mp4']);
