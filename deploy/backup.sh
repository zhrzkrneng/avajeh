#!/usr/bin/env bash
# پشتیبان‌گیری آواژه: پایگاه داده + فایل‌های ذخیره‌شده (جلدها، فایل‌های رمزگذاری‌شده، کلیدها در پایگاه داده).
# اجرا از ریشه‌ی مخزن:  deploy/backup.sh
# زمان‌بندی روزانه (crontab -e):  30 3 * * * cd /opt/avajeh && deploy/backup.sh >> deploy/backups/backup.log 2>&1
# نگه‌داری: KEEP_DAYS روز (پیش‌فرض ۱۴). نسخه‌ها را جای دیگری هم کپی کنید (سرور یا فضای ابری دیگر).
# توجه: deploy/.env (به‌ویژه MEDIA_KEY_SECRET) در این پشتیبان نیست؛ آن را جدا و امن نگه دارید.
set -euo pipefail
umask 077   # پشتیبان‌ها داده‌ی کاربران دارند: فقط مالک بخواند
cd "$(dirname "$0")/.."
read -ra _C <<< "${COMPOSE_BIN:-docker compose}"
COMPOSE=("${_C[@]}" -f deploy/docker-compose.yml)
DIR="${BACKUP_DIR:-deploy/backups}"
KEEP_DAYS="${KEEP_DAYS:-14}"
STAMP="$(date -u +%Y%m%d-%H%M%S)"
mkdir -p "$DIR"

echo "[$(date -u +%FT%TZ)] پشتیبان‌گیری $STAMP آغاز شد"
"${COMPOSE[@]}" exec -T db pg_dump -U avajeh -d avajeh --format=custom --no-owner > "$DIR/db-$STAMP.dump"
# فایل‌ها: از داخل کانتینر API (volume «storage») به‌صورت tar
"${COMPOSE[@]}" exec -T api tar -C /data -czf - storage > "$DIR/storage-$STAMP.tar.gz"

# بررسی سلامت فایل‌ها پیش از حذف نسخه‌های قدیمی
test -s "$DIR/db-$STAMP.dump" && gzip -t "$DIR/storage-$STAMP.tar.gz"
find "$DIR" -name 'db-*.dump' -mtime +"$KEEP_DAYS" -delete
find "$DIR" -name 'storage-*.tar.gz' -mtime +"$KEEP_DAYS" -delete
echo "[$(date -u +%FT%TZ)] انجام شد: $(du -h "$DIR/db-$STAMP.dump" | cut -f1) پایگاه داده، $(du -h "$DIR/storage-$STAMP.tar.gz" | cut -f1) فایل‌ها"
