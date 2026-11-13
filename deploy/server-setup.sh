#!/usr/bin/env bash
# آماده‌سازی یک‌باره‌ی سرور برای انتشار خودکار (با کاربر دارای sudo اجرا شود).
# کاربر deploy می‌سازد، پوشه‌ها را آماده می‌کند و الگوی تنظیمات را در shared/.env می‌گذارد.
# استفاده:  sudo bash server-setup.sh "<کلید عمومی SSH که GitHub با آن وصل می‌شود>"
set -euo pipefail
BASE="${DEPLOY_PATH:-/opt/avajeh}"
USER_NAME="${DEPLOY_USER:-deploy}"
PUBKEY="${1:?کلید عمومی SSH (یک خط که با ssh-ed25519 شروع می‌شود) را بدهید}"
[[ "$PUBKEY" =~ ^ssh-(ed25519|rsa)\  ]] || { echo "کلید عمومی نامعتبر است"; exit 1; }
command -v docker >/dev/null || { echo "Docker نصب نیست؛ راهنما: docs/deploy/README.md بخش ۱"; exit 1; }
docker compose version >/dev/null || { echo "افزونه‌ی docker compose نصب نیست"; exit 1; }
command -v rsync >/dev/null || { echo "rsync نصب نیست: sudo apt-get install -y rsync"; exit 1; }

id "$USER_NAME" >/dev/null 2>&1 || useradd --create-home --shell /bin/bash "$USER_NAME"
# دسترسی به Docker (معادل دسترسی مدیر سرور است؛ این کاربر فقط برای انتشار است)
usermod -aG docker "$USER_NAME"
install -d -m 700 -o "$USER_NAME" -g "$USER_NAME" "/home/$USER_NAME/.ssh"
grep -qxF "$PUBKEY" "/home/$USER_NAME/.ssh/authorized_keys" 2>/dev/null || echo "$PUBKEY" >> "/home/$USER_NAME/.ssh/authorized_keys"
chown "$USER_NAME:$USER_NAME" "/home/$USER_NAME/.ssh/authorized_keys"; chmod 600 "/home/$USER_NAME/.ssh/authorized_keys"

install -d -m 750 -o "$USER_NAME" -g "$USER_NAME" "$BASE" "$BASE/releases" "$BASE/shared" "$BASE/shared/certs" "$BASE/shared/backups"
if [ ! -f "$BASE/shared/.env" ]; then
  # الگوی تنظیمات با رمزهای تصادفی؛ بقیه را خودتان پر کنید
  r() { openssl rand -hex 32; }
  cat > "$BASE/shared/.env" <<ENV
SITE_DOMAIN=
CADDY_TLS=
POSTGRES_PASSWORD=$(r)
JWT_SECRET=$(r)
OTP_SECRET=$(r)
MEDIA_KEY_SECRET=$(r)
SMS_PROVIDER=kavenegar
KAVENEGAR_API_KEY=
KAVENEGAR_TEMPLATE=avajeh-otp
PAYMENT_GATEWAY=zarinpal
ZARINPAL_MERCHANT_ID=
ZARINPAL_SANDBOX=false
STORAGE_DRIVER=local
ENV
  chown "$USER_NAME:$USER_NAME" "$BASE/shared/.env"; chmod 600 "$BASE/shared/.env"
  echo "الگوی تنظیمات ساخته شد: $BASE/shared/.env — جاهای خالی را پر کنید (توضیح هر خط: deploy/.env.production.example)."
  echo "مهم: از این فایل (به‌ویژه MEDIA_KEY_SECRET) نسخه‌ی امنی بیرون از سرور نگه دارید."
fi
echo "آماده است. اثر انگشت سرور برای DEPLOY_KNOWN_HOSTS (روی رایانه‌ی خودتان اجرا و با کنسول ارائه‌دهنده تطبیق دهید):"
echo "  ssh-keyscan -t ed25519 <IP سرور>"
