import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test, expect } from '@playwright/test';
import { apiLogin, FIXTURES, makeAdmin, MOBILES, saveState } from './helpers.ts';
import { API_URL } from '../env.mjs';

/** آماده‌سازی: مدیر و یک کتاب نمونه‌ی منتشرشده با صوت و ویدیو (پردازش واقعی ffmpeg و رمزگذاری). */
test('آماده‌سازی کتاب نمونه', async () => {
  test.setTimeout(180_000);
  await apiLogin(MOBILES.admin);
  makeAdmin(MOBILES.admin);
  const token = await apiLogin(MOBILES.admin); // توکن تازه با نقش مدیر
  const H = { Authorization: `Bearer ${token}` };
  const title = 'کتاب نمونه‌ی آزمون مرورگر';
  const b = await (await fetch(`${API_URL}/admin/books`, { method: 'POST', headers: { ...H, 'content-type': 'application/json' }, body: JSON.stringify({ title, authors: ['نویسنده‌ی نمونه'], narrators: ['گوینده‌ی نمونه'], priceAudio: 100000, priceBundle: 150000, discountPercent: 0, description: 'کتابی نمونه برای آزمون خودکار.' }) })).json();
  expect(b.id).toBeTruthy();
  const upload = async (kind: string, file: string, type: string) => {
    const f = new FormData(); f.append('file', new Blob([readFileSync(path.join(FIXTURES, file))], { type }), file);
    const r = await fetch(`${API_URL}/admin/books/${b.id}/${kind}`, { method: 'POST', headers: H, body: f });
    expect(r.ok, `${kind}: ${await r.clone().text()}`).toBe(true);
  };
  await upload('cover', 'cover.png', 'image/png');
  await upload('media/audio', 'sample.mp3', 'audio/mpeg');
  await upload('media/video', 'sample.mp4', 'video/mp4');
  await expect.poll(async () => {
    const d = await (await fetch(`${API_URL}/admin/books/${b.id}`, { headers: H })).json();
    return `${d.audio?.status},${d.video?.status}`;
  }, { timeout: 150_000, intervals: [1000] }).toBe('ready,ready');
  const p = await fetch(`${API_URL}/admin/books/${b.id}/publish`, { method: 'POST', headers: H });
  expect(p.ok).toBe(true);
  saveState({ bookId: b.id, slug: b.slug, title });
});
