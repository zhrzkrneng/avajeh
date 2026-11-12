'use client';

import { API_URL } from './config';
export { API_URL };

const ACCESS = 'avajeh.access';
const REFRESH = 'avajeh.refresh';

export class ApiError extends Error {
  constructor(public status: number, message: string, public data?: Record<string, unknown>) { super(message); }
}

export interface TokenPair { accessToken: string; refreshToken: string; expiresIn: number }

/**
 * نگهداری توکن‌ها. فاز ۱: localStorage.
 * برنامه‌ی بعدی (ثبت‌شده در docs/backend): انتقال توکن بازیابی به کوکی httpOnly برای مقاومت در برابر XSS.
 */
export const tokens = {
  get access() { try { return localStorage.getItem(ACCESS); } catch { return null; } },
  get refresh() { try { return localStorage.getItem(REFRESH); } catch { return null; } },
  set(p: TokenPair) { try { localStorage.setItem(ACCESS, p.accessToken); localStorage.setItem(REFRESH, p.refreshToken); } catch { /* حالت خصوصی مرورگر */ } },
  clear() { try { localStorage.removeItem(ACCESS); localStorage.removeItem(REFRESH); } catch { /* */ } },
};

async function raw<T>(path: string, init: RequestInit = {}, auth = false): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body) headers.set('Content-Type', 'application/json');
  if (auth && tokens.access) headers.set('Authorization', `Bearer ${tokens.access}`);
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, { ...init, headers });
  } catch {
    throw new ApiError(0, 'اتصال به سرور برقرار نشد؛ اینترنت خود را بررسی کنید');
  }
  if (res.status === 204) return undefined as T;
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, typeof body.message === 'string' ? body.message : 'خطایی رخ داد؛ دوباره تلاش کنید', body);
  return body as T;
}

let refreshing: Promise<boolean> | null = null;
export async function tryRefresh(): Promise<boolean> {
  const rt = tokens.refresh;
  if (!rt) return false;
  refreshing ??= raw<TokenPair>('/auth/refresh', { method: 'POST', body: JSON.stringify({ refreshToken: rt }) })
    .then((p) => { tokens.set(p); return true; })
    .catch((e) => { if (e instanceof ApiError && e.status === 401) tokens.clear(); return false; })
    .finally(() => { refreshing = null; });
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
