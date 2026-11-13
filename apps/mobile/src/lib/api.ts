import { API_URL } from './config';
import { secure } from './secure';

export class ApiError extends Error {
  constructor(public status: number, message: string, public data?: Record<string, unknown>) { super(message); }
}
export interface TokenPair { accessToken: string; refreshToken: string; expiresIn: number }

const ACCESS = 'avajeh.access';
const REFRESH = 'avajeh.refresh';
let access: string | null = null;

export const tokens = {
  async load() { access = await secure.get(ACCESS); return { access, refresh: await secure.get(REFRESH) }; },
  async set(p: TokenPair) { access = p.accessToken; await secure.set(ACCESS, p.accessToken); await secure.set(REFRESH, p.refreshToken); },
  async clear() { access = null; await secure.del(ACCESS); await secure.del(REFRESH); },
  refresh: () => secure.get(REFRESH),
};

async function raw<T>(path: string, init: RequestInit = {}, auth = false): Promise<T> {
  const headers: Record<string, string> = { ...(init.headers as Record<string, string>) };
  if (init.body) headers['Content-Type'] = 'application/json';
  if (auth && access) headers.Authorization = `Bearer ${access}`;
  let res: Response;
  try { res = await fetch(`${API_URL}${path}`, { ...init, headers }); }
  catch { throw new ApiError(0, 'اتصال به سرور برقرار نشد؛ اینترنت را بررسی کنید'); }
  if (res.status === 204) return undefined as T;
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, typeof body.message === 'string' ? body.message : 'خطایی رخ داد؛ دوباره تلاش کنید', body);
  return body as T;
}

let refreshing: Promise<boolean> | null = null;
async function tryRefresh(): Promise<boolean> {
  const rt = await tokens.refresh();
  if (!rt) return false;
  refreshing ??= raw<TokenPair>('/auth/refresh', { method: 'POST', body: JSON.stringify({ refreshToken: rt }) })
    .then(async (p) => { await tokens.set(p); return true; })
    .catch(async (e) => { if (e instanceof ApiError && e.status === 401) await tokens.clear(); return false; })
    .finally(() => { refreshing = null; });
  return refreshing;
}

/** درخواست با توکن؛ در صورت انقضا یک بار تازه می‌کند. قطعی شبکه کاربر را از حساب خارج نمی‌کند. */
export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  try { return await raw<T>(path, init, true); }
  catch (e) {
    if (e instanceof ApiError && e.status === 401 && (await tryRefresh())) return raw<T>(path, init, true);
    throw e;
  }
}
export const publicApi = raw;
