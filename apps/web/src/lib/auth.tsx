'use client';
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, publicApi, tokens, TokenPair } from './api';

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
    api<Me>('/me').then(setMe).catch(() => tokens.clear()).finally(() => setLoading(false));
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
