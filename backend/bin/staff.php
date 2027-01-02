<?php
declare(strict_types=1);

/**
 * ППО аппарата Профсоюза работников образования города Астаны (список заказчика от 30.12.2026), профбилеты 01 01 000001 … 000007.
 * Это первичка внутри Горкома без образования юридического лица: председатель Горкома — Алиев Б. А., председатель самой ППО — Жақыпбек Д. Ж.
 *
 *   php bin/staff.php --reserve          — придержать первые семь номеров, пока данные не внесены
 *   php bin/staff.php < sotrudniki.csv   — внести людей
 *
 * Строка CSV (через «;»): номер;дата рождения ДД.ММ.ГГГГ;телефон;email[;дата первого вступления ДД.ММ.ГГГГ]
 * Личные данные в репозитории не хранятся. Пароль каждый задаёт сам через «Забыли пароль?».
 */
require dirname(__DIR__) . '/src/bootstrap.php';

use KS\Core\{Audit, Auth, Db};

if (PHP_SAPI !== 'cli') exit("CLI only\n");
const STAFF = [
    1 => ['Алиев', 'Батыр', 'Алиевич', 'Председатель', 1],
    2 => ['Садыков', 'Кайрат', 'Кусаинович', 'Заместитель председателя', 1],
    3 => ['Амрашева', 'Асель', 'Елутаевна', 'Главный бухгалтер', 1],
    4 => ['Васюк', 'Клавдия', 'Александровна', 'Бухгалтер', 3],
    5 => ['Исатаевна', 'Эльмира', 'Нукеновна', 'Бухгалтер', 3],
    6 => ['Токбалина', 'Динара', 'Калеловна', 'Главный специалист по правовым вопросам', 3],
    7 => ['Жақыпбек', 'Дархан', 'Жақыпбекұлы', 'Главный специалист по организационным вопросам', 3],
];
const STAFF_ROLES = [5 => 'ppo_committee', 6 => 'ppo_committee', 7 => 'ppo_admin'];   // члены Профкома и Председатель Профкома
const STAFF_ORG = 'Первичная организация аппарата Профсоюза работников образования города Астаны';
$prefix = '0101';
if (array_key_exists('reserve', getopt('', ['reserve']))) {
    $last = Db::value('SELECT last_no FROM ticket_seq WHERE prefix = ?', [$prefix]);
    if ($last === null || $last === false) Db::insert('ticket_seq', ['prefix' => $prefix, 'last_no' => 7]);
    elseif ((int) $last < 7) Db::run('UPDATE ticket_seq SET last_no = 7 WHERE prefix = ?', [$prefix]);
    foreach (Db::all('SELECT ticket_number AS t, last_name AS l, first_name AS f FROM user_profiles WHERE ticket_number LIKE ? AND ticket_number <= ? ORDER BY 1', [$prefix . '%', $prefix . '000007']) as $r)
        echo "  номер {$r['t']} уже занят: {$r['l']} {$r['f']}\n";
    exit("✓ номера 01 01 000001–000007 придержаны для аппарата Горкома\n");
}
$date = static function (string $s): ?string { $d = \DateTime::createFromFormat('!d.m.Y', trim($s)); return $d && $d->format('d.m.Y') === trim($s) ? $d->format('Y-m-d') : null; };
$rows = []; $bad = 0;
while (($line = fgets(STDIN)) !== false) {
    $c = array_map('trim', explode(';', trim(preg_replace('/^\xEF\xBB\xBF/', '', $line))));
    if (!isset(STAFF[(int) $c[0]])) continue;                       // заголовок и пустые строки
    $n = (int) $c[0]; $who = STAFF[$n][0] . ' ' . STAFF[$n][1];
    $birth = $date($c[1] ?? ''); $phone = Auth::normalizePhone($c[2] ?? ''); $email = mb_strtolower($c[3] ?? '');
    $joined = ($c[4] ?? '') === '' ? null : $date($c[4]);
    $why = !$birth ? 'дата рождения' : (!$phone ? 'телефон' : (!filter_var($email, FILTER_VALIDATE_EMAIL) ? 'email' : (($c[4] ?? '') !== '' && !$joined ? 'дата вступления' : null)));
    if ($why) { echo "✗ $who: проверьте поле «{$why}»\n"; $bad++; continue; }
    $rows[$n] = [$birth, $phone, $email, $joined];
}
if (!$rows) { echo "нет строк для внесения\n"; exit(1); }
$now = Db::now();
$astana = (int) Db::value("SELECT id FROM territories WHERE parent_id IS NULL AND name = 'Астана'");
$head = implode(' ', array_slice(STAFF[1], 0, 3));
$org = (int) Db::value("SELECT id FROM organizations WHERE short_name IN ('ППО аппарата Горкома', 'ППО аппарата Профсоюза') AND is_active = 1 ORDER BY CASE WHEN short_name = 'ППО аппарата Горкома' THEN 0 ELSE 1 END, id LIMIT 1")
    ?: Db::insert('organizations', ['name' => STAFF_ORG, 'short_name' => 'ППО аппарата Горкома', 'type_id' => (int) Db::value("SELECT id FROM organization_types WHERE name = 'Иные организации'"),
        'territory_id' => (int) (Db::value("SELECT d.id FROM territories d JOIN territories c ON c.id = d.parent_id WHERE c.parent_id = ? AND d.name = 'район Байқоңыр'", [$astana]) ?: $astana), 'has_ppo' => 1, 'created_at' => $now, 'updated_at' => $now]);
Db::run("UPDATE organizations SET director_name = COALESCE(NULLIF(director_name, ''), ?) WHERE id = ?", [$head, $org]);
Db::run("UPDATE union_orgs SET head_name = ? WHERE territory_id = ? AND (head_name IS NULL OR head_name = '')", [$head, $astana]);
$role = (int) Db::value("SELECT id FROM roles WHERE code = 'member'");
$grant = static function (int $uid, int $n) use ($org, $astana): void {
    // Главный бухгалтер и бухгалтеры принимают отчёты ППО по финансам
    if (in_array($n, [3, 4, 5], true) && ($acc = (int) Db::value("SELECT id FROM roles WHERE code = 'city_accountant'")) && !Db::value('SELECT id FROM user_roles WHERE user_id = ? AND role_id = ?', [$uid, $acc]))
        Db::insert('user_roles', ['user_id' => $uid, 'role_id' => $acc, 'scope_type' => 'territory', 'scope_id' => $astana, 'created_at' => Db::now()]);
    if (!isset(STAFF_ROLES[$n])) return;
    $rid = (int) Db::value('SELECT id FROM roles WHERE code = ?', [STAFF_ROLES[$n]]);
    if (!Db::value("SELECT id FROM user_roles WHERE user_id = ? AND role_id = ? AND scope_type = 'organization' AND scope_id = ?", [$uid, $rid, $org]))
        Db::insert('user_roles', ['user_id' => $uid, 'role_id' => $rid, 'scope_type' => 'organization', 'scope_id' => $org, 'created_at' => Db::now()]);
};
foreach ($rows as $n => [$birth, $phone, $email, $joined]) {
    [$last, $first, $middle, $pos, $cat] = STAFF[$n];
    $ticket = $prefix . str_pad((string) $n, 6, '0', STR_PAD_LEFT);
    if ($t = Db::one('SELECT user_id, last_name FROM user_profiles WHERE ticket_number = ?', [$ticket])) { if ($t['last_name'] === $last) $grant((int) $t['user_id'], $n); else $bad++; echo ($t['last_name'] === $last ? "• $last $first: уже внесён(а)\n" : "✗ $last $first: номер $ticket занят ({$t['last_name']})\n"); continue; }
    if (Db::value('SELECT id FROM users WHERE email = ? OR phone = ?', [$email, $phone])) { echo "✗ $last $first: такой email или телефон уже есть в системе\n"; $bad++; continue; }
    // должности аппарата нет в справочнике организаций образования: добавляем скрытой, чтобы её не выбирали при регистрации в школах
    $posId = (int) Db::value('SELECT id FROM positions WHERE name = ? ORDER BY is_active DESC, id LIMIT 1', [$pos])
        ?: 0;
    if (!$posId) { $posId = max(9000, (int) Db::value('SELECT MAX(id) FROM positions')) + 1; Db::insert('positions', ['id' => $posId, 'name' => $pos, 'category_id' => $cat, 'is_active' => 0]); }
    Db::tx(function () use ($last, $first, $middle, $birth, $phone, $email, $joined, $ticket, $posId, $org, $role, $now, $n, $grant) {
        $uid = Db::insert('users', ['email' => $email, 'phone' => $phone, 'password_hash' => password_hash(bin2hex(random_bytes(24)), PASSWORD_DEFAULT), 'created_at' => $now, 'updated_at' => $now]);
        Db::insert('user_profiles', ['user_id' => $uid, 'last_name' => $last, 'first_name' => $first, 'middle_name' => $middle, 'birth_date' => $birth, 'gender' => \KS\Core\Gender::guess($middle, $last), 'organization_id' => $org, 'position_id' => $posId,
            'member_status' => 'active', 'ticket_number' => $ticket, 'union_joined_at' => $joined ?? substr($now, 0, 10), 'joined_current_at' => $joined ?? substr($now, 0, 10), 'previous_member' => $joined ? 1 : 0]);
        Db::insert('user_roles', ['user_id' => $uid, 'role_id' => $role, 'scope_type' => 'organization', 'scope_id' => $org, 'created_at' => $now]);
        $grant($uid, $n);
        Db::insert('membership_history', ['user_id' => $uid, 'organization_id' => $org, 'event' => 'joined', 'note' => 'Внесён(а) при запуске системы', 'created_at' => $now]);
        Audit::log(null, 'member.create', 'user', $uid, ['by' => 'server'], 'cli');
    });
    echo "✓ $last $first, профбилет 01 01 " . substr($ticket, 4) . (['ppo_committee' => ', член Профкома', 'ppo_admin' => ', Председатель Профкома'][STAFF_ROLES[$n] ?? ''] ?? '') . "\n";
}
exit($bad ? 1 : 0);
