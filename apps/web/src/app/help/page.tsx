import type { Metadata } from 'next';
import Link from 'next/link';
import { toPersianDigits } from '@avajeh/shared';
import { getPlans } from '@/lib/server-api';

export const metadata: Metadata = { title: 'راهنمای پخش و دانلود', description: 'پاسخ پرسش‌های رایج درباره‌ی خرید، اشتراک، پخش و دانلود رمزگذاری‌شده در آواژه.', alternates: { canonical: '/help' } };
export const dynamic = 'force-dynamic';

const API = process.env.API_INTERNAL_URL ?? process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';
async function publicConfig(): Promise<{ maxDownloadDevices: number; offlineLicenseDays: number } | null> {
  try { const r = await fetch(`${API}/public-config`, { next: { revalidate: 300 } }); return r.ok ? r.json() : null; } catch { return null; }
}

interface QA { q: string; a: React.ReactNode; text: string }

/** راهنما: همه‌ی عددها (سهمیه، سقف دستگاه، مدت مجوز آفلاین) از تنظیمات واقعی سرور خوانده می‌شوند. */
export default async function HelpPage() {
  const [plans, cfg] = await Promise.all([getPlans(), publicConfig()]);
  const quota = plans?.find((p) => p.months === 1)?.monthlyQuota ?? plans?.[0]?.monthlyQuota;
  const fa = (n: number | undefined) => (n == null ? '' : toPersianDigits(n));
  const devices = cfg ? `حداکثر روی ${fa(cfg.maxDownloadDevices)} دستگاه` : 'روی تعداد محدودی دستگاه';
  const days = cfg ? `هر ${fa(cfg.offlineLicenseDays)} روز` : 'هر چند هفته';
  const quotaText = quota ? `هر ماه تا ${fa(quota)} کتاب` : 'هر ماه تعدادی کتاب';

  const sections: { id: string; title: string; items: QA[] }[] = [
    { id: 'buy', title: 'خرید و بسته‌ها', items: [
      { q: 'فرق «فقط صوتی» و «صوتی + تصویری» چیست؟', text: 'بسته‌ی فقط صوتی فقط صوت را باز می‌کند و صوتی + تصویری هر دو را. با پرداخت مابه‌التفاوت می‌توان ارتقا داد.', a: <>هر کتاب یک فایل صوتی و (اگر داشته باشد) یک ویدیو دارد. بسته‌ی «فقط صوتی» فقط صوت را باز می‌کند و «صوتی + تصویری» هر دو را. اگر نسخه‌ی صوتی را خریده‌اید، از صفحه‌ی کتاب می‌توانید با پرداخت مابه‌التفاوت ارتقا دهید.</> },
      { q: 'پیش از خرید می‌توانم بشنوم؟', text: 'بله؛ هر کتاب پیش‌نمایش کوتاه رایگان دارد.', a: <>بله؛ هر کتاب در صفحه‌ی خودش پیش‌نمایش کوتاه رایگان صوت (و ویدیو، اگر داشته باشد) دارد.</> },
      { q: 'کتاب خریده‌شده تا کی در دسترس است؟', text: 'کتاب خریده‌شده در کتابخانه‌ی شما می‌ماند.', a: <>کتابی که می‌خرید در «<Link href="/library">کتابخانه‌ی من</Link>» می‌ماند و هر زمان می‌توانید آن را پخش کنید.</> },
    ] },
    { id: 'sub', title: 'اشتراک ماهانه', items: [
      { q: 'با اشتراک چند کتاب می‌گیرم؟', text: `${quotaText}، هر کدام با صوت و ویدیو؛ سهمیه به ماه بعد منتقل نمی‌شود.`, a: <>{quotaText}، هر کدام با صوت و ویدیو. سهمیه‌ی استفاده‌نشده‌ی هر ماه به ماه بعد منتقل نمی‌شود. کتاب‌هایی که با اشتراک دریافت کرده‌اید تا پایان اشتراک در دسترس‌اند. <Link href="/subscription">طرح‌های اشتراک</Link></> },
      { q: 'اشتراک خودکار تمدید می‌شود؟', text: 'خیر؛ هر خرید یک‌باره است و بدون اجازه‌ی شما برداشتی انجام نمی‌شود.', a: <>خیر؛ هر خرید اشتراک یک‌باره است و بدون اجازه‌ی شما مبلغی برداشت نمی‌شود. خرید دوباره، اشتراک را از پایان دوره‌ی فعلی تمدید می‌کند.</> },
    ] },
    { id: 'play', title: 'پخش', items: [
      { q: 'می‌توانم از همان جایی که قطع کردم ادامه بدهم؟', text: 'بله؛ محل توقف بین سایت و اپ همگام می‌شود.', a: <>بله؛ محل توقف ذخیره می‌شود و بین سایت و اپ همگام است.</> },
      { q: 'چرا روی ویدیو بخشی از شماره‌ی من دیده می‌شود؟', text: 'برای جلوگیری از انتشار غیرمجاز، بخشی از شماره‌ی خریدار روی ویدیو جابه‌جا می‌شود.', a: <>برای جلوگیری از انتشار غیرمجاز، بخشی از شماره‌ی خریدار (نیمه‌پوشیده) روی ویدیو نمایش داده و هر چند ثانیه جابه‌جا می‌شود.</> },
    ] },
    { id: 'offline', title: 'دانلود و پخش بدون اینترنت', items: [
      { q: 'فایل را می‌توانم دانلود کنم و جای دیگری پخش کنم؟', text: `دانلود فقط رمزگذاری‌شده و فقط درون سایت و اپ آواژه پخش می‌شود؛ ${devices}.`, a: <>دانلود فقط به‌صورت <strong>رمزگذاری‌شده</strong> انجام می‌شود و فایل فقط درون سایت و اپ آواژه پخش می‌شود؛ {devices}. مدیریت دستگاه‌ها در «<Link href="/downloads">دانلودها و دستگاه‌ها</Link>».</> },
      { q: 'بدون اینترنت تا کی می‌توانم گوش بدهم؟', text: `مجوز پخش آفلاین ${days} با یک بار اتصال به اینترنت تمدید می‌شود.`, a: <>مجوز پخش آفلاین {days} با یک بار اتصال به اینترنت تمدید می‌شود.</> },
    ] },
    { id: 'pay', title: 'مشکل پرداخت', items: [
      { q: 'مبلغ کم شد ولی کتاب اضافه نشد', text: 'اگر پرداخت تأیید نشده باشد، بانک مبلغ را برمی‌گرداند؛ وگرنه با کد پیگیری با پشتیبانی تماس بگیرید.', a: <>اگر پرداخت تأیید نشده باشد، بانک مبلغ را به حسابتان برمی‌گرداند. اگر برنگشت، کد پیگیری را از «<Link href="/orders">خریدها و فاکتورها</Link>» بردارید و با پشتیبانی تماس بگیرید.</> },
    ] },
  ];
  // داده‌ی ساختاریافته‌ی پرسش‌های رایج برای موتورهای جستجو
  const faq = { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: sections.flatMap((s) => s.items.map((i) => ({ '@type': 'Question', name: i.q, acceptedAnswer: { '@type': 'Answer', text: i.text } }))) };

  return (
    <div className="container page stack">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faq).replace(/</g, '\\u003c') }} />
      <div><h1 className="section-title" style={{ fontSize: 38 }}>راهنمای پخش و دانلود</h1><p className="muted">پاسخ پرسش‌های رایج درباره‌ی خرید، پخش، دانلود و اشتراک</p></div>
      <div className="info-grid">
        <nav aria-label="موضوع‌ها" className="card stack-sm info-toc"><strong>موضوع‌ها</strong>{sections.map((s) => <a key={s.id} href={`#${s.id}`}>{s.title}</a>)}</nav>
        <div className="stack info-body">
          {sections.map((s) => (
            <section key={s.id} id={s.id} className="stack-sm" aria-labelledby={`${s.id}-h`}>
              <h2 id={`${s.id}-h`} className="h-sub">{s.title}</h2>
              {s.items.map((i, k) => <details key={k} className="faq"><summary>{i.q}</summary><div className="prose">{i.a}</div></details>)}
            </section>
          ))}
          <div className="alert alert-info">پاسخ پرسشتان را پیدا نکردید؟ با پشتیبانی تماس بگیرید.</div>
        </div>
      </div>
    </div>
  );
}
