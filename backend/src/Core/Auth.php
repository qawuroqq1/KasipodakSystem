<?php
declare(strict_types=1);

namespace KS\Core;

/**
 * Авторизация: непрозрачный токен (32 случайных байта) в заголовке Authorization: Bearer.
 * В базе хранится только SHA-256 токена, поэтому утечка таблицы sessions не даёт доступа.
 */
final class Auth
{
    private static ?array $current = null;

    /**
     * Сколько ещё живёт сеанс. «Не выходить из системы» — 30 дней с последнего захода, но не дольше 90 дней без ввода пароля;
     * без отметки — 12 часов бездействия (общий компьютер в учительской не должен оставаться открытым).
     */
    private static function sessionEnd(bool $stay, int $createdAt): string
    {
        $end = $stay ? min(time() + 30 * 86400, $createdAt + 90 * 86400) : time() + 12 * 3600;
        return date('Y-m-d H:i:s', $end);
    }

    public static function issue(int $userId, Request $req, bool $stay = false): string
    {
        $token = rtrim(strtr(base64_encode(random_bytes(32)), '+/', '-_'), '=');
        Db::insert('sessions', [
            'user_id' => $userId, 'token_hash' => hash('sha256', $token),
            'ip' => $req->ip, 'user_agent' => mb_substr($req->headers['user-agent'] ?? '', 0, 255),
            'created_at' => Db::now(), 'last_seen_at' => Db::now(),
            'expires_at' => self::sessionEnd($stay, time()), 'remember' => $stay ? 1 : 0,
        ]);
        return $token;
    }

    /** Загружает пользователя по токену; null — если не авторизован. */
    public static function resolve(Request $req): ?array
    {
        $token = $req->bearer();
        if (!$token) return null;
        $s = Db::one('SELECT * FROM sessions WHERE token_hash = ? AND revoked_at IS NULL', [hash('sha256', $token)]);
        if (!$s || strtotime($s['expires_at']) < time()) return null;
        $u = self::load((int) $s['user_id']);
        if (!$u || $u['is_blocked']) return null;
        // скользящее продление сессии не чаще раза в 10 минут
        if (time() - strtotime($s['last_seen_at']) > 600) {
            Db::update('sessions', ['last_seen_at' => Db::now(), 'expires_at' => self::sessionEnd((bool) $s['remember'], (int) strtotime($s['created_at']))], 'id = ?', [$s['id']]);
        }
        $u['session_id'] = (int) $s['id'];
        return self::$current = $u;
    }

    public static function load(int $id): ?array
    {
        $u = Db::one('SELECT u.id, u.email, u.phone, u.is_blocked, u.created_at, u.last_login_at, u.union_org_id,
                p.last_name, p.first_name, p.middle_name, p.birth_date, p.organization_id, p.position_id,
                p.member_status, p.ticket_number, p.union_joined_at, p.joined_current_at, p.left_at,
                p.previous_member, p.previous_ticket, p.dues_deduction
            FROM users u JOIN user_profiles p ON p.user_id = u.id WHERE u.id = ?', [$id]);
        if (!$u) return null;
        $u['id'] = (int) $u['id'];
        $u['organization_id'] = $u['organization_id'] !== null ? (int) $u['organization_id'] : null;
        $u['union_org_id'] = $u['union_org_id'] !== null ? (int) $u['union_org_id'] : null;
        $u['roles'] = self::roles($u['id']);
        return $u;
    }

    public static function roles(int $userId): array
    {
        $rows = Db::all('SELECT ur.id, ur.scope_type, ur.scope_id, r.code, r.name, r.level, t.path AS territory_path
            FROM user_roles ur JOIN roles r ON r.id = ur.role_id
            LEFT JOIN territories t ON ur.scope_type = \'territory\' AND t.id = ur.scope_id
            WHERE ur.user_id = ?', [$userId]);
        $perms = [];
        foreach (Db::all('SELECT r.code, p.code AS perm FROM role_permissions rp JOIN roles r ON r.id = rp.role_id JOIN permissions p ON p.id = rp.permission_id') as $r) {
            $perms[$r['code']][] = $r['perm'];
        }
        foreach ($rows as &$r) {
            $r['id'] = (int) $r['id'];
            $r['level'] = (int) $r['level'];
            $r['scope_id'] = $r['scope_id'] !== null ? (int) $r['scope_id'] : null;
            $r['permissions'] = $perms[$r['code']] ?? [];
        }
        return $rows;
    }

    public static function user(): ?array { return self::$current; }
    public static function setUser(?array $u): void { self::$current = $u; }

    public static function require(Request $req): array
    {
        $u = $req->user ?? self::resolve($req);
        if (!$u) throw new HttpError(401, 'Требуется вход в систему');
        $req->user = $u;
        return $u;
    }

    public static function revokeAll(int $userId, ?int $exceptSession = null): void
    {
        Db::run('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL AND id <> ?', [Db::now(), $userId, $exceptSession ?? 0]);
    }

    public static function normalizePhone(string $phone): string
    {
        $d = preg_replace('/\D/', '', $phone);
        if (strlen($d) === 11 && ($d[0] === '8' || $d[0] === '7')) $d = '7' . substr($d, 1);
        if (strlen($d) === 10) $d = '7' . $d;
        return strlen($d) === 11 ? '+' . $d : '';
    }

    /** Требование к паролю — тот же текст показывается в подсказке на фронтенде (core.js: PW_RULE). */
    public const PW_MIN = 8;
    public const PW_RULE = 'Пароль должен содержать не менее 8 символов, включая буквы и цифры';

    public static function passwordProblem(string $pw): ?string
    {
        if (mb_strlen($pw) > 128) return 'Пароль слишком длинный (не более 128 символов)';
        if (mb_strlen($pw) < self::PW_MIN || !preg_match('/\d/', $pw) || !preg_match('/\p{L}/u', $pw)) return self::PW_RULE;
        return null;
    }
}
