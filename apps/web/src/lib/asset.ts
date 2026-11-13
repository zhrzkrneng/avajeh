import { API_ORIGIN } from './config';

/** آدرس کامل یک فایل عمومی: اگر از CDN باشد همان آدرس، وگرنه روی مبدأ API. */
export function assetUrl(path: string | null | undefined): string | null {
  if (!path) return null;
  return /^https?:\/\//.test(path) ? path : `${API_ORIGIN}${path}`;
}
