import { assetUrl } from '@/lib/asset';

/** جلد کتاب؛ اگر تصویر نباشد، یک جلد رنگی با عنوان نمایش داده می‌شود. */
export function BookCover({ title, coverUrl, size = 'md' }: { title: string; coverUrl: string | null; size?: 'sm' | 'md' | 'lg' }) {
  const src = assetUrl(coverUrl);
  return (
    <div className={`cover cover-${size}`}>
      {src ? <img src={src} alt={`جلد کتاب ${title}`} loading="lazy" /> : <span className="cover-fallback" aria-hidden="true">{title}</span>}
    </div>
  );
}
