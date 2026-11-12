import { formatToman, toPersianDigits } from '@avajeh/shared';
import type { Plan } from '@/lib/server-api';

/** کارت‌های طرح اشتراک؛ صرفه‌جویی نسبت به پرداخت ماه‌به‌ماه از روی قیمت واقعی طرح یک‌ماهه محاسبه می‌شود. */
export function PlanCards({ plans }: { plans: Plan[] }) {
  const monthly = plans.find((p) => p.months === 1);
  const best = [...plans].sort((a, b) => a.price / a.months - b.price / b.months)[0];
  return (
    <div className="plans">
      {plans.map((p) => {
        const perMonth = Math.round(p.price / p.months);
        const saving = monthly && p.months > 1 ? monthly.price * p.months - p.price : 0;
        const isBest = plans.length > 1 && p.id === best?.id;
        return (
          <article key={p.id} className={`card plan ${isBest ? 'plan-best' : ''}`}>
            {isBest && <span className="plan-flag">به‌صرفه‌ترین</span>}
            <h3>{p.title}</h3>
            <p className="plan-price"><strong>{formatToman(p.price)}</strong> <span className="muted">تومان</span></p>
            <p className="muted">{p.months > 1 ? `معادل ماهانه ${formatToman(perMonth)} تومان` : 'پرداخت ماهانه'}</p>
            {saving > 0 && <p className="saving">{formatToman(saving)} تومان صرفه‌جویی</p>}
            <ul>
              <li>دریافت {toPersianDigits(p.monthlyQuota)} کتاب در هر ماه</li>
              <li>صوت و ویدیو هر کتاب با هم</li>
              <li>دانلود رمزگذاری‌شده در سایت و اپ</li>
            </ul>
            <button className={`btn btn-block ${isBest ? 'btn-primary' : 'btn-outline'}`} disabled title="پرداخت در گام بعدی پیاده‌سازی می‌شود">خرید اشتراک</button>
          </article>
        );
      })}
    </div>
  );
}
