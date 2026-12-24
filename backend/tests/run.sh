#!/usr/bin/env bash
# Поднимает API на SQLite (во временной папке), применяет миграции и запускает интеграционные тесты.
set -e
cd "$(dirname "$0")/.."
TMP=$(mktemp -d)
export DB_DRIVER=sqlite DB_DATABASE="$TMP/test.sqlite" STORAGE_PATH="$TMP/uploads" MAIL_DRIVER=log APP_DEBUG=true RATE_LIMIT_MULTIPLIER=50
mkdir -p storage
: > storage/mail.log
php bin/migrate.php > /dev/null
php bin/create-admin.php --role=republic_admin --email=rep@test.kz --phone=+77010000001 --last=Республиканов --first=Админ --birth=1980-05-05 --password=Secret123 > /dev/null
php bin/create-admin.php --role=republic_viewer --email=root@test.kz --phone=+77010000009 --last=Главный --first=Админ --birth=1980-05-05 --password=Secret123 > /dev/null
php bin/make-super.php --email=root@test.kz --last=Макашев --first=Данияр > /dev/null
php -S 127.0.0.1:8099 -t public public/index.php > "$TMP/server.log" 2>&1 &
PID=$!
trap 'kill $PID 2>/dev/null; rm -rf "$TMP"' EXIT
sleep 1
KS_MAIL_LOG="$PWD/storage/mail.log" python3 tests/api_test.py
