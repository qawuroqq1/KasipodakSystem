<?php
declare(strict_types=1);

/** KasipodakSystem API — единая точка входа. */

require dirname(__DIR__) . '/src/bootstrap.php';

use KS\Core\{Env, HttpError, Request, Response, Router};

// Заголовки безопасности
header('X-Content-Type-Options: nosniff');
header('X-Frame-Options: SAMEORIGIN');
header('Referrer-Policy: no-referrer');
header('Cache-Control: no-store');

// CORS: только для доменов фронтенда из .env (например, GitHub Pages и основной домен)
$origin = $_SERVER['HTTP_ORIGIN'] ?? '';
$allowed = array_filter(array_map('trim', explode(',', Env::get('CORS_ORIGINS', ''))));
if ($origin && in_array($origin, $allowed, true)) {
    header('Access-Control-Allow-Origin: ' . $origin);
    header('Vary: Origin');
    header('Access-Control-Allow-Headers: Authorization, Content-Type');
    header('Access-Control-Allow-Methods: GET, POST, PATCH, DELETE, OPTIONS');
    header('Access-Control-Max-Age: 600');
}
if (($_SERVER['REQUEST_METHOD'] ?? '') === 'OPTIONS') { http_response_code(204); exit; }

try {
    $router = new Router();
    require dirname(__DIR__) . '/src/routes.php';
    $result = $router->dispatch(Request::fromGlobals());
    Response::json($result ?? ['ok' => true]);
} catch (HttpError $e) {
    Response::json(['error' => $e->getMessage(), 'fields' => $e->fields ?: null], $e->status);
} catch (\PDOException $e) {
    error_log('[kasipodak] DB: ' . $e->getMessage());
    $dup = str_contains($e->getMessage(), 'Duplicate') || str_contains($e->getMessage(), 'UNIQUE');
    Response::json(['error' => $dup ? 'Такая запись уже существует' : 'Ошибка базы данных'], $dup ? 409 : 500);
} catch (\Throwable $e) {
    error_log('[kasipodak] ' . $e);
    Response::json(['error' => Env::bool('APP_DEBUG') ? $e->getMessage() : 'Внутренняя ошибка сервера'], 500);
}
