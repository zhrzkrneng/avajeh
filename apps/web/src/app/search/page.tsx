import type { Metadata } from 'next';
import Link from 'next/link';
import { toPersianDigits } from '@avajeh/shared';
import { getBooks, getCategories } from '@/lib/server-api';
import { BookGrid } from '@/components/BookCard';

export const metadata: Metadata = { title: 'کتاب‌ها' };

export default async function SearchPage({ searchParams }: { searchParams: Promise<{ q?: string; category?: string; page?: string }> }) {
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page) || 1);
  const [result, categories] = await Promise.all([getBooks({ q: sp.q, category: sp.category, page, limit: 24 }), getCategories()]);
  const cat = categories?.find((c) => c.slug === sp.category);
  const pages = result ? Math.ceil(result.total / result.limit) : 0;
  const href = (p: number) => `/search?${new URLSearchParams({ ...(sp.q ? { q: sp.q } : {}), ...(sp.category ? { category: sp.category } : {}), page: String(p) })}`;
  return (
    <div className="container page">
      <div className="stack">
        <h1 className="section-title">{sp.q ? `نتیجه‌ی جستجوی «${sp.q}»` : cat ? cat.title : 'همه‌ی کتاب‌ها'}</h1>
        {result && <p className="muted">{toPersianDigits(result.total)} کتاب</p>}
      </div>
      {categories && categories.length > 0 && (
        <nav className="chips" aria-label="دسته‌ها">
          <Link href="/search" className={`chip ${!sp.category ? 'on' : ''}`}>همه</Link>
          {categories.map((c) => <Link key={c.id} href={`/search?category=${encodeURIComponent(c.slug)}`} className={`chip ${sp.category === c.slug ? 'on' : ''}`}>{c.title}</Link>)}
        </nav>
      )}
      {result === null ? <div className="alert alert-error" role="alert">جستجو الان در دسترس نیست؛ کمی بعد دوباره امتحان کنید.</div>
        : result.items.length === 0 ? <div className="card empty"><p>کتابی پیدا نشد.</p></div>
        : <BookGrid books={result.items} />}
      {pages > 1 && (
        <nav className="row pager" aria-label="صفحه‌ها">
          {page > 1 && <Link href={href(page - 1)} className="btn btn-ghost">صفحه‌ی قبل</Link>}
          <span className="muted">صفحه‌ی {toPersianDigits(page)} از {toPersianDigits(pages)}</span>
          {page < pages && <Link href={href(page + 1)} className="btn btn-ghost">صفحه‌ی بعد</Link>}
        </nav>
      )}
    </div>
  );
}
