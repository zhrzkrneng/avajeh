import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { formatDuration, formatSize } from '@avajeh/shared';
import { getBook, getReviewSummary } from '@/lib/server-api';
import { SITE_URL } from '@/lib/config';
import { assetUrl } from '@/lib/asset';
import type { PublicBook } from '@/lib/types';
import { BookCover } from '@/components/BookCover';
import { PackagePicker } from '@/components/PackagePicker';
import { PreviewBox } from '@/components/PreviewBox';
import { Reviews } from '@/components/Reviews';

type Params = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const book = await getBook(decodeURIComponent((await params).slug));
  if (!book || book === 'not-found') return { title: 'کتاب' };
  const url = `${SITE_URL}/books/${encodeURIComponent(book.slug)}`;
  const description = book.description?.slice(0, 160) || `کتاب صوتی ${book.title}${book.narrators.length ? ` با صدای ${book.narrators.join('، ')}` : ''} در آواژه`;
  const image = assetUrl(book.coverUrl);
  return {
    title: `کتاب صوتی ${book.title}`, description,
    alternates: { canonical: url },
    openGraph: { type: 'book', url, title: `کتاب صوتی ${book.title}`, description, locale: 'fa_IR', siteName: 'آواژه', ...(image ? { images: [{ url: image }] } : {}) },
  };
}

/** ثانیه به مدت ISO 8601 (مثلاً PT1H20M) */
const isoDuration = (s: number) => `PT${Math.floor(s / 3600) ? `${Math.floor(s / 3600)}H` : ''}${Math.floor((s % 3600) / 60)}M${s % 60}S`;

/**
 * داده‌ی ساختاریافته‌ی schema.org برای موتورهای جستجو: Audiobook (زیرنوع Book و AudioObject) با گوینده در readBy،
 * قیمت به ریال (IRR = تومان × ۱۰) و امتیاز فقط از نظرهای تأییدشده‌ای که در همین صفحه دیده می‌شوند.
 */
function jsonLd(book: PublicBook, rating: { count: number; average: number | null } | null) {
  const person = (name: string) => ({ '@type': 'Person', name });
  const data: Record<string, unknown> = {
    '@context': 'https://schema.org', '@type': 'Audiobook',
    name: book.title, url: `${SITE_URL}/books/${encodeURIComponent(book.slug)}`, inLanguage: 'fa',
    ...(book.description ? { description: book.description.slice(0, 500) } : {}),
    ...(assetUrl(book.coverUrl) ? { image: assetUrl(book.coverUrl) } : {}),
    ...(book.authors.length ? { author: book.authors.map(person) } : {}),
    ...(book.narrators.length ? { readBy: book.narrators.map(person) } : {}),
    ...(book.translators.length ? { translator: book.translators.map(person) } : {}),
    ...(book.publisher ? { publisher: { '@type': 'Organization', name: book.publisher } } : {}),
    ...(book.audio?.durationSeconds ? { duration: isoDuration(book.audio.durationSeconds) } : {}),
    offers: { '@type': 'Offer', price: book.finalPriceAudio * 10, priceCurrency: 'IRR', availability: 'https://schema.org/InStock', url: `${SITE_URL}/books/${encodeURIComponent(book.slug)}` },
  };
  if (rating && rating.count > 0 && rating.average != null) data.aggregateRating = { '@type': 'AggregateRating', ratingValue: rating.average, ratingCount: rating.count, bestRating: 5, worstRating: 1 };
  // جلوگیری از بسته شدن تگ script با متن کتاب
  return JSON.stringify(data).replace(/</g, '\\u003c');
}

export default async function BookPage({ params }: Params) {
  const book = await getBook(decodeURIComponent((await params).slug));
  if (book === 'not-found') notFound();
  if (!book) return <div className="container page"><div className="alert alert-error" role="alert">اطلاعات این کتاب الان در دسترس نیست؛ کمی بعد دوباره امتحان کنید.</div></div>;
  const rating = await getReviewSummary(book.slug);

  const facts: [string, string][] = [
    ['نویسنده', book.authors.join('، ') || '—'],
    ['گوینده', book.narrators.join('، ') || '—'],
    ...(book.translators.length ? [['مترجم', book.translators.join('، ')] as [string, string]] : []),
    ...(book.publisher ? [['ناشر', book.publisher] as [string, string]] : []),
    ['فایل صوتی', book.audio ? `${formatDuration(book.audio.durationSeconds)} · ${formatSize(book.audio.sizeBytes)}` : '—'],
    ...(book.video ? [['فایل ویدیو', `${formatDuration(book.video.durationSeconds)}${book.video.quality ? ` · ${book.video.quality}` : ''}`] as [string, string]] : []),
  ];

  return (
    <div className="container page">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(book, rating) }} />
      <nav aria-label="مسیر" className="crumbs small">
        <Link href="/">خانه</Link><span aria-hidden="true">/</span>
        {book.category && <><Link href={`/search?category=${encodeURIComponent(book.category.slug)}`}>{book.category.title}</Link><span aria-hidden="true">/</span></>}
        <span>{book.title}</span>
      </nav>
      <section className="book-top">
        <div className="book-cover-col">
          <BookCover title={book.title} coverUrl={book.coverUrl} size="lg" />
          <PreviewBox slug={book.slug} audio={!!book.audio?.hasPreview} video={!!book.video?.hasPreview} audioSeconds={Math.min(book.previewAudioSeconds, book.audio?.durationSeconds ?? Infinity)} videoSeconds={Math.min(book.previewVideoSeconds, book.video?.durationSeconds ?? Infinity)} />
        </div>
        <div className="book-info">
          <div className="row tight">
            <span className="badge badge-violet">کتاب صوتی</span>
            {book.hasVideo && <span className="badge badge-teal">ویدیو دارد</span>}
          </div>
          <h1 className="book-title">کتاب صوتی {book.title}</h1>
          <dl className="facts">{facts.map(([k, v]) => <div key={k} className="fact"><dt className="muted">{k}</dt><dd>{v}</dd></div>)}</dl>
        </div>
        <PackagePicker bookId={book.id} slug={book.slug} priceAudio={book.priceAudio} finalPriceAudio={book.finalPriceAudio} priceBundle={book.priceBundle} finalPriceBundle={book.finalPriceBundle} />
      </section>
      <section className="card stack">
        <h2 className="h-sub">درباره‌ی کتاب</h2>
        {book.description ? <p className="prose">{book.description}</p> : <p className="muted">معرفی این کتاب هنوز وارد نشده است.</p>}
      </section>
      <Reviews bookId={book.id} slug={book.slug} />
    </div>
  );
}
