import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="container page">
      <div className="card empty stack">
        <h1 className="section-title">صفحه پیدا نشد</h1>
        <p>آدرسی که وارد کردید وجود ندارد یا این کتاب دیگر منتشر نمی‌شود.</p>
        <Link href="/" className="btn btn-primary">بازگشت به صفحه‌ی اصلی</Link>
      </div>
    </div>
  );
}
