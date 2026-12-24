<?php
declare(strict_types=1);

/**
 * Аппарат Горкома Астаны (список заказчика от 22.12.2026) — ППО Горкома, профбилеты 01 01 000001 … 000007.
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
    5 => ['Исатаева', 'Эльмира', 'Нукеновна', 'Бухгалтер', 3],
    6 => ['Жақыпбек', 'Дархан', 'Жақыпбекұлы', 'Главный специалист по организационным вопросам', 3],
    7 => ['Токбалина', 'Динара', 'Калеловна', 'Главный специалист по правовым вопросам', 3],
];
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
$org = (int) Db::value('SELECT id FROM organizations WHERE name = ? AND territory_id = ?', ['ППО Горкома Астаны', $astana])
    ?: Db::insert('organizations', ['name' => 'ППО Горкома Астаны', 'short_name' => 'ППО Горкома Астаны', 'type_id' => (int) Db::value("SELECT id FROM organization_types WHERE name = 'Иные организации'"),
        'territory_id' => $astana, 'has_ppo' => 1, 'created_at' => $now, 'updated_at' => $now]);
$role = (int) Db::value("SELECT id FROM roles WHERE code = 'member'");
foreach ($rows as $n => [$birth, $phone, $email, $joined]) {
    [$last, $first, $middle, $pos, $cat] = STAFF[$n];
    $ticket = $prefix . str_pad((string) $n, 6, '0', STR_PAD_LEFT);
    if ($t = Db::one('SELECT last_name FROM user_profiles WHERE ticket_number = ?', [$ticket])) { echo ($t['last_name'] === $last ? "• $last $first: уже внесён(а)\n" : "✗ $last $first: номер $ticket занят ({$t['last_name']})\n"); continue; }
    if (Db::value('SELECT id FROM users WHERE email = ? OR phone = ?', [$email, $phone])) { echo "✗ $last $first: такой email или телефон уже есть в системе\n"; $bad++; continue; }
    // должности аппарата нет в справочнике организаций образования: добавляем скрытой, чтобы её не выбирали при регистрации в школах
    $posId = (int) Db::value('SELECT id FROM positions WHERE name = ? ORDER BY is_active DESC, id LIMIT 1', [$pos])
        ?: 0;
    if (!$posId) { $posId = max(9000, (int) Db::value('SELECT MAX(id) FROM positions')) + 1; Db::insert('positions', ['id' => $posId, 'name' => $pos, 'category_id' => $cat, 'is_active' => 0]); }
    Db::tx(function () use ($last, $first, $middle, $birth, $phone, $email, $joined, $ticket, $posId, $org, $role, $now) {
        $uid = Db::insert('users', ['email' => $email, 'phone' => $phone, 'password_hash' => password_hash(bin2hex(random_bytes(24)), PASSWORD_DEFAULT), 'created_at' => $now, 'updated_at' => $now]);
        Db::insert('user_profiles', ['user_id' => $uid, 'last_name' => $last, 'first_name' => $first, 'middle_name' => $middle, 'birth_date' => $birth, 'organization_id' => $org, 'position_id' => $posId,
            'member_status' => 'active', 'ticket_number' => $ticket, 'union_joined_at' => $joined ?? substr($now, 0, 10), 'joined_current_at' => $joined ?? substr($now, 0, 10), 'previous_member' => $joined ? 1 : 0]);
        Db::insert('user_roles', ['user_id' => $uid, 'role_id' => $role, 'scope_type' => 'organization', 'scope_id' => $org, 'created_at' => $now]);
        Db::insert('membership_history', ['user_id' => $uid, 'organization_id' => $org, 'event' => 'joined', 'note' => 'Внесён(а) при запуске системы', 'created_at' => $now]);
        Audit::log(null, 'member.create', 'user', $uid, ['by' => 'server'], 'cli');
    });
    echo "✓ $last $first, профбилет 01 01 " . substr($ticket, 4) . "\n";
}
exit($bad ? 1 : 0);
