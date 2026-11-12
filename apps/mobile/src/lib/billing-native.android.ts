/**
 * اتصال به کتابخانه‌های بومی بازار و مایکت — فقط اندروید.
 * require درون تابع است: در هر نسخه فقط کتابخانه‌ی همان فروشگاه لینک می‌شود (react-native.config.js).
 */
import type { NativeBilling, StorePurchase } from './billing';

/* eslint-disable @typescript-eslint/no-require-imports */
export function bazaarNative(rsaKey: string): NativeBilling {
  const pk = require('@cafebazaar/react-native-poolakey').default as typeof import('@cafebazaar/react-native-poolakey').default;
  const map = (r: { productId: string; purchaseToken: string; developerPayload?: string | null }): StorePurchase => ({ sku: r.productId, token: r.purchaseToken, payload: r.developerPayload ?? null, native: r });
  let connected = false;
  return {
    async connect() { if (!connected) { await pk.connect(rsaKey); connected = true; } },
    async purchase(sku, payload) { return map(await pk.purchaseProduct(sku, payload)); },
    async consume(p) { await pk.consumePurchase(p.token); },
    async owned() { return (await pk.getPurchasedProducts()).map(map); },
  };
}

interface MyketPurchase { sku: string; token: string; developerPayload: string }
export function myketNative(rsaKey: string): NativeBilling {
  const mk = require('iab-myket-reactnative').default as {
    connect(k: string): Promise<unknown>; purchaseProduct(sku: string, payload: string): Promise<MyketPurchase>;
    consumePurchase(p: MyketPurchase): Promise<void>; queryPurchaseProduct(details: boolean, skus: string[] | null): Promise<{ allPurchases: MyketPurchase[] }>;
  };
  const map = (r: MyketPurchase): StorePurchase => ({ sku: r.sku, token: r.token, payload: r.developerPayload ?? null, native: r });
  let connected = false;
  return {
    async connect() { if (!connected) { await mk.connect(rsaKey); connected = true; } },
    async purchase(sku, payload) { return map(await mk.purchaseProduct(sku, payload)); },
    async consume(p) { await mk.consumePurchase(p.native as MyketPurchase); },
    async owned() { return ((await mk.queryPurchaseProduct(false, null)).allPurchases ?? []).map(map); },
  };
}

