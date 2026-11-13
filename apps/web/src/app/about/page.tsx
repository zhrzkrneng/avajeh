import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { hasAbout, SITE_INFO } from '@/content/site-info';

export const metadata: Metadata = { title: 'درباره‌ی آواژه', alternates: { canonical: '/about' } };

/** درباره‌ی آواژه: تا مالک متن را نداده، صفحه منتشر نمی‌شود (۴۰۴). متن در src/content/site-info.ts */
export default function AboutPage() {
  if (!hasAbout()) notFound();
  return (
    <div className="container page stack">
      <h1 className="section-title" style={{ fontSize: 38 }}>درباره‌ی آواژه</h1>
      <div className="dash-grid">
        <section className="card stack prose">
          <p>آواژه فروشگاه اینترنتی کتاب صوتی و ویدیویی فارسی است. هر کتاب را می‌توانید جداگانه بخرید یا با عضویت ماهانه هر ماه کتاب‌های بیشتری بشنوید و ببینید.</p>
          {SITE_INFO.aboutStory!.map((p, i) => <p key={i}>{p}</p>)}
          {SITE_INFO.aboutTeam && <p>{SITE_INFO.aboutTeam}</p>}
        </section>
        <div className="stack-sm">
          {[['فقط دیجیتال', 'بدون ارسال؛ دسترسی بلافاصله پس از پرداخت'], ['حق ناشر و گوینده محفوظ', 'پخش و دانلود رمزگذاری‌شده'], ['همه‌جا', 'وب‌سایت، اندروید و iOS، با ادامه از همان‌جا']].map(([t, s]) => (
            <div key={t} className="card stack-sm"><strong>{t}</strong><span className="muted small">{s}</span></div>
          ))}
          {(SITE_INFO.legalName || SITE_INFO.registrationNo) && <div className="card muted small">{SITE_INFO.legalName && <>نام حقوقی: {SITE_INFO.legalName}</>}{SITE_INFO.registrationNo && <> · شماره‌ی ثبت: {SITE_INFO.registrationNo}</>}</div>}
        </div>
      </div>
    </div>
  );
}
