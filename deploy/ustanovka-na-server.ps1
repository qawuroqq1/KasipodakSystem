# Установка ЦСП на сервер Hoster.kz — запускается двойным щелчком по ustanovka-na-server.bat
$ErrorActionPreference = 'Continue'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
[Console]::InputEncoding = [Text.Encoding]::UTF8
$Host.UI.RawUI.WindowTitle = 'Установка ЦСП на сервер'
Write-Host ''
Write-Host '  Установка ЦСП на сервер (домен es-kasipodaq.kz)' -ForegroundColor Green
Write-Host '  ------------------------------------------------'
Write-Host ''
if (-not (Get-Command ssh -ErrorAction SilentlyContinue)) {
  Write-Host '  На компьютере нет программы ssh. Включите её: Параметры -> Приложения -> Дополнительные компоненты -> "Клиент OpenSSH".' -ForegroundColor Red
  Read-Host '  Нажмите Enter, чтобы закрыть'; exit 1
}
$ip = ''
while (-not $ip) { $ip = (Read-Host '  1) IP-адрес сервера (из письма Hoster.kz, например 185.22.67.10)').Trim() }
$user = (Read-Host '  2) Логин сервера (обычно root - просто нажмите Enter)').Trim()
if (-not $user) { $user = 'root' }
$mail = (Read-Host '  3) Ваш email для HTTPS-сертификата (можно пропустить - Enter)').Trim()
Write-Host ''
Write-Host '  Сейчас спросят ПАРОЛЬ СЕРВЕРА (из письма Hoster.kz).' -ForegroundColor Yellow
Write-Host '  При вводе пароль не виден - это нормально. Введите и нажмите Enter.' -ForegroundColor Yellow
Write-Host '  Потом установка идёт сама 3-5 минут, в конце спросят данные администратора.' -ForegroundColor Yellow
Write-Host ''
$sudo = ''; if ($user -ne 'root') { $sudo = 'sudo ' }
$cmd = "curl -fsSL https://raw.githubusercontent.com/qawuroqq1/KasipodakSystem/main/deploy/install.sh | ${sudo}bash -s -- es-kasipodaq.kz $mail"
ssh -t -o StrictHostKeyChecking=accept-new -o ServerAliveInterval=30 "$user@$ip" $cmd
Write-Host ''
if ($LASTEXITCODE -eq 0) {
  Write-Host '  Готово! Откройте в браузере: https://es-kasipodaq.kz' -ForegroundColor Green
} else {
  Write-Host '  Что-то пошло не так. Сфотографируйте или скопируйте последние строки этого окна и пришлите Claude (пароли не присылайте).' -ForegroundColor Red
}
Read-Host '  Нажмите Enter, чтобы закрыть'
