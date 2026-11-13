# اپلیکیشن موبایل آواژه (Expo / React Native)

اندروید و iOS از یک کد TypeScript. نسخه‌ی Expo SDK ۵۸، React Native ۰٫۸۸، مسیریابی با Expo Router.

## اجرا روی گوشی برای آزمایش (Expo Go)
۱. اپ **Expo Go** را روی گوشی نصب کنید (کافه‌بازار/گوگل‌پلی یا App Store).
۲. API و وب‌سایت را روی رایانه اجرا کنید (راهنمای README اصلی). گوشی و رایانه باید در یک شبکه‌ی Wi-Fi باشند.
۳. آدرس IP رایانه را در شبکه پیدا کنید (مثلاً 192.168.1.10) و در `.env` ریشه‌ی پروژه، `WEB_ORIGIN` و `API_PUBLIC_URL` را با همین IP تنظیم کنید تا لینک‌های پخش برای گوشی قابل دسترس باشند.
۴. در این پوشه:

```bash
npm install
```

```bash
EXPO_PUBLIC_API_URL=http://192.168.1.10:4000/api/v1 EXPO_PUBLIC_WEB_URL=http://192.168.1.10:3000 npx expo start
```

۵. کد QR نمایش‌داده‌شده را با Expo Go (اندروید) یا دوربین (iOS) اسکن کنید.

## بررسی‌ها

```bash
npm run typecheck
```

```bash
npm test
```

```bash
npm run export:android
```

## ساخت نسخه‌ی نصبی
برای انتشار، با EAS Build (سرویس ابری Expo) فایل APK/AAB اندروید و IPA آی‌اواس ساخته می‌شود؛ نیاز به حساب Expo و برای iOS حساب توسعه‌دهنده‌ی اپل (هزینه‌ی سالانه) دارد.

## وضعیت آزمون
- آزموده‌شده در این مخزن: بررسی نوع (TypeScript)، ۶ تست منطق دانلود آفلاین، ساخت کامل بسته‌ی جاوااسکریپت اندروید و iOS (Hermes) و نسخه‌ی وب، و آزمون صفحه‌ها در نسخه‌ی وب با API واقعی.
- **آزموده‌نشده (نیازمند گوشی واقعی):** پخش HLS رمزگذاری‌شده با ExoPlayer/AVPlayer، پخش در پس‌زمینه و صفحه‌ی قفل، دانلود و پخش آفلاین، ذخیره در Keychain/Keystore.

## کانال انتشار و ساخت با EAS
متغیر `EXPO_PUBLIC_STORE` رفتار خرید را تعیین می‌کند (تصمیم و منابع: `docs/decisions/mobile-payments.md`):
- `direct` (پیش‌فرض): فایل نصبی از سایت؛ سبد و پرداخت **زرین‌پال** داخل اپ (مرورگر امن)، بازگشت به اپ با `avajeh://checkout/result`.
- `bazaar` / `myket`: پرداخت درون‌برنامه‌ای همان فروشگاه؛ هیچ لینک پرداخت بیرونی وجود ندارد. کلید RSA عمومی از پنل فروشگاه را در `EXPO_PUBLIC_BAZAAR_RSA` یا `EXPO_PUBLIC_MYKET_RSA` بگذارید.
- `react-native.config.js` در هر نسخه فقط کتابخانه‌ی بومی همان فروشگاه را لینک می‌کند.
- خرید داخل اپ در **Expo Go آزمودنی نیست**؛ فایل نصبی را با EAS بسازید.

پروفایل‌ها در `eas.json` آمده‌اند؛ پیش از ساخت، آدرس‌های `EXPO_PUBLIC_API_URL` و `EXPO_PUBLIC_WEB_URL` را در پروفایل `base` با آدرس واقعی سرور جایگزین کنید.

```bash
npx eas-cli@latest build -p android --profile preview
```

چک‌لیست آزمون روی گوشی: `docs/mobile-device-test.md`
