import 'server-only';
import type { Category, Paged, PublicBook } from './types';

const API = process.env.API_INTERNAL_URL ?? process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';

export interface Plan { id: string; code: string; title: string; months: number; price: number; monthlyQuota: number }

async function get<T>(path: string, revalidate = 60): Promise<T | null> {
  try {
    const res = await fetch(`${API}${path}`, { next: { revalidate } });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

/** همه‌ی خواندن‌ها در صورت در دسترس نبودن API مقدار null برمی‌گردانند تا صفحه پیام مناسب نشان دهد. */
export const getPlans = () => get<Plan[]>('/subscription-plans', 300);
export const getCategories = () => get<Category[]>('/categories', 60);
export function getBooks(params: { q?: string; category?: string; page?: number; limit?: number; sort?: 'new' | 'bestselling'; discounted?: '1' } = {}) {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== '') sp.set(k, String(v));
  return get<Paged<PublicBook>>(`/books?${sp}`, 30);
}
/** میانگین و تعداد نظرهای تأییدشده (برای داده‌ی ساختاریافته) */
export async function getReviewSummary(slug: string) {
  const r = await get<{ summary: { count: number; average: number | null } }>(`/books/${encodeURIComponent(slug)}/reviews`, 300);
  return r?.summary ?? null;
}
export interface HomeBlock { kind: string; title: string }
/** ترتیب و عنوان بخش‌های صفحه‌ی اصلی (از پنل ادمین) */
export const getHomeBlocks = () => get<HomeBlock[]>('/home-blocks', 30);
export async function getBook(slug: string): Promise<PublicBook | null | 'not-found'> {
  try {
    const res = await fetch(`${API}/books/${encodeURIComponent(slug)}`, { next: { revalidate: 30 } });
    if (res.status === 404) return 'not-found';
    if (!res.ok) return null;
    return (await res.json()) as PublicBook;
  } catch {
    return null;
  }
}
