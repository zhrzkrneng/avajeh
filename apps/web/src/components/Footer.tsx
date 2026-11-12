import Link from 'next/link';

export function Footer() {
  return (
    <footer className="site-footer">
      <div className="container footer-grid">
        <div><span className="brand footer-brand">آواژه</span><p>فروشگاه اینترنتی کتاب صوتی</p></div>
        <div className="stack-sm"><strong>راهنما</strong><Link href="/subscription">عضویت و اشتراک</Link><span>راهنمای پخش و دانلود</span><span>قوانین و حریم خصوصی</span></div>
        <div className="stack-sm"><strong>آواژه</strong><span>درباره‌ی ما</span><span>تماس با ما</span><span>همکاری با ناشران و گویندگان</span></div>
        <div className="trust"><span>جای نماد اعتماد</span><span>جای نشان ساماندهی</span></div>
      </div>
    </footer>
  );
}
