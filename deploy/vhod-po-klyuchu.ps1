# Вход на сервер по ключу вместо пароля — запускается двойным щелчком по vhod-po-klyuchu.bat
$ErrorActionPreference = 'Continue'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
[Console]::InputEncoding = [Text.Encoding]::UTF8
$Host.UI.RawUI.WindowTitle = 'Вход на сервер по ключу'
function Stop-Here($text) { Write-Host ''; Write-Host "  $text" -ForegroundColor Red; Read-Host '  Нажмите Enter, чтобы закрыть'; exit 1 }
Write-Host ''
Write-Host '  Вход на сервер по ключу' -ForegroundColor Green
Write-Host '  -----------------------'
Write-Host '  Ключ - это файл на вашем компьютере. После настройки на сервер можно войти только с него,'
Write-Host '  подобрать пароль через интернет станет невозможно.'
Write-Host ''
if (-not (Get-Command ssh -ErrorAction SilentlyContinue)) { Stop-Here 'Нет программы ssh. Включите: Параметры -> Приложения -> Дополнительные компоненты -> "Клиент OpenSSH".' }
$ip = ''
while ($ip -notmatch '^\d{1,3}(\.\d{1,3}){3}$') { $ip = (Read-Host '  IP-адрес сервера (из письма Hoster.kz)').Trim() }
$dir = Join-Path $env:USERPROFILE '.ssh'
$key = Join-Path $dir 'kasipodak_server'
New-Item -ItemType Directory -Force -Path $dir | Out-Null
$raw = 'https://raw.githubusercontent.com/qawuroqq1/KasipodakSystem/main/deploy/vhod-po-klyuchu.sh'

Write-Host ''
Write-Host '  Шаг 1 из 4. Ключ' -ForegroundColor Cyan
if (Test-Path $key) { Write-Host '  Ключ уже есть, используем его.' }
else {
  Write-Host '  Сейчас спросят пароль для ключа (passphrase). Он защитит ключ, если компьютер украдут.'
  Write-Host '  Придумайте и запомните его или нажмите Enter два раза, чтобы не ставить.'
  ssh-keygen -t ed25519 -f $key -C kasipodak-server
  if (-not (Test-Path "$key.pub")) { Stop-Here 'Ключ не создан.' }
}
$pub = (Get-Content "$key.pub" -Raw).Trim()
if ($pub -notmatch '^ssh-ed25519 [A-Za-z0-9+/=]+( [\w.@-]+)?$') { Stop-Here 'Файл ключа повреждён.' }

Write-Host ''
Write-Host '  Шаг 2 из 4. Кладём ключ на сервер' -ForegroundColor Cyan
Write-Host '  Введите ПАРОЛЬ СЕРВЕРА (из письма Hoster.kz). При вводе он не виден.' -ForegroundColor Yellow
$put = "umask 077; mkdir -p ~/.ssh; touch ~/.ssh/authorized_keys; grep -qxF '$pub' ~/.ssh/authorized_keys || echo '$pub' >> ~/.ssh/authorized_keys; echo KASIPODAK_PUT"
$r = ssh -o StrictHostKeyChecking=accept-new "root@$ip" $put
if ("$r" -notmatch 'KASIPODAK_PUT') { Stop-Here 'Не получилось войти на сервер. Проверьте IP и пароль. На сервере ничего не изменилось.' }

$byKey = @('-i', $key, '-o', 'IdentitiesOnly=yes', '-o', 'PreferredAuthentications=publickey', '-o', 'PasswordAuthentication=no', '-o', 'ConnectTimeout=20', "root@$ip")
Write-Host ''
Write-Host '  Шаг 3 из 4. Проверяем вход по ключу и отключаем вход по паролю' -ForegroundColor Cyan
$r = ssh @byKey "echo KASIPODAK_OK"
if ("$r" -notmatch 'KASIPODAK_OK') { Stop-Here 'Вход по ключу не сработал. Пароль НЕ отключён, всё работает как раньше.' }
$r = ssh @byKey "curl -fsSL $raw -o /usr/local/sbin/kasipodak-ssh && chmod 700 /usr/local/sbin/kasipodak-ssh && kasipodak-ssh on"
if ("$r" -notmatch 'KASIPODAK_ON') { Write-Host "  $r"; Stop-Here 'Пароль не отключён, всё работает как раньше. Пришлите Claude текст этого окна.' }

Write-Host ''
Write-Host '  Шаг 4 из 4. Входим ещё раз, уже без пароля' -ForegroundColor Cyan
$r = ssh @byKey "kasipodak-ssh confirm"
if ("$r" -notmatch 'KASIPODAK_CONFIRMED') { Stop-Here 'Подтвердить не удалось. Через 3 минуты сервер сам вернёт вход по паролю. Попробуйте ещё раз.' }

# чтобы остальные скрипты ЦСП сами брали этот ключ
$cfg = Join-Path $dir 'config'
$has = (Test-Path $cfg) -and ((Get-Content $cfg -Raw) -match [regex]::Escape("Host $ip"))
if (-not $has) { [IO.File]::AppendAllText($cfg, "`nHost $ip`n  User root`n  IdentityFile ~/.ssh/kasipodak_server`n  IdentitiesOnly yes`n") }

Write-Host ''
Write-Host '  Готово! На сервер теперь можно войти только с этого компьютера.' -ForegroundColor Green
Write-Host ''
Write-Host '  ВАЖНО: скопируйте файл ключа на флешку и уберите её:' -ForegroundColor Yellow
Write-Host "    $key"
Write-Host '  Никому его не отправляйте. Если ключ потеряется, войти можно через консоль в кабинете Hoster.kz.'
Read-Host '  Нажмите Enter, чтобы закрыть'
