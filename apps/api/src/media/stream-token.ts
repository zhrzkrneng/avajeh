import { createHmac, timingSafeEqual } from 'node:crypto';

/** توکن امضاشده‌ی کوتاه: کاربر، فایل، هدف (پخش/دانلود) و زمان انقضا. */
export interface StreamClaims { u: string; m: string; p: 'play' | 'dl'; e: number }

export function signStream(secret: string, c: StreamClaims): string {
  const body = Buffer.from(JSON.stringify(c)).toString('base64url');
  return `${body}.${createHmac('sha256', secret).update(body).digest('base64url')}`;
}

export function verifyStream(secret: string, token: string | undefined): StreamClaims | null {
  if (!token) return null;
  const [body, sig] = token.split('.');
  if (!body || !sig) return null;
  const expected = createHmac('sha256', secret).update(body).digest('base64url');
  if (sig.length !== expected.length || !timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  try {
    const c = JSON.parse(Buffer.from(body, 'base64url').toString()) as StreamClaims;
    return c.e > Date.now() / 1000 ? c : null;
  } catch { return null; }
}
