#!/usr/bin/env bash
# Вход на сервер только по ключу. Запускается скриптом vhod-po-klyuchu.bat с компьютера, уже по ключу.
#   on      — отключить вход по паролю; если за 3 минуты не придёт confirm, пароль включится обратно сам
#   confirm — вход по ключу после отключения проверен, оставить так
#   off     — вернуть вход по паролю (можно из консоли в кабинете Hoster.kz: там пароль работает всегда)
set -euo pipefail
F=/etc/ssh/sshd_config.d/00-kasipodak.conf
[ "$(id -u)" = 0 ] || { echo "запустите под root"; exit 1; }
reload() { sshd -t && { systemctl reload ssh 2>/dev/null || systemctl reload sshd; }; }
state() { sshd -T 2>/dev/null | awk '$1=="passwordauthentication"{print $2}'; }
case "${1:-}" in
  on)
    [ -s "$HOME/.ssh/authorized_keys" ] || { echo "на сервере нет ни одного ключа — ничего не меняю"; exit 1; }
    systemctl stop kasipodak-ssh-back.timer 2>/dev/null || true; systemctl reset-failed kasipodak-ssh-back.service 2>/dev/null || true
    # запасной ход: вернуть пароль через 3 минуты, если новый вход не подтвердят
    systemd-run --quiet --unit=kasipodak-ssh-back --on-active=180 /bin/sh -c "rm -f $F; systemctl reload ssh || systemctl reload sshd"
    grep -qE '^\s*Include\s+/etc/ssh/sshd_config\.d/' /etc/ssh/sshd_config || sed -i '1i Include /etc/ssh/sshd_config.d/*.conf' /etc/ssh/sshd_config
    printf '%s\n' '# ЦСП: вход только по ключу' 'PasswordAuthentication no' 'KbdInteractiveAuthentication no' 'PermitRootLogin prohibit-password' 'MaxAuthTries 4' > "$F"
    if ! reload || [ "$(state)" != no ]; then rm -f "$F"; reload || true; systemctl stop kasipodak-ssh-back.timer 2>/dev/null || true; echo "не удалось отключить пароль — всё оставлено как было"; exit 1; fi
    echo KASIPODAK_ON ;;
  confirm) systemctl stop kasipodak-ssh-back.timer; [ "$(state)" = no ] && echo KASIPODAK_CONFIRMED ;;
  off) systemctl stop kasipodak-ssh-back.timer 2>/dev/null || true; rm -f "$F"; reload; echo "вход по паролю снова включён" ;;
  *) echo "использование: $0 on | confirm | off"; exit 1 ;;
esac
