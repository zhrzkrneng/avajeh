/**
 * شمارنده‌ی ساده‌ی «پنجره‌ی ثابت» در حافظه. برای یک سرور API کافی است؛
 * اگر روزی چند نمونه‌ی API پشت هم اجرا شود، باید به Redis منتقل شود (docs/backend/README.md).
 * سقف کل پیامک‌ها جدا و از پایگاه داده شمرده می‌شود تا با راه‌اندازی دوباره صفر نشود.
 */
export class RateLimiter {
  private readonly buckets = new Map<string, { count: number; resetAt: number }>();
  private lastSweep = Date.now();

  /** یک بار شمارش؛ اگر از سقف گذشته باشد ok=false و retryAfter (ثانیه) برمی‌گرداند. */
  hit(key: string, limit: number, windowMs: number, now = Date.now()): { ok: boolean; retryAfter: number } {
    if (now - this.lastSweep > 60_000) this.sweep(now);
    let b = this.buckets.get(key);
    if (!b || b.resetAt <= now) { b = { count: 0, resetAt: now + windowMs }; this.buckets.set(key, b); }
    b.count++;
    return b.count > limit ? { ok: false, retryAfter: Math.max(1, Math.ceil((b.resetAt - now) / 1000)) } : { ok: true, retryAfter: 0 };
  }

  private sweep(now: number) {
    for (const [k, b] of this.buckets) if (b.resetAt <= now) this.buckets.delete(k);
    this.lastSweep = now;
  }
}

export const RATE_LIMITER = Symbol('RATE_LIMITER');

/** پیام فارسی برای ۴۲۹ */
export const tooMany = (retryAfter: number) => ({ message: `درخواست‌های شما بیش از حد مجاز است؛ ${retryAfter} ثانیه‌ی دیگر دوباره تلاش کنید`, retryAfter });
