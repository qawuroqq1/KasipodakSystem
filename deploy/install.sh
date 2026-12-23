#!/usr/bin/env bash
# =====================================================================
#  Установка ЦСП (KasipodakSystem) на чистый сервер Ubuntu 22.04 / 24.04.
#
#  Запуск на сервере (под root):
#    curl -fsSL https://raw.githubusercontent.com/qawuroqq1/KasipodakSystem/main/deploy/install.sh | bash -s -- eskasipodaq.kz admin@почта.kz
#
#  Что делает: ставит nginx, PHP, MySQL, certbot; скачивает систему из GitHub;
#  создаёт базу и пользователя БД (пароль генерируется и хранится только на сервере);
#  пишет backend/.env; запускает миграции; настраивает сайт и HTTPS; включает
#  ежедневные резервные копии и файрвол. Повторный запуск безопасен.
# =====================================================================
set -euo pipefail

DOMAIN="${1:-eskasipodaq.kz}"
EMAIL="${2:-}"
REPO="https://github.com/qawuroqq1/KasipodakSystem.git"
APP="/var/www/kasipodak"
CONF="/etc/kasipodak"
DB="kasipodak"; DBUSER="kasipodak"

say() { printf '\n\033[1;32m==> %s\033[0m\n' "$*"; }
die() { printf '\n\033[1;31mОшибка: %s\033[0m\n' "$*"; exit 1; }
[ "$(id -u)" = 0 ] || die "запустите под root (или через sudo)"
. /etc/os-release; [ "${ID:-}" = ubuntu ] || die "скрипт рассчитан на Ubuntu 22.04/24.04"

say "1/9 Пакеты: nginx, PHP, MySQL, certbot"
export DEBIAN_FRONTEND=noninteractive
# новый сервер в первые минуты сам ставит обновления (unattended-upgrades) — ждём, пока он освободит apt
APT="apt-get -o DPkg::Lock::Timeout=900"
if pgrep -x unattended-upgr >/dev/null 2>&1 || fuser /var/lib/dpkg/lock-frontend >/dev/null 2>&1; then echo "Сервер ставит обновления Ubuntu — ждём их окончания (обычно 1-5 минут)..."; fi
$APT update -q
$APT install -y -q nginx mysql-server php-fpm php-cli php-mysql php-mbstring php-xml php-curl php-zip php-intl \
  git unzip curl openssl certbot python3-certbot-nginx ufw cron >/dev/null
PHPV=$(php -r 'echo PHP_MAJOR_VERSION.".".PHP_MINOR_VERSION;')
php -r 'exit(version_compare(PHP_VERSION, "8.1.0", ">=") ? 0 : 1);' || die "нужен PHP 8.1+, установлен $PHPV"
echo "PHP $PHPV"

say "2/9 Код системы из GitHub"
if [ -d "$APP/.git" ]; then git -C "$APP" fetch -q origin main && git -C "$APP" reset -q --hard origin/main
else git clone -q --depth 1 "$REPO" "$APP"; fi
git config --global --add safe.directory "$APP" || true

say "3/9 База данных"
mkdir -p "$CONF"; chmod 700 "$CONF"
if [ ! -s "$CONF/db.pass" ]; then openssl rand -base64 33 | tr -dc 'A-Za-z0-9' | head -c 32 > "$CONF/db.pass"; chmod 600 "$CONF/db.pass"; fi
DBPASS=$(cat "$CONF/db.pass")
# ключ шифрования Authenticator; если система уже успела создать свой — берём его, иначе подключённые телефоны перестанут подходить
if [ ! -s "$CONF/app.key" ]; then if [ -s "$APP/backend/storage/app.key" ]; then cp "$APP/backend/storage/app.key" "$CONF/app.key"; else openssl rand -hex 32 > "$CONF/app.key"; fi; chmod 600 "$CONF/app.key"; fi
mysql <<SQL
CREATE DATABASE IF NOT EXISTS \`$DB\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER IF NOT EXISTS '$DBUSER'@'localhost' IDENTIFIED BY '$DBPASS';
ALTER USER '$DBUSER'@'localhost' IDENTIFIED BY '$DBPASS';
GRANT ALL PRIVILEGES ON \`$DB\`.* TO '$DBUSER'@'localhost';
FLUSH PRIVILEGES;
SQL

say "4/9 Настройки сервера (backend/.env)"
cat > "$APP/backend/.env" <<ENV
APP_URL=https://$DOMAIN
APP_DEBUG=false
APP_TIMEZONE=Asia/Almaty
API_BASE_PATH=/api
CORS_ORIGINS=https://$DOMAIN,https://www.$DOMAIN
DB_DRIVER=mysql
DB_HOST=localhost
DB_PORT=3306
DB_DATABASE=$DB
DB_USERNAME=$DBUSER
DB_PASSWORD=$DBPASS
SESSION_TTL_HOURS=72
STORAGE_PATH=
UPLOAD_MAX_MB=10
MAIL_DRIVER=mail
MAIL_FROM=no-reply@$DOMAIN
MAIL_FROM_NAME=ЦСП
TWO_FACTOR_REQUIRED=admins
APP_KEY=$(cat "$CONF/app.key")
ENV
# почтовый ящик, настроенный командой deploy/pochta.sh, переживает повторную установку
if [ -s "$CONF/mail.env" ]; then sed -i -E '/^(MAIL_DRIVER|MAIL_FROM|SMTP_[A-Z]+)=/d' "$APP/backend/.env"; cat "$CONF/mail.env" >> "$APP/backend/.env"; fi
mkdir -p "$APP/backend/storage/uploads"
chown -R www-data:www-data "$APP/backend/storage"
chown root:www-data "$APP/backend/.env"; chmod 640 "$APP/backend/.env"
# фронтенд работает с сервером, а не в демо-режиме (файл вне репозитория — обновления его не затирают)
cat > "$CONF/config.js" <<'JS'
window.KS_CONFIG = { apiBase: '/api', unionLogo: 'assets/img/rk-union-logo.png' };
JS
chmod 644 "$CONF/config.js"; chmod 711 "$CONF"

say "5/9 Таблицы и справочники (миграции)"
(cd "$APP/backend" && php bin/migrate.php)
chown -R www-data:www-data "$APP/backend/storage"

say "6/9 PHP: лимиты загрузки"
cat > "/etc/php/$PHPV/fpm/conf.d/99-kasipodak.ini" <<INI
upload_max_filesize = 20M
post_max_size = 22M
memory_limit = 256M
expose_php = Off
date.timezone = Asia/Almaty
INI
systemctl restart "php$PHPV-fpm"

say "7/9 Веб-сервер nginx"
SOCK="/run/php/php$PHPV-fpm.sock"
cat > /etc/nginx/sites-available/kasipodak <<NGX
server {
    listen 80;
    server_name $DOMAIN www.$DOMAIN;
    root $APP;
    index index.html;
    client_max_body_size 22m;
    server_tokens off;

    add_header X-Content-Type-Options nosniff always;
    add_header Referrer-Policy strict-origin-when-cross-origin always;
    add_header Strict-Transport-Security "max-age=15552000" always;
    add_header Content-Security-Policy "frame-ancestors 'self'" always;
    add_header Permissions-Policy "camera=(), microphone=(), geolocation=()" always;

    # служебное не отдаётся наружу
    location ~ /\.            { deny all; }
    location ^~ /backend/     { deny all; }
    location ^~ /deploy/      { deny all; }
    location ^~ /docs/        { deny all; }
    location ^~ /tools/       { deny all; }
    location ~* \.(md|bat|ps1|sh|sql|json|sqlite|env|log|key)\$ { deny all; }

    # настройки фронтенда для рабочей версии
    location = /assets/config.js { alias $CONF/config.js; add_header Cache-Control "no-cache"; }

    # API
    location ^~ /api {
        include fastcgi_params;
        fastcgi_param SCRIPT_FILENAME $APP/backend/public/index.php;
        fastcgi_param HTTP_AUTHORIZATION \$http_authorization;
        fastcgi_pass unix:$SOCK;
        fastcgi_read_timeout 120;
    }

    location /assets/ { expires 7d; add_header Cache-Control "public"; try_files \$uri =404; }
    location / { try_files \$uri \$uri/ /index.html; }
}
NGX
# другие адреса (старый домен, обращение по IP) сайт не открывают
cat > /etc/nginx/sites-available/kasipodak-default <<'NGX'
server { listen 80 default_server; server_name _; return 444; }
server { listen 443 ssl default_server; server_name _; ssl_reject_handshake on; }
NGX
ln -sf /etc/nginx/sites-available/kasipodak /etc/nginx/sites-enabled/kasipodak
ln -sf /etc/nginx/sites-available/kasipodak-default /etc/nginx/sites-enabled/kasipodak-default
rm -f /etc/nginx/sites-enabled/default
nginx -t && systemctl reload nginx

say "8/9 Файрвол и резервные копии"
ufw allow OpenSSH >/dev/null; ufw allow 'Nginx Full' >/dev/null; ufw --force enable >/dev/null
cat > /usr/local/bin/kasipodak-backup <<BK
#!/usr/bin/env bash
# ежедневная копия базы и загруженных файлов; хранится 14 дней
set -e
D=/var/backups/kasipodak; mkdir -p \$D; chmod 700 \$D; T=\$(date +%F)
mysqldump --single-transaction --routines $DB | gzip > \$D/db-\$T.sql.gz
tar -czf \$D/files-\$T.tar.gz -C $APP/backend storage
find \$D -type f -mtime +14 -delete
BK
chmod 700 /usr/local/bin/kasipodak-backup
echo "30 3 * * * root /usr/local/bin/kasipodak-backup" > /etc/cron.d/kasipodak-backup
/usr/local/bin/kasipodak-backup || echo "(первая копия не удалась — проверьте позже)"

say "9/9 HTTPS (Let's Encrypt)"
# сервер мог запомнить старый адрес домена — сбрасываем кэш DNS; Let's Encrypt сам проверяет домен по авторитетным DNS
resolvectl flush-caches 2>/dev/null || systemd-resolve --flush-caches 2>/dev/null || true
CB=(certbot --nginx -n --agree-tos --redirect --keep-until-expiring)
if [ -n "$EMAIL" ]; then CB+=(-m "$EMAIL"); else CB+=(--register-unsafely-without-email); fi
HTTPS_OK=0
# при смене домена сертификаты прежнего адреса больше не нужны
for d in /etc/letsencrypt/live/*/; do
  [ -d "$d" ] || continue; n=$(basename "$d")
  case "$n" in "$DOMAIN"|"$DOMAIN"-[0-9]*) ;; *) certbot delete -n --cert-name "$n" >/dev/null 2>&1 && echo "(сертификат прежнего домена $n удалён)" ;; esac
done
if "${CB[@]}" -d "$DOMAIN" -d "www.$DOMAIN"; then HTTPS_OK=1
elif "${CB[@]}" -d "$DOMAIN"; then HTTPS_OK=1; echo "(сертификат выпущен только для $DOMAIN, без www)"
else
  echo "HTTPS пока не выпущен: домен $DOMAIN ещё не указывает на этот сервер (DNS обновляется до часа)."
  echo "Запустите установку ещё раз чуть позже — сертификат выпустится автоматически."
fi

say "Главный администратор"
HAS_ADMIN=$(mysql -N -e "SELECT COUNT(*) FROM \`$DB\`.user_roles ur JOIN \`$DB\`.roles r ON r.id = ur.role_id WHERE r.code = 'republic_admin'" 2>/dev/null || echo 0)
if [ "$HAS_ADMIN" = 0 ] && [ -r /dev/tty ] && [ -w /dev/tty ]; then
  ask() { local v=""; while [ -z "$v" ]; do printf '%s' "$1" > /dev/tty; IFS= read -r v < /dev/tty || exit 1; done; printf '%s' "$v"; }
  echo "Создаём учётную запись Республиканского профсоюза (через неё потом заводятся Горкомы и ППО)." > /dev/tty
  A_EMAIL=${ADMIN_EMAIL:-$(ask "  Email администратора: ")}
  A_PHONE=${ADMIN_PHONE:-$(ask "  Телефон (+77XXXXXXXXX): ")}
  A_LAST=${ADMIN_LAST:-$(ask "  Фамилия: ")}
  A_FIRST=${ADMIN_FIRST:-$(ask "  Имя: ")}
  while :; do A_BIRTH=${ADMIN_BIRTH:-$(ask "  Дата рождения (ДД.ММ.ГГГГ): ")}; ADMIN_BIRTH=""; if [[ "$A_BIRTH" =~ ^([0-9]{2})\.([0-9]{2})\.([0-9]{4})$ ]]; then A_BIRTH="${BASH_REMATCH[3]}-${BASH_REMATCH[2]}-${BASH_REMATCH[1]}"; break; fi; echo "  Формат: 31.01.1985" > /dev/tty; done
  echo "  Администратор: $A_LAST $A_FIRST, $A_EMAIL" > /dev/tty
  echo "  Придумайте ПАРОЛЬ АДМИНИСТРАТОРА ЦСП (не короче 8 символов, буквы и цифры). При вводе он не виден." > /dev/tty
  for i in 1 2 3; do
    (cd "$APP/backend" && php bin/create-admin.php --role=republic_admin --email="$A_EMAIL" --phone="$A_PHONE" --last="$A_LAST" --first="$A_FIRST" --birth="$A_BIRTH" < /dev/tty) && break
    echo "  Попробуйте ещё раз." > /dev/tty
  done
fi

say "Проверка"
H=$(curl -fsS -H "Host: $DOMAIN" http://127.0.0.1/api/health || true)
echo "API: ${H:-нет ответа}"
cat <<DONE

Готово. Сайт: $( [ "$HTTPS_OK" = 1 ] && echo https || echo http )://$DOMAIN
Пароль базы данных сохранён на сервере в $CONF/db.pass (никуда его не пересылайте).

Вход: email администратора и пароль, который вы придумали.
Ещё одного администратора можно добавить командой:
  cd $APP/backend && php bin/create-admin.php --role=republic_admin --email=... --phone=+77... --last="Фамилия" --first="Имя" --birth=ГГГГ-ММ-ДД

Обновление системы после новых правок:  bash $APP/deploy/update.sh
DONE
