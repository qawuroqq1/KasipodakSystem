<?php
declare(strict_types=1);

/**
 * Создание первого администратора (или назначение роли существующему пользователю).
 *
 *   php bin/create-admin.php --role=republic_admin --email=admin@example.kz --phone=+77011234567 \
 *       --last="Фамилия" --first="Имя" --birth=1985-01-31 --organization=1
 *   php bin/create-admin.php --role=city_admin --territory="г. Астана" --email=... (остальные поля так же)
 *   php bin/create-admin.php --role=ppo_admin --organization=15 --email=существующий@email   — назначить роль существующему
 *
 * Пароль запрашивается интерактивно (не попадает в историю команд).
 */

require dirname(__DIR__) . '/src/bootstrap.php';

use KS\Core\{Audit, Auth, Db};

if (PHP_SAPI !== 'cli') exit("CLI only\n");
$o = getopt('', ['role:', 'email:', 'phone:', 'last:', 'first:', 'middle:', 'birth:', 'organization:', 'territory:', 'position:', 'password:']);
$fail = static function (string $m): never { fwrite(STDERR, "Ошибка: $m\n"); exit(1); };

$role = Db::one('SELECT * FROM roles WHERE code = ?', [$o['role'] ?? '']) ?? $fail('укажите --role=republic_admin | city_admin | ppo_admin');
$email = mb_strtolower(trim($o['email'] ?? '')) ?: $fail('укажите --email');

$scopeType = $role['scope_type'] === 'any' ? (isset($o['territory']) ? 'territory' : (isset($o['organization']) ? 'organization' : 'global')) : $role['scope_type'];
$scopeId = null;
if ($scopeType === 'territory') {
    $t = Db::one('SELECT id FROM territories WHERE name = ? OR id = ?', [$o['territory'] ?? '', (int) ($o['territory'] ?? 0)]) ?? $fail('территория не найдена (--territory="г. Астана")');
    $scopeId = (int) $t['id'];
} elseif ($scopeType === 'organization') {
    $scopeId = (int) ($o['organization'] ?? 0);
    Db::value('SELECT id FROM organizations WHERE id = ?', [$scopeId]) ?: $fail('организация не найдена (--organization=ID)');
}

$user = Db::one('SELECT id FROM users WHERE email = ?', [$email]);
// поправки 18.12: администраторы ЦК и Горкома — это страницы профорганизаций, а не члены профсоюза
$unionOrg = null;
if (in_array($role['code'], ['republic_admin', 'republic_viewer'], true)) $unionOrg = Db::one("SELECT * FROM union_orgs WHERE level = 'central' ORDER BY id LIMIT 1");
elseif (in_array($role['code'], ['city_admin', 'city_viewer'], true)) {
    foreach (array_reverse(array_filter(explode('/', (string) Db::value('SELECT path FROM territories WHERE id = ?', [$scopeId])))) as $tid)
        if ($unionOrg = Db::one('SELECT * FROM union_orgs WHERE territory_id = ?', [(int) $tid])) break;
}
if (!$user && $unionOrg) {
    $phone = Auth::normalizePhone($o['phone'] ?? '') ?: $fail('укажите --phone=+77XXXXXXXXX');
    $pw = $o['password'] ?? null;
    if ($pw === null) {
        echo 'Пароль: '; system('stty -echo 2>/dev/null'); $pw = trim((string) fgets(STDIN)); system('stty echo 2>/dev/null'); echo "\n";
    }
    if ($e = Auth::passwordProblem($pw)) $fail($e);
    $uid = Db::tx(function () use ($email, $phone, $pw, $unionOrg) {
        $now = Db::now();
        $uid = Db::insert('users', ['email' => $email, 'phone' => $phone, 'password_hash' => password_hash($pw, PASSWORD_DEFAULT), 'union_org_id' => (int) $unionOrg['id'], 'password_changed_at' => $now, 'created_at' => $now, 'updated_at' => $now]);
        Db::insert('user_profiles', ['user_id' => $uid, 'last_name' => mb_substr((string) ($unionOrg['short_name'] ?: $unionOrg['name']), 0, 100), 'first_name' => '', 'birth_date' => '1900-01-01', 'member_status' => 'org']);
        return $uid;
    });
    echo "✓ вход профорганизации «{$unionOrg['name']}» создан (id $uid)\n";
} elseif (!$user) {
    $orgId = (int) ($o['organization'] ?? 0) ?: null;
    if (!$orgId) {
        // администратору нужна организация в профиле; если её нет — создаём служебную запись аппарата профсоюза
        $terr = $scopeType === 'territory' ? $scopeId : (int) Db::value("SELECT id FROM territories WHERE name = 'г. Астана'");
        $orgId = (int) (Db::value('SELECT id FROM organizations WHERE name = ?', ['Аппарат профсоюза']) ?: Db::insert('organizations', [
            'name' => 'Аппарат профсоюза', 'short_name' => 'Аппарат профсоюза', 'type_id' => (int) Db::value('SELECT MAX(id) FROM organization_types'),
            'territory_id' => $terr, 'has_ppo' => 0, 'created_at' => Db::now(), 'updated_at' => Db::now()]));
    }
    $phone = Auth::normalizePhone($o['phone'] ?? '') ?: $fail('укажите --phone=+77XXXXXXXXX');
    $last = trim($o['last'] ?? '') ?: $fail('укажите --last');
    $first = trim($o['first'] ?? '') ?: $fail('укажите --first');
    $birth = $o['birth'] ?? $fail('укажите --birth=YYYY-MM-DD');
    \DateTime::createFromFormat('!Y-m-d', $birth) ?: $fail('неверная дата рождения');
    $position = (int) ($o['position'] ?? 0) ?: (int) Db::value("SELECT id FROM positions WHERE name = 'Директор'");
    $pw = $o['password'] ?? null;
    if ($pw === null) {
        echo 'Пароль: '; system('stty -echo 2>/dev/null'); $pw = trim((string) fgets(STDIN)); system('stty echo 2>/dev/null'); echo "\n";
    }
    if ($e = Auth::passwordProblem($pw)) $fail($e);
    $uid = Db::tx(function () use ($email, $phone, $pw, $last, $first, $o, $birth, $orgId, $position) {
        $now = Db::now();
        $uid = Db::insert('users', ['email' => $email, 'phone' => $phone, 'password_hash' => password_hash($pw, PASSWORD_DEFAULT), 'password_changed_at' => $now, 'created_at' => $now, 'updated_at' => $now]);
        Db::insert('user_profiles', ['user_id' => $uid, 'last_name' => $last, 'first_name' => $first, 'middle_name' => $o['middle'] ?? null, 'birth_date' => $birth,
            'organization_id' => $orgId, 'position_id' => $position, 'member_status' => 'active', 'ticket_number' => \KS\Core\Tickets::issue($uid, $orgId),
            'union_joined_at' => date('Y-m-d'), 'joined_current_at' => date('Y-m-d')]);
        Db::insert('user_roles', ['user_id' => $uid, 'role_id' => (int) Db::value("SELECT id FROM roles WHERE code = 'member'"), 'scope_type' => 'organization', 'scope_id' => $orgId, 'created_at' => $now]);
        return $uid;
    });
    echo "✓ пользователь создан (id $uid)\n";
} else {
    $uid = (int) $user['id'];
}

if (!Db::value('SELECT id FROM user_roles WHERE user_id = ? AND role_id = ? AND scope_type = ? AND ' . ($scopeId === null ? 'scope_id IS NULL' : 'scope_id = ?'), array_merge([$uid, $role['id'], $scopeType], $scopeId === null ? [] : [$scopeId]))) {
    Db::insert('user_roles', ['user_id' => $uid, 'role_id' => (int) $role['id'], 'scope_type' => $scopeType, 'scope_id' => $scopeId, 'created_at' => Db::now()]);
}
Audit::log(null, 'cli.create_admin', 'user', $uid, ['role' => $role['code'], 'scope_type' => $scopeType, 'scope_id' => $scopeId], 'cli');
echo "✓ роль «{$role['name']}» назначена\n";
