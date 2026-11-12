import { API_ORIGIN } from './config';

/** آدرس کامل یک فایل عمومی API (مثلاً جلد). */
export function assetUrl(path: string | null | undefined): string | null {
  return path ? `${API_ORIGIN}${path}` : null;
}
