import Link from 'next/link';
import { getPlans } from '@/lib/server-api';
import { formatToman } from '@avajeh/shared';

export default async function HomePage() {
  const plans = await getPlans();
  const monthly = plans?.find((p) => p.months === 1);
  return (
    <div className="container home">
      <section className="hero-row">
        <div className="hero">
          <span className="badge badge-coral">به‌زودی</span>
          <h1>بشنو و ببین، هر جا که هستی</h1>
          <p>کتاب‌های صوتی فارسی با صدای گویندگان حرفه‌ای؛ هر کتاب در دو بسته: فقط صوتی، یا صوتی همراه ویدیو.</p>
          <div className="row">
            <Link href="/subscription" className="btn btn-hero">طرح‌های عضویت</Link>
            <Link href="/login" className="btn btn-hero-outline">ورود | ثبت‌نام</Link>
          </div>
        </div>
        <div className="hero-side">
          <Link href="/subscription" className="tile tile-coral">
            <h2>عضویت آواژه</h2>
            <span>{monthly ? `هر ماه ${'۲۰'} کتاب، از ماهانه ${formatToman(monthly.price)} تومان` : 'هر ماه ۲۰ کتاب با یک اشتراک'}</span>
          </Link>
          <div className="tile tile-teal">
            <h2>بسته‌ی صوتی + تصویری</h2>
            <span>کتاب‌هایی که ویدیو هم دارند</span>
          </div>
        </div>
      </section>

      <section className="stack">
        <h2 className="section-title">کتاب‌ها</h2>
        <div className="card empty">
          <p>فهرست کتاب‌ها پس از پیاده‌سازی پنل ادمین و بارگذاری اولین کتاب‌ها این‌جا نمایش داده می‌شود.</p>
        </div>
      </section>

      <section className="features">
        <div className="card"><h3>پرداخت امن</h3><p className="muted">درگاه بانکی دارای نماد اعتماد</p></div>
        <div className="card"><h3>دسترسی فوری</h3><p className="muted">صوت و ویدیو بلافاصله پس از پرداخت</p></div>
        <div className="card"><h3>دانلود امن</h3><p className="muted">دانلود رمزگذاری‌شده برای پخش آفلاین</p></div>
        <div className="card"><h3>همگام روی همه‌ی دستگاه‌ها</h3><p className="muted">از همان جایی که قطع کردی ادامه بده</p></div>
      </section>
    </div>
  );
}
