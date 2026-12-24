#!/usr/bin/env bash
# Почта ЦСП: письма «Забыли пароль?» и коды для входа. Запуск на сервере под root:  bash /var/www/kasipodak/deploy/pochta.sh
# Данные можно передать сразу: pochta.sh сервер порт ящик [куда-проверочное]
# Нужен почтовый ящик, no-reply@eskasipodaq.kz (хостинг Hoster.kz, Plesk → Почта). Пароль вводится здесь и хранится только на сервере.
set -euo pipefail
APP=/var/www/kasipodak; CONF=/etc/kasipodak
[ "$(id -u)" = 0 ] || { echo "запустите под root"; exit 1; }
[ -f "$APP/backend/.env" ] || { echo "сначала установите ЦСП"; exit 1; }
ask() { local v=""; while [ -z "$v" ]; do printf '%s' "$1" > /dev/tty; IFS= read -r v < /dev/tty; v=${v:-${2:-}}; done; printf '%s' "$v"; }
echo "Данные почтового ящика (их даёт хостинг или почтовая служба)."
HOST=${1:-}; [ -n "$HOST" ] || HOST=$(ask "  Сервер исходящей почты (SMTP), например pkz21.hoster.kz: ")
PORT=${2:-}; [ -n "$PORT" ] || PORT=$(ask "  Порт [465]: " 465)
MUSER=${3:-}; [ -n "$MUSER" ] || MUSER=$(ask "  Адрес ящика: ")
printf '  Пароль ящика (не виден при вводе): '; IFS= read -rs PASS < /dev/tty; echo
TO=${4:-}; [ -n "$TO" ] || TO=$(ask "  Куда отправить проверочное письмо: ")
case "$HOST$PORT$MUSER$PASS" in *$'\n'*|*'"'*) echo "кавычки в данных не поддерживаются"; exit 1;; esac
umask 077; mkdir -p "$CONF"; OLD=$(mktemp); cp "$APP/backend/.env" "$OLD"
printf '%s\n' 'MAIL_DRIVER=smtp' "SMTP_HOST=$HOST" "SMTP_PORT=$PORT" "SMTP_USER=$MUSER" "SMTP_PASSWORD=\"$PASS\"" "MAIL_FROM=$MUSER" > "$CONF/mail.env.new"
grep -vE '^(MAIL_DRIVER|MAIL_FROM|SMTP_[A-Z]+)=' "$OLD" > "$APP/backend/.env"; cat "$CONF/mail.env.new" >> "$APP/backend/.env"
chown root:www-data "$APP/backend/.env"; chmod 640 "$APP/backend/.env"
if (cd "$APP/backend" && php bin/test-mail.php --to="$TO"); then mv "$CONF/mail.env.new" "$CONF/mail.env"; rm -f "$OLD"; echo "✓ почта настроена. Проверьте, что письмо пришло (и папку «Спам»)."
else cat "$OLD" > "$APP/backend/.env"; rm -f "$OLD" "$CONF/mail.env.new"; echo "Почта не настроена, прежние настройки возвращены."; exit 1; fi
