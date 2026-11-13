import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, ApiError, publicApi, tokens, TokenPair } from './api';

export interface Me { id: string; mobile: string; name: string | null; role: 'customer' | 'editor' | 'admin' }
interface State { me: Me | null; loading: boolean; loginWith: (p: TokenPair) => Promise<void>; logout: () => Promise<void> }
const Ctx = createContext<State | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    (async () => {
      const t = await tokens.load();
      if (!t.refresh) { setLoading(false); return; }
      try { setMe(await api<Me>('/me')); }
      catch (e) { if (e instanceof ApiError && e.status === 401) await tokens.clear(); }
      finally { setLoading(false); }
    })();
  }, []);
  const loginWith = useCallback(async (p: TokenPair) => { await tokens.set(p); setMe(await api<Me>('/me')); }, []);
  const logout = useCallback(async () => {
    const rt = await tokens.refresh();
    await tokens.clear(); setMe(null);
    if (rt) await publicApi('/auth/logout', { method: 'POST', body: JSON.stringify({ refreshToken: rt }) }).catch(() => undefined);
  }, []);
  return <Ctx.Provider value={{ me, loading, loginWith, logout }}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth باید داخل AuthProvider باشد');
  return v;
}
