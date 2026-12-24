<?php
declare(strict_types=1);

namespace KS\Core;

/**
 * Разграничение доступа по организационной структуре.
 * Каждая роль назначается в зоне: global (вся республика), territory (область/город/район) или organization (ППО).
 * Проверки выполняются ТОЛЬКО на сервере: фильтр SQL строится из ролей текущего пользователя.
 */
final class Access
{
    public static function can(array $user, string $perm): bool
    {
        foreach ($user['roles'] as $r) if (in_array($perm, $r['permissions'], true)) return true;
        return false;
    }

    public static function require(array $user, string $perm): void
    {
        if (!self::can($user, $perm)) throw new HttpError(403, 'Недостаточно прав');
    }

    /**
     * Права ЦК на изменение чужих организаций ограничены (поправки 22.12): ЦК ведёт только свои филиалы и свои ППО,
     * всё остальное — за членскими организациями (Обкомами и Горкомами). Смотреть ЦК может по-прежнему всё.
     */
    private const CENTRAL_OWN_ONLY = ['structure.manage', 'organizations.manage'];

    /** Пути разделов ЦК: «Филиалы» и «Первичные профсоюзные организации». */
    public static function centralPaths(): array
    {
        return array_column(Db::all("SELECT path FROM territories WHERE parent_id IS NULL AND kind IN ('branches', 'central_ppo')"), 'path');
    }

    /** Главный администратор системы: управляет всем, ограничения ЦК на него не действуют (24.12.2026). */
    public static function isSuper(array $user): bool
    {
        foreach ($user['roles'] as $r) if ($r['code'] === 'super_admin') return true;
        return false;
    }

    /** Зоны, в которых у пользователя есть право $perm. */
    public static function zones(array $user, string $perm): array
    {
        $z = ['global' => false, 'central' => false, 'paths' => [], 'orgs' => [], 'territories' => []];
        foreach ($user['roles'] as $r) {
            if (!in_array($perm, $r['permissions'], true)) continue;
            if ($r['scope_type'] === 'global') $z['global'] = true;
            elseif ($r['scope_type'] === 'territory' && $r['territory_path']) { $z['paths'][] = $r['territory_path']; $z['territories'][] = $r['scope_id']; }
            elseif ($r['scope_type'] === 'organization' && $r['scope_id']) $z['orgs'][] = $r['scope_id'];
        }
        if ($z['global'] && in_array($perm, self::CENTRAL_OWN_ONLY, true) && !self::isSuper($user)) { $z['global'] = false; $z['central'] = true; $z['paths'] = array_merge($z['paths'], self::centralPaths()); }
        return $z;
    }

    /**
     * SQL-условие «организация в зоне доступа».
     * $o — алиас таблицы organizations, $t — алиас territories (присоединённой по o.territory_id).
     */
    public static function orgFilter(array $user, string $perm, string $o = 'o', string $t = 't'): array
    {
        $z = self::zones($user, $perm);
        if ($z['global']) return ['1=1', []];
        $parts = []; $params = [];
        if ($z['orgs']) { $parts[] = "$o.id IN (" . Db::in($z['orgs']) . ')'; $params = array_merge($params, $z['orgs']); }
        foreach ($z['paths'] as $p) { $parts[] = "$t.path LIKE ?"; $params[] = $p . '%'; }
        return $parts ? ['(' . implode(' OR ', $parts) . ')', $params] : ['1=0', []];
    }

    public static function canOrg(array $user, string $perm, ?int $orgId): bool
    {
        if (!$orgId) return false;
        $z = self::zones($user, $perm);
        if ($z['global']) return true;
        if (in_array($orgId, $z['orgs'], true)) return true;
        if (!$z['paths']) return false;
        $path = Db::value('SELECT t.path FROM organizations o JOIN territories t ON t.id = o.territory_id WHERE o.id = ?', [$orgId]);
        if (!$path) return false;
        foreach ($z['paths'] as $p) if (str_starts_with($path, $p)) return true;
        return false;
    }

    public static function canTerritory(array $user, string $perm, ?int $territoryId): bool
    {
        $z = self::zones($user, $perm);
        if ($z['global']) return true;
        if (!$territoryId || !$z['paths']) return false;
        $path = Db::value('SELECT path FROM territories WHERE id = ?', [$territoryId]);
        if (!$path) return false;
        foreach ($z['paths'] as $p) if (str_starts_with($path, $p)) return true;
        return false;
    }

    /** Проверка зоны вида (scope_type, scope_id). */
    public static function canScope(array $user, string $perm, string $type, ?int $id): bool
    {
        return match ($type) {
            'global' => self::zones($user, $perm)['global'],
            'territory' => self::canTerritory($user, $perm, $id),
            'organization' => self::canOrg($user, $perm, $id),
            default => false,
        };
    }

    public static function requireOrg(array $user, string $perm, ?int $orgId): void
    {
        if (!self::canOrg($user, $perm, $orgId)) throw new HttpError(403, 'Нет доступа к этой организации');
    }

    /** Максимальный уровень роли пользователя, действующей в зоне (для защиты от эскалации). */
    public static function levelIn(array $user, string $type, ?int $id): int
    {
        $max = -1;
        foreach ($user['roles'] as $r) {
            if (!in_array('roles.assign', $r['permissions'], true)) continue;
            $covers = match ($r['scope_type']) {
                // председателей ППО назначает её Горком (Обком); ЦК — только в своих филиалах и ППО (поправки 22.12)
                'global' => $type !== 'organization' || self::canOrg($user, 'organizations.manage', $id),
                'territory' => $type === 'global' ? false : ($type === 'territory' ? self::pathCovers($r['territory_path'], 'territory', $id) : self::pathCovers($r['territory_path'], 'organization', $id)),
                'organization' => $type === 'organization' && $r['scope_id'] === $id,
                default => false,
            };
            if ($covers) $max = max($max, $r['level']);
        }
        return $max;
    }

    private static function pathCovers(?string $scopePath, string $type, ?int $id): bool
    {
        if (!$scopePath || !$id) return false;
        $path = $type === 'territory'
            ? Db::value('SELECT path FROM territories WHERE id = ?', [$id])
            : Db::value('SELECT t.path FROM organizations o JOIN territories t ON t.id = o.territory_id WHERE o.id = ?', [$id]);
        return $path && str_starts_with($path, $scopePath);
    }
}
