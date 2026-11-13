'use client';
import { API_URL } from './config';
import { ApiError, tokens, tryRefresh } from './api';

/** بارگذاری فایل با نمایش پیشرفت (fetch هنوز پیشرفت بارگذاری را گزارش نمی‌کند). */
export function uploadFile<T>(path: string, file: File, onProgress: (percent: number) => void): Promise<T> {
  const once = () => new Promise<T>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${API_URL}${path}`);
    if (tokens.access) xhr.setRequestHeader('Authorization', `Bearer ${tokens.access}`);
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100)); };
    xhr.onerror = () => reject(new ApiError(0, 'اتصال قطع شد؛ دوباره تلاش کنید'));
    xhr.onload = () => {
      let body: Record<string, unknown> = {};
      try { body = JSON.parse(xhr.responseText || '{}'); } catch { /* */ }
      if (xhr.status >= 200 && xhr.status < 300) resolve(body as T);
      else reject(new ApiError(xhr.status, typeof body.message === 'string' ? body.message : 'بارگذاری ناموفق بود', body));
    };
    const fd = new FormData();
    fd.append('file', file);
    xhr.send(fd);
  });
  return once().catch(async (e) => {
    if (e instanceof ApiError && e.status === 401 && (await tryRefresh())) return once();
    throw e;
  });
}
