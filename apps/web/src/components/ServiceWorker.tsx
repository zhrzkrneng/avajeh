'use client';
import { useEffect } from 'react';

/** ثبت سرویس‌ورکر برای دسترسی آفلاین به صفحه‌ی دانلودها (فقط در نسخه‌ی production). */
export function ServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV === 'production' && 'serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => undefined);
  }, []);
  return null;
}
