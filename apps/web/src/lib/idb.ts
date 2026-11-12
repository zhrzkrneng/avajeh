'use client';
/** یک لایه‌ی کوچک روی IndexedDB برای دانلودهای آفلاین (بدون کتابخانه‌ی جانبی). */
const DB_NAME = 'avajeh-offline';
const VERSION = 1;
export const STORES = { keys: 'keys', downloads: 'downloads', segments: 'segments' } as const;

let dbp: Promise<IDBDatabase> | null = null;
function open(): Promise<IDBDatabase> {
  dbp ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const s of Object.values(STORES)) if (!db.objectStoreNames.contains(s)) db.createObjectStore(s);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbp;
}

const wrap = <T>(r: IDBRequest<T>) => new Promise<T>((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

export async function idbGet<T>(store: string, key: IDBValidKey): Promise<T | undefined> {
  return wrap((await open()).transaction(store).objectStore(store).get(key)) as Promise<T | undefined>;
}
export async function idbPut(store: string, key: IDBValidKey, value: unknown): Promise<void> {
  await wrap((await open()).transaction(store, 'readwrite').objectStore(store).put(value, key));
}
export async function idbDelete(store: string, key: IDBValidKey | IDBKeyRange): Promise<void> {
  await wrap((await open()).transaction(store, 'readwrite').objectStore(store).delete(key));
}
export async function idbAll<T>(store: string): Promise<T[]> {
  return wrap((await open()).transaction(store).objectStore(store).getAll()) as Promise<T[]>;
}
