#!/usr/bin/env bash
# بازگردانی از پشتیبان. هشدار: داده‌ی فعلی پایگاه داده و فایل‌ها جایگزین می‌شود.
# استفاده:  deploy/restore.sh deploy/backups/db-YYYYMMDD-HHMMSS.dump deploy/backups/storage-YYYYMMDD-HHMMSS.tar.gz
# پیش‌نیاز: همان deploy/.env (همان MEDIA_KEY_SECRET) که پشتیبان با آن گرفته شده.
set -euo pipefail
cd "$(dirname "$0")/.."
DB_DUMP="${1:?مسیر فایل db-*.dump را بدهید}"
FILES="${2:?مسیر فایل storage-*.tar.gz را بدهید}"
COMPOSE=(docker compose -f deploy/docker-compose.yml)
test -s "$DB_DUMP" && gzip -t "$FILES"

if [ "${YES:-}" != "1" ]; then
  read -r -p "داده‌ی فعلی پاک و با پشتیبان جایگزین شود؟ (بنویسید yes) " ans
  [ "$ans" = "yes" ] || { echo "لغو شد"; exit 1; }
fi

"${COMPOSE[@]}" stop api web
"${COMPOSE[@]}" exec -T db psql -U avajeh -d postgres -v ON_ERROR_STOP=1 -c "DROP DATABASE IF EXISTS avajeh WITH (FORCE);" -c "CREATE DATABASE avajeh OWNER avajeh;"
"${COMPOSE[@]}" exec -T db pg_restore -U avajeh -d avajeh --no-owner --exit-on-error < "$DB_DUMP"
# فایل‌ها: volume را خالی و از tar پر می‌کنیم (با یک کانتینر موقت از ایمیج API)
"${COMPOSE[@]}" run --rm --no-deps -T --entrypoint sh api -c 'rm -rf /data/storage/* /data/storage/.[!.]* 2>/dev/null; tar -C /data -xzf -' < "$FILES"
"${COMPOSE[@]}" start api web
echo "بازگردانی انجام شد. سلامت: docker compose -f deploy/docker-compose.yml ps"
