<?php
declare(strict_types=1);

/** Сохраняются ли присланные файлы. Запускать от имени веб-сервера:  runuser -u www-data -- php bin/check-files.php */
require dirname(__DIR__) . '/src/bootstrap.php';

use KS\Controllers\{AdminController, RequestsController};

if (PHP_SAPI !== 'cli') exit("CLI only\n");
$dir = rtrim(RequestsController::path(''), '/');
if (AdminController::storageOk()) { echo "✓ файлы сохраняются в $dir\n"; exit(0); }
echo "✗ файлы НЕ сохраняются в $dir\n"; exit(1);
