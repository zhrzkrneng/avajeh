// داده‌ی نمونه برای اجرای محلی: حساب مدیر ۰۹۱۲۰۰۰۰۰۰۰ و دو کتاب نمونه (با برچسب «نمونه»).
// فقط در حالت نمایشی کار می‌کند (کد ورود در پاسخ می‌آید). اگر کتابی از قبل باشد، کاری نمی‌کند.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const API = 'http://api:4000/api/v1';
const ADMIN = '09120000000';
const j = async (r) => { const t = await r.text(); if (!r.ok) throw new Error(`${r.status} ${t}`); return t ? JSON.parse(t) : null; };
const post = (p, body, H = {}) => fetch(API + p, { method: 'POST', headers: { ...H, 'content-type': 'application/json' }, body: JSON.stringify(body) }).then(j);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const existing = await fetch(`${API}/books?limit=1`).then(j);
if (existing.total > 0) { console.log('کتاب از قبل هست؛ داده‌ی نمونه افزوده نشد.'); process.exit(0); }

// مدیر: نقش پیش از ورود داده می‌شود تا توکن از همان ابتدا نقش مدیر داشته باشد
execFileSync(process.execPath, ['dist/scripts/make-admin.js', ADMIN], { stdio: 'inherit' });
const otp = await post('/auth/otp/request', { mobile: ADMIN });
if (!otp.devCode) throw new Error('حالت نمایشی فعال نیست (DEMO_MODE)');
const { accessToken } = await post('/auth/otp/verify', { mobile: ADMIN, code: otp.devCode });
const H = { Authorization: `Bearer ${accessToken}` };

const cats = {};
for (const title of ['رمان و داستان', 'روانشناسی']) cats[title] = (await post('/admin/categories', { title }, H)).id;

const upload = async (id, kind, file, type) => {
  const f = new FormData(); f.append('file', new Blob([readFileSync(`/fixtures/${file}`)], { type }), file);
  await fetch(`${API}/admin/books/${id}/${kind}`, { method: 'POST', headers: H, body: f }).then(j);
};
const books = [
  { title: 'کتاب نمونه‌ی اول (نمونه)', authors: ['نویسنده‌ی نمونه'], narrators: ['گوینده‌ی نمونه'], publisherName: 'نشر نمونه', priceAudio: 100000, priceBundle: 150000, discountPercent: 20, categoryId: cats['رمان و داستان'], description: 'این کتاب فقط برای نمایش آواژه روی رایانه‌ی شماست (داده‌ی نمونه). صوت و ویدیوی آن چند ثانیه است.', video: true },
  { title: 'کتاب نمونه‌ی دوم (نمونه)', authors: ['نویسنده‌ی دوم'], narrators: ['گوینده‌ی دوم'], publisherName: 'نشر نمونه', priceAudio: 90000, priceBundle: null, discountPercent: 0, categoryId: cats['روانشناسی'], description: 'کتاب نمونه‌ی فقط صوتی (داده‌ی نمونه).', video: false },
];
for (const { video, ...b } of books) {
  const created = await post('/admin/books', b, H);
  await upload(created.id, 'cover', 'cover.png', 'image/png');
  await upload(created.id, 'media/audio', 'sample.mp3', 'audio/mpeg');
  if (video) await upload(created.id, 'media/video', 'sample.mp4', 'video/mp4');
  for (let i = 0; i < 120; i++) {
    const d = await fetch(`${API}/admin/books/${created.id}`, { headers: H }).then(j);
    const st = [d.audio?.status, video ? d.video?.status : 'ready'];
    if (st.every((s) => s === 'ready')) break;
    if (st.includes('failed')) throw new Error(`پردازش ${b.title} ناموفق بود`);
    await sleep(1000);
  }
  await post(`/admin/books/${created.id}/publish`, {}, H);
  console.log(`منتشر شد: ${b.title}`);
}
console.log(`آماده است. مدیر: ${ADMIN} (کد ورود روی صفحه نمایش داده می‌شود)`);
