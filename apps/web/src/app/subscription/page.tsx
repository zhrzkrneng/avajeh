import type { Metadata } from 'next';
import { getPlans } from '@/lib/server-api';

export const dynamic = 'force-dynamic';
import { PlanCards } from '@/components/PlanCards';

export const metadata: Metadata = { title: 'عضویت و اشتراک' };

export default async function SubscriptionPage() {
  const plans = await getPlans();
  return (
    <div className="container page">
      <section className="page-head">
        <span className="badge badge-violet">عضویت آواژه</span>
        <h1>هر ماه ۲۰ کتاب، بدون خرید جداگانه</h1>
        <p className="muted">همه‌ی فایل‌های آواژه پولی‌اند. اعضا هر ماه تا ۲۰ کتاب را با صوت و ویدیو دریافت می‌کنند؛ بقیه هر کتاب را جداگانه می‌خرند. سهمیه‌ی استفاده‌نشده به ماه بعد منتقل نمی‌شود.</p>
      </section>
      {plans ? <PlanCards plans={plans} /> : <div className="alert alert-error" role="alert">فهرست طرح‌ها الان در دسترس نیست؛ کمی بعد دوباره امتحان کنید.</div>}
    </div>
  );
}
