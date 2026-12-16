<?php
declare(strict_types=1);

namespace KS\Controllers;

use KS\Core\{Db, Request};

/** Справочники. Открыты без авторизации — нужны на форме регистрации. */
final class RefController
{
    public static function all(Request $req): array
    {
        return [
            'position_categories' => Db::all('SELECT id, code, name_ru, name_kz FROM position_categories ORDER BY id'),
            'positions' => array_map(static fn($p) => ['id' => (int) $p['id'], 'name' => $p['name'], 'category_id' => (int) $p['category_id'], 'group' => $p['group_label']],
                Db::all('SELECT id, name, category_id, group_label FROM positions WHERE is_active = 1 ORDER BY category_id, sort_order, id')),
            'organization_types' => Db::all('SELECT id, name FROM organization_types ORDER BY sort, id'),
            'aid_types' => self::aidTypes(),
            'aid_rule' => self::reference()['aid_rule'],
            'aid_deadline' => self::reference()['aid_deadline'] ?? '',
            'aid_limits' => self::reference()['aid_limits'] ?? null,
        ];
    }

    public static function territories(Request $req): array
    {
        $parent = $req->q('parent_id');
        $rows = $parent === null
            ? Db::all('SELECT id, parent_id, level, kind, name FROM territories WHERE parent_id IS NULL ORDER BY kind DESC, name')
            : Db::all('SELECT id, parent_id, level, kind, name FROM territories WHERE parent_id = ? ORDER BY name', [(int) $parent]);
        return ['items' => $rows];
    }

    /** Поиск организаций для регистрации: только название, вид и населённый пункт. */
    public static function organizations(Request $req): array
    {
        $where = ['o.is_active = 1']; $p = [];
        if ($t = $req->q('type_id')) { $where[] = 'o.type_id = ?'; $p[] = (int) $t; }
        if ($tid = $req->q('territory_id')) {
            $path = Db::value('SELECT path FROM territories WHERE id = ?', [(int) $tid]);
            if ($path) { $where[] = 't.path LIKE ?'; $p[] = $path . '%'; }
        }
        if ($q = $req->q('q')) { $where[] = '(o.name LIKE ? OR o.short_name LIKE ?)'; $p[] = '%' . $q . '%'; $p[] = '%' . $q . '%'; }
        $rows = Db::all('SELECT o.id, o.name, o.short_name, o.type_id, t.name AS territory FROM organizations o JOIN territories t ON t.id = o.territory_id
            WHERE ' . implode(' AND ', $where) . ' ORDER BY o.name LIMIT 50', $p);
        return ['items' => $rows];
    }

    public static function reference(): array
    {
        static $ref = null;
        return $ref ??= json_decode(file_get_contents(KS_ROOT . '/database/seeds/reference.json'), true);
    }

    public static function aidTypes(): array { return self::reference()['aid_types']; }

    public static function aidType(string $id): ?array
    {
        foreach (self::aidTypes() as $t) if ($t['id'] === $id) return $t;
        return null;
    }
}
