<?php
declare(strict_types=1);

/**
 * Главный администратор системы. Роль даётся только здесь, на сервере, из интерфейса её назначить нельзя.
 *   php bin/make-super.php --email=адрес --last=Фамилия --first=Имя
 * Учётная запись должна уже существовать. Вход ЦК, если это был он, освобождается: новый ЦК получает из панели.
 */
require dirname(__DIR__) . '/src/bootstrap.php';

use KS\Core\{Audit, Auth, Db};

if (PHP_SAPI !== 'cli') exit("CLI only\n");
$o = getopt('', ['email:', 'last:', 'first:']);
$fail = static function (string $m): never { fwrite(STDERR, "Ошибка: $m\n"); exit(1); };
$email = mb_strtolower(trim($o['email'] ?? '')) ?: $fail('укажите --email');
$u = Db::one('SELECT u.id, u.union_org_id, p.member_status, p.organization_id FROM users u JOIN user_profiles p ON p.user_id = u.id WHERE u.email = ?', [$email]) ?? $fail("пользователь не найден: $email");
$role = (int) Db::value("SELECT id FROM roles WHERE code = 'super_admin'") ?: $fail('роль не найдена — сначала выполните php bin/migrate.php');
if (Db::value('SELECT id FROM user_roles WHERE user_id = ? AND role_id = ?', [$u['id'], $role])) exit("• $email уже главный администратор\n");
if ($u['organization_id'] !== null) $fail('это член профсоюза с профбилетом: для главного администратора нужна отдельная учётная запись');
Db::tx(function () use ($u, $role, $o) {
    Db::run('DELETE FROM user_roles WHERE user_id = ?', [$u['id']]);
    Db::insert('user_roles', ['user_id' => $u['id'], 'role_id' => $role, 'scope_type' => 'global', 'scope_id' => null, 'created_at' => Db::now()]);
    Db::update('users', ['union_org_id' => null, 'updated_at' => Db::now()], 'id = ?', [$u['id']]);
    Db::update('user_profiles', ['last_name' => trim($o['last'] ?? '') ?: 'Администратор', 'first_name' => trim($o['first'] ?? '') ?: 'Главный', 'middle_name' => null, 'member_status' => 'org', 'ticket_number' => null], 'user_id = ?', [$u['id']]);
});
Auth::revokeAll((int) $u['id']);
Audit::log(null, 'role.assign', 'user', (int) $u['id'], ['role' => 'super_admin', 'by' => 'server'], 'cli');
echo "✓ $email — главный администратор\n";
