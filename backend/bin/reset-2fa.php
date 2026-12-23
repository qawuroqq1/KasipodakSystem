<?php
declare(strict_types=1);

/** Телефон с Authenticator потерян, почта недоступна: снять код со входа.  php bin/reset-2fa.php --email=admin@example.kz */
require dirname(__DIR__) . '/src/bootstrap.php';

use KS\Controllers\TwoFactorController;
use KS\Core\{Audit, Auth, Db};

if (PHP_SAPI !== 'cli') exit("CLI only\n");
$email = mb_strtolower(trim(getopt('', ['email:'])['email'] ?? ''));
$u = Db::one('SELECT id FROM users WHERE email = ?', [$email]);
if (!$u) { fwrite(STDERR, "Пользователь не найден: $email\n"); exit(1); }
TwoFactorController::reset((int) $u['id']);
Auth::revokeAll((int) $u['id']);
Audit::log(null, 'auth.2fa_off', 'user', (int) $u['id'], ['by' => 'server'], 'cli');
echo "✓ код снят, при следующем входе телефон подключится заново\n";
