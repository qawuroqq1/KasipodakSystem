<?php
declare(strict_types=1);

namespace KS\Controllers;

use KS\Core\{Access, Audit, Auth, Db, HttpError, Notify, Request, V};

/**
 * Роли и права. Защита от несанкционированного назначения:
 *  - нужно право roles.assign в зоне, где назначается роль;
 *  - можно назначать только роли НИЖЕ своего уровня в этой зоне;
 *  - пользователь должен входить в зону доступа назначающего;
 *  - нельзя менять собственные роли.
 */
final class RolesController
{
    public static function catalog(Request $req): array
    {
        $u = Auth::require($req);
        $perms = [];
        foreach (Db::all('SELECT r.code, p.code AS perm, p.name FROM role_permissions rp JOIN roles r ON r.id = rp.role_id JOIN permissions p ON p.id = rp.permission_id') as $r) $perms[$r['code']][] = ['code' => $r['perm'], 'name' => $r['name']];
        // поправки 16.12: нижестоящий уровень не видит роли и права вышестоящего (Горкому не показывается «Республиканский профсоюз»)
        $myLevel = max(array_merge([0], array_map(static fn($r) => (int) $r['level'], $u['roles'])));
        $roles = array_map(static fn($r) => $r + ['permissions' => $perms[$r['code']] ?? []], Db::all('SELECT id, code, name, level, scope_type FROM roles WHERE level <= ? ORDER BY level', [$myLevel]));
        return ['roles' => $roles, 'permissions' => Db::all('SELECT code, name FROM permissions ORDER BY id'), 'can_assign' => Access::can($u, 'roles.assign')];
    }

    /** Список администраторов в зоне текущего пользователя. */
    public static function assignments(Request $req): array
    {
        $u = Auth::require($req);
        Access::require($u, 'roles.assign');
        $rows = Db::all("SELECT ur.id, ur.user_id, ur.scope_type, ur.scope_id, ur.created_at, r.code, r.name AS role, r.level,
                p.last_name, p.first_name, p.middle_name, p.organization_id
            FROM user_roles ur JOIN roles r ON r.id = ur.role_id JOIN user_profiles p ON p.user_id = ur.user_id
            WHERE r.code <> 'member' ORDER BY r.level DESC, p.last_name");
        $out = [];
        foreach ($rows as $r) {
            if (!Access::canScope($u, 'roles.assign', $r['scope_type'], $r['scope_id'] !== null ? (int) $r['scope_id'] : null)
                && !($r['scope_type'] === 'organization' && Access::canOrg($u, 'roles.assign', (int) $r['scope_id']))) continue;
            $out[] = ['id' => (int) $r['id'], 'user_id' => (int) $r['user_id'], 'full_name' => trim("{$r['last_name']} {$r['first_name']} {$r['middle_name']}"),
                'role' => $r['role'], 'code' => $r['code'], 'level' => (int) $r['level'], 'scope_type' => $r['scope_type'], 'scope_id' => $r['scope_id'] !== null ? (int) $r['scope_id'] : null,
                'scope_name' => self::scopeName($r['scope_type'], $r['scope_id'] !== null ? (int) $r['scope_id'] : null), 'created_at' => $r['created_at']];
        }
        return ['items' => $out];
    }

    public static function assign(Request $req): array
    {
        $u = Auth::require($req);
        $d = (new V($req->body))->int('user_id', 'Пользователь')->str('role', 'Роль', true, 64)
            ->enum('scope_type', 'Зона', ['global', 'territory', 'organization'])->int('scope_id', 'Объект зоны', false)->done();
        if ($d['user_id'] === $u['id']) throw new HttpError(403, 'Нельзя изменять собственные роли');
        $role = Db::one('SELECT * FROM roles WHERE code = ?', [$d['role']]);
        if (!$role || $role['code'] === 'member') throw new HttpError(422, 'Недопустимая роль');
        if ($role['scope_type'] !== 'any' && $role['scope_type'] !== $d['scope_type']) throw new HttpError(422, 'Роль «' . $role['name'] . '» назначается только на уровне: ' . self::scopeLabel($role['scope_type']));
        if ($d['scope_type'] !== 'global' && !$d['scope_id']) throw new HttpError(422, 'Укажите организацию или территорию');
        if ($d['scope_type'] === 'global') $d['scope_id'] = null;
        if ($d['scope_type'] === 'territory' && !Db::value('SELECT id FROM territories WHERE id = ?', [$d['scope_id']])) throw new HttpError(422, 'Территория не найдена');
        if ($d['scope_type'] === 'organization' && !Db::value('SELECT id FROM organizations WHERE id = ?', [$d['scope_id']])) throw new HttpError(422, 'Организация не найдена');

        $myLevel = Access::levelIn($u, $d['scope_type'], $d['scope_id']);
        if ($myLevel < 0) throw new HttpError(403, 'Нет права назначать роли в этой зоне');
        if ((int) $role['level'] >= $myLevel) throw new HttpError(403, 'Можно назначать только роли ниже своего уровня');

        $target = Db::one("SELECT p.organization_id, p.member_status, u.is_blocked FROM user_profiles p JOIN users u ON u.id = p.user_id WHERE p.user_id = ?", [$d['user_id']]);
        if (!$target || !Access::canOrg($u, 'members.view', $target['organization_id'] !== null ? (int) $target['organization_id'] : null)) throw new HttpError(404, 'Пользователь не найден в вашей зоне');
        if ($target['member_status'] !== 'active' || $target['is_blocked']) throw new HttpError(422, 'Роль можно назначить только действующему члену профсоюза');
        if (Db::value('SELECT id FROM user_roles WHERE user_id = ? AND role_id = ? AND scope_type = ? AND ' . ($d['scope_id'] === null ? 'scope_id IS NULL' : 'scope_id = ?'),
            array_merge([$d['user_id'], $role['id'], $d['scope_type']], $d['scope_id'] === null ? [] : [$d['scope_id']]))) throw new HttpError(409, 'Эта роль уже назначена');

        $target2fa = ['id' => $d['user_id'], 'union_org_id' => Db::value('SELECT union_org_id FROM users WHERE id = ?', [$d['user_id']])];
        $before = TwoFactorController::required($target2fa);
        $id = Db::insert('user_roles', ['user_id' => $d['user_id'], 'role_id' => (int) $role['id'], 'scope_type' => $d['scope_type'], 'scope_id' => $d['scope_id'], 'granted_by' => $u['id'], 'created_at' => Db::now()]);
        Notify::user($d['user_id'], 'Вам назначена роль «' . $role['name'] . '» (' . self::scopeName($d['scope_type'], $d['scope_id']) . ')', '#/dashboard', 'shield');
        // новая должность требует код при входе — прежние сеансы, открытые только по паролю, закрываются
        if (!$before && TwoFactorController::required($target2fa)) Auth::revokeAll($d['user_id']);
        Audit::log($u['id'], 'role.assign', 'user', $d['user_id'], ['role' => $role['code'], 'scope_type' => $d['scope_type'], 'scope_id' => $d['scope_id']], $req->ip);
        return ['id' => $id];
    }

    public static function revoke(Request $req): array
    {
        $u = Auth::require($req);
        $ur = Db::one('SELECT ur.*, r.code, r.level FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.id = ?', [$req->params['id']]);
        if (!$ur || $ur['code'] === 'member') throw new HttpError(404, 'Назначение не найдено');
        if ((int) $ur['user_id'] === $u['id']) throw new HttpError(403, 'Нельзя изменять собственные роли');
        $myLevel = Access::levelIn($u, $ur['scope_type'], $ur['scope_id'] !== null ? (int) $ur['scope_id'] : null);
        if ($myLevel < 0 || (int) $ur['level'] >= $myLevel) throw new HttpError(403, 'Недостаточно прав, чтобы снять эту роль');
        Db::run('DELETE FROM user_roles WHERE id = ?', [$ur['id']]);
        Audit::log($u['id'], 'role.revoke', 'user', (int) $ur['user_id'], ['role' => $ur['code'], 'scope_type' => $ur['scope_type'], 'scope_id' => $ur['scope_id']], $req->ip);
        return ['ok' => true];
    }

    public static function scopeName(string $type, ?int $id): string
    {
        return match ($type) {
            'global' => 'Вся республика',
            'territory' => (string) Db::value('SELECT name FROM territories WHERE id = ?', [$id]),
            'organization' => (string) Db::value('SELECT COALESCE(short_name, name) FROM organizations WHERE id = ?', [$id]),
            default => '',
        };
    }

    private static function scopeLabel(string $t): string
    {
        return ['global' => 'республика', 'territory' => 'территория', 'organization' => 'организация'][$t] ?? $t;
    }
}
