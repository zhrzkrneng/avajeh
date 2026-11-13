import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

/**
 * ذخیره‌ی امن: در iOS در Keychain و در اندروید با Keystore رمز می‌شود.
 * در نسخه‌ی وب (فقط برای پیش‌نمایش طراحی) SecureStore نیست و از حافظه‌ی مرورگر استفاده می‌شود.
 */
const web = Platform.OS === 'web';
export const secure = {
  async get(k: string) { return web ? globalThis.localStorage?.getItem(k) ?? null : SecureStore.getItemAsync(k); },
  async set(k: string, v: string) { if (web) globalThis.localStorage?.setItem(k, v); else await SecureStore.setItemAsync(k, v, { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY }); },
  async del(k: string) { if (web) globalThis.localStorage?.removeItem(k); else await SecureStore.deleteItemAsync(k); },
};
