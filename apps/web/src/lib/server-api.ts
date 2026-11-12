import 'server-only';

const API = process.env.API_INTERNAL_URL ?? process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';

export interface Plan { id: string; code: string; title: string; months: number; price: number; monthlyQuota: number }

/** خواندن طرح‌های اشتراک از API؛ اگر API در دسترس نباشد null برمی‌گرداند تا صفحه پیام مناسب نشان دهد. */
export async function getPlans(): Promise<Plan[] | null> {
  try {
    const res = await fetch(`${API}/subscription-plans`, { next: { revalidate: 300 } });
    if (!res.ok) return null;
    return (await res.json()) as Plan[];
  } catch {
    return null;
  }
}
