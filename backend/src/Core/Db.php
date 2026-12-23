<?php
declare(strict_types=1);

namespace KS\Core;

use PDO;

/** Тонкая обёртка над PDO. Все запросы — только подготовленные (защита от SQL-инъекций). */
final class Db
{
    private static ?PDO $pdo = null;

    public static function pdo(): PDO
    {
        if (self::$pdo) return self::$pdo;
        $driver = Env::get('DB_DRIVER', 'mysql');
        if ($driver === 'sqlite') {
            $pdo = new PDO('sqlite:' . Env::get('DB_DATABASE', ':memory:'));
            $pdo->exec('PRAGMA foreign_keys = ON');
        } else {
            $dsn = sprintf('mysql:host=%s;port=%s;dbname=%s;charset=utf8mb4',
                Env::get('DB_HOST', '127.0.0.1'), Env::get('DB_PORT', '3306'), Env::get('DB_DATABASE', 'kasipodak'));
            $pdo = new PDO($dsn, Env::get('DB_USERNAME', ''), Env::get('DB_PASSWORD', ''), [
                PDO::MYSQL_ATTR_INIT_COMMAND => "SET NAMES utf8mb4, time_zone = '+05:00'",
            ]);
        }
        $pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
        $pdo->setAttribute(PDO::ATTR_DEFAULT_FETCH_MODE, PDO::FETCH_ASSOC);
        $pdo->setAttribute(PDO::ATTR_EMULATE_PREPARES, false);
        return self::$pdo = $pdo;
    }

    public static function reset(?PDO $pdo = null): void { self::$pdo = $pdo; }

    public static function driver(): string { return self::pdo()->getAttribute(PDO::ATTR_DRIVER_NAME); }

    public static function run(string $sql, array $params = []): \PDOStatement
    {
        $st = self::pdo()->prepare($sql);
        if (!array_filter(array_keys($params), 'is_string')) $params = array_values($params);   // после array_filter ключи идут с пропусками
        foreach (array_values($params) === $params ? $params : [] as $i => $v) $st->bindValue($i + 1, $v, self::type($v));
        if (array_values($params) !== $params) foreach ($params as $k => $v) $st->bindValue(':' . ltrim((string) $k, ':'), $v, self::type($v));
        $st->execute();
        return $st;
    }

    private static function type(mixed $v): int
    {
        return match (true) { is_int($v) => PDO::PARAM_INT, is_bool($v) => PDO::PARAM_INT, $v === null => PDO::PARAM_NULL, default => PDO::PARAM_STR };
    }

    public static function all(string $sql, array $p = []): array { return self::run($sql, $p)->fetchAll(); }
    public static function one(string $sql, array $p = []): ?array { $r = self::run($sql, $p)->fetch(); return $r === false ? null : $r; }
    public static function value(string $sql, array $p = []): mixed { $r = self::run($sql, $p)->fetchColumn(); return $r === false ? null : $r; }

    public static function insert(string $table, array $data): int
    {
        $cols = array_keys($data);
        $sql = sprintf('INSERT INTO %s (%s) VALUES (%s)', $table, implode(',', $cols), implode(',', array_fill(0, count($cols), '?')));
        self::run($sql, array_map(static fn($v) => is_bool($v) ? (int) $v : $v, array_values($data)));
        return (int) self::pdo()->lastInsertId();
    }

    public static function update(string $table, array $data, string $where, array $params = []): int
    {
        $set = implode(',', array_map(static fn($c) => "$c = ?", array_keys($data)));
        return self::run("UPDATE $table SET $set WHERE $where", array_merge(array_map(static fn($v) => is_bool($v) ? (int) $v : $v, array_values($data)), $params))->rowCount();
    }

    public static function tx(callable $fn): mixed
    {
        $pdo = self::pdo();
        $pdo->beginTransaction();
        try { $r = $fn(); $pdo->commit(); return $r; }
        catch (\Throwable $e) { $pdo->rollBack(); throw $e; }
    }

    public static function now(): string { return date('Y-m-d H:i:s'); }

    /** Плейсхолдеры для IN (...) */
    public static function in(array $values): string { return $values ? implode(',', array_fill(0, count($values), '?')) : 'NULL'; }
}
