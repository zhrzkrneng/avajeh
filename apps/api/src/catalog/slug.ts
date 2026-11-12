/** ساخت نامک (slug) خوانا از عنوان فارسی؛ حروف فارسی و لاتین و ارقام می‌مانند، بقیه به «-» تبدیل می‌شوند. */
export function slugify(title: string): string {
  const s = title
    .normalize('NFC')
    .replace(/[‌‏‎]/g, '-')
    .replace(/[ي]/g, 'ی').replace(/[ك]/g, 'ک')
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase()
    .slice(0, 80)
    .replace(/-+$/g, '');
  return s || 'book';
}
