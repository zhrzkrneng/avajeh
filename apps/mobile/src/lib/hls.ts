/**
 * منطق خالص کار با فهرست پخش HLS (بدون وابستگی به دستگاه، قابل تست).
 */
export const SEGMENT_RE = /(seg_\d{5}\.ts)/;

export interface ParsedPlaylist { keyUrl: string; iv: string | null; segmentUrls: string[]; segmentNames: string[] }

/** فهرست پخش امضاشده‌ی سرور را تجزیه می‌کند. */
export function parsePlaylist(text: string): ParsedPlaylist {
  const keyLine = text.split('\n').find((l) => l.startsWith('#EXT-X-KEY'));
  const keyUrl = keyLine?.match(/URI="([^"]+)"/)?.[1];
  if (!keyUrl) throw new Error('فهرست پخش نامعتبر است');
  const segmentUrls = text.split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#') && SEGMENT_RE.test(l));
  if (segmentUrls.length === 0) throw new Error('فهرست پخش خالی است');
  return { keyUrl, iv: keyLine?.match(/IV=0x([0-9a-fA-F]{32})/)?.[1] ?? null, segmentUrls, segmentNames: segmentUrls.map((u) => u.match(SEGMENT_RE)![1]) };
}

/** نسخه‌ی قابل ذخیره: بدون توکن و آدرس سرور؛ جای کلید فقط «KEY» می‌ماند. */
export function toStoredPlaylist(text: string): string {
  return text.split('\n').map((l) => {
    if (l.startsWith('#EXT-X-KEY')) return l.replace(/URI="[^"]+"/, 'URI="KEY"');
    const m = l.trim().match(SEGMENT_RE);
    return m && !l.startsWith('#') ? m[1] : l;
  }).join('\n');
}

/** ساخت فهرست پخش محلی هنگام پخش آفلاین: آدرس فایل تکه‌ها و آدرس کلید جایگزین می‌شوند. */
export function toLocalPlaylist(stored: string, segmentUri: (name: string) => string, keyUri: string): string {
  return stored.split('\n').map((l) => {
    if (l.startsWith('#EXT-X-KEY')) return l.replace('URI="KEY"', `URI="${keyUri}"`);
    return SEGMENT_RE.test(l.trim()) && !l.startsWith('#') ? segmentUri(l.trim()) : l;
  }).join('\n');
}

export const licenseValid = (expiresAt: string, now = Date.now()) => new Date(expiresAt).getTime() > now;
