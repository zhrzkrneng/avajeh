import Link from 'next/link';

export function Logo() {
  return (
    <Link href="/" className="logo" aria-label="آواژه، صفحه‌ی اصلی">
      <span className="logo-mark" aria-hidden="true">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round"><path d="M4 14v-2a8 8 0 0 1 16 0v2" /><rect x="3" y="14" width="4" height="6" rx="1.5" /><rect x="17" y="14" width="4" height="6" rx="1.5" /></svg>
      </span>
      <span className="brand logo-text">آواژه</span>
    </Link>
  );
}
