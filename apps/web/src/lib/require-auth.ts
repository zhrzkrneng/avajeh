'use client';
import { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from './auth';

/** اگر کاربر وارد نشده باشد، به ورود هدایت می‌شود و پس از ورود به همین صفحه برمی‌گردد. */
export function useRequireAuth() {
  const auth = useAuth();
  const router = useRouter();
  const path = usePathname();
  useEffect(() => {
    if (!auth.loading && !auth.me) router.replace(`/login?next=${encodeURIComponent(path + (typeof window !== 'undefined' ? window.location.search : ''))}`);
  }, [auth.loading, auth.me, router, path]);
  return auth;
}
