<?php
declare(strict_types=1);

/**
 * KasipodakSystem — загрузка окружения и автозагрузка классов.
 * Секреты читаются из backend/.env (в репозиторий не попадает, см. .env.example).
 */

define('KS_ROOT', dirname(__DIR__));

spl_autoload_register(static function (string $class): void {
    if (strncmp($class, 'KS\\', 3) !== 0) return;
    $file = KS_ROOT . '/src/' . str_replace('\\', '/', substr($class, 3)) . '.php';
    if (is_file($file)) require $file;
});

require KS_ROOT . '/src/Core/Http.php';    // HttpError, Request, Response
require KS_ROOT . '/src/Core/Support.php'; // Audit, RateLimit, V, Mailer, Notify
KS\Core\Env::load(KS_ROOT . '/.env');
date_default_timezone_set(KS\Core\Env::get('APP_TIMEZONE', 'Asia/Almaty'));
