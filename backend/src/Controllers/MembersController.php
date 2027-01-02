<?php
declare(strict_types=1);

namespace KS\Controllers;

use KS\Core\{Access, Audit, Auth, Db, Gender, HttpError, Notify, RateLimit, Request, Tickets, V};

/** Профиль ЧП и управление членами профсоюза в пределах зоны доступа. */
final class MembersController
{
    private const SELECT = 'SELECT u.id, u.email, u.phone, u.is_blocked, u.last_login_at, u.created_at,
        p.last_name, p.first_name, p.middle_name, p.birth_date, p.gender, p.on_leave, p.member_status, p.ticket_number, p.union_joined_at, p.joined_current_at,
        p.left_at, p.previous_member, p.previous_ticket, p.dues_deduction, p.organization_id, p.position_id,
        o.name AS organization_name, o.short_name AS organization_short, t.name AS territory_name,
        pos.name AS position_name, pc.name_ru AS registry_category, pc.id AS registry_category_id
        FROM users u JOIN user_profiles p ON p.user_id = u.id
        LEFT JOIN organizations o ON o.id = p.organization_id
        LEFT JOIN territories t ON t.id = o.territory_id
        LEFT JOIN positions pos ON pos.id = p.position_id
        LEFT JOIN position_categories pc ON pc.id = pos.category_id';

    /* ------------------------------------------------------------ Свой профиль */

    public static function profile(Request $req): array
    {
        $u = Auth::require($req);
        $row = Db::one(self::SELECT . ' WHERE u.id = ?', [$u['id']]);
        return ['profile' => self::shape($row, true), 'user' => AuthController::publicUser($u),
            'history' => Db::all('SELECT event, note, created_at FROM membership_history WHERE user_id = ? ORDER BY id DESC', [$u['id']])];
    }

    /**
     * Самостоятельно ЧП меняет только контакты, отчество и должность.
     * ФИО, дата рождения и организация меняются через Профком (проверка документов).
     */
    public static function updateProfile(Request $req): array
    {
        $u = Auth::require($req);
        $locked = array_intersect(array_keys($req->body), ['last_name', 'first_name', 'birth_date', 'gender', 'on_leave', 'organization_id', 'member_status', 'ticket_number']);
        if ($locked) throw new HttpError(403, 'ФИО, дату рождения, пол и организацию может изменить только Профком');
        $v = new V($req->body);
        if ($v->has('email')) $v->email('email');
        if ($v->has('phone')) $v->phone('phone');
        if ($v->has('middle_name')) $v->name('middle_name', 'Отчество', false);
        if ($v->has('position_id')) $v->int('position_id', 'Должность');
        $d = $v->done();
        if (isset($d['position_id']) && !Db::value('SELECT id FROM positions WHERE id = ? AND is_active = 1', [$d['position_id']])) throw new HttpError(422, 'Выберите должность из списка');
        if (isset($d['position_id']) && !empty($req->body['registry_category_id']) && (int) Db::value('SELECT category_id FROM positions WHERE id = ?', [$d['position_id']]) !== (int) $req->body['registry_category_id'])
            throw new HttpError(422, 'Должность не относится к выбранному реестру', ['position_id' => 'Не из этого реестра']);
        if (isset($d['email']) && Db::value('SELECT id FROM users WHERE email = ? AND id <> ?', [$d['email'], $u['id']])) throw new HttpError(409, 'Этот email уже используется');
        if (isset($d['phone']) && Db::value('SELECT id FROM users WHERE phone = ? AND id <> ?', [$d['phone'], $u['id']])) throw new HttpError(409, 'Этот телефон уже используется');
        Db::tx(function () use ($d, $u) {
            $users = array_intersect_key($d, ['email' => 1, 'phone' => 1]);
            if ($users) Db::update('users', $users + ['updated_at' => Db::now()], 'id = ?', [$u['id']]);
            $prof = array_intersect_key($d, ['middle_name' => 1, 'position_id' => 1]);
            if ($prof) Db::update('user_profiles', $prof, 'user_id = ?', [$u['id']]);
        });
        Audit::log($u['id'], 'profile.update', 'user', $u['id'], ['fields' => array_keys($d)], $req->ip);
        $req->user = null;
        return self::profile($req);
    }

    /** Повторное вступление: профбилет сохраняется за человеком пожизненно. */
    public static function rejoin(Request $req): array
    {
        $u = Auth::require($req);
        if ($u['member_status'] !== 'left') throw new HttpError(400, 'Повторное вступление доступно только выбывшим участникам');
        $d = (new V($req->body))->int('organization_id', 'Организация')->done();
        if (!Db::value('SELECT id FROM organizations WHERE id = ? AND is_active = 1', [$d['organization_id']])) throw new HttpError(422, 'Организация не найдена');
        Db::tx(function () use ($u, $d) {
            Db::update('user_profiles', ['member_status' => 'pending', 'organization_id' => $d['organization_id']], 'user_id = ?', [$u['id']]);
            Db::run("UPDATE user_roles SET scope_id = ? WHERE user_id = ? AND role_id = (SELECT id FROM roles WHERE code = 'member')", [$d['organization_id'], $u['id']]);
            Db::insert('membership_history', ['user_id' => $u['id'], 'organization_id' => $d['organization_id'], 'event' => 'applied', 'note' => 'Повторное вступление', 'created_at' => Db::now()]);
        });
        Notify::orgAdmins($d['organization_id'], 'members.manage', "Повторное заявление на вступление: {$u['last_name']} {$u['first_name']}", '#/members?status=pending', 'user-plus');
        return ['ok' => true];
    }

    /* ------------------------------------------------------------ Реестр (админы) */

    public static function index(Request $req): array
    {
        $u = Auth::require($req);
        Access::require($u, 'members.view');
        [$cond, $p] = Access::orgFilter($u, 'members.view');
        $cond = "($cond) AND p.member_status <> 'org'";   // служебные входы (Горком, ЦК, главный администратор) — не члены профсоюза
        $where = [$cond];
        if ($s = $req->q('status')) { $where[] = 'p.member_status = ?'; $p[] = (string) $s; }
        if ($o = $req->q('organization_id')) { $where[] = 'p.organization_id = ?'; $p[] = (int) $o; }
        if ($tid = $req->q('territory_id')) { $path = Db::value('SELECT path FROM territories WHERE id = ?', [(int) $tid]); $where[] = 't.path LIKE ?'; $p[] = ($path ?: '/none/') . '%'; }
        if ($c = $req->q('category_id')) { $where[] = 'pc.id = ?'; $p[] = (int) $c; }
        if ($q = trim((string) $req->q('q', ''))) {
            $where[] = '(p.last_name LIKE ? OR p.first_name LIKE ? OR p.middle_name LIKE ? OR u.phone LIKE ? OR u.email LIKE ? OR p.ticket_number LIKE ?)';
            array_push($p, ...array_fill(0, 6, '%' . $q . '%'));
        }
        $sort = match ($req->q('sort')) { 'joined' => 'p.joined_current_at', 'org' => 'o.name', 'birth' => 'p.birth_date', default => 'p.last_name' };
        $dir = $req->q('dir') === 'desc' ? 'DESC' : 'ASC';
        $per = min(100, max(5, (int) $req->q('per_page', 25)));
        $page = max(1, (int) $req->q('page', 1));
        $sqlWhere = ' WHERE ' . implode(' AND ', $where);
        $total = (int) Db::value('SELECT COUNT(*) FROM users u JOIN user_profiles p ON p.user_id = u.id LEFT JOIN organizations o ON o.id = p.organization_id LEFT JOIN territories t ON t.id = o.territory_id LEFT JOIN positions pos ON pos.id = p.position_id LEFT JOIN position_categories pc ON pc.id = pos.category_id' . $sqlWhere, $p);
        $rows = Db::all(self::SELECT . $sqlWhere . " ORDER BY $sort $dir, p.first_name LIMIT $per OFFSET " . (($page - 1) * $per), $p);
        $counts = [];
        foreach (Db::all('SELECT p.member_status, COUNT(*) AS n FROM users u JOIN user_profiles p ON p.user_id = u.id LEFT JOIN organizations o ON o.id = p.organization_id LEFT JOIN territories t ON t.id = o.territory_id WHERE ' . $cond . ' GROUP BY p.member_status', array_slice($p, 0, substr_count($cond, '?'))) as $r) $counts[$r['member_status']] = (int) $r['n'];
        return ['items' => array_map(static fn($r) => self::shape($r, true), $rows), 'total' => $total, 'page' => $page, 'per_page' => $per, 'counts' => $counts];
    }

    public static function show(Request $req): array
    {
        $u = Auth::require($req);
        $row = self::loadInZone($u, $req->params['id'], 'members.view');
        $id = (int) $row['id'];
        return [
            'member' => self::shape($row, true),
            'roles' => array_map(static fn($r) => ['id' => $r['id'], 'code' => $r['code'], 'name' => $r['name'], 'scope_type' => $r['scope_type'], 'scope_id' => $r['scope_id']], Auth::roles($id)),
            'history' => Db::all('SELECT event, note, created_at FROM membership_history WHERE user_id = ? ORDER BY id DESC', [$id]),
            'requests' => Db::all('SELECT id, type, aid_type, amount, status, created_at FROM requests WHERE user_id = ? ORDER BY id DESC LIMIT 20', [$id]),
        ];
    }

    public static function create(Request $req): array
    {
        $u = Auth::require($req);
        $d = self::validateMember($req->body, true);
        Access::requireOrg($u, 'members.manage', $d['organization_id']);
        if (Db::value('SELECT id FROM users WHERE email = ? OR phone = ?', [$d['email'], $d['phone']])) throw new HttpError(409, 'Пользователь с таким email или телефоном уже есть');
        $temp = self::tempPassword();
        $id = Db::tx(fn() => self::insertMember($d, $temp, $u['id']));
        Audit::log($u['id'], 'member.create', 'user', $id, ['organization_id' => $d['organization_id']], $req->ip);
        return ['id' => $id, 'temp_password' => $temp, 'message' => 'Участник добавлен. Передайте ему временный пароль — его нужно сменить при первом входе.'];
    }

    public static function update(Request $req): array
    {
        $u = Auth::require($req);
        $row = self::loadInZone($u, $req->params['id'], 'members.manage');
        $d = self::validateMember($req->body, false);
        if (isset($d['organization_id']) && $d['organization_id'] !== (int) $row['organization_id']) Access::requireOrg($u, 'members.manage', $d['organization_id']);
        if (isset($d['email']) && Db::value('SELECT id FROM users WHERE email = ? AND id <> ?', [$d['email'], $row['id']])) throw new HttpError(409, 'Этот email уже используется');
        if (isset($d['phone']) && Db::value('SELECT id FROM users WHERE phone = ? AND id <> ?', [$d['phone'], $row['id']])) throw new HttpError(409, 'Этот телефон уже используется');
        Db::tx(function () use ($d, $row, $u) {
            $users = array_intersect_key($d, ['email' => 1, 'phone' => 1]);
            if ($users) Db::update('users', $users + ['updated_at' => Db::now()], 'id = ?', [$row['id']]);
            $prof = array_intersect_key($d, array_flip(['last_name', 'first_name', 'middle_name', 'birth_date', 'organization_id', 'position_id', 'union_joined_at', 'dues_deduction', 'gender', 'on_leave']));
            if (isset($prof['dues_deduction'])) $prof['dues_deduction'] = $prof['dues_deduction'] ? 1 : 0;
            if (isset($prof['on_leave'])) $prof['on_leave'] = $prof['on_leave'] ? 1 : 0;
            if ($prof) Db::update('user_profiles', $prof, 'user_id = ?', [$row['id']]);
            if (isset($d['organization_id']) && $d['organization_id'] !== (int) $row['organization_id']) {
                Db::run("UPDATE user_roles SET scope_id = ? WHERE user_id = ? AND role_id = (SELECT id FROM roles WHERE code = 'member')", [$d['organization_id'], $row['id']]);
                Db::insert('membership_history', ['user_id' => $row['id'], 'organization_id' => $d['organization_id'], 'event' => 'transferred', 'note' => 'Перевод в другую организацию', 'actor_id' => $u['id'], 'created_at' => Db::now()]);
            }
        });
        Audit::log($u['id'], 'member.update', 'user', (int) $row['id'], ['fields' => array_keys($d)], $req->ip);
        return self::show($req);
    }

    /** Приём в профсоюз: профбилет выдаётся один раз; при повторном вступлении сохраняется прежний. */
    public static function approve(Request $req): array
    {
        $u = Auth::require($req);
        $row = self::loadInZone($u, $req->params['id'], 'members.manage');
        if (!in_array($row['member_status'], ['pending', 'rejected'], true)) throw new HttpError(400, 'Участник уже принят или выбыл');
        $d = (new V($req->body))->date('union_joined_at', 'Дата первого вступления', false, '1950-01-01', date('Y-m-d'))->bool('use_previous_ticket')->done();
        $ticket = self::activate($u, $row, $d['union_joined_at'] ?? null, (bool) $d['use_previous_ticket']);
        RequestsController::closeJoin((int) $row['id'], 'approved', $u['id'], 'Принят(а) в Профсоюз');
        Audit::log($u['id'], 'member.approve', 'user', (int) $row['id'], ['ticket' => $ticket], $req->ip);
        return ['ok' => true, 'ticket_number' => $ticket];
    }

    /**
     * Приём в профсоюз (из раздела «Члены профсоюза» или по заявлению о вступлении).
     * Профбилет один на всю жизнь: если Профком подтвердил прежний билет, он восстанавливается вместо выданного при регистрации.
     */
    public static function activate(array $u, array $row, ?string $joinedAt, bool $usePrevious): string
    {
        $id = (int) $row['id'];
        $ticket = $row['ticket_number'];
        $prev = Tickets::own($row['previous_ticket']); // восстановить можно только билет ЦСП; старые билеты других Профсоюзов — справочно
        if ($usePrevious && $prev && $prev !== $ticket) {
            if (Db::value('SELECT user_id FROM user_profiles WHERE ticket_number = ? AND user_id <> ?', [$prev, $id])) throw new HttpError(409, 'Указанный прежний профбилет закреплён за другим человеком — проверьте данные');
            $ticket = $prev;
        }
        $today = date('Y-m-d');
        $ticket = Db::tx(function () use ($id, $ticket, $today, $joinedAt, $row, $u) {
            $ticket = $ticket ?: Tickets::issue($id); // заявления, поданные до появления автонумерации
            Db::update('user_profiles', ['member_status' => 'active', 'ticket_number' => $ticket, 'joined_current_at' => $today, 'left_at' => null,
                'union_joined_at' => $joinedAt ?? $row['union_joined_at'] ?? $today], 'user_id = ?', [$id]);
            Db::insert('membership_history', ['user_id' => $id, 'organization_id' => (int) $row['organization_id'], 'event' => 'joined', 'note' => 'Профбилет ' . $ticket, 'actor_id' => $u['id'], 'created_at' => Db::now()]);
            return $ticket;
        });
        Notify::user($id, 'Добро пожаловать в Профсоюз! Ваш профбилет: ' . $ticket, '#/profile', 'check-circle');
        return $ticket;
    }

    public static function reject(Request $req): array
    {
        $u = Auth::require($req);
        $row = self::loadInZone($u, $req->params['id'], 'members.manage');
        if ($row['member_status'] !== 'pending') throw new HttpError(400, 'Отклонить можно только заявление в статусе «ожидает»');
        $reason = (new V($req->body))->str('reason', 'Причина', true, 255)->done()['reason'];
        Db::update('user_profiles', ['member_status' => 'rejected'], 'user_id = ?', [$row['id']]);
        Db::insert('membership_history', ['user_id' => (int) $row['id'], 'organization_id' => (int) $row['organization_id'], 'event' => 'rejected', 'note' => $reason, 'actor_id' => $u['id'], 'created_at' => Db::now()]);
        RequestsController::closeJoin((int) $row['id'], 'rejected', $u['id'], $reason);
        Notify::user((int) $row['id'], 'Заявление на вступление отклонено: ' . $reason, '#/profile', 'alert');
        Audit::log($u['id'], 'member.reject', 'user', (int) $row['id'], ['reason' => $reason], $req->ip);
        return ['ok' => true];
    }

    /** Исключение / выход: аккаунт и профбилет сохраняются (билет неактивен до повторного вступления). */
    public static function exclude(Request $req): array
    {
        $u = Auth::require($req);
        $row = self::loadInZone($u, $req->params['id'], 'members.manage');
        if ((int) $row['id'] === $u['id']) throw new HttpError(400, 'Нельзя исключить самого себя');
        if ($row['member_status'] !== 'active') throw new HttpError(400, 'Участник не является действующим членом');
        $reason = (new V($req->body))->str('reason', 'Основание', true, 255)->done()['reason'];
        Db::tx(function () use ($row, $u, $reason) {
            Db::update('user_profiles', ['member_status' => 'left', 'left_at' => date('Y-m-d'), 'dues_deduction' => 0], 'user_id = ?', [$row['id']]);
            // административные роли снимаются, роль «член профсоюза» остаётся для доступа к личному кабинету
            Db::run("DELETE FROM user_roles WHERE user_id = ? AND role_id <> (SELECT id FROM roles WHERE code = 'member')", [$row['id']]);
            Db::insert('membership_history', ['user_id' => (int) $row['id'], 'organization_id' => (int) $row['organization_id'], 'event' => 'left', 'note' => $reason, 'actor_id' => $u['id'], 'created_at' => Db::now()]);
        });
        Audit::log($u['id'], 'member.exclude', 'user', (int) $row['id'], ['reason' => $reason], $req->ip);
        return ['ok' => true];
    }

    public static function block(Request $req): array { return self::setBlocked($req, true); }
    public static function unblock(Request $req): array { return self::setBlocked($req, false); }

    private static function setBlocked(Request $req, bool $blocked): array
    {
        $u = Auth::require($req);
        $row = self::loadInZone($u, $req->params['id'], 'members.manage');
        if ((int) $row['id'] === $u['id']) throw new HttpError(400, 'Нельзя заблокировать самого себя');
        $targetLevel = max(array_merge([0], array_column(Auth::roles((int) $row['id']), 'level')));
        $myLevel = max(array_merge([0], array_column($u['roles'], 'level')));
        if ($targetLevel >= $myLevel) throw new HttpError(403, 'Нельзя заблокировать пользователя с равными или более высокими правами');
        $reason = $blocked ? (new V($req->body))->str('reason', 'Причина блокировки', true, 255)->done()['reason'] : null;
        Db::update('users', ['is_blocked' => $blocked ? 1 : 0, 'blocked_reason' => $reason, 'updated_at' => Db::now()], 'id = ?', [$row['id']]);
        if ($blocked) Auth::revokeAll((int) $row['id']);
        Audit::log($u['id'], $blocked ? 'member.block' : 'member.unblock', 'user', (int) $row['id'], $reason ? ['reason' => $reason] : [], $req->ip);
        return ['ok' => true];
    }

    /** Массовый импорт из CSV (UTF-8, разделитель «;»). Не более 1000 строк за раз. */
    public static function import(Request $req): array
    {
        $u = Auth::require($req);
        Access::require($u, 'members.import');
        RateLimit::hit('import:' . $u['id'], 10, 3600);
        $rows = self::readCsv($req, ['last_name', 'first_name', 'middle_name', 'birth_date', 'email', 'phone', 'organization_id', 'position']);
        $created = []; $errors = [];
        $posIndex = [];
        foreach (Db::all('SELECT id, name FROM positions') as $p) $posIndex[mb_strtolower($p['name'])] ??= (int) $p['id'];
        foreach ($rows as $i => $r) {
            try {
                $r['position_id'] = $posIndex[mb_strtolower(trim($r['position'] ?? ''))] ?? null;
                if (!$r['position_id']) throw new HttpError(422, 'должность не найдена в справочнике');
                if (trim((string) ($r['union_joined_at'] ?? '')) === '') unset($r['union_joined_at']);
                $d = self::validateMember($r, true);
                if (!Access::canOrg($u, 'members.manage', $d['organization_id'])) throw new HttpError(403, 'организация вне зоны доступа');
                if (Db::value('SELECT id FROM users WHERE email = ? OR phone = ?', [$d['email'], $d['phone']])) throw new HttpError(409, 'email или телефон уже зарегистрирован');
                $temp = self::tempPassword();
                $id = Db::tx(fn() => self::insertMember($d, $temp, $u['id'], 'active'));
                $created[] = ['row' => $i + 2, 'id' => $id, 'name' => $d['last_name'] . ' ' . $d['first_name'], 'temp_password' => $temp];
            } catch (HttpError $e) {
                $errors[] = ['row' => $i + 2, 'error' => $e->getMessage()];
            }
        }
        Audit::log($u['id'], 'member.import', null, null, ['created' => count($created), 'errors' => count($errors)], $req->ip);
        return ['created' => $created, 'errors' => $errors];
    }

    /* ------------------------------------------------------------ helpers */

    public static function readCsv(Request $req, array $expected): array
    {
        $f = $req->files['file'] ?? null;
        if (!$f || $f['error'] !== UPLOAD_ERR_OK || $f['size'] > 5_000_000) throw new HttpError(422, 'Загрузите CSV-файл до 5 МБ');
        $h = fopen($f['tmp_name'], 'r');
        $first = fgets($h); rewind($h);
        $sep = substr_count((string) $first, ';') >= substr_count((string) $first, ',') ? ';' : ',';
        $head = fgetcsv($h, 0, $sep);
        if (!$head) throw new HttpError(422, 'Пустой файл');
        $head = array_map(static fn($x) => mb_strtolower(trim(preg_replace('/^\xEF\xBB\xBF/', '', (string) $x))), $head);
        $missing = array_diff(array_filter($expected, static fn($c) => !in_array($c, ['middle_name', 'gender', 'union_joined_at', 'short_name', 'bin', 'address'], true)), $head);
        if ($missing) throw new HttpError(422, 'В файле нет столбцов: ' . implode(', ', $missing));
        $rows = [];
        while (($line = fgetcsv($h, 0, $sep)) !== false) {
            if (count(array_filter($line, static fn($x) => trim((string) $x) !== '')) === 0) continue;
            $rows[] = array_combine($head, array_pad(array_slice($line, 0, count($head)), count($head), ''));
            if (count($rows) > 1000) throw new HttpError(422, 'Не более 1000 строк за один импорт');
        }
        fclose($h);
        return $rows;
    }

    private static function validateMember(array $in, bool $full): array
    {
        if (array_key_exists('gender', $in)) $in['gender'] = Gender::parse($in['gender']);
        if ($full && empty($in['gender'])) $in['gender'] = Gender::guess((string) ($in['middle_name'] ?? ''), (string) ($in['last_name'] ?? ''));
        $v = new V($in);
        $f = static fn($k) => $full || array_key_exists($k, $in);
        if ($f('last_name')) $v->name('last_name', 'Фамилия');
        if ($f('first_name')) $v->name('first_name', 'Имя');
        if ($f('middle_name')) $v->name('middle_name', 'Отчество', false);
        if ($f('birth_date')) $v->date('birth_date', 'Дата рождения', true, '1930-01-01', date('Y-m-d', strtotime('-16 years')));
        if ($f('email')) $v->email('email');
        if ($f('phone')) $v->phone('phone');
        if ($f('organization_id')) $v->int('organization_id', 'Организация');
        if ($f('position_id')) $v->int('position_id', 'Должность');
        if (array_key_exists('union_joined_at', $in)) $v->date('union_joined_at', 'Дата первого вступления', false, '1950-01-01', date('Y-m-d'));
        if (array_key_exists('dues_deduction', $in)) $v->bool('dues_deduction');
        if (array_key_exists('gender', $in)) { if ($in['gender'] === '?') throw new HttpError(422, 'Пол: укажите М или Ж', ['gender' => 'М или Ж']); $v->enum('gender', 'Пол', ['m', 'f'], false); }
        if (array_key_exists('on_leave', $in)) $v->bool('on_leave');
        $d = $v->done();
        if (isset($d['organization_id']) && !Db::value('SELECT id FROM organizations WHERE id = ?', [$d['organization_id']])) throw new HttpError(422, 'Организация не найдена');
        if (isset($d['position_id']) && !Db::value('SELECT id FROM positions WHERE id = ?', [$d['position_id']])) throw new HttpError(422, 'Должность не найдена');
        // если в форме выбран реестр — должность обязана относиться к нему
        if (isset($d['position_id']) && !empty($in['registry_category_id']) && (int) Db::value('SELECT category_id FROM positions WHERE id = ?', [$d['position_id']]) !== (int) $in['registry_category_id'])
            throw new HttpError(422, 'Должность не относится к выбранному реестру', ['position_id' => 'Не из этого реестра']);
        return $d;
    }

    private static function insertMember(array $d, string $password, int $actor, string $status = 'active'): int
    {
        $now = Db::now();
        $id = Db::insert('users', ['email' => $d['email'], 'phone' => $d['phone'], 'password_hash' => password_hash($password, PASSWORD_DEFAULT), 'created_at' => $now, 'updated_at' => $now]);
        $ticket = Tickets::issue($id, (int) $d['organization_id']);
        Db::insert('user_profiles', ['user_id' => $id, 'last_name' => $d['last_name'], 'first_name' => $d['first_name'], 'middle_name' => $d['middle_name'] ?? null,
            'birth_date' => $d['birth_date'], 'gender' => $d['gender'] ?? null, 'on_leave' => empty($d['on_leave']) ? 0 : 1, 'organization_id' => $d['organization_id'], 'position_id' => $d['position_id'], 'member_status' => $status,
            'ticket_number' => $ticket, 'union_joined_at' => $d['union_joined_at'] ?? date('Y-m-d'), 'joined_current_at' => date('Y-m-d')]);
        Db::insert('user_roles', ['user_id' => $id, 'role_id' => (int) Db::value("SELECT id FROM roles WHERE code = 'member'"), 'scope_type' => 'organization', 'scope_id' => $d['organization_id'], 'granted_by' => $actor, 'created_at' => $now]);
        Db::insert('membership_history', ['user_id' => $id, 'organization_id' => $d['organization_id'], 'event' => 'joined', 'note' => 'Добавлен(а) Профкомом, билет ' . $ticket, 'actor_id' => $actor, 'created_at' => $now]);
        return $id;
    }

    public static function tempPassword(): string
    {
        $alphabet = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ';
        $s = '';
        for ($i = 0; $i < 8; $i++) $s .= $alphabet[random_int(0, strlen($alphabet) - 1)];
        return $s . random_int(10, 99);
    }

    public static function row(int $id): ?array { return Db::one(self::SELECT . ' WHERE u.id = ?', [$id]); }

    /** Загружает участника, только если его организация в зоне доступа; иначе 404 (не раскрываем существование). */
    public static function loadInZone(array $u, int $id, string $perm): array
    {
        $row = Db::one(self::SELECT . ' WHERE u.id = ?', [$id]);
        if (!$row || !Access::canOrg($u, $perm, $row['organization_id'] !== null ? (int) $row['organization_id'] : null)) throw new HttpError(404, 'Участник не найден');
        return $row;
    }

    public static function shape(array $r, bool $full): array
    {
        $out = [
            'id' => (int) $r['id'],
            'last_name' => $r['last_name'], 'first_name' => $r['first_name'], 'middle_name' => $r['middle_name'],
            'full_name' => trim($r['last_name'] . ' ' . $r['first_name'] . ' ' . ($r['middle_name'] ?? '')),
            'member_status' => $r['member_status'], 'ticket_number' => $r['ticket_number'],
            'organization_id' => $r['organization_id'] !== null ? (int) $r['organization_id'] : null,
            'organization' => $r['organization_short'] ?: $r['organization_name'], 'organization_full' => $r['organization_name'], 'territory' => $r['territory_name'],
            'position_id' => $r['position_id'] !== null ? (int) $r['position_id'] : null, 'position' => $r['position_name'],
            'registry_category' => $r['registry_category'], 'registry_category_id' => $r['registry_category_id'] !== null ? (int) $r['registry_category_id'] : null,
        ];
        if ($full) $out += [
            'email' => $r['email'], 'phone' => $r['phone'], 'birth_date' => $r['birth_date'], 'gender' => $r['gender'], 'on_leave' => (bool) $r['on_leave'], 'is_blocked' => (bool) $r['is_blocked'],
            'union_joined_at' => $r['union_joined_at'], 'joined_current_at' => $r['joined_current_at'], 'left_at' => $r['left_at'],
            'previous_member' => (bool) $r['previous_member'], 'previous_ticket' => $r['previous_ticket'], 'dues_deduction' => (bool) $r['dues_deduction'],
            'last_login_at' => $r['last_login_at'], 'created_at' => $r['created_at'],
        ];
        return $out;
    }
}
