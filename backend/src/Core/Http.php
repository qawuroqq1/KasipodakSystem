<?php
declare(strict_types=1);

namespace KS\Core;

/** Ошибка API с HTTP-кодом; текст безопасно показывать пользователю. */
final class HttpError extends \RuntimeException
{
    public function __construct(public readonly int $status, string $message, public readonly array $fields = [])
    {
        parent::__construct($message);
    }
}

final class Request
{
    public array $params = [];
    public ?array $user = null;

    public function __construct(
        public readonly string $method,
        public readonly string $path,
        public readonly array $query,
        public readonly array $body,
        public readonly array $headers,
        public readonly array $files,
        public readonly string $ip,
    ) {}

    public static function fromGlobals(): self
    {
        $uri = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
        $base = rtrim(Env::get('API_BASE_PATH', '/api'), '/');
        if ($base !== '' && str_starts_with($uri, $base)) $uri = substr($uri, strlen($base)) ?: '/';
        $headers = [];
        foreach ($_SERVER as $k => $v) if (str_starts_with($k, 'HTTP_')) $headers[strtolower(str_replace('_', '-', substr($k, 5)))] = $v;
        if (isset($_SERVER['CONTENT_TYPE'])) $headers['content-type'] = $_SERVER['CONTENT_TYPE'];
        if (!isset($headers['authorization']) && isset($_SERVER['REDIRECT_HTTP_AUTHORIZATION'])) $headers['authorization'] = $_SERVER['REDIRECT_HTTP_AUTHORIZATION'];
        $body = [];
        if (str_contains($headers['content-type'] ?? '', 'application/json')) {
            $raw = file_get_contents('php://input', false, null, 0, 2_000_000) ?: '';
            $body = $raw === '' ? [] : (json_decode($raw, true) ?? throw new HttpError(400, 'Некорректный JSON'));
            if (!is_array($body)) throw new HttpError(400, 'Некорректный JSON');
        } else {
            $body = $_POST;
        }
        return new self(strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET'), '/' . trim($uri, '/'), $_GET, $body, $headers, $_FILES, $_SERVER['REMOTE_ADDR'] ?? '0.0.0.0');
    }

    public function input(string $key, mixed $default = null): mixed { return $this->body[$key] ?? $default; }
    public function q(string $key, mixed $default = null): mixed { $v = $this->query[$key] ?? $default; return $v === '' ? $default : $v; }
    public function bearer(): ?string
    {
        $h = $this->headers['authorization'] ?? '';
        return preg_match('/^Bearer\s+([A-Za-z0-9_\-]{20,128})$/', $h, $m) ? $m[1] : null;
    }
}

final class Response
{
    public static function json(mixed $data, int $status = 200): never
    {
        http_response_code($status);
        header('Content-Type: application/json; charset=utf-8');
        echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        exit;
    }

    public static function file(string $path, string $mime, string $name, bool $inline = true): never
    {
        http_response_code(200);
        header('Content-Type: ' . $mime);
        header('Content-Length: ' . filesize($path));
        header('X-Content-Type-Options: nosniff');
        header('Content-Disposition: ' . ($inline ? 'inline' : 'attachment') . "; filename*=UTF-8''" . rawurlencode($name));
        readfile($path);
        exit;
    }
}
