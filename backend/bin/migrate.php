<?php
declare(strict_types=1);

/**
 * Применяет миграции и заполняет справочники.
 *   php bin/migrate.php          — применить новые миграции и обновить справочники
 *   php bin/migrate.php --status — показать применённые миграции
 * Повторный запуск безопасен: справочники обновляются по id, данные пользователей не трогаются.
 */

require dirname(__DIR__) . '/src/bootstrap.php';

use KS\Core\Db;

if (PHP_SAPI !== 'cli') exit("CLI only\n");

$pdo = Db::pdo();
$sqlite = Db::driver() === 'sqlite';

function ks_sql_for_driver(string $sql, bool $sqlite): string
{
    if (!$sqlite) return $sql;
    $sql = preg_replace('/\)\s*ENGINE=InnoDB[^;]*;/i', ');', $sql);
    $sql = preg_replace('/INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY/i', 'INTEGER PRIMARY KEY AUTOINCREMENT', $sql);
    return str_ireplace(' UNSIGNED', '', $sql);
}

$hasTable = static function (string $t) use ($sqlite): bool {
    return (bool) ($sqlite
        ? Db::value("SELECT name FROM sqlite_master WHERE type='table' AND name = ?", [$t])
        : Db::value('SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?', [$t]));
};

$applied = $hasTable('schema_migrations') ? array_column(Db::all('SELECT version FROM schema_migrations'), 'version') : [];
if (in_array('--status', $argv, true)) { echo "Применены: " . implode(', ', $applied ?: ['—']) . "\n"; exit; }

foreach (glob(dirname(__DIR__) . '/database/migrations/*.sql') as $file) {
    $version = basename($file, '.sql');
    if (in_array($version, $applied, true)) continue;
    echo "→ миграция $version\n";
    $sql = ks_sql_for_driver(file_get_contents($file), $sqlite);
    $sql = preg_replace('/--[^\n]*/', '', $sql); // комментарии (в т.ч. в конце строк) убираем до разбиения по «;»
    foreach (array_filter(array_map('trim', explode(';', $sql))) as $stmt) $pdo->exec($stmt);
    Db::insert('schema_migrations', ['version' => $version, 'applied_at' => Db::now()]);
}

/* ------------------------------------------------------------ Роли и права */
$permissions = [
    'members.view' => 'Просмотр членов профсоюза', 'members.manage' => 'Управление членами (приём, исключение, правка)',
    'members.import' => 'Массовый импорт членов', 'structure.view' => 'Просмотр структуры профсоюза',
    'structure.manage' => 'Управление территориальной структурой', 'organizations.manage' => 'Добавление и правка организаций образования',
    'roles.assign' => 'Назначение ролей нижестоящим администраторам', 'birthdays.view' => 'Просмотр дней рождения',
    'finance.view' => 'Просмотр финансов', 'finance.manage' => 'Внесение и правка финансовых операций',
    'finance.audit' => 'Просмотр финансов ППО в своей зоне (Горком)',
    'requests.review' => 'Рассмотрение заявок на матпомощь и заявлений', 'content.manage' => 'Публикация объявлений, мероприятий, документов, архив документов',
    'requests.final' => 'Окончательное решение по матпомощи (Горком): одобрить или отказать',
    'requests.view' => 'Просмотр заявок своей зоны (без права решения)',
    'finreport.manage' => 'Отчёты по финансам ППО: приём и правка (бухгалтер Горкома)',
    'content.view' => 'Просмотр материалов ППО', 'analytics.view' => 'Аналитика численности', 'audit.view' => 'Журнал действий',
    'system.admin' => 'Управление системой: все учётные записи, входы профорганизаций, состояние сервера',
];
$roles = [
    'member' => ['Член профсоюза', 0, 'organization', ['content.view', 'birthdays.view']],
    // Финансы ППО ведёт председатель: отдельная роль «Финансовый пользователь» упразднена (поправки заказчика 01.12.2026)
    // Поправки 13.12: структуру видит и роли назначает только Горком (и выше); ППО загружает членов из Excel; Горком видит финансы ППО
    'ppo_admin' => ['Председатель Профкома', 2, 'organization', ['members.view', 'members.manage', 'members.import', 'birthdays.view', 'requests.review', 'content.manage', 'content.view', 'analytics.view', 'finance.view', 'finance.manage']],
    // Поправки 14.12: роли ППО, которые назначает Горком, — только статус (все решения принимает Председатель Профкома)
    'ppo_committee' => ['Член Профкома', 1, 'organization', ['content.view', 'birthdays.view']],
    'revision_chair' => ['Председатель Ревизионной комиссии Профкома', 1, 'organization', ['content.view', 'birthdays.view']],
    'revision_member' => ['Член Ревизионной комиссии Профкома', 1, 'organization', ['content.view', 'birthdays.view']],
    'labor_inspector' => ['Технический инспектор по охране труда', 1, 'organization', ['content.view', 'birthdays.view']],
    // Поправки 18.12: Горком и ЦК — страницы профорганизаций с двумя входами. Админ-1 управляет, Админ-2 (аппарат) только смотрит.
    // Дни рождения у Горкома и ЦК убраны; ЦК не загружает членов и не рассматривает заявки — только наблюдает.
    'city_admin' => ['Горком — Админ-1', 3, 'territory', ['members.view', 'members.manage', 'members.import', 'requests.view', 'requests.review', 'requests.final', 'content.manage', 'content.view', 'roles.assign', 'analytics.view', 'structure.view', 'structure.manage', 'organizations.manage', 'audit.view', 'finance.audit']],
    // Поправка 02.01.2027: отчёты по финансам получают бухгалтеры Горкома — принимают и правят; Админ-1 только смотрит
    'city_accountant' => ['Бухгалтер Горкома', 2, 'territory', ['finreport.manage']],
    'city_viewer' => ['Горком — Админ-2 (просмотр)', 3, 'territory', ['members.view', 'requests.view', 'content.view', 'analytics.view', 'structure.view', 'finance.audit']],
    'republic_admin' => ['ЦК — Админ-1', 4, 'global', ['members.view', 'content.manage', 'content.view', 'roles.assign', 'analytics.view', 'structure.view', 'structure.manage', 'organizations.manage', 'audit.view', 'finance.audit']],
    'republic_viewer' => ['ЦК — Админ-2 (просмотр)', 4, 'global', ['members.view', 'content.view', 'analytics.view', 'structure.view', 'finance.audit']],
    // «Главный Админ» (поправки 22.12): ведёт всю систему. Назначается только на сервере: php bin/make-super.php
    'super_admin' => ['Главный администратор', 9, 'global', ['system.admin', 'members.view', 'members.manage', 'members.import', 'requests.view', 'requests.review', 'requests.final', 'content.manage', 'content.view',
        'roles.assign', 'analytics.view', 'structure.view', 'structure.manage', 'organizations.manage', 'audit.view', 'finance.audit']],
];
foreach ($permissions as $code => $name) {
    if (Db::value('SELECT id FROM permissions WHERE code = ?', [$code])) Db::update('permissions', ['name' => $name], 'code = ?', [$code]);
    else Db::insert('permissions', ['code' => $code, 'name' => $name]);
}
$newRoles = [];
foreach ($roles as $code => [$name, $level, $scope, $perms]) {
    $rid = Db::value('SELECT id FROM roles WHERE code = ?', [$code]);
    if ($rid) Db::update('roles', ['name' => $name, 'level' => $level, 'scope_type' => $scope], 'id = ?', [$rid]);
    else $newRoles[] = $code;
    $rid = $rid ?: Db::insert('roles', ['code' => $code, 'name' => $name, 'level' => $level, 'scope_type' => $scope, 'is_system' => 1]);
    Db::run('DELETE FROM role_permissions WHERE role_id = ?', [$rid]);
    foreach ($perms as $p) Db::insert('role_permissions', ['role_id' => (int) $rid, 'permission_id' => (int) Db::value('SELECT id FROM permissions WHERE code = ?', [$p])]);
}
// Упразднённые роли: снимаем назначения и удаляем саму роль (для баз, созданных до поправок)
foreach (['finance'] as $code) {
    $rid = Db::value('SELECT id FROM roles WHERE code = ?', [$code]);
    if (!$rid) continue;
    Db::run('DELETE FROM user_roles WHERE role_id = ?', [$rid]);
    Db::run('DELETE FROM role_permissions WHERE role_id = ?', [$rid]);
    Db::run('DELETE FROM roles WHERE id = ?', [$rid]);
    echo "✓ роль «{$code}» упразднена\n";
}
// Аппарат Горкома (02.01.2027): заказчик завёл «ППО аппарата Горкома» в районе Байқоңыр — семеро из прежней «ППО аппарата Профсоюза» переходят в неё
// вместе с билетами, ролями и документами; прежняя, оставшись пустой, скрывается. Это одна и та же организация, поэтому в истории членства перевода нет
$apOld = (int) Db::value("SELECT id FROM organizations WHERE short_name = 'ППО аппарата Профсоюза' AND is_active = 1 ORDER BY id LIMIT 1");
$apNew = (int) Db::value("SELECT id FROM organizations WHERE short_name = 'ППО аппарата Горкома' AND is_active = 1 ORDER BY id LIMIT 1");
if ($apOld && $apNew) {
    $n = (int) Db::value("SELECT COUNT(*) FROM user_profiles WHERE organization_id = ? AND member_status = 'active'", [$apOld]);
    Db::tx(static function () use ($apOld, $apNew) {
        foreach (['user_profiles', 'membership_history', 'requests', 'proposals', 'ppo_submissions'] as $t) Db::run("UPDATE $t SET organization_id = ? WHERE organization_id = ?", [$apNew, $apOld]);
        foreach (['user_roles', 'announcements', 'events', 'documents', 'archive_documents'] as $t) Db::run("UPDATE $t SET scope_id = ? WHERE scope_type = 'organization' AND scope_id = ?", [$apNew, $apOld]);
        Db::run("UPDATE proposals SET to_id = ? WHERE to_type = 'organization' AND to_id = ?", [$apNew, $apOld]);
        Db::run("UPDATE financial_transactions SET unit_id = ? WHERE unit_type = 'organization' AND unit_id = ?", [$apNew, $apOld]);
        Db::run('UPDATE organizations SET is_active = 0, has_ppo = 0, updated_at = ? WHERE id = ?', [Db::now(), $apOld]);
    });
    echo "✓ в «ППО аппарата Горкома» перенесено: $n чел., прежняя ППО аппарата закрыта\n";
}
// Роль бухгалтера появилась 02.01.2027: один раз выдаём её бухгалтерам аппарата Горкома Астаны. Дальше назначает и снимает Горком
if (in_array('city_accountant', $newRoles, true)) {
    $rid = (int) Db::value("SELECT id FROM roles WHERE code = 'city_accountant'");
    $city = (int) Db::value("SELECT id FROM territories WHERE parent_id IS NULL AND name = 'Астана'");
    foreach (Db::all("SELECT p.user_id, p.last_name, p.first_name FROM user_profiles p JOIN organizations o ON o.id = p.organization_id JOIN positions pos ON pos.id = p.position_id
            WHERE o.short_name IN ('ППО аппарата Горкома', 'ППО аппарата Профсоюза') AND o.is_active = 1 AND p.member_status = 'active' AND pos.name IN ('Главный бухгалтер', 'Бухгалтер')") as $a) {
        Db::insert('user_roles', ['user_id' => (int) $a['user_id'], 'role_id' => $rid, 'scope_type' => 'territory', 'scope_id' => $city, 'granted_by' => null, 'created_at' => Db::now()]);
        \KS\Core\Auth::revokeAll((int) $a['user_id']);   // новой роли нужен код при входе
        echo "✓ бухгалтер Горкома: {$a['last_name']} {$a['first_name']}\n";
    }
}
// Пол уже внесённых членов профсоюза — по отчеству; где определить нельзя, Профком укажет в карточке
foreach (Db::all("SELECT user_id, last_name, middle_name FROM user_profiles WHERE gender IS NULL AND member_status <> 'org'") as $r)
    if ($g = \KS\Core\Gender::guess($r['middle_name'], $r['last_name'])) Db::update('user_profiles', ['gender' => $g], 'user_id = ?', [$r['user_id']]);
echo "✓ роли и права\n";

/* ------------------------------------------------------------ Профбилеты: «01 01 000001» (поправки 14.12.2026) */
// Номера старого формата (9 цифр, «ПБ-…») переводятся в новый: код Профсоюза + код региона организации + порядковый номер.
// Порядок выдачи сохраняется (по старому номеру); номер остаётся за человеком.
$oldTickets = Db::all("SELECT user_id, organization_id, ticket_number FROM user_profiles WHERE ticket_number IS NOT NULL ORDER BY ticket_number, user_id");
$moved = 0;
foreach ($oldTickets as $r) {
    if (\KS\Core\Tickets::own($r['ticket_number']) === $r['ticket_number']) continue;
    $new = \KS\Core\Tickets::issue((int) $r['user_id'], (int) $r['organization_id'] ?: null);
    Db::update('user_profiles', ['ticket_number' => $new], 'user_id = ?', [$r['user_id']]);
    Db::insert('membership_history', ['user_id' => (int) $r['user_id'], 'organization_id' => (int) $r['organization_id'], 'event' => 'ticket', 'note' => "Профбилет {$r['ticket_number']} → $new (новая нумерация)", 'created_at' => Db::now()]);
    $moved++;
}
// Заявления, ожидающие приёма, тоже получают номер
foreach (Db::all("SELECT user_id, organization_id FROM user_profiles WHERE ticket_number IS NULL AND member_status = 'pending'") as $r) Db::update('user_profiles', ['ticket_number' => \KS\Core\Tickets::issue((int) $r['user_id'], (int) $r['organization_id'])], 'user_id = ?', [$r['user_id']]);
echo "✓ профбилеты (01 01 000001)" . ($moved ? ", переведено в новый формат: $moved" : '') . "\n";

/* ------------------------------------------------------------ Справочники из документов профсоюза */
$ref = json_decode(file_get_contents(dirname(__DIR__) . '/database/seeds/reference.json'), true);
$upsert = static function (string $table, array $row): void {
    if (Db::value("SELECT id FROM $table WHERE id = ?", [$row['id']])) { $id = $row['id']; unset($row['id']); Db::update($table, $row, 'id = ?', [$id]); }
    else Db::insert($table, $row);
};
foreach ($ref['position_categories'] as $c) $upsert('position_categories', ['id' => $c['id'], 'code' => $c['code'], 'name_ru' => $c['name_ru'], 'name_kz' => $c['name_kz']]);
$posIds = [];
foreach ($ref['positions'] as $pi => $p) { $upsert('positions', ['id' => $p['id'], 'name' => $p['name'], 'category_id' => $p['category_id'], 'group_label' => $p['group'], 'is_active' => 1, 'sort_order' => $pi + 1]); $posIds[] = $p['id']; }
Db::run('UPDATE positions SET is_active = 0 WHERE id NOT IN (' . Db::in($posIds) . ')', $posIds);
foreach ($ref['organization_types'] as $i => $t) $upsert('organization_types', ['id' => $t['id'], 'name' => $t['name'], 'sort' => $i]);
echo '✓ должности: ' . count($ref['positions']) . ', виды организаций: ' . count($ref['organization_types']) . "\n";

// Территории добавляются только при первой установке (дальше ими управляет республиканский уровень)
if (!Db::value('SELECT COUNT(*) FROM territories')) {
    $paths = [];
    foreach ($ref['territories'] as $t) {
        $path = ($t['parent_id'] ? $paths[$t['parent_id']] : '/') . $t['id'] . '/';
        $paths[$t['id']] = $path;
        Db::insert('territories', ['id' => $t['id'], 'parent_id' => $t['parent_id'], 'level' => $t['level'], 'kind' => $t['kind'], 'name' => $t['name'], 'path' => $path, 'created_at' => Db::now()]);
    }
    if (!$sqlite) $pdo->exec('ALTER TABLE territories AUTO_INCREMENT = 1000');
    echo '✓ административно-территориальная структура: ' . count($ref['territories']) . "\n";
}
// Новые районы (поправки 13.12): добавляются в существующие базы по названию, без жёсткого id
foreach ([['г. Астана', 'район Сарайшык']] as [$cityName, $districtName]) {
    $city = Db::one("SELECT id, path FROM territories WHERE name = ? AND level = 'city'", [$cityName]);
    // район мог уже получить казахское написание (поправки 18.12)
    if (!$city || Db::value('SELECT id FROM territories WHERE parent_id = ? AND name IN (?, ?)', [$city['id'], $districtName, 'район Сарайшық'])) continue;
    $tid = Db::insert('territories', ['parent_id' => $city['id'], 'level' => 'district', 'kind' => 'district', 'name' => $districtName, 'path' => $city['path'], 'created_at' => Db::now()]);
    Db::update('territories', ['path' => $city['path'] . $tid . '/'], 'id = ?', [$tid]);
    echo "✓ добавлен $districtName\n";
}
// «Филиалы» (поправки 16.12): отдельный раздел структуры для филиалов ЦК (около 10–12 по РК), идёт после Обкомов
if (!Db::value("SELECT id FROM territories WHERE parent_id IS NULL AND kind = 'branches'")) {
    $tid = Db::insert('territories', ['parent_id' => null, 'level' => 'region', 'kind' => 'branches', 'name' => 'Филиалы', 'path' => '/tmp/', 'created_at' => Db::now()]);
    Db::update('territories', ['path' => '/' . $tid . '/'], 'id = ?', [$tid]);
    echo "✓ добавлен раздел «Филиалы»\n";
}
// «Профкомы ЦК» (поправки 22.12): первичные профсоюзные организации, которые подчиняются напрямую ЦК, — после «Филиалов»
if (!Db::value("SELECT id FROM territories WHERE parent_id IS NULL AND kind = 'central_ppo'")) {
    $tid = Db::insert('territories', ['parent_id' => null, 'level' => 'region', 'kind' => 'central_ppo', 'name' => 'Первичные профсоюзные организации', 'path' => '/tmp/', 'created_at' => Db::now()]);
    Db::update('territories', ['path' => '/' . $tid . '/'], 'id = ?', [$tid]);
    echo "✓ добавлен раздел «Первичные профсоюзные организации» ЦК\n";
}

/* ------------------------------------------------------------ Справочник областей и районов (поправки 18.12) */
// Названия по списку заказчика; переименования — на месте, новые районы и города добавляются по имени (id в базе могут отличаться от справочника)
foreach ([['район Байконыр', 'район Байқоңыр'], ['район Нура', 'район Нұра'], ['район Сарайшык', 'район Сарайшық'], ['район Туран', 'Туранский район']] as [$old, $new])
    Db::run('UPDATE territories SET name = ? WHERE name = ?', [$new, $old]);
// Повторы районов (30.12): прежние обновления добавляли «Сарайшық» заново. Остаётся первый, всё, что привязано к повторам, переходит к нему
foreach (Db::all("SELECT parent_id, name, MIN(id) AS keep FROM territories WHERE level = 'district' GROUP BY parent_id, name HAVING COUNT(*) > 1") as $g) {
    $keep = (int) $g['keep'];
    foreach (Db::all('SELECT id FROM territories WHERE parent_id = ? AND name = ? AND id <> ?', [$g['parent_id'], $g['name'], $keep]) as $d) {
        $dup = (int) $d['id'];
        if (Db::value('SELECT id FROM territories WHERE parent_id = ?', [$dup])) continue;   // есть вложенные — не трогаем
        Db::tx(static function () use ($keep, $dup) {
            foreach (['organizations', 'union_orgs'] as $t) Db::run("UPDATE $t SET territory_id = ? WHERE territory_id = ?", [$keep, $dup]);
            foreach (['user_roles', 'announcements', 'events', 'documents', 'archive_documents'] as $t) Db::run("UPDATE $t SET scope_id = ? WHERE scope_type = 'territory' AND scope_id = ?", [$keep, $dup]);
            Db::run("UPDATE proposals SET to_id = ? WHERE to_type = 'territory' AND to_id = ?", [$keep, $dup]);
            Db::run('DELETE FROM territories WHERE id = ?', [$dup]);
        });
    }
    echo "✓ убраны повторы: {$g['name']}\n";
}
$refToDb = []; $added = 0;
foreach ($ref['territories'] as $t) {
    $parent = $t['parent_id'] ? ($refToDb[$t['parent_id']] ?? null) : null;
    if ($t['parent_id'] && !$parent) continue;
    $row = $parent ? Db::one('SELECT id, path FROM territories WHERE parent_id = ? AND name = ?', [$parent['id'], $t['name']])
                   : Db::one('SELECT id, path FROM territories WHERE parent_id IS NULL AND name = ?', [$t['name']]);
    if (!$row) {
        $id = Db::insert('territories', ['parent_id' => $parent['id'] ?? null, 'level' => $t['level'], 'kind' => $t['kind'], 'name' => $t['name'], 'path' => '/tmp/', 'created_at' => Db::now()]);
        $path = ($parent['path'] ?? '/') . $id . '/';
        Db::update('territories', ['path' => $path], 'id = ?', [$id]);
        $row = ['id' => $id, 'path' => $path]; $added++;
    }
    $refToDb[$t['id']] = $row;
}
if ($added) echo "✓ справочник районов и городов: добавлено $added\n";

/* ------------------------------------------------------------ Профсоюзные организации: ЦК и Горком Астаны (поправки 18.12) */
if (!Db::value("SELECT id FROM union_orgs WHERE level = 'central'")) {
    Db::insert('union_orgs', ['level' => 'central', 'territory_id' => null,
        'name' => 'ОО «Казахстанский отраслевой Профсоюз работников просвещения, науки и высшего образования»',
        'short_name' => 'Казахстанский отраслевой Профсоюз работников просвещения, науки и высшего образования',
        'bin' => '600500022478', 'kind_label' => 'Отраслевой профсоюз', 'city' => 'Астана', 'street' => 'Абая', 'house' => '38', 'office' => '315', 'phone' => '8-7172-21-04-54',
        'member_text' => 'Қазақстан Республикасы Кәсіподақтар Федерациясының мүшелік ұйымы', 'created_at' => Db::now(), 'updated_at' => Db::now()]);
    echo "✓ страница ЦК\n";
}
$astana = Db::value("SELECT id FROM territories WHERE parent_id IS NULL AND name = 'Астана'");
if ($astana && !Db::value('SELECT id FROM union_orgs WHERE territory_id = ?', [$astana])) {
    Db::insert('union_orgs', ['level' => 'oblast', 'territory_id' => (int) $astana,
        'name' => 'ОО «Профсоюз работников образования города Астаны»', 'short_name' => 'Профсоюз работников образования города Астаны',
        'bin' => '000240005304', 'kind_label' => 'Областная профсоюзная организация (столица, город республиканского значения)', 'city' => 'Астана', 'street' => 'Абая', 'house' => '38', 'office' => '401',
        'phone' => '8-7172-21-10-84', 'member_since' => '2000-02-20', 'created_at' => Db::now(), 'updated_at' => Db::now()]);
    echo "✓ страница Горкома Астаны\n";
}
// поправки 21.12: на карточке ЦК — наименование на казахском
Db::run("UPDATE union_orgs SET name_kz = ? WHERE level = 'central' AND (name_kz IS NULL OR name_kz = '')", ['Қазақстандық салалық оқу-ағарту, ғылым және жоғары білім қызметкерлерінің салалық Кәсіподағы']);
// поправки 22.12: на карточке Горкома Астаны — наименование на казахском
Db::run("UPDATE union_orgs SET name_kz = ? WHERE bin = '000240005304' AND (name_kz IS NULL OR name_kz = '')", ['Астана қаласының білім беру қызметкерлерінің Кәсіподағы']);
// Админы ЦК и Горкомов становятся страницами своих профорганизаций (без ФИО и профбилета)
foreach (Db::all("SELECT ur.user_id, r.code, ur.scope_id FROM user_roles ur JOIN roles r ON r.id = ur.role_id JOIN users u ON u.id = ur.user_id
        JOIN user_profiles p ON p.user_id = u.id LEFT JOIN organizations o ON o.id = p.organization_id
        WHERE r.code IN ('republic_admin', 'republic_viewer', 'city_admin', 'city_viewer') AND u.union_org_id IS NULL AND (p.organization_id IS NULL OR o.name = 'Аппарат профсоюза')") as $a) {
    if (str_starts_with($a['code'], 'republic')) $uo = Db::value("SELECT id FROM union_orgs WHERE level = 'central'");
    else {
        $path = (string) Db::value('SELECT path FROM territories WHERE id = ?', [$a['scope_id']]);
        $uo = null;
        foreach (array_reverse(array_filter(explode('/', $path))) as $tid) if ($uo = Db::value('SELECT id FROM union_orgs WHERE territory_id = ?', [(int) $tid])) break;
    }
    if (!$uo) continue;
    $old = Db::value('SELECT ticket_number FROM user_profiles WHERE user_id = ?', [$a['user_id']]);
    $uoName = (string) Db::value('SELECT COALESCE(short_name, name) FROM union_orgs WHERE id = ?', [$uo]);
    Db::update('users', ['union_org_id' => (int) $uo], 'id = ?', [$a['user_id']]);
    Db::update('user_profiles', ['member_status' => 'org', 'ticket_number' => null, 'previous_ticket' => null, 'organization_id' => null, 'last_name' => mb_substr($uoName, 0, 100), 'first_name' => '', 'middle_name' => null], 'user_id = ?', [$a['user_id']]);
    Db::run("DELETE FROM user_roles WHERE user_id = ? AND role_id = (SELECT id FROM roles WHERE code = 'member')", [$a['user_id']]);
    // номер, выданный служебной учётной записи, освобождается: первый член профсоюза региона получит «…000001»
    if ($old && preg_match('/^\d{10}$/', (string) $old)) {
        $prefix = substr((string) $old, 0, 4); $max = 0;
        foreach (Db::all('SELECT ticket_number AS t FROM user_profiles WHERE ticket_number LIKE ? UNION ALL SELECT previous_ticket FROM user_profiles WHERE previous_ticket LIKE ?', [$prefix . '%', $prefix . '%']) as $r)
            if (preg_match('/^\d{10}$/', (string) $r['t'])) $max = max($max, (int) substr((string) $r['t'], 4));
        Db::run('UPDATE ticket_seq SET last_no = ? WHERE prefix = ?', [$max, $prefix]);
    }
    echo "✓ учётная запись #{$a['user_id']} — страница профорганизации\n";
}
// служебная «организация» для админов больше не нужна — скрываем, если в ней никого нет
$apparat = Db::value("SELECT id FROM organizations WHERE name = 'Аппарат профсоюза' AND is_active = 1");
if ($apparat && !Db::value('SELECT user_id FROM user_profiles WHERE organization_id = ?', [$apparat])) Db::update('organizations', ['is_active' => 0, 'has_ppo' => 0], 'id = ?', [$apparat]);

$finCats = [
    ['income', 'Членские профсоюзные взносы'], ['income', 'Средства вышестоящей организации'], ['income', 'Спонсорская и благотворительная помощь'], ['income', 'Прочие поступления'],
    ['expense', 'Материальная (благотворительная) помощь'], ['expense', 'Культурно-массовые мероприятия'], ['expense', 'Спортивные мероприятия, спартакиада'],
    ['expense', 'Поздравления и подарки'], ['expense', 'Обучение профактива'], ['expense', 'Отчисления вышестоящей организации'],
    ['expense', 'Канцелярские и хозяйственные расходы'], ['expense', 'Прочие расходы'],
];
foreach ($finCats as [$type, $name]) if (!Db::value('SELECT id FROM financial_categories WHERE type = ? AND name = ?', [$type, $name])) Db::insert('financial_categories', ['type' => $type, 'name' => $name, 'is_system' => 1]);
// «Оздоровление» убрано (поправки 13.12): категория удаляется, если по ней нет операций, иначе остаётся только для истории
if ($oz = Db::value("SELECT id FROM financial_categories WHERE name = 'Оздоровление' AND is_system = 1")) {
    if (!Db::value('SELECT id FROM financial_transactions WHERE category_id = ? LIMIT 1', [$oz])) Db::run('DELETE FROM financial_categories WHERE id = ?', [$oz]);
}
echo "✓ категории финансов\n";

// Официальные документы: Правила (Положение) о матпомощи — PDF лежат в статике фронтенда (assets/docs)
$docs = [
    ['aid_rules', 'ru', 'Положение об оказании благотворительной помощи членам профсоюза', 'assets/docs/polozhenie-matpomoshch-ru.pdf',
        'Утверждено на заседании Исполкома Профсоюза работников образования города Астаны, Постановление № 7 п. 7 от «19» декабря 2025 г. Вступает в силу с 1 января 2026 г.'],
    ['aid_rules', 'kz', 'Кәсіподақ мүшелеріне қайырымдылық көмек көрсету туралы ереже', 'assets/docs/polozhenie-matpomoshch-kz.pdf',
        'Астана қаласы білім беру қызметкерлері кәсіподағы Атқару комитетінің отырысында бекітілген, 2025 жылғы 19 желтоқсандағы № 7 қаулы, 7-тармақ.'],
    ['award_rules', 'ru', 'Положение о наградах Профсоюза работников образования города Астаны', 'assets/docs/polozhenie-o-nagradah-ru.pdf',
        'Утверждено на заседании Исполкома Профсоюза работников образования города Астаны, Постановление № 3 п. 3 от «25» июня 2020 г.'],
];
foreach ($docs as [$cat, $lang, $title, $url, $desc]) {
    if (!Db::value('SELECT id FROM documents WHERE public_url = ?', [$url])) Db::insert('documents', ['scope_type' => 'global', 'scope_id' => null, 'category' => $cat, 'title' => $title, 'description' => $desc, 'lang' => $lang, 'public_url' => $url, 'created_at' => Db::now()]);
}
// Положение о наградах — отдельный пункт в меню «Документов» (02.01.2027)
Db::run("UPDATE documents SET category = 'award_rules' WHERE public_url = 'assets/docs/polozhenie-o-nagradah-ru.pdf'");
echo "✓ официальные документы\n";
echo "Готово.\n";
