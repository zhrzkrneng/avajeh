/* سرویس‌ورکر آواژه: فقط برای باز شدن صفحه‌ی «دانلودها» بدون اینترنت.
   - صفحه‌ی /downloads: اول شبکه، در نبود شبکه نسخه‌ی ذخیره‌شده
   - فایل‌های ثابت Next (_next/static) و فونت‌ها: اول حافظه (نام‌ها هش دارند و تغییر نمی‌کنند)
   هیچ پاسخ API یا فایل صوتی/تصویری در این حافظه ذخیره نمی‌شود. */
const CACHE = 'avajeh-shell-v2';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/_next/static/')) {
    e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request).then((res) => { if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); } return res; })));
    return;
  }
  if (e.request.mode === 'navigate' && url.pathname === '/downloads') {
    e.respondWith(fetch(e.request).then((res) => { if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put('/downloads', copy)); } return res; }).catch(() => caches.match('/downloads')));
  }
});
