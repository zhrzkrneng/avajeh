import Link from 'next/link';
import { hasAbout, hasPartners } from '@/content/site-info';

/** پیوند «درباره» و «همکاری» فقط وقتی نمایش داده می‌شود که مالک اطلاعات آن را داده باشد (src/content/site-info.ts). */
export function Footer() {
  return (
    <footer className="site-footer">
      <div className="container footer-grid">
        <div><span className="brand footer-brand">آواژه</span><p>فروشگاه اینترنتی کتاب صوتی</p></div>
        <div className="stack-sm"><strong>راهنما</strong><Link href="/subscription">عضویت و اشتراک</Link><Link href="/help">راهنمای پخش و دانلود</Link><span>قوانین و حریم خصوصی</span></div>
        <div className="stack-sm"><strong>آواژه</strong>{hasAbout() ? <Link href="/about">درباره‌ی ما</Link> : <span>درباره‌ی ما</span>}<span>تماس با ما</span>{hasPartners() ? <Link href="/partners">همکاری با ناشران و گویندگان</Link> : <span>همکاری با ناشران و گویندگان</span>}</div>
        <div className="trust"><span>جای نماد اعتماد</span><span>جای نشان ساماندهی</span></div>
      </div>
    </footer>
  );
}
