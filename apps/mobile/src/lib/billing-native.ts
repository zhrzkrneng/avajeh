/** وب و iOS: بازار و مایکت فقط اندرویدی‌اند؛ این نسخه‌ها هرگز EXPO_PUBLIC_STORE=bazaar|myket ساخته نمی‌شوند. */
import type { NativeBilling } from './billing';

const unsupported = (): NativeBilling => { throw new Error('پرداخت بازار/مایکت فقط در اندروید ممکن است'); };
export const bazaarNative = (_rsaKey: string): NativeBilling => unsupported();
export const myketNative = (_rsaKey: string): NativeBilling => unsupported();
