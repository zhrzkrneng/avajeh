# راهنمای استقرار آواژه روی سرور

این راهنما آواژه را روی **یک سرور لینوکسی** با Docker بالا می‌آورد. همه‌ی بخش‌ها روی همین سرور اجرا می‌شوند: پایگاه داده، API، وب‌سایت و Caddy. Caddy همان وب‌سروری است که HTTPS را مدیریت می‌کند.

> **وضعیت آزمون (۱۴۰۵/۰۸/۲۲):**
> - **آزموده‌شده** در محیط ابری توسعه با همین فایل‌ها:
>   - ساخت و اجرای کامل در حالت production؛
>   - HTTPS با گواهی آزمایشی و هدایت HTTP به HTTPS؛
>   - مهاجرت خودکار پایگاه داده؛
>   - بارگذاری کتاب و پردازش صوت و ویدیوی رمزگذاری‌شده داخل کانتینر؛
>   - پخش با کلید؛
>   - پشتیبان‌گیری، **حذف عمدی داده‌ها و بازگردانی موفق**.
> - **آزموده‌نشده:**
>   - اجرا روی سرور واقعی در ایران؛
>   - گرفتن گواهی واقعی Let's Encrypt؛
>   - دسترسی سرور ایرانی به Docker Hub، npm و مخزن دبیان.
>
> بخش «عیب‌یابی» برای همین موارد نوشته شده است.

## ۱. پیش‌نیازها
- **سرور:**
  - Ubuntu 22.04 یا 24.04.
  - پیشنهاد من برای شروع: دست‌کم ۲ هسته و ۴ گیگابایت حافظه. تبدیل ویدیو به سه کیفیت با ffmpeg پردازنده‌ی زیادی مصرف می‌کند. این عدد برآورد من است و اندازه‌گیری نشده.
- **دیسک:** به اندازه‌ی فایل‌های اصلی **به‌اضافه‌ی** نسخه‌ی رمزگذاری‌شده‌ی آن‌ها (برای ویدیو سه کیفیت)، به‌اضافه‌ی پشتیبان‌ها. اگر فضای ابری S3 (مثلاً ابرآروان) فعال شود، فایل‌های پخش روی آن می‌روند.
- **دامنه:** یک رکورد `A` برای دامنه (مثلاً `avajeh.ir`) و یکی برای `www` که هر دو به IP سرور اشاره کنند.
- **نرم‌افزار:** Docker و افزونه‌ی Compose روی سرور نصب باشد.

## ۲. آماده‌سازی
گرفتن کد:

```bash
git clone https://github.com/zhrzkrneng/avajeh.git /opt/avajeh
```

ساختن فایل تنظیمات با دسترسی فقط برای مالک:

```bash
cd /opt/avajeh && cp deploy/.env.production.example deploy/.env && chmod 600 deploy/.env
```

ساختن رمزهای تصادفی. این دستور را برای هر کدام از `POSTGRES_PASSWORD`، `JWT_SECRET`، `OTP_SECRET` و `MEDIA_KEY_SECRET` جداگانه اجرا کنید:

```bash
openssl rand -hex 32
```

سپس `deploy/.env` را پر کنید. توضیح هر خط داخل خود فایل آمده است.

> ⚠️ **`MEDIA_KEY_SECRET` را هرگز عوض نکنید و گم نکنید.** کلید فایل‌های صوتی و ویدیویی با آن رمز شده‌اند. اگر گم شود، هیچ فایل پردازش‌شده‌ای دیگر پخش نمی‌شود. یک نسخه از `deploy/.env` را جای امن و جدا از سرور نگه دارید.

## ۳. HTTPS: یکی از سه حالت
مقدار `CADDY_TLS` در `deploy/.env`:

| مقدار | کاربرد |
|---|---|
| ایمیل شما، مثلاً `admin@avajeh.ir` | گواهی خودکار و رایگان Let's Encrypt |
| `/certs/cert.pem /certs/key.pem` | گواهی‌ای که خودتان تهیه کرده‌اید؛ دو فایل را در `deploy/certs/` بگذارید |
| `internal` | گواهی خودامضا، **فقط برای آزمایش** (مرورگر هشدار می‌دهد) |

**درباره‌ی Let's Encrypt در ایران:**
- Let's Encrypt در ۱۴۰۵ بندی درباره‌ی تحریم‌های آمریکا به قرارداد خود اضافه کرد. [یک تحلیل](https://linuxiac.com/lets-encrypt-certificate-rules-now-include-u-s-sanctions-warranties/) آن را تعهد حقوقی متقاضی می‌داند، نه مسدودسازی خودکار. [منبعی دیگر](https://korben.info/lets-encrypt-v17-subscriber-agreement.html) آن را سخت‌گیرانه‌تر می‌خواند.
- در [انجمن Let's Encrypt](https://community.letsencrypt.org/t/are-you-support-iranian-domain/135432) آمده که بیشتر دامنه‌های ایرانی گواهی گرفته‌اند. ولی [قطعی اینترنت](https://community.letsencrypt.org/t/irans-internet-outage-and-challenges-for-renewing-letsencrypt-certs/246416) می‌تواند تمدید را مختل کند.
- **پیشنهاد:** اول حالت ایمیل را امتحان کنید. اگر گواهی صادر نشد، گواهی تهیه‌شده از فروشنده‌ی داخلی یا گواهی CDN (مثلاً ابرآروان) را با حالت دوم بگذارید.

## ۴. ساخت و اجرا
ساخت و اجرا:

```bash
docker compose -f deploy/docker-compose.yml up -d --build
```

بررسی وضعیت. هر چهار سرویس باید Up باشند و api و web وضعیت healthy داشته باشند:

```bash
docker compose -f deploy/docker-compose.yml ps
```

مهاجرت پایگاه داده هنگام هر اجرای API خودکار انجام می‌شود و تکرارش بی‌خطر است.

**ساختن مدیر سایت.** این شماره پس از ورود با کد پیامکی، پنل مدیریت را می‌بیند:

```bash
docker compose -f deploy/docker-compose.yml exec api node dist/scripts/make-admin.js 09123456789
```

## ۵. دیوار آتش
فقط پورت‌های SSH، HTTP و HTTPS باز باشند. پایگاه داده عمداً بیرون باز نیست.

```bash
sudo ufw allow 22/tcp && sudo ufw allow 80/tcp && sudo ufw allow 443/tcp && sudo ufw enable
```

## ۶. پشتیبان‌گیری
`deploy/backup.sh` این‌ها را در `deploy/backups/` ذخیره می‌کند:
- پایگاه داده (`pg_dump`)؛
- فایل‌ها: جلدها و فایل‌های رمزگذاری‌شده.

فایل‌ها فقط برای مالک خواندنی‌اند و نسخه‌های قدیمی‌تر از ۱۴ روز حذف می‌شوند.

زمان‌بندی روزانه، ساعت ۳:۳۰ بامداد UTC. این خط را با `crontab -e` اضافه کنید:

```bash
30 3 * * * cd /opt/avajeh && deploy/backup.sh >> deploy/backups/backup.log 2>&1
```

- **حتماً پشتیبان‌ها را بیرون از سرور هم کپی کنید.** مثلاً با `rsync` به سرور دیگر یا با ابزار S3 به فضای ابری. پشتیبانی که روی همان دیسک باشد، با خرابی دیسک از بین می‌رود.
- `deploy/.env` در پشتیبان نیست؛ آن را جدا نگه دارید.

**بازگردانی** (داده‌ی فعلی جایگزین می‌شود):

```bash
deploy/restore.sh deploy/backups/db-YYYYMMDD-HHMMSS.dump deploy/backups/storage-YYYYMMDD-HHMMSS.tar.gz
```

بازگردانی فقط با همان `MEDIA_KEY_SECRET` کار می‌کند. پیشنهاد می‌کنم هر چند ماه یک بار بازگردانی را روی یک سرور آزمایشی امتحان کنید.

## ۷. به‌روزرسانی نسخه
گرفتن آخرین کد و ساخت دوباره. مهاجرت‌ها خودکار اجرا می‌شوند و قطعی معمولاً چند ثانیه است:

```bash
cd /opt/avajeh && git pull && docker compose -f deploy/docker-compose.yml up -d --build
```

پیش از به‌روزرسانی‌های بزرگ، اول یک پشتیبان بگیرید:

```bash
deploy/backup.sh
```

## ۸. پایش و لاگ‌ها
دیدن لاگ‌های API:

```bash
docker compose -f deploy/docker-compose.yml logs -f --tail=200 api
```

- **چرخش لاگ:** لاگ هر سرویس حداکثر ۵ فایل ۲۰ مگابایتی است تا دیسک پر نشود.
- **آدرس سلامت:** `https://دامنه/api/v1/health` اتصال به پایگاه داده را هم بررسی می‌کند. این آدرس را در یک سرویس پایش بیرونی بگذارید تا اگر سایت از کار افتاد خبردار شوید.
- **سرویس‌های ازکارافتاده:** Docker سرویسی را که از کار بیفتد خودکار دوباره راه می‌اندازد (`restart: unless-stopped`).

## ۹. عیب‌یابی

**Docker Hub از سرور در دسترس نیست (خطای 403):**
- گزارش شده که Docker Hub بعضی IPهای ایران را مسدود می‌کند. منابع: [۱](https://acuifex.pages.dev/blog/docker-hub-registry-http-403-forbidden)، [۲](https://www.ssdnodes.com/learn/lang/fa/docker-hub-from-iran-what-works). [منبع دوم](https://www.ssdnodes.com/learn/lang/fa/docker-hub-from-iran-what-works) می‌گوید وضعیت فعلی آن را تأیید نکرده است.
- **راه‌حل:** یک آینه‌ی رجیستری در `/etc/docker/daemon.json` بگذارید و Docker را دوباره راه بیندازید. نمونه‌هایی که در همان منبع آمده: `mirror.gcr.io` و آینه‌ی لیارا (`docker-mirror.liara.ir`). من هیچ‌کدام را از ایران نیازموده‌ام.

  ```json
  { "registry-mirrors": ["https://docker-mirror.liara.ir"] }
  ```

**npm از سرور در دسترس نیست:** مقدار `NPM_REGISTRY` را در `deploy/.env` روی یک آینه‌ی npm بگذارید.

**مخزن دبیان برای نصب ffmpeg در دسترس نیست:**
- در `deploy/.env`، `NODE_IMAGE` را روی ایمیجی بگذارید که Node 22 و ffmpeg را از قبل دارد. در این حالت ایمیج API نصب دوباره‌ی ffmpeg را رد می‌کند.
- اگر ffmpeg یا ffprobe روی سرور کار نکند، پردازش فایل با این پیام در لاگ API متوقف می‌شود: «ffprobe نتوانست فایل را بخواند».

**گواهی Let's Encrypt صادر نشد:** لاگ Caddy را ببینید و به حالت گواهی شخصی (بخش ۳) بروید:

```bash
docker compose -f deploy/docker-compose.yml logs caddy
```

**تغییر دامنه:** آدرس API هنگام ساخت داخل وب‌سایت قرار می‌گیرد. پس از تغییر `SITE_DOMAIN`، وب را دوباره بسازید:

```bash
docker compose -f deploy/docker-compose.yml up -d --build web
```

## ۱۰. آزمون خودکار (GitHub Actions)
`.github/workflows/ci.yml` روی هر push این‌ها را اجرا می‌کند:
- تست‌های کتابخانه‌ی مشترک و سرور، با PostgreSQL و ffmpeg واقعی؛
- بررسی نوع‌ها؛
- ساخت وب‌سایت؛
- تست‌های اپ موبایل.

ساخت ایمیج‌های Docker سنگین‌تر است و فقط با اجرای دستی در زبانه‌ی Actions انجام می‌شود، تا دقیقه‌های رایگان ماهانه‌ی GitHub کمتر مصرف شود.
