<?php
declare(strict_types=1);

namespace KS\Controllers;

use KS\Core\{Access, Audit, Auth, Db, Env, HttpError, Mailer, RateLimit, Request, V};

/**
 * Панель главного администратора (24.12.2026): все учётные записи системы и её состояние.
 * Доступ — только с правом system.admin; каждое действие попадает в журнал.
 */
final class AdminController
{
    private static function admin(Request $req): array
    {
        $u = Auth::require($req);
        Access::require($u, 'system.admin');
        return $u;
    }

    /** Учётная запись, которой управляют. Себя и другого главного администратора из панели не меняют. */
    private static function target(array $u, Request $req): array
    {
        $t = Db::one('SELECT u.id, u.email, u.phone, u.is_blocked, u.union_org_id, p.last_name, p.first_name, p.member_status FROM users u JOIN user_profiles p ON p.user_id = u.id WHERE u.id = ?', [(int) $req->params['id']])
            ?? throw new HttpError(404, 'Учётная запись не найдена');
        if ((int) $t['id'] === $u['id']) throw new HttpError(403, 'Свои данные меняйте в «Моём профиле»');
        foreach (Auth::roles((int) $t['id']) as $r) if ($r['code'] === 'super_admin') throw new HttpError(403, 'Учётную запись главного администратора меняют только на сервере');
        return $t;
    }

    public static function overview(Request $req): array
    {
        $u = self::admin($req);
        $n = static fn(string $sql, array $p = []): int => (int) Db::value($sql, $p);
        $day = date('Y-m-d H:i:s', time() - 86400);
        $noLogin = Db::all("SELECT id, COALESCE(short_name, name) AS name, level, territory_id FROM union_orgs o WHERE is_active = 1 AND NOT EXISTS
            (SELECT u.id FROM users u JOIN user_roles ur ON ur.user_id = u.id JOIN roles r ON r.id = ur.role_id WHERE u.union_org_id = o.id AND r.code IN ('republic_admin', 'city_admin')) ORDER BY level, name");
        $root = dirname(__DIR__, 3); $ref = @file_get_contents("$root/.git/refs/heads/main");
        $free = @disk_free_space($root); $total = @disk_total_space($root);
        return [
            'counts' => [
                'members' => $n("SELECT COUNT(*) FROM user_profiles WHERE member_status = 'active'"),
                'pending' => $n("SELECT COUNT(*) FROM user_profiles WHERE member_status = 'pending'"),
                'organizations' => $n('SELECT COUNT(*) FROM organizations WHERE is_active = 1'),
                'union_orgs' => $n('SELECT COUNT(*) FROM union_orgs WHERE is_active = 1'),
                'requests' => $n("SELECT COUNT(*) FROM requests WHERE status IN ('pending', 'review', 'sent')"),
                'users' => $n('SELECT COUNT(*) FROM users'),
                'active_day' => $n('SELECT COUNT(*) FROM users WHERE last_login_at >= ?', [$day]),
            ],
            'attention' => [
                'no_login' => array_map(static fn($o) => ['id' => (int) $o['id'], 'name' => $o['name'], 'territory_id' => $o['territory_id'] !== null ? (int) $o['territory_id'] : null], $noLogin),
                'no_chair' => $n("SELECT COUNT(*) FROM organizations o WHERE o.is_active = 1 AND o.has_ppo = 1 AND NOT EXISTS (SELECT ur.id FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE r.code = 'ppo_admin' AND ur.scope_type = 'organization' AND ur.scope_id = o.id)"),
                'blocked' => $n('SELECT COUNT(*) FROM users WHERE is_blocked = 1'),
                'locked_day' => $n("SELECT COUNT(*) FROM audit_logs WHERE action = 'auth.locked' AND created_at >= ?", [$day]),
                'no_app' => $n("SELECT COUNT(DISTINCT u.id) FROM users u JOIN user_roles ur ON ur.user_id = u.id JOIN roles r ON r.id = ur.role_id WHERE u.totp_enabled_at IS NULL AND (r.code = 'ppo_admin' OR r.scope_type <> 'organization')"),
            ],
            'server' => ['files' => self::storageOk(), 'mail' => Mailer::ready(), 'mail_from' => Env::get('MAIL_FROM', ''), 'two_factor' => Env::get('TWO_FACTOR_REQUIRED', 'admins'), 'version' => $ref ? substr(trim($ref), 0, 7) : null,
                'updated_at' => $ref ? date('Y-m-d H:i:s', (int) filemtime("$root/.git/refs/heads/main")) : null, 'disk_free' => $free && $total ? (int) round($free / $total * 100) : null, 'time' => Db::now()],
        ];
    }

    /** Можно ли сохранять присланные файлы: пробуем записать и удалить. */
    private static function storageOk(): bool
    {
        $dir = dirname(RequestsController::path('check/x'));
        if (!is_dir($dir) && !@mkdir($dir, 0750, true)) return false;
        $f = $dir . '/' . bin2hex(random_bytes(6)); $ok = @file_put_contents($f, 'ok') === 2 && @file_get_contents($f) === 'ok'; @unlink($f);
        return $ok;
    }

    /** GET /admin/users?q=&kind=all|admins|orgs|members|pending|blocked|never&page= */
    public static function users(Request $req): array
    {
        $u = self::admin($req);
        $where = ['1=1']; $p = [];
        switch ((string) $req->q('kind', 'all')) {
            case 'admins': $where[] = "EXISTS (SELECT ur.id FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = u.id AND r.level >= 2)"; break;
            case 'orgs': $where[] = 'u.union_org_id IS NOT NULL'; break;
            case 'members': $where[] = "p.member_status = 'active'"; break;
            case 'pending': $where[] = "p.member_status = 'pending'"; break;
            case 'blocked': $where[] = 'u.is_blocked = 1'; break;
            case 'never': $where[] = 'u.last_login_at IS NULL'; break;
        }
        if ($q = trim((string) $req->q('q', ''))) {
            $digits = preg_replace('/\D/', '', $q);
            $or = ['p.last_name LIKE ?', 'p.first_name LIKE ?', 'u.email LIKE ?', 'p.ticket_number LIKE ?', "CONCAT(p.last_name, ' ', p.first_name) LIKE ?"];
            array_push($p, "%$q%", "%$q%", "%$q%", '%' . preg_replace('/\s/', '', $q) . '%', "%$q%");
            if (strlen($digits) >= 4) { $or[] = 'u.phone LIKE ?'; $p[] = '%' . (strlen($digits) === 11 ? substr($digits, 1) : $digits) . '%'; }
            $where[] = '(' . implode(' OR ', $or) . ')';
        }
        $from = 'FROM users u JOIN user_profiles p ON p.user_id = u.id LEFT JOIN organizations o ON o.id = p.organization_id LEFT JOIN union_orgs uo ON uo.id = u.union_org_id WHERE ' . implode(' AND ', $where);
        if (Env::get('DB_DRIVER') === 'sqlite') $from = str_replace("CONCAT(p.last_name, ' ', p.first_name)", "(p.last_name || ' ' || p.first_name)", $from);
        $total = (int) Db::value('SELECT COUNT(*) ' . $from, $p);
        $per = 25; $page = max(1, (int) $req->q('page', 1)); $off = ($page - 1) * $per;
        $rows = Db::all("SELECT u.id, u.email, u.phone, u.is_blocked, u.blocked_reason, u.last_login_at, u.created_at, u.totp_enabled_at, u.union_org_id, p.last_name, p.first_name, p.middle_name, p.member_status, p.ticket_number,
            COALESCE(o.short_name, o.name) AS organization, COALESCE(uo.short_name, uo.name) AS union_name $from ORDER BY u.id DESC LIMIT $per OFFSET $off", $p);
        $roles = [];
        if ($rows) foreach (Db::all('SELECT ur.user_id, r.code, r.name, r.level, ur.scope_type, ur.scope_id FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id IN (' . Db::in(array_column($rows, 'id')) . ') ORDER BY r.level DESC', array_column($rows, 'id')) as $r)
            $roles[$r['user_id']][] = $r;
        return ['total' => $total, 'page' => $page, 'pages' => max(1, (int) ceil($total / $per)), 'items' => array_map(static function ($r) use ($roles, $u) {
            $top = $roles[$r['id']][0] ?? null; $super = $top && $top['code'] === 'super_admin';
            return ['id' => (int) $r['id'], 'full_name' => $r['union_name'] ?: trim("{$r['last_name']} {$r['first_name']} {$r['middle_name']}"), 'email' => $r['email'], 'phone' => $r['phone'],
                'role' => $top['name'] ?? '—', 'role_code' => $top['code'] ?? null, 'organization' => $r['organization'], 'is_org' => $r['union_org_id'] !== null, 'member_status' => $r['member_status'], 'ticket_number' => $r['ticket_number'],
                'is_blocked' => (bool) $r['is_blocked'], 'blocked_reason' => $r['blocked_reason'], 'two_factor' => (bool) $r['totp_enabled_at'], 'last_login_at' => $r['last_login_at'], 'created_at' => $r['created_at'],
                'can_edit' => !$super && (int) $r['id'] !== $u['id']];
        }, $rows)];
    }

    /** Email и телефон для входа. ФИО, должность и организацию меняют в карточке члена профсоюза. */
    public static function update(Request $req): array
    {
        $u = self::admin($req); $t = self::target($u, $req);
        $d = (new V($req->body))->email('email')->phone('phone')->done();
        foreach (['email' => 'Этот email уже используется', 'phone' => 'Этот телефон уже используется'] as $k => $msg)
            if (Db::value("SELECT id FROM users WHERE $k = ? AND id <> ?", [$d[$k], $t['id']])) throw new HttpError(409, $msg, [$k => 'Занят']);
        Db::update('users', $d + ['updated_at' => Db::now()], 'id = ?', [$t['id']]);
        Audit::log($u['id'], 'admin.contacts', 'user', (int) $t['id'], ['email' => $d['email'] !== $t['email'] ? $t['email'] . ' → ' . $d['email'] : null, 'phone' => $d['phone'] !== $t['phone'] ? $t['phone'] . ' → ' . $d['phone'] : null], $req->ip);
        return ['ok' => true];
    }

    /** Свой телефон: по нему тоже входят, поэтому нужен текущий пароль. */
    public static function myPhone(Request $req): array
    {
        $u = self::admin($req);
        RateLimit::hit('chpw:' . $u['id'], 10, 3600);
        $d = (new V($req->body))->phone('phone')->done();
        if (!password_verify((string) $req->input('current', ''), (string) Db::value('SELECT password_hash FROM users WHERE id = ?', [$u['id']]))) throw new HttpError(422, 'Текущий пароль указан неверно', ['current' => 'Неверно']);
        if (Db::value('SELECT id FROM users WHERE phone = ? AND id <> ?', [$d['phone'], $u['id']])) throw new HttpError(409, 'Этот телефон уже используется', ['phone' => 'Занят']);
        Db::update('users', $d + ['updated_at' => Db::now()], 'id = ?', [$u['id']]);
        Audit::log($u['id'], 'admin.contacts', 'user', $u['id'], ['phone' => $u['phone'] . ' → ' . $d['phone']], $req->ip);
        return ['ok' => true];
    }

    /** Временный пароль: показывается один раз, прежние сеансы закрываются, телефон с кодами отключается. */
    public static function password(Request $req): array
    {
        $u = self::admin($req); $t = self::target($u, $req);
        RateLimit::hit('admin-pw:' . $u['id'], 60, 3600);
        $pw = MembersController::tempPassword();
        Db::update('users', ['password_hash' => password_hash($pw, PASSWORD_DEFAULT), 'password_changed_at' => Db::now(), 'failed_logins' => 0, 'locked_until' => null, 'updated_at' => Db::now()], 'id = ?', [$t['id']]);
        Auth::revokeAll((int) $t['id']);
        TwoFactorController::reset((int) $t['id']);
        Audit::log($u['id'], 'admin.password', 'user', (int) $t['id'], [], $req->ip);
        return ['temp_password' => $pw];
    }

    public static function resetLink(Request $req): array
    {
        $u = self::admin($req); $t = self::target($u, $req);
        if (!Mailer::ready()) throw new HttpError(422, 'Почта на сервере не настроена');
        if ($t['is_blocked']) throw new HttpError(422, 'Сначала разблокируйте учётную запись');
        RateLimit::hit('admin-link:' . $u['id'], 60, 3600);
        if (!AuthController::sendResetLink((int) $t['id'], $t['email'])) throw new HttpError(502, 'Письмо не ушло: проверьте адрес и почтовый ящик системы');
        Audit::log($u['id'], 'admin.reset_link', 'user', (int) $t['id'], [], $req->ip);
        return ['ok' => true, 'message' => 'Ссылка отправлена на ' . $t['email']];
    }

    public static function resetTwoFactor(Request $req): array
    {
        $u = self::admin($req); $t = self::target($u, $req);
        TwoFactorController::reset((int) $t['id']);
        Auth::revokeAll((int) $t['id']);
        Audit::log($u['id'], 'admin.2fa_reset', 'user', (int) $t['id'], [], $req->ip);
        return ['ok' => true];
    }

    public static function block(Request $req): array
    {
        $u = self::admin($req); $t = self::target($u, $req);
        $reason = (new V($req->body))->str('reason', 'Причина блокировки', true, 255)->done()['reason'];
        Db::update('users', ['is_blocked' => 1, 'blocked_reason' => $reason, 'updated_at' => Db::now()], 'id = ?', [$t['id']]);
        Auth::revokeAll((int) $t['id']);
        Audit::log($u['id'], 'member.block', 'user', (int) $t['id'], ['reason' => $reason], $req->ip);
        return ['ok' => true];
    }

    public static function unblock(Request $req): array
    {
        $u = self::admin($req); $t = self::target($u, $req);
        Db::update('users', ['is_blocked' => 0, 'blocked_reason' => null, 'failed_logins' => 0, 'locked_until' => null, 'updated_at' => Db::now()], 'id = ?', [$t['id']]);
        Audit::log($u['id'], 'member.unblock', 'user', (int) $t['id'], [], $req->ip);
        return ['ok' => true];
    }
}
