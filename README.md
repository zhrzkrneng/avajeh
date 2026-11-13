# آواژه — فروشگاه کتاب صوتی

وضعیت: **فاز ۱ در حال پیاده‌سازی** — گام ۱ (اسکلت، پایگاه داده، ورود با کد پیامکی، وب پایه) انجام شد.

- قوانین و اسکلت پروژه: [`CLAUDE.md`](CLAUDE.md)
- آرشیو طراحی UI/UX (فارسی): [`docs/ui/README.md`](docs/ui/README.md) — تصویرها: [`docs/ui/screenshots/`](docs/ui/screenshots/)
- آرشیو بک‌اند: [`docs/backend/README.md`](docs/backend/README.md)

## ساختار
| پوشه | توضیح |
|---|---|
| `apps/api` | سرور NestJS + Drizzle ORM + PostgreSQL |
| `apps/web` | وب‌سایت Next.js (راست‌چین، لاله‌زار + وزیرمتن به‌صورت محلی) |
| `apps/mobile` | اپلیکیشن اندروید و iOS با Expo (راهنما: `apps/mobile/README.md`) |
| `packages/shared` | ابزارهای مشترک: ارقام فارسی، قالب تومان، نرمال‌سازی موبایل |
| `design/canvas` | فایل‌های منبع طرح بصری |

## اجرا روی سیستم توسعه
پیش‌نیاز: Node.js نسخه‌ی ۲۰ یا بالاتر و PostgreSQL ۱۶.

```bash
npm install
```

```bash
cp .env.example .env
```

مقدار `JWT_SECRET` و `OTP_SECRET` را در `.env` با رشته‌ی تصادفی بلند عوض کنید، سپس:

```bash
npm run build
```

```bash
npm run db:migrate -w @avajeh/api
```

```bash
npm run start -w @avajeh/api
```

```bash
npm run start -w @avajeh/web
```

وب: `http://localhost:3000` — API: `http://localhost:4000/api/v1`. در حالت توسعه، کد ورود به‌جای پیامک در لاگ API چاپ می‌شود.

## تست
تست‌های سرتاسری API روی پایگاه داده‌ی جدا `avajeh_test` اجرا می‌شوند (آدرس با `TEST_DATABASE_URL` قابل تغییر است):

```bash
npm test
```

## استقرار روی سرور
راهنمای کامل فارسی: [`docs/deploy/README.md`](docs/deploy/README.md) (Docker، HTTPS، پشتیبان‌گیری، به‌روزرسانی، عیب‌یابی).

## دیدن روی رایانه‌ی خودتان
سایت، پنل و اپ با یک دستور روی `localhost`: [`docs/local/README.md`](docs/local/README.md)
