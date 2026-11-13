#!/usr/bin/env bash
# به‌روزرسانی سرور با یک نسخه‌ی تازه — این اسکریپت را GitHub Actions روی سرور اجرا می‌کند (deploy.yml).
# ساختار روی سرور (DEPLOY_PATH، پیش‌فرض /opt/avajeh):
#   releases/<نسخه>/   کد هر نسخه (GitHub آن را با rsync می‌فرستد)
#   current -> releases/<نسخه‌ی فعال>
#   shared/.env  shared/certs/  shared/backups/   مشترک بین نسخه‌ها (هرگز با کد جایگزین نمی‌شوند)
# روند: پشتیبان ← ساخت و اجرای نسخه‌ی تازه ← صبر برای سالم شدن ← تعویض current؛ در صورت شکست، برگشت به نسخه‌ی قبلی.
set -euo pipefail
umask 027
BASE="${DEPLOY_PATH:-/opt/avajeh}"
REL="${1:?نسخه (نام پوشه در releases) را بدهید}"
KEEP="${KEEP_RELEASES:-5}"
HEALTH_TIMEOUT="${HEALTH_TIMEOUT:-300}"
# برای آزمون می‌توان دستور docker compose را جایگزین کرد
COMPOSE_BIN="${COMPOSE_BIN:-docker compose}"
NEW="$BASE/releases/$REL"
log() { echo "[$(date -u +%FT%TZ)] $*"; }

[ -d "$NEW" ] || { log "پوشه‌ی نسخه پیدا نشد: $NEW"; exit 1; }
[ -f "$BASE/shared/.env" ] || { log "فایل تنظیمات $BASE/shared/.env نیست؛ اول deploy/server-setup.sh را اجرا و آن را پر کنید"; exit 1; }
mkdir -p "$BASE/shared/certs" "$BASE/shared/backups"

# پیوند فایل‌های مشترک به نسخه‌ی تازه
ln -sfn "$BASE/shared/.env" "$NEW/deploy/.env"
rm -rf "$NEW/deploy/certs" "$NEW/deploy/backups"
ln -sfn "$BASE/shared/certs" "$NEW/deploy/certs"
ln -sfn "$BASE/shared/backups" "$NEW/deploy/backups"
chmod +x "$NEW/deploy/"*.sh

PREV=""
if [ -L "$BASE/current" ]; then PREV="$(readlink -f "$BASE/current")"; fi
compose() { (cd "$1" && $COMPOSE_BIN -f deploy/docker-compose.yml "${@:2}"); }

# ۱. پشتیبان از نسخه‌ی در حال اجرا (اگر هست)
if [ -n "$PREV" ] && [ "$PREV" != "$NEW" ]; then
  log "پشتیبان‌گیری پیش از به‌روزرسانی"
  if ! (cd "$PREV" && COMPOSE_BIN="$COMPOSE_BIN" deploy/backup.sh); then log "پشتیبان‌گیری ناموفق بود؛ به‌روزرسانی انجام نشد"; exit 1; fi
fi

# ۲. ساخت و اجرای نسخه‌ی تازه
log "ساخت و اجرای نسخه‌ی $REL"
healthy() {
  local dir="$1" deadline=$((SECONDS + HEALTH_TIMEOUT))
  while [ $SECONDS -lt $deadline ]; do
    local bad
    bad="$(compose "$dir" ps --format '{{.Service}} {{.Health}}' api web 2>/dev/null | grep -v ' healthy$' || true)"
    [ -z "$bad" ] && return 0
    sleep 5
  done
  log "سرویس‌های سالم‌نشده: $bad"; return 1
}
if compose "$NEW" up -d --build --remove-orphans && healthy "$NEW"; then
  ln -sfn "$NEW" "$BASE/current"
  log "نسخه‌ی $REL فعال شد"
  # پاک کردن نسخه‌های قدیمی (به‌جز KEEP تای آخر و نسخه‌ی فعال)
  ls -1dt "$BASE/releases"/*/ 2>/dev/null | tail -n +$((KEEP + 1)) | while read -r d; do [ "$(readlink -f "$d")" != "$NEW" ] && rm -rf "$d"; done
  exit 0
fi

# ۳. شکست: برگشت به نسخه‌ی قبلی
log "نسخه‌ی $REL سالم بالا نیامد"
compose "$NEW" logs --tail=80 api web 2>/dev/null || true
if [ -n "$PREV" ] && [ "$PREV" != "$NEW" ]; then
  log "برگشت به نسخه‌ی قبلی: $(basename "$PREV")"
  compose "$PREV" up -d --build --remove-orphans && healthy "$PREV" && log "نسخه‌ی قبلی دوباره فعال است" || log "هشدار: نسخه‌ی قبلی هم سالم بالا نیامد؛ دستی بررسی کنید"
  log "توجه: اگر نسخه‌ی تازه مهاجرت پایگاه داده انجام داده باشد، برگردانده نمی‌شود؛ پشتیبان پیش از به‌روزرسانی در shared/backups است"
  # نسخه‌ی شکست‌خورده نگه داشته نمی‌شود تا جای نسخه‌های سالم قدیمی را نگیرد
  rm -rf "$NEW"
fi
exit 1
