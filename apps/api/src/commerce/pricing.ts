import { applyDiscount } from '@avajeh/shared';

export interface PricedBook { priceAudio: number; priceBundle: number | null; discountPercent: number; hasVideo: boolean }

export const finalAudio = (b: PricedBook) => applyDiscount(b.priceAudio, b.discountPercent);
export const finalBundle = (b: PricedBook) => (b.priceBundle != null && b.hasVideo ? applyDiscount(b.priceBundle, b.discountPercent) : null);
/** ارتقا از «فقط صوتی» به «صوتی + تصویری» = اختلاف قیمت فعلی دو بسته (هرگز منفی نیست). */
export const upgradePrice = (b: PricedBook) => { const fb = finalBundle(b); return fb == null ? null : Math.max(0, fb - finalAudio(b)); };
