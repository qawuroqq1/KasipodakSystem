<?php
/**
 * Локальный запуск всей системы (фронтенд + API) одной командой:
 *   php -S 127.0.0.1:8080 backend/dev-server.php
 * и в assets/config.js укажите apiBase: '/api'. Только для разработки — на хостинге используется Apache/Plesk.
 */
$uri = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);
if (str_starts_with($uri, '/api/') || $uri === '/api') { require __DIR__ . '/public/index.php'; return true; }
$file = realpath(dirname(__DIR__) . $uri);
if ($uri !== '/' && $file && str_starts_with($file, realpath(dirname(__DIR__) . '/assets')) && is_file($file)) return false;
if ($uri === '/' || $uri === '/index.html') { readfile(dirname(__DIR__) . '/index.html'); return true; }
http_response_code(404); echo 'Not found';
