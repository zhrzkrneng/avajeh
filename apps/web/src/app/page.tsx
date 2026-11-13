import Link from 'next/link';

// همیشه با داده‌ی تازه رندر شود؛ پاسخ API خودش حداکثر ۳۰ ثانیه در حافظه‌ی موقت می‌ماند
export const dynamic = 'force-dynamic';
import { formatToman, toPersianDigits } from '@avajeh/shared';
import { getBooks, getCategories, getHomeBlocks, getPlans, type HomeBlock } from '@/lib/server-api';
import { BookGrid } from '@/components/BookCard';

/** اگر API بخش‌ها در دسترس نباشد، ترتیب پیش‌فرض نمایش داده می‌شود */
const DEFAULT_BLOCKS: HomeBlock[] = [
  { kind: 'hero', title: '' }, { kind: 'latest', title: 'تازه‌های آواژه' }, { kind: 'bestselling', title: 'پرفروش‌ها' },
  { kind: 'discounted', title: 'تخفیف‌دارها' }, { kind: 'categories', title: 'دسته‌بندی‌ها' }, { kind: 'features', title: '' },
];

/** صفحه‌ی اصلی: بخش‌ها به ترتیبی که مدیر در پنل تعیین کرده نمایش داده می‌شوند؛ ردیف بی‌کتاب نمایش داده نمی‌شود. */
export default async function HomePage() {
  const blocks = (await getHomeBlocks()) ?? DEFAULT_BLOCKS;
  const has = (k: string) => blocks.some((b) => b.kind === k);
  const [plans, latest, bestselling, discounted, categories] = await Promise.all([
    has('hero') ? getPlans() : null,
    has('latest') ? getBooks({ limit: 12 }) : null,
    has('bestselling') ? getBooks({ limit: 12, sort: 'bestselling' }) : null,
    has('discounted') ? getBooks({ limit: 12, discounted: '1' }) : null,
    has('categories') ? getCategories() : null,
  ]);
  const monthly = plans?.find((p) => p.months === 1);

  const render = (b: HomeBlock) => {
    switch (b.kind) {
      case 'hero': return (
        <section key="hero" className="hero-row">
          <div className="hero">
            <span className="badge badge-coral">کتاب صوتی و ویدیویی</span>
            <h1>بشنو و ببین، هر جا که هستی</h1>
            <p>کتاب‌های صوتی فارسی با صدای گویندگان حرفه‌ای؛ هر کتاب در دو بسته: فقط صوتی، یا صوتی همراه ویدیو.</p>
            <div className="row">
              <Link href="/search" className="btn btn-hero">مشاهده‌ی کتاب‌ها</Link>
              <Link href="/subscription" className="btn btn-hero-outline">طرح‌های عضویت</Link>
            </div>
          </div>
          <div className="hero-side">
            <Link href="/subscription" className="tile tile-coral">
              <h2>عضویت آواژه</h2>
              <span>{monthly ? `هر ماه ${toPersianDigits(monthly.monthlyQuota)} کتاب، از ماهانه ${formatToman(monthly.price)} تومان` : 'هر ماه ۲۰ کتاب با یک اشتراک'}</span>
            </Link>
            <Link href="/search" className="tile tile-teal">
              <h2>بسته‌ی صوتی + تصویری</h2>
              <span>کتاب‌هایی که ویدیو هم دارند</span>
            </Link>
          </div>
        </section>
      );
      case 'latest': return (
        <section key="latest" className="stack">
          <div className="row between"><h2 className="section-title">{b.title}</h2>{latest && latest.total > 12 && <Link href="/search" className="small strong">مشاهده‌ی همه</Link>}</div>
          {latest === null ? <div className="alert alert-error" role="alert">فهرست کتاب‌ها الان در دسترس نیست؛ کمی بعد دوباره امتحان کنید.</div>
            : latest.items.length === 0 ? <div className="card empty"><p>هنوز کتابی منتشر نشده است.</p></div>
            : <BookGrid books={latest.items} />}
        </section>
      );
      case 'bestselling': case 'discounted': {
        const list = b.kind === 'bestselling' ? bestselling : discounted;
        if (!list || list.items.length === 0) return null;
        return <section key={b.kind} className="stack"><h2 className="section-title">{b.title}</h2><BookGrid books={list.items} /></section>;
      }
      case 'categories': return categories && categories.length > 0 ? (
        <section key="categories" className="stack">
          <h2 className="section-title">{b.title}</h2>
          <div className="cat-tiles">{categories.map((c) => <Link key={c.id} href={`/search?category=${encodeURIComponent(c.slug)}`} className="cat-tile">{c.title}</Link>)}</div>
        </section>
      ) : null;
      case 'features': return (
        <section key="features" className="features">
          <div className="card"><h3>پرداخت امن</h3><p className="muted">درگاه بانکی دارای نماد اعتماد</p></div>
          <div className="card"><h3>دسترسی فوری</h3><p className="muted">صوت و ویدیو بلافاصله پس از پرداخت</p></div>
          <div className="card"><h3>دانلود امن</h3><p className="muted">دانلود رمزگذاری‌شده برای پخش آفلاین</p></div>
          <div className="card"><h3>همگام روی همه‌ی دستگاه‌ها</h3><p className="muted">از همان جایی که قطع کردی ادامه بده</p></div>
        </section>
      );
      default: return null;
    }
  };

  return (
    <div className="container home">
      {/* اگر بنر پنهان شده باشد، عنوان اصلی صفحه برای صفحه‌خوان‌ها حفظ می‌شود */}
      {!has('hero') && <h1 className="sr-only">آواژه — فروشگاه کتاب صوتی</h1>}
      {blocks.map(render)}
    </div>
  );
}
