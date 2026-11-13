import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { toPersianDigits } from '@avajeh/shared';
import { hasPartners, SITE_INFO } from '@/content/site-info';

export const metadata: Metadata = { title: 'همکاری با ناشران و گویندگان', description: 'انتشار امن کتاب صوتی و ویدیویی در آواژه.', alternates: { canonical: '/partners' } };

/** همکاری با ناشران و گویندگان: تا راه تماس همکاری داده نشده، صفحه منتشر نمی‌شود. بخش‌های بی‌مقدار پنهان‌اند. */
export default function PartnersPage() {
  if (!hasPartners()) notFound();
  const I = SITE_INFO;
  return (
    <div className="container page stack">
      <div className="partner-hero"><h1 style={{ margin: 0, fontSize: 38 }}>همکاری با ناشران و گویندگان</h1><p>کتاب‌های صوتی و ویدیویی‌تان را با امنیت و در دسترس خوانندگان فارسی‌زبان منتشر کنید.</p></div>
      <div className="three">
        <div className="card stack-sm"><strong>محافظت از اثر</strong><span className="muted small">پخش و دانلود فقط رمزگذاری‌شده؛ واترمارک شماره‌ی خریدار روی ویدیو؛ سقف دستگاه برای هر حساب</span></div>
        <div className="card stack-sm"><strong>دو مدل فروش</strong><span className="muted small">فروش تکی (فقط صوتی / صوتی + تصویری) و دریافت با اشتراک ماهانه</span></div>
        <div className="card stack-sm"><strong>گزارش فروش</strong><span className="muted small">{I.partnerReporting ?? 'فروش و دریافت‌ها به تفکیک کتاب'}</span></div>
      </div>
      <section className="card stack-sm prose">
        <h2 className="h-sub">شرایط همکاری</h2>
        {I.partnerShare && <p>سهم ناشر و گوینده: {I.partnerShare}</p>}
        <p>فرمت فایل‌ها: صوت MP3 یا M4A و ویدیو MP4؛ تبدیل و رمزگذاری را آواژه انجام می‌دهد.</p>
        {I.partnerPublishTime && <p>زمان انتشار پس از دریافت فایل‌ها: {I.partnerPublishTime}</p>}
      </section>
      <section className="alert alert-info stack-sm">
        <strong>برای همکاری با ما تماس بگیرید</strong>
        <span>{I.partnerEmail && <>ایمیل: <a href={`mailto:${I.partnerEmail}`} dir="ltr">{I.partnerEmail}</a></>}{I.partnerEmail && I.partnerPhone && ' · '}{I.partnerPhone && <>تلفن: <a href={`tel:${I.partnerPhone}`} dir="ltr">{toPersianDigits(I.partnerPhone)}</a></>}</span>
      </section>
    </div>
  );
}
