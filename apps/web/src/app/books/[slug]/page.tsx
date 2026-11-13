import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { formatDuration, formatSize } from '@avajeh/shared';
import { getBook } from '@/lib/server-api';
import { BookCover } from '@/components/BookCover';
import { PackagePicker } from '@/components/PackagePicker';
import { PreviewBox } from '@/components/PreviewBox';
import { Reviews } from '@/components/Reviews';

type Params = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const book = await getBook(decodeURIComponent((await params).slug));
  if (!book || book === 'not-found') return { title: 'کتاب' };
  return { title: `کتاب صوتی ${book.title}`, description: book.description?.slice(0, 160) ?? undefined };
}

export default async function BookPage({ params }: Params) {
  const book = await getBook(decodeURIComponent((await params).slug));
  if (book === 'not-found') notFound();
  if (!book) return <div className="container page"><div className="alert alert-error" role="alert">اطلاعات این کتاب الان در دسترس نیست؛ کمی بعد دوباره امتحان کنید.</div></div>;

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
