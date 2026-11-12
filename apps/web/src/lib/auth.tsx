'use client';
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, ApiError, publicApi, tokens, TokenPair } from './api';

export interface Me { id: string; mobile: string; name: string | null; role: 'customer' | 'editor' | 'admin' }

interface AuthState {
  me: Me | null;
  loading: boolean;
  loginWith: (pair: TokenPair) => Promise<Me>;
  logout: () => Promise<void>;
  setMe: (m: Me) => void;
}

const Ctx = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!tokens.refresh) { setLoading(false); return; }
    // فقط پاسخ «غیرمجاز» از سرور باعث خروج می‌شود؛ قطعی اینترنت کاربر را از حساب بیرون نمی‌کند
    const load = () => api<Me>('/me').then(setMe).catch((e) => { if (e instanceof ApiError && e.status === 401) tokens.clear(); }).finally(() => setLoading(false));
    load();
    const onOnline = () => { if (tokens.refresh) load(); };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, []);

  const loginWith = useCallback(async (pair: TokenPair) => {
    tokens.set(pair);
    const m = await api<Me>('/me');
    setMe(m);
    return m;
  }, []);

  const logout = useCallback(async () => {
    const rt = tokens.refresh;
    tokens.clear();
    setMe(null);
    if (rt) await publicApi('/auth/logout', { method: 'POST', body: JSON.stringify({ refreshToken: rt }) }).catch(() => undefined);
  }, []);

  return <Ctx.Provider value={{ me, loading, loginWith, logout, setMe }}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthState {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth باید داخل AuthProvider استفاده شود');
  return v;
}
