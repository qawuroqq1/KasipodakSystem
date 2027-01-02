<?php
declare(strict_types=1);

namespace KS\Controllers;

use KS\Core\{Access, Audit, Auth, Db, Env, Gender, HttpError, Mailer, Notify, RateLimit, Request, Tickets, V};

final class AuthController
{
    /** Регистрация члена профсоюза: создаётся аккаунт со статусом «ожидает» и заявление в ППО. */
    public static function register(Request $req): array
    {
        RateLimit::hit('register:' . $req->ip, 10, 3600);
        $d = (new V($req->body))
            ->name('last_name', 'Фамилия')->name('first_name', 'Имя')->name('middle_name', 'Отчество', false)
            ->date('birth_date', 'Дата рождения', true, '1930-01-01', date('Y-m-d', strtotime('-16 years')))
            ->enum('gender', 'Пол', ['m', 'f'], false)
            ->email('email')->phone('phone')
            ->str('password', 'Пароль', true, 128, 1)
            ->int('organization_id', 'Организация образования')
            ->int('organization_type_id', 'Вид организации образования')
            ->int('registry_category_id', 'Реестр (персонал по реестру)')
            ->int('position_id', 'Должность')
            ->bool('previous_member')
            ->str('previous_ticket', 'Номер прежнего профбилета', false, 20)
            ->date('union_joined_at', 'Дата первого вступления в Профсоюз', false, '1950-01-01', date('Y-m-d'))
            ->bool('consent')
            ->done();
        if ($e = Auth::passwordProblem($d['password'])) throw new HttpError(422, $e, ['password' => $e]);
        if (!$d['consent']) throw new HttpError(422, 'Необходимо согласие на сбор и обработку персональных данных', ['consent' => 'Обязательно']);
        if ($d['previous_member'] && !$d['union_joined_at']) throw new HttpError(422, 'Укажите дату первого вступления в Профсоюз', ['union_joined_at' => 'Обязательно']);

        $org = Db::one('SELECT id, type_id, has_ppo FROM organizations WHERE id = ? AND is_active = 1', [$d['organization_id']]);
        if (!$org) throw new HttpError(422, 'Выберите организацию из списка', ['organization_id' => 'Не найдена']);
        if ((int) $org['type_id'] !== $d['organization_type_id']) throw new HttpError(422, 'Организация не относится к выбранному виду', ['organization_id' => 'Несоответствие вида']);
        if (!Db::value('SELECT id FROM position_categories WHERE id = ?', [$d['registry_category_id']])) throw new HttpError(422, 'Выберите реестр из списка', ['registry_category_id' => 'Не найден']);
        $posCat = Db::value('SELECT category_id FROM positions WHERE id = ? AND is_active = 1', [$d['position_id']]);
        if ($posCat === null) throw new HttpError(422, 'Выберите должность из списка', ['position_id' => 'Не найдена']);
        if ((int) $posCat !== $d['registry_category_id']) throw new HttpError(422, 'Должность не относится к выбранному реестру', ['position_id' => 'Не из этого реестра']);
        $prevTicket = $d['previous_member'] && $d['previous_ticket'] ? Tickets::previous($d['previous_ticket']) : null;
        if (Db::value('SELECT id FROM users WHERE email = ?', [$d['email']])) throw new HttpError(409, 'Пользователь с таким email уже зарегистрирован', ['email' => 'Занят']);
        if (Db::value('SELECT id FROM users WHERE phone = ?', [$d['phone']])) throw new HttpError(409, 'Пользователь с таким телефоном уже зарегистрирован', ['phone' => 'Занят']);

        $uid = Db::tx(function () use ($d, $org, $prevTicket) {
            $now = Db::now();
            $uid = Db::insert('users', ['email' => $d['email'], 'phone' => $d['phone'], 'password_hash' => password_hash($d['password'], PASSWORD_DEFAULT),
                'password_changed_at' => $now, 'created_at' => $now, 'updated_at' => $now]);
            Db::insert('user_profiles', [
                'user_id' => $uid, 'last_name' => $d['last_name'], 'first_name' => $d['first_name'], 'middle_name' => $d['middle_name'],
                'birth_date' => $d['birth_date'], 'gender' => $d['gender'] ?? Gender::guess($d['middle_name'], $d['last_name']), 'organization_id' => (int) $org['id'], 'position_id' => $d['position_id'],
                'member_status' => 'pending', 'previous_member' => $d['previous_member'] ? 1 : 0,
                'previous_ticket' => $prevTicket,
                'union_joined_at' => $d['previous_member'] ? $d['union_joined_at'] : null,
            ]);
            // Профбилет присваивается сразу при регистрации («01 01 000001»: Профсоюз, регион, порядковый номер; уникален); действует после приёма Профкомом
            Db::update('user_profiles', ['ticket_number' => Tickets::issue($uid, (int) $org['id'])], 'user_id = ?', [$uid]);
            $memberRole = (int) Db::value("SELECT id FROM roles WHERE code = 'member'");
            Db::insert('user_roles', ['user_id' => $uid, 'role_id' => $memberRole, 'scope_type' => 'organization', 'scope_id' => (int) $org['id'], 'created_at' => $now]);
            Db::insert('membership_history', ['user_id' => $uid, 'organization_id' => (int) $org['id'], 'event' => 'applied',
                'note' => $d['previous_member'] ? 'Ранее состоял(а) в Профсоюзе' . ($prevTicket ? ', прежний билет ' . $prevTicket : '') : null, 'created_at' => $now]);
            return $uid;
        });
        Notify::orgAdmins((int) $org['id'], 'members.manage', "Новое заявление на вступление: {$d['last_name']} {$d['first_name']}", '#/members?status=pending', 'user-plus');
        Audit::log($uid, 'auth.register', 'user', $uid, [], $req->ip);
        return ['token' => Auth::issue($uid, $req), 'user' => self::publicUser(Auth::load($uid))];
    }

    public static function login(Request $req): array
    {
        $login = trim((string) $req->input('login', ''));
        $password = (string) $req->input('password', '');
        if ($login === '' || $password === '') throw new HttpError(422, 'Введите email или телефон и пароль');
        RateLimit::hit('login-ip:' . $req->ip, 30, 900);
        $phone = Auth::normalizePhone($login);
        $u = Db::one('SELECT * FROM users WHERE email = ? OR (phone = ? AND ? <> \'\')', [mb_strtolower($login), $phone, $phone]);
        $fail = new HttpError(401, 'Неверный логин или пароль');
        if (!$u) { password_verify($password, '$2y$10$usesomesillystringfore7hnbRJHxXVLeakoG8K30oukPsA.ztMG'); throw $fail; }
        if ($u['locked_until'] && strtotime($u['locked_until']) > time()) throw new HttpError(429, 'Аккаунт временно заблокирован из-за неудачных попыток входа. Попробуйте через 15 минут.');
        if (!password_verify($password, $u['password_hash'])) {
            $fails = (int) $u['failed_logins'] + 1;
            Db::update('users', ['failed_logins' => $fails, 'locked_until' => $fails >= 5 ? date('Y-m-d H:i:s', time() + 900) : null], 'id = ?', [$u['id']]);
            if ($fails >= 5) Audit::log((int) $u['id'], 'auth.locked', 'user', (int) $u['id'], [], $req->ip);
            throw $fail;
        }
        if ($u['is_blocked']) throw new HttpError(403, 'Аккаунт заблокирован. Обратитесь в Профком.');
        if (password_needs_rehash($u['password_hash'], PASSWORD_DEFAULT)) Db::update('users', ['password_hash' => password_hash($password, PASSWORD_DEFAULT)], 'id = ?', [$u['id']]);
        // входы Горкома и ЦК (и те, кто включил сам) — ещё и код: сеанс выдаётся только после него
        if ($step = TwoFactorController::begin($u, $req)) return $step;
        return self::finishLogin($u, $req);
    }

    /** Все проверки пройдены: сбросить счётчик ошибок, записать вход в журнал, выдать сеанс. */
    public static function finishLogin(array $u, Request $req, ?string $code = null): array
    {
        Db::update('users', ['failed_logins' => 0, 'locked_until' => null, 'last_login_at' => Db::now()], 'id = ?', [$u['id']]);
        Audit::log((int) $u['id'], 'auth.login', 'user', (int) $u['id'], $code ? ['code' => $code] : [], $req->ip);
        return ['token' => Auth::issue((int) $u['id'], $req, (bool) $req->input('stay')), 'user' => self::publicUser(Auth::load((int) $u['id']))];
    }

    public static function logout(Request $req): array
    {
        $u = Auth::require($req);
        Db::update('sessions', ['revoked_at' => Db::now()], 'id = ?', [$u['session_id']]);
        return ['ok' => true];
    }

    public static function me(Request $req): array
    {
        return ['user' => self::publicUser(Auth::require($req))];
    }

    /** Восстановление пароля: письмо со ссылкой. Ответ одинаковый, чтобы нельзя было проверить наличие email. */
    public static function forgot(Request $req): array
    {
        RateLimit::hit('forgot:' . $req->ip, 5, 3600);
        $email = mb_strtolower(trim((string) $req->input('email', '')));
        $u = $email ? Db::one('SELECT id, email FROM users WHERE email = ? AND is_blocked = 0', [$email]) : null;
        if ($u) {
            self::sendResetLink((int) $u['id'], $u['email']);
            Audit::log((int) $u['id'], 'auth.reset_requested', 'user', (int) $u['id'], [], $req->ip);
        }
        return ['ok' => true, 'message' => 'Если такой email зарегистрирован, мы отправили на него ссылку для смены пароля.'];
    }

    /** Письмо со ссылкой для смены пароля (действует 1 час). */
    public static function sendResetLink(int $id, string $email): bool
    {
        $token = bin2hex(random_bytes(32));
        Db::insert('password_resets', ['user_id' => $id, 'token_hash' => hash('sha256', $token), 'created_at' => Db::now(), 'expires_at' => date('Y-m-d H:i:s', time() + 3600)]);
        $link = rtrim(Env::get('APP_URL', ''), '/') . '/#/reset?token=' . $token;
        return Mailer::send($email, 'Восстановление пароля — Kasipodak', "Здравствуйте!\n\nДля смены пароля перейдите по ссылке (действует 1 час):\n{$link}\n\nЕсли вы не запрашивали смену пароля, просто проигнорируйте это письмо.");
    }

    public static function reset(Request $req): array
    {
        RateLimit::hit('reset:' . $req->ip, 10, 3600);
        $token = (string) $req->input('token', '');
        $pw = (string) $req->input('password', '');
        if ($e = Auth::passwordProblem($pw)) throw new HttpError(422, $e);
        $r = preg_match('/^[a-f0-9]{64}$/', $token) ? Db::one('SELECT * FROM password_resets WHERE token_hash = ? AND used_at IS NULL', [hash('sha256', $token)]) : null;
        if (!$r || strtotime($r['expires_at']) < time()) throw new HttpError(400, 'Ссылка недействительна или устарела. Запросите новую.');
        Db::tx(function () use ($r, $pw) {
            Db::update('users', ['password_hash' => password_hash($pw, PASSWORD_DEFAULT), 'password_changed_at' => Db::now(), 'failed_logins' => 0, 'locked_until' => null], 'id = ?', [$r['user_id']]);
            Db::update('password_resets', ['used_at' => Db::now()], 'id = ?', [$r['id']]);
            Auth::revokeAll((int) $r['user_id']);
            TwoFactorController::forgetDevices((int) $r['user_id']);
        });
        Audit::log((int) $r['user_id'], 'auth.password_reset', 'user', (int) $r['user_id'], [], $req->ip);
        return ['ok' => true];
    }

    public static function changePassword(Request $req): array
    {
        $u = Auth::require($req);
        RateLimit::hit('chpw:' . $u['id'], 10, 3600);
        $hash = Db::value('SELECT password_hash FROM users WHERE id = ?', [$u['id']]);
        if (!password_verify((string) $req->input('current', ''), $hash)) throw new HttpError(422, 'Текущий пароль указан неверно', ['current' => 'Неверно']);
        $new = (string) $req->input('password', '');
        if ($e = Auth::passwordProblem($new)) throw new HttpError(422, $e, ['password' => $e]);
        Db::update('users', ['password_hash' => password_hash($new, PASSWORD_DEFAULT), 'password_changed_at' => Db::now()], 'id = ?', [$u['id']]);
        Auth::revokeAll($u['id'], $u['session_id']);
        TwoFactorController::forgetDevices($u['id']);
        Audit::log($u['id'], 'auth.password_changed', 'user', $u['id'], [], $req->ip);
        return ['ok' => true];
    }

    /** Данные текущего пользователя для фронтенда: профиль, роли, права и зоны. */
    public static function publicUser(array $u): array
    {
        $org = $u['organization_id'] ? Db::one('SELECT o.id, o.name, o.short_name, o.director_name, o.type_id, o.territory_id, o.bin, o.address, o.office, o.phone, o.email, ot.name AS type_name, t.name AS territory_name, t.path AS territory_path
            FROM organizations o JOIN organization_types ot ON ot.id = o.type_id JOIN territories t ON t.id = o.territory_id WHERE o.id = ?', [$u['organization_id']]) : null;
        if ($org) {
            // «Место работы» (поправки 18.12): область, район и город — по цепочке территорий; улица и дом — из адреса «улица, № дома»
            $chain = Db::all('SELECT id, name, level, kind FROM territories WHERE id IN (' . (implode(',', array_map('intval', array_filter(explode('/', (string) $org['territory_path'])))) ?: '0') . ')');
            $byLevel = []; foreach ($chain as $c) $byLevel[$c['level']] = $c;
            $org['region_name'] = isset($byLevel['region']) && $byLevel['region']['kind'] === 'oblast' ? $byLevel['region']['name'] : null;
            $org['district_name'] = $byLevel['district']['name'] ?? null;
            $org['city_name'] = isset($byLevel['city']) ? preg_replace('/^г\.\s*/u', '', $byLevel['city']['name']) : (isset($byLevel['region']) && $byLevel['region']['kind'] === 'city_republican' ? $byLevel['region']['name'] : null);
            if (preg_match('/^(.*?),\s*(?:№\s*)?([^,]+)$/u', (string) $org['address'], $m)) { $org['street'] = $m[1]; $org['house'] = $m[2]; } else { $org['street'] = $org['address']; $org['house'] = null; }
            unset($org['territory_path']);
            $org['upper_name'] = UnionOrgsController::upperForTerritory((int) $org['territory_id']);   // вышестоящая для самой ППО (24.12)
            $org['upper_head'] = UnionOrgsController::upperRow((int) $org['territory_id'])['head_name'] ?? null;   // ему адресуют ходатайства (30.12)
            // Председатель / администраторы ППО — для кнопки «Связаться с Профкомом»
            $org['committee'] = array_map(static fn($c) => ['id' => (int) $c['user_id'], 'name' => trim("{$c['last_name']} {$c['first_name']} {$c['middle_name']}"), 'role' => $c['role'], 'phone' => $c['phone']],
                Db::all("SELECT ur.user_id, p.last_name, p.first_name, p.middle_name, u.phone, r.name AS role FROM user_roles ur JOIN roles r ON r.id = ur.role_id
                    JOIN user_profiles p ON p.user_id = ur.user_id JOIN users u ON u.id = ur.user_id
                    WHERE ur.scope_type = 'organization' AND ur.scope_id = ? AND r.code = 'ppo_admin' AND u.is_blocked = 0", [$org['id']]));
            // состав Профкома и Ревизионной комиссии — подставляется в акт (30.12)
            $org['bodies'] = ['members' => [], 'krk_chair' => null, 'krk' => []];
            foreach (Db::all("SELECT r.code, p.last_name, p.first_name, p.middle_name FROM user_roles ur JOIN roles r ON r.id = ur.role_id JOIN user_profiles p ON p.user_id = ur.user_id
                    WHERE ur.scope_type = 'organization' AND ur.scope_id = ? AND r.code IN ('ppo_committee', 'revision_chair', 'revision_member') ORDER BY ur.id", [$org['id']]) as $b) {
                $n = trim("{$b['last_name']} {$b['first_name']} {$b['middle_name']}");
                if ($b['code'] === 'revision_chair') $org['bodies']['krk_chair'] = $n; else $org['bodies'][$b['code'] === 'ppo_committee' ? 'members' : 'krk'][] = $n;
            }
        }
        $pos = $u['position_id'] ? Db::one('SELECT p.id, p.name, c.id AS category_id, c.name_ru AS category FROM positions p JOIN position_categories c ON c.id = p.category_id WHERE p.id = ?', [$u['position_id']]) : null;
        $perms = [];
        foreach ($u['roles'] as $r) $perms = array_merge($perms, $r['permissions']);
        $roles = array_map(static function ($r) {
            $scopeName = match ($r['scope_type']) {
                'global' => 'Вся республика',
                'territory' => Db::value('SELECT name FROM territories WHERE id = ?', [$r['scope_id']]),
                'organization' => Db::value('SELECT COALESCE(short_name, name) FROM organizations WHERE id = ?', [$r['scope_id']]),
                default => null,
            };
            return ['id' => $r['id'], 'code' => $r['code'], 'name' => $r['name'], 'level' => $r['level'], 'scope_type' => $r['scope_type'], 'scope_id' => $r['scope_id'], 'scope_name' => $scopeName];
        }, $u['roles']);
        return [
            'id' => $u['id'], 'email' => $u['email'], 'phone' => $u['phone'],
            'last_name' => $u['last_name'], 'first_name' => $u['first_name'], 'middle_name' => $u['middle_name'],
            'birth_date' => $u['birth_date'], 'member_status' => $u['member_status'], 'ticket_number' => $u['ticket_number'],
            'union_joined_at' => $u['union_joined_at'], 'joined_current_at' => $u['joined_current_at'], 'left_at' => $u['left_at'],
            'previous_member' => (bool) $u['previous_member'], 'dues_deduction' => (bool) $u['dues_deduction'],
            'organization' => $org, 'position' => $pos,
            // поправки 18.12: учётная запись — страница профорганизации (Горком, ЦК…), Админ-1 или Админ-2
            'union_org' => $u['union_org_id'] ? UnionOrgsController::shape(Db::one('SELECT * FROM union_orgs WHERE id = ?', [$u['union_org_id']])) : null,
            'is_super' => Access::isSuper($u),
            'admin_slot' => $u['union_org_id'] ? (array_filter($u['roles'], static fn($r) => str_ends_with($r['code'], '_viewer')) ? 2 : 1) : null,
            'roles' => $roles, 'permissions' => array_values(array_unique($perms)),
            'two_factor' => TwoFactorController::state($u),
            'created_at' => $u['created_at'],
        ];
    }
}
