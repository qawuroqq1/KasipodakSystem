<?php
declare(strict_types=1);

namespace KS\Core;

final class Router
{
    private array $routes = [];

    public function add(string $method, string $pattern, callable $handler): void
    {
        $re = '#^' . preg_replace('#\{(\w+)\}#', '(?P<$1>\d+)', $pattern) . '$#';
        $this->routes[] = [$method, $re, $handler];
    }

    public function get(string $p, callable $h): void { $this->add('GET', $p, $h); }
    public function post(string $p, callable $h): void { $this->add('POST', $p, $h); }
    public function patch(string $p, callable $h): void { $this->add('PATCH', $p, $h); }
    public function delete(string $p, callable $h): void { $this->add('DELETE', $p, $h); }

    public function dispatch(Request $req): mixed
    {
        $allowed = false;
        foreach ($this->routes as [$m, $re, $h]) {
            if (!preg_match($re, $req->path, $mt)) continue;
            $allowed = true;
            if ($m !== $req->method) continue;
            $req->params = array_map('intval', array_filter($mt, 'is_string', ARRAY_FILTER_USE_KEY));
            return $h($req);
        }
        throw new HttpError($allowed ? 405 : 404, $allowed ? 'Метод не поддерживается' : 'Не найдено');
    }
}
