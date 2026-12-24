#!/usr/bin/env bash
# Обновление ЦСП на сервере: свежий код из GitHub + миграции. Данные и настройки не затрагиваются.
#   bash /var/www/kasipodak/deploy/update.sh
set -euo pipefail
APP=/var/www/kasipodak
[ "$(id -u)" = 0 ] || { echo "запустите под root"; exit 1; }
/usr/local/bin/kasipodak-backup || echo "(копия перед обновлением не удалась)"
git -C "$APP" fetch -q origin main && git -C "$APP" reset -q --hard origin/main
(cd "$APP/backend" && php bin/migrate.php)
chown -R www-data:www-data "$APP/backend/storage"
(cd "$APP/backend" && runuser -u www-data -- php bin/check-files.php) || true
systemctl reload "php$(php -r 'echo PHP_MAJOR_VERSION.".".PHP_MINOR_VERSION;')-fpm" nginx
echo "✓ обновлено до $(git -C "$APP" log -1 --format='%h %s' | cut -c1-80)"
