# نسخه‌ی نمایشی (فقط پیش‌نمایش در محیط توسعه)

سایت و نسخه‌ی وب اپ را پشت یک درگاه اجرا می‌کند تا از هر مبدأیی (مثلاً پنجره‌ی پیش‌نمایش) کار کند.

در این حالت (`DEMO_MODE=true`):
- آدرس‌ها نسبی‌اند؛
- کد ورود روی صفحه نمایش داده می‌شود، چون پیامک واقعی نیست؛
- درگاه پرداخت آزمایشی است.

سرور در production یا با درگاه و پیامک واقعی این حالت را **نمی‌پذیرد**.

## ساخت

سرور:

```bash
npm run build -w @avajeh/shared && npm run build -w @avajeh/api
```

وب‌سایت:

```bash
NEXT_PUBLIC_API_URL=/api/v1 npm run build -w @avajeh/web
```

نسخه‌ی وب اپ:

```bash
cd apps/mobile && EXPO_PUBLIC_API_URL=/api/v1 npx expo export --platform web --output-dir ../../scripts/demo/.out/mobile
```

## اجرا

```bash
node scripts/demo/run-demo.mjs
```

- درگاه ۸۰۸۰: وب‌سایت.
- درگاه ۸۰۹۰: نسخه‌ی وب اپ موبایل.
