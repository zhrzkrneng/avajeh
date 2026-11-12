import { describe, expect, it } from '@jest/globals';
import { licenseValid, parsePlaylist, toLocalPlaylist, toStoredPlaylist } from './hls';
import { base64ToBytes, bytesToBase64 } from './base64';

const SERVER = `#EXTM3U
#EXT-X-VERSION:3
#EXT-X-TARGETDURATION:10
#EXT-X-PLAYLIST-TYPE:VOD
#EXT-X-KEY:METHOD=AES-128,URI="http://api/api/v1/stream/m1/key?t=abc.def",IV=0x00112233445566778899aabbccddeeff
#EXTINF:10.0,
http://api/api/v1/stream/m1/seg_00000.ts?t=abc.def
#EXTINF:4.2,
http://api/api/v1/stream/m1/seg_00001.ts?t=abc.def
#EXT-X-ENDLIST`;

describe('فهرست پخش HLS برای دانلود آفلاین', () => {
  it('تجزیه: کلید، IV و تکه‌ها', () => {
    const p = parsePlaylist(SERVER);
    expect(p.keyUrl).toBe('http://api/api/v1/stream/m1/key?t=abc.def');
    expect(p.iv).toBe('00112233445566778899aabbccddeeff');
    expect(p.segmentNames).toEqual(['seg_00000.ts', 'seg_00001.ts']);
  });
  it('نسخه‌ی ذخیره‌شده هیچ توکن یا آدرس سروری ندارد', () => {
    const s = toStoredPlaylist(SERVER);
    expect(s).not.toMatch(/t=|http/);
    expect(s).toContain('URI="KEY"');
    expect(s).toContain('\nseg_00001.ts\n');
  });
  it('فهرست محلی آدرس فایل‌ها و کلید را جایگزین می‌کند و ساختار را نگه می‌دارد', () => {
    const local = toLocalPlaylist(toStoredPlaylist(SERVER), (n) => `file:///docs/offline/m1/${n}`, 'data:application/octet-stream;base64,AAAA');
    expect(local).toContain('URI="data:application/octet-stream;base64,AAAA",IV=0x00112233445566778899aabbccddeeff');
    expect(local).toContain('file:///docs/offline/m1/seg_00000.ts');
    expect(local.split('\n').filter((l) => l.startsWith('#EXTINF'))).toHaveLength(2);
    expect(local.trim().endsWith('#EXT-X-ENDLIST')).toBe(true);
  });
  it('فهرست نامعتبر خطای فارسی می‌دهد', () => {
    expect(() => parsePlaylist('#EXTM3U\nseg_00000.ts')).toThrow('فهرست پخش نامعتبر است');
  });
  it('اعتبار مجوز', () => {
    expect(licenseValid('2999-01-01T00:00:00Z')).toBe(true);
    expect(licenseValid('2020-01-01T00:00:00Z')).toBe(false);
  });
  it('base64 رفت و برگشت (کلید ۱۶ بایتی و طول‌های ناجور)', () => {
    for (const n of [0, 1, 2, 3, 15, 16, 17, 255]) {
      const b = new Uint8Array(n).map((_, i) => (i * 37 + 11) & 255);
      expect(Array.from(base64ToBytes(bytesToBase64(b)))).toEqual(Array.from(b));
    }
    expect(bytesToBase64(new TextEncoder().encode('avajeh'))).toBe('YXZhamVo');
  });
});
