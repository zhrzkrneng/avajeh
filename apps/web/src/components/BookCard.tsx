import Link from 'next/link';
import { toPersianDigits } from '@avajeh/shared';
import type { PublicBook } from '@/lib/types';
import { BookCover } from './BookCover';
import { Price } from './Price';

export function BookCard({ book }: { book: PublicBook }) {
  return (
    <Link href={`/books/${encodeURIComponent(book.slug)}`} className="book-card">
      <div className="book-card-cover">
        <BookCover title={book.title} coverUrl={book.coverUrl} />
        {book.discountPercent > 0 && <span className="badge badge-coral off">{toPersianDigits(book.discountPercent)}٪ تخفیف</span>}
      </div>
      <strong className="book-card-title">{book.title}</strong>
      {book.narrators.length > 0 && <span className="muted small">گوینده: {book.narrators.join('، ')}</span>}
      <div className="row tight">
        {book.hasVideo && <span className="badge badge-teal small-badge">ویدیو دارد</span>}
      </div>
      <span className="small">از <Price price={book.priceAudio} final={book.finalPriceAudio} /></span>
    </Link>
  );
}

export function BookGrid({ books }: { books: PublicBook[] }) {
  return <div className="book-grid">{books.map((b) => <BookCard key={b.id} book={b} />)}</div>;
}
