'use client';
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api } from './api';
import { useAuth } from './auth';

export interface CartLine { bookId: string; slug: string; title: string; coverUrl: string | null; package: 'audio' | 'bundle'; kind: 'audio' | 'bundle' | 'upgrade'; price: number }
export interface CartView { items: CartLine[]; removed: { title: string; reason: string }[]; subtotal: number }

const Ctx = createContext<{ count: number; refresh: () => Promise<CartView | null>; setFrom: (c: CartView) => void } | null>(null);

export function CartProvider({ children }: { children: React.ReactNode }) {
  const { me } = useAuth();
  const [count, setCount] = useState(0);
  const refresh = useCallback(async () => {
    if (!me) { setCount(0); return null; }
    try { const c = await api<CartView>('/cart'); setCount(c.items.length); return c; } catch { return null; }
  }, [me]);
  useEffect(() => { refresh(); }, [refresh]);
  const setFrom = useCallback((c: CartView) => setCount(c.items.length), []);
  return <Ctx.Provider value={{ count, refresh, setFrom }}>{children}</Ctx.Provider>;
}

export function useCart() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useCart باید داخل CartProvider باشد');
  return v;
}
