'use client';

import { API_URL } from './config';
export { API_URL };

/** نشانه‌ی «احتمالاً وارد شده» (راز نیست)؛ فقط برای اینکه بازدیدکننده‌ی ناشناس درخواست بی‌فایده نفرستد */
const SESSION_HINT = 'avajeh.session';
/** کلیدهای نسخه‌ی قبلی (توکن در localStorage)؛ یک بار به کوکی منتقل و پاک می‌شوند */
const LEGACY_ACCESS = 'avajeh.access';
const LEGACY_REFRESH = 'avajeh.refresh';

export class ApiError extends Error {
  constructor(public status: number, message: string, public data?: Record<string, unknown>) { super(message); }
}

export interface TokenPair { accessToken: string; refreshToken?: string; expiresIn: number }

const ls = {
  get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* حالت خصوصی مرورگر */ } },
  del: (k: string) => { try { localStorage.removeItem(k); } catch { /* */ } },
};

let access: string | null = null;

/**
 * توکن‌ها:
 * - توکن دسترسی (۱۵ دقیقه) فقط در حافظه‌ی همین زبانه است و در localStorage نوشته نمی‌شود.
 * - توکن بازیابی در کوکی HttpOnly است و اسکریپت صفحه به آن دسترسی ندارد (مقاوم‌تر در برابر XSS).
 */
export const tokens = {
  get access() { return access; },
  get hasSession() { return ls.get(SESSION_HINT) === '1' || !!ls.get(LEGACY_REFRESH); },
  set(p: TokenPair) { access = p.accessToken; ls.set(SESSION_HINT, '1'); ls.del(LEGACY_ACCESS); ls.del(LEGACY_REFRESH); },
  clear() { access = null; ls.del(SESSION_HINT); ls.del(LEGACY_ACCESS); ls.del(LEGACY_REFRESH); },
};

async function raw<T>(path: string, init: RequestInit = {}, auth = false): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body) headers.set('Content-Type', 'application/json');
  if (auth && tokens.access) headers.set('Authorization', `Bearer ${tokens.access}`);
  // مسیرهای ورود: کوکی توکن بازیابی فرستاده و گرفته می‌شود؛ سربرگ سفارشی جلوی CSRF است
  const isAuth = path.startsWith('/auth/');
  if (isAuth) headers.set('X-Auth-Mode', 'cookie');
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, { ...init, headers, ...(isAuth ? { credentials: 'include' as const } : {}) });
  } catch {
    throw new ApiError(0, 'اتصال به سرور برقرار نشد؛ اینترنت خود را بررسی کنید');
  }
  if (res.status === 204) return undefined as T;
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, typeof body.message === 'string' ? body.message : 'خطایی رخ داد؛ دوباره تلاش کنید', body);
  return body as T;
}

let refreshing: Promise<boolean> | null = null;
/**
 * تازه کردن توکن دسترسی با کوکی. چون توکن بازیابی با هر بار استفاده عوض می‌شود و استفاده‌ی دوباره از توکن قدیمی
 * کل نشست را باطل می‌کند، زبانه‌های مختلف با قفل مرورگر (Web Locks) نوبتی تازه می‌کنند.
 * خطای شبکه کاربر را از حساب خارج نمی‌کند؛ فقط پاسخ ۴۰۱ از سرور.
 */
export async function tryRefresh(): Promise<boolean> {
  if (!tokens.hasSession) return false;
  const run = async () => {
    const legacy = ls.get(LEGACY_REFRESH);
    const p = await raw<TokenPair>('/auth/refresh', { method: 'POST', body: JSON.stringify(legacy ? { refreshToken: legacy } : {}) });
    tokens.set(p);
    return true;
  };
  const locks = typeof navigator !== 'undefined' ? (navigator as Navigator & { locks?: LockManager }).locks : undefined;
  if (!refreshing) {
    const job: Promise<boolean> = locks ? locks.request('avajeh-auth-refresh', run).then(async (v) => await v) : run();
    refreshing = job
      .catch((e) => { if (e instanceof ApiError && e.status === 401) tokens.clear(); return false; })
      .finally(() => { refreshing = null; });
  }
  return refreshing;
}

/** درخواست با توکن؛ در صورت انقضا یک بار توکن را تازه می‌کند. */
export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  try {
    return await raw<T>(path, init, true);
  } catch (e) {
    if (e instanceof ApiError && e.status === 401 && (await tryRefresh())) return raw<T>(path, init, true);
    throw e;
  }
}

export const publicApi = raw;
