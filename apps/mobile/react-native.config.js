/**
 * هر نسخه‌ی اپ فقط کتابخانه‌ی پرداخت فروشگاه خودش را دارد:
 * EXPO_PUBLIC_STORE=bazaar ← فقط پولکی بازار | myket ← فقط مایکت | direct ← هیچ‌کدام (زرین‌پال در مرورگر امن).
 * این‌طور هر فایل نصبی فقط کتابخانه و مجوزهای پرداخت همان فروشگاهی را دارد که در آن منتشر می‌شود.
 */
const store = process.env.EXPO_PUBLIC_STORE || 'direct';
const off = { platforms: { android: null, ios: null } };
module.exports = {
  dependencies: {
    '@cafebazaar/react-native-poolakey': store === 'bazaar' ? {} : off,
    'iab-myket-reactnative': store === 'myket' ? {} : off,
  },
};
