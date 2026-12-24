<?php
declare(strict_types=1);

/** Сменить email для входа (например, у первого администратора).  php bin/set-login.php --from=старый --to=новый */
require dirname(__DIR__) . '/src/bootstrap.php';

use KS\Core\{Audit, Auth, Db};

if (PHP_SAPI !== 'cli') exit("CLI only\n");
$o = getopt('', ['from:', 'to:']);
$fail = static function (string $m): never { fwrite(STDERR, "Ошибка: $m\n"); exit(1); };
$from = mb_strtolower(trim($o['from'] ?? '')); $to = mb_strtolower(trim($o['to'] ?? ''));
if (!filter_var($to, FILTER_VALIDATE_EMAIL)) $fail('неверный новый email');
$id = Db::value('SELECT id FROM users WHERE email = ?', [$from]) ?: $fail("пользователь не найден: $from");
if (Db::value('SELECT id FROM users WHERE email = ? AND id <> ?', [$to, $id])) $fail('этот email уже занят');
Db::update('users', ['email' => $to, 'updated_at' => Db::now()], 'id = ?', [$id]);
Auth::revokeAll((int) $id);
Audit::log(null, 'user.update', 'user', (int) $id, ['by' => 'server', 'email' => $to], 'cli');
echo "✓ вход теперь по адресу $to\n";
