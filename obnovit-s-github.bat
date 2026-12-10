@echo off
chcp 65001 >nul
rem Обновление проекта с GitHub (qawuroqq1/KasipodakSystem).
rem Первый запуск подключает папку к репозиторию, дальше просто забирает новые изменения.
cd /d "%~dp0"
where git >nul 2>nul || (echo Git не установлен. Скачайте: https://git-scm.com/download/win & pause & exit /b 1)
if not exist ".git" (
  echo Подключаю папку к GitHub...
  git init -q
  git remote add origin https://github.com/qawuroqq1/KasipodakSystem.git
  git fetch -q origin main || goto :fail
  git reset -q origin/main || goto :fail
  git branch -q -M main
  git branch -q --set-upstream-to=origin/main main
) else (
  echo Забираю обновления с GitHub...
  rem картинки, пересохранённые при копировании (те же пиксели, другие байты), к версии из репозитория
  git checkout -q -- assets/img 2>nul
  git pull --ff-only origin main || goto :fail
)
echo.
git log -1 --format="Готово. Последнее изменение: %%s (%%cr)"
git status --short
echo.
pause
exit /b 0
:fail
echo.
echo Не получилось обновить. Пришлите Claude скриншот этого окна.
pause
exit /b 1
