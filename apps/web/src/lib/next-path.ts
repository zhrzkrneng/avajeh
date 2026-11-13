/** فقط مسیرهای داخلی سایت پذیرفته می‌شوند تا از هدایت به سایت دیگر (open redirect) جلوگیری شود. */
export function safeNext(raw: string | null | undefined, fallback = '/account'): string {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//') || raw.includes('\\')) return fallback;
  return raw;
}
