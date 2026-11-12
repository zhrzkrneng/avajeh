'use client';
import { useRouter } from 'next/navigation';
import { BookForm } from '@/components/admin/BookForm';

export default function NewBookPage() {
  const router = useRouter();
  return (
    <div className="stack">
      <h1 className="section-title">افزودن کتاب</h1>
      <p className="muted">ابتدا مشخصات را ذخیره کنید؛ سپس جلد، فایل صوتی و ویدیو را بارگذاری و کتاب را منتشر کنید.</p>
      <BookForm onSaved={(b) => router.push(`/admin/books/${b.id}`)} />
    </div>
  );
}
