import type { Request, Response } from 'express';
import { REFRESH_TTL_DAYS } from './token.service';

/**
 * توکن بازیابی وب در کوکی HttpOnly نگه داشته می‌شود تا اسکریپت صفحه (و هر XSS احتمالی) به آن دسترسی نداشته باشد.
 * - Path فقط /api/v1/auth: کوکی با درخواست‌های دیگر فرستاده نمی‌شود.
 * - SameSite=Strict و الزام سربرگ X-Auth-Mode: cookie جلوی CSRF را می‌گیرد؛ سربرگ سفارشی پیش‌درخواست CORS می‌خواهد
 *   و CORS فقط مبدأهای WEB_ORIGIN را می‌پذیرد.
 * اپ موبایل همچنان توکن را در بدنه می‌گیرد و در Keychain/Keystore نگه می‌دارد.
 */
export const REFRESH_COOKIE = 'avajeh_rt';
const PATH = '/api/v1/auth';

export const wantsCookie = (req: Request) => req.headers['x-auth-mode'] === 'cookie';

export function readRefreshCookie(req: Request): string | undefined {
  const raw = req.headers.cookie;
  if (!raw) return undefined;
  for (const part of raw.split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === REFRESH_COOKIE) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return undefined;
}

export function setRefreshCookie(res: Response, token: string, secure: boolean) {
  res.cookie(REFRESH_COOKIE, token, { httpOnly: true, secure, sameSite: 'strict', path: PATH, maxAge: REFRESH_TTL_DAYS * 86_400_000 });
}

export function clearRefreshCookie(res: Response, secure: boolean) {
  res.clearCookie(REFRESH_COOKIE, { httpOnly: true, secure, sameSite: 'strict', path: PATH });
}
