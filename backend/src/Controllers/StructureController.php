<?php
declare(strict_types=1);

namespace KS\Controllers;

use KS\Core\{Access, Audit, Auth, Db, HttpError, RateLimit, Request, V};

/**
 * Структура профсоюза: Республика → области / города респ. значения → города → районы → организации → члены.
 * Республиканский уровень видит всё, городской — только своё поддерево (проверка по materialized path).
 */
final class StructureController
{
    /** Узел дерева (или корни зоны доступа) с подсчётом организаций и членов. */
    public static function node(Request $req): array
    {
        $u = Auth::require($req);
        Access::require($u, 'structure.view');
        $z = Access::zones($u, 'structure.view');
        $id = $req->q('territory_id') !== null ? (int) $req->q('territory_id') : null;
        if ($id === null) {
            if ($z['global']) $children = Db::all('SELECT * FROM territories WHERE parent_id IS NULL ORDER BY kind DESC, name');
            else $children = $z['territories'] ? Db::all('SELECT * FROM territories WHERE id IN (' . Db::in($z['territories']) . ') ORDER BY name', $z['territories']) : [];
            $orgs = (!$z['global'] && !$z['territories'] && $z['orgs'])
                ? self::orgs('o.id IN (' . Db::in($z['orgs']) . ')', $z['orgs']) : [];
            return ['node' => null, 'breadcrumbs' => [], 'children' => self::withCounts($children), 'organizations' => $orgs, 'can_manage' => Access::zones($u, 'structure.manage')['central']];
        }
        if (!Access::canTerritory($u, 'structure.view', $id)) throw new HttpError(404, 'Территория не найдена');
        $node = Db::one('SELECT * FROM territories WHERE id = ?', [$id]);
        $crumbIds = array_map('intval', array_filter(explode('/', $node['path'])));
        $crumbs = Db::all('SELECT id, name, level FROM territories WHERE id IN (' . Db::in($crumbIds) . ')', $crumbIds);
        usort($crumbs, static fn($a, $b) => array_search((int) $a['id'], $crumbIds) <=> array_search((int) $b['id'], $crumbIds));
        // хлебные крошки выше зоны пользователя не показываем
        if (!$z['global']) $crumbs = array_values(array_filter($crumbs, static fn($c) => Access::canTerritory($u, 'structure.view', (int) $c['id'])));
        return [
            'node' => self::withCounts([$node])[0],
            'breadcrumbs' => $crumbs,
            'children' => self::withCounts(Db::all('SELECT * FROM territories WHERE parent_id = ? ORDER BY name', [$id])),
            'organizations' => self::orgs('o.territory_id = ?', [$id]),
            'can_manage' => Access::canTerritory($u, 'structure.manage', $id),
            // в самом разделе «Филиалы» ППО не заводят — сначала добавляется филиал
            'can_manage_orgs' => Access::canTerritory($u, 'organizations.manage', $id) && $node['kind'] !== 'branches',
            'upper_name' => UnionOrgsController::upperForTerritory($id),
        ];
    }

    private static function withCounts(array $terr): array
    {
        return array_map(static function ($t) {
            $c = Db::one("SELECT COUNT(DISTINCT o.id) AS orgs, COUNT(p.user_id) AS members
                FROM territories tt JOIN organizations o ON o.territory_id = tt.id AND o.is_active = 1
                LEFT JOIN user_profiles p ON p.organization_id = o.id AND p.member_status = 'active'
                WHERE tt.path LIKE ?", [$t['path'] . '%']);
            return ['id' => (int) $t['id'], 'parent_id' => $t['parent_id'] !== null ? (int) $t['parent_id'] : null, 'level' => $t['level'], 'kind' => $t['kind'], 'name' => $t['name'],
                'children' => (int) Db::value('SELECT COUNT(*) FROM territories WHERE parent_id = ?', [$t['id']]),
                'organizations' => (int) $c['orgs'], 'members' => (int) $c['members']];
        }, $terr);
    }

    private static function orgs(string $where, array $p): array
    {
        return array_map(static fn($o) => $o + ['id' => (int) $o['id']], Db::all("SELECT o.id, o.name, o.short_name, o.has_ppo, ot.name AS type_name,
            (SELECT COUNT(*) FROM user_profiles p WHERE p.organization_id = o.id AND p.member_status = 'active') AS members,
            (SELECT COUNT(*) FROM user_profiles p WHERE p.organization_id = o.id AND p.member_status = 'pending') AS pending
            FROM organizations o JOIN organization_types ot ON ot.id = o.type_id WHERE o.is_active = 1 AND $where ORDER BY o.name", $p));
    }

    public static function createTerritory(Request $req): array
    {
        $u = Auth::require($req);
        $d = (new V($req->body))->str('name', 'Название', true, 190, 2)->int('parent_id', 'Родительский уровень', false)
            ->enum('level', 'Уровень', ['region', 'city', 'district'])->enum('kind', 'Тип', ['oblast', 'city_republican', 'city_regional', 'city_district', 'district', 'branch'])->done();
        if ($d['parent_id']) {
            if (!Access::canTerritory($u, 'structure.manage', $d['parent_id'])) throw new HttpError(403, 'Нет прав на изменение этой части структуры');
            $parent = Db::one('SELECT * FROM territories WHERE id = ?', [$d['parent_id']]);
        } else {
            if (!Access::zones($u, 'structure.manage')['central']) throw new HttpError(403, 'Создавать регионы может только ЦК');
            if ($d['level'] !== 'region' || !in_array($d['kind'], ['oblast', 'city_republican'], true)) throw new HttpError(422, 'Регион — это область или город республиканского значения');
            $parent = null;
        }
        $id = Db::tx(function () use ($d, $parent) {
            $id = Db::insert('territories', ['parent_id' => $d['parent_id'], 'level' => $d['level'], 'kind' => $d['kind'], 'name' => $d['name'], 'path' => '/tmp/', 'created_at' => Db::now()]);
            Db::update('territories', ['path' => ($parent['path'] ?? '/') . $id . '/'], 'id = ?', [$id]);
            return $id;
        });
        Audit::log($u['id'], 'structure.create', 'territory', $id, ['name' => $d['name']], $req->ip);
        return ['id' => $id];
    }

    public static function updateTerritory(Request $req): array
    {
        $u = Auth::require($req);
        $id = $req->params['id'];
        if (!Access::canTerritory($u, 'structure.manage', $id)) throw new HttpError(403, 'Нет прав на изменение этой части структуры');
        $d = (new V($req->body))->str('name', 'Название', true, 190, 2)->done();
        Db::update('territories', ['name' => $d['name']], 'id = ?', [$id]);
        Audit::log($u['id'], 'structure.update', 'territory', $id, $d, $req->ip);
        return ['ok' => true];
    }

    public static function deleteTerritory(Request $req): array
    {
        $u = Auth::require($req);
        $id = $req->params['id'];
        $t = Db::one('SELECT parent_id, kind FROM territories WHERE id = ?', [$id]) ?? throw new HttpError(404, 'Уровень не найден');
        $region = $t['parent_id'] === null && in_array($t['kind'], ['oblast', 'city_republican'], true);   // пустой регион удаляет ЦК
        if ($t['parent_id'] === null && !$region) throw new HttpError(409, 'Этот раздел структуры не удаляется');
        if (!($region ? Access::zones($u, 'structure.manage')['central'] : Access::canTerritory($u, 'structure.manage', $id))) throw new HttpError(403, 'Нет прав на изменение этой части структуры');
        if (Db::value('SELECT COUNT(*) FROM union_orgs WHERE territory_id = ? AND is_active = 1', [$id])) throw new HttpError(409, 'У этого уровня есть страница профорганизации — удалить его нельзя');
        if (Db::value('SELECT COUNT(*) FROM territories WHERE parent_id = ?', [$id]) || Db::value('SELECT COUNT(*) FROM organizations WHERE territory_id = ?', [$id])) throw new HttpError(409, 'Удалить можно только пустой уровень без вложенных территорий и организаций');
        if (Db::value("SELECT COUNT(*) FROM user_roles WHERE scope_type = 'territory' AND scope_id = ?", [$id])) throw new HttpError(409, 'К этому уровню привязаны администраторы — сначала снимите их роли');
        Db::run('DELETE FROM territories WHERE id = ?', [$id]);
        Audit::log($u['id'], 'structure.delete', 'territory', $id, [], $req->ip);
        return ['ok' => true];
    }

    /* ------------------------------------------------------------ Организации */

    public static function organizations(Request $req): array
    {
        $u = Auth::require($req);
        if (!Access::can($u, 'structure.view') && !Access::can($u, 'members.view')) throw new HttpError(403, 'Недостаточно прав');
        $perm = Access::can($u, 'structure.view') ? 'structure.view' : 'members.view';
        [$cond, $p] = Access::orgFilter($u, $perm);
        $where = [$cond, 'o.is_active = 1'];
        if ($tid = $req->q('territory_id')) { $path = Db::value('SELECT path FROM territories WHERE id = ?', [(int) $tid]); $where[] = 't.path LIKE ?'; $p[] = ($path ?: '/none/') . '%'; }
        if ($tp = $req->q('type_id')) { $where[] = 'o.type_id = ?'; $p[] = (int) $tp; }
        if ($q = $req->q('q')) { $where[] = '(o.name LIKE ? OR o.short_name LIKE ? OR o.bin LIKE ?)'; array_push($p, "%$q%", "%$q%", "%$q%"); }
        $rows = Db::all('SELECT o.id, o.name, o.short_name, o.bin, o.address, o.has_ppo, o.type_id, o.territory_id, ot.name AS type_name, t.name AS territory_name,
            (SELECT COUNT(*) FROM user_profiles p WHERE p.organization_id = o.id AND p.member_status = \'active\') AS members
            FROM organizations o JOIN territories t ON t.id = o.territory_id JOIN organization_types ot ON ot.id = o.type_id
            WHERE ' . implode(' AND ', $where) . ' ORDER BY o.name LIMIT 2000', $p);
        return ['items' => array_map(static fn($r) => array_merge($r, ['id' => (int) $r['id'], 'members' => (int) $r['members']]), $rows)];
    }

    public static function organization(Request $req): array
    {
        $u = Auth::require($req);
        $id = $req->params['id'];
        if (!Access::canOrg($u, 'members.view', $id) && !Access::canOrg($u, 'structure.view', $id)) throw new HttpError(404, 'Организация не найдена');
        $o = Db::one('SELECT o.*, ot.name AS type_name, t.name AS territory_name, t.path FROM organizations o JOIN organization_types ot ON ot.id = o.type_id JOIN territories t ON t.id = o.territory_id WHERE o.id = ?', [$id]);
        $admins = Db::all("SELECT u.id, p.last_name, p.first_name, p.middle_name, r.name AS role, r.code FROM user_roles ur JOIN roles r ON r.id = ur.role_id
            JOIN users u ON u.id = ur.user_id JOIN user_profiles p ON p.user_id = u.id WHERE ur.scope_type = 'organization' AND ur.scope_id = ? AND r.code <> 'member' ORDER BY r.level DESC", [$id]);
        $stats = Db::all('SELECT member_status, COUNT(*) AS n FROM user_profiles WHERE organization_id = ? GROUP BY member_status', [$id]);
        $byCat = Db::all("SELECT pc.name_ru AS category, COUNT(*) AS n FROM user_profiles p JOIN positions pos ON pos.id = p.position_id JOIN position_categories pc ON pc.id = pos.category_id
            WHERE p.organization_id = ? AND p.member_status = 'active' GROUP BY pc.name_ru ORDER BY n DESC", [$id]);
        $o['upper_name'] = UnionOrgsController::upperForTerritory((int) $o['territory_id']);
        return ['organization' => $o, 'admins' => $admins, 'stats' => $stats, 'by_category' => $byCat,
            'can_manage' => Access::canOrg($u, 'organizations.manage', $id), 'can_assign' => Access::canOrg($u, 'roles.assign', $id) && Access::levelIn($u, 'organization', (int) $id) >= 0,
            'can_set_director' => Access::canOrg($u, 'organizations.manage', $id) || Access::canOrg($u, 'members.manage', $id)];
    }

    /** ФИО руководителя (директора) организации — указывает профком или городской профсоюз; подставляется в заявления. */
    public static function setDirector(Request $req): array
    {
        $u = Auth::require($req);
        $id = $req->params['id'];
        if (!Access::canOrg($u, 'organizations.manage', $id) && !Access::canOrg($u, 'members.manage', $id)) throw new HttpError(403, 'Недостаточно прав');
        if (!Db::value('SELECT id FROM organizations WHERE id = ?', [$id])) throw new HttpError(404, 'Организация не найдена');
        $d = (new V($req->body))->str('director_name', 'ФИО руководителя', true, 190, 5)->done();
        Db::update('organizations', ['director_name' => $d['director_name'], 'updated_at' => Db::now()], 'id = ?', [$id]);
        Audit::log($u['id'], 'organization.director', 'organization', (int) $id, ['director_name' => $d['director_name']], $req->ip);
        return ['ok' => true];
    }

    public static function createOrganization(Request $req): array
    {
        $u = Auth::require($req);
        $d = self::validateOrg($req->body);
        if (!Access::canTerritory($u, 'organizations.manage', $d['territory_id'])) throw new HttpError(403, 'Нет прав добавлять организации в этот населённый пункт');
        $now = Db::now();
        $id = Db::insert('organizations', $d + ['created_by' => $u['id'], 'created_at' => $now, 'updated_at' => $now]);
        Audit::log($u['id'], 'organization.create', 'organization', $id, ['name' => $d['name']], $req->ip);
        return ['id' => $id];
    }

    public static function updateOrganization(Request $req): array
    {
        $u = Auth::require($req);
        $id = $req->params['id'];
        Access::requireOrg($u, 'organizations.manage', $id);
        $d = self::validateOrg($req->body);
        if (!Access::canTerritory($u, 'organizations.manage', $d['territory_id'])) throw new HttpError(403, 'Нельзя перенести организацию за пределы своей зоны');
        self::snapshot((int) $id, 'update', $u['id']);
        Db::update('organizations', $d + ['updated_at' => Db::now()], 'id = ?', [$id]);
        Audit::log($u['id'], 'organization.update', 'organization', $id, ['name' => $d['name']], $req->ip);
        return ['ok' => true];
    }

    /**
     * «Удалить Профком» (поправки 14.12): Профком закрылся или объединился с другим.
     * Организация не стирается (история, заявки и финансы сохраняются) — она скрывается из структуры и списков.
     * Члены профсоюза при объединении переводятся в выбранный Профком; роли администраторов этой ППО снимаются.
     */
    public static function deleteOrganization(Request $req): array
    {
        $u = Auth::require($req);
        $id = (int) $req->params['id'];
        Access::requireOrg($u, 'organizations.manage', $id);
        $o = Db::one('SELECT id, name FROM organizations WHERE id = ? AND is_active = 1', [$id]);
        if (!$o) throw new HttpError(404, 'Организация не найдена');
        $to = (int) ($req->body['transfer_to'] ?? 0);
        $members = (int) Db::value("SELECT COUNT(*) FROM user_profiles WHERE organization_id = ? AND member_status IN ('active', 'pending')", [$id]);
        if ($to) {
            if ($to === $id || !Db::value('SELECT id FROM organizations WHERE id = ? AND is_active = 1', [$to])) throw new HttpError(422, 'Выберите Профком, в который переводятся члены профсоюза');
            Access::requireOrg($u, 'organizations.manage', $to);
        } elseif ($members && empty($req->body['keep_members'])) {
            throw new HttpError(409, "В Профкоме $members чел. — выберите, куда перевести членов профсоюза", ['transfer_to' => 'Обязательно']);
        }
        $toName = $to ? (string) Db::value('SELECT COALESCE(short_name, name) FROM organizations WHERE id = ?', [$to]) : '';
        self::snapshot($id, 'delete', $u['id']);
        $moved = Db::tx(function () use ($id, $to, $u, $o, $toName) {
            $now = Db::now(); $moved = 0;
            if ($to) {
                foreach (Db::all("SELECT user_id FROM user_profiles WHERE organization_id = ? AND member_status IN ('active', 'pending')", [$id]) as $r) {
                    Db::update('user_profiles', ['organization_id' => $to], 'user_id = ?', [$r['user_id']]);
                    Db::run("UPDATE user_roles SET scope_id = ? WHERE user_id = ? AND scope_type = 'organization' AND scope_id = ? AND role_id = (SELECT id FROM roles WHERE code = 'member')", [$to, $r['user_id'], $id]);
                    Db::insert('membership_history', ['user_id' => (int) $r['user_id'], 'organization_id' => $to, 'event' => 'transferred', 'note' => "Профком «{$o['name']}» объединён с «{$toName}»", 'actor_id' => $u['id'], 'created_at' => $now]);
                    $moved++;
                }
            }
            Db::run("DELETE FROM user_roles WHERE scope_type = 'organization' AND scope_id = ? AND role_id <> (SELECT id FROM roles WHERE code = 'member')", [$id]);
            Db::update('organizations', ['is_active' => 0, 'has_ppo' => 0, 'updated_at' => $now], 'id = ?', [$id]);
            return $moved;
        });
        Audit::log($u['id'], 'organization.delete', 'organization', $id, ['name' => $o['name'], 'transfer_to' => $to ?: null, 'moved' => $moved], $req->ip);
        return ['ok' => true, 'moved' => $moved];
    }

    public static function importOrganizations(Request $req): array
    {
        $u = Auth::require($req);
        Access::require($u, 'organizations.manage');
        RateLimit::hit('import-org:' . $u['id'], 10, 3600);
        $rows = MembersController::readCsv($req, ['name', 'short_name', 'type_id', 'territory_id', 'bin', 'address']);
        $created = 0; $errors = [];
        foreach ($rows as $i => $r) {
            try {
                $d = self::validateOrg($r);
                if (!Access::canTerritory($u, 'organizations.manage', $d['territory_id'])) throw new HttpError(403, 'территория вне зоны доступа');
                if ($d['bin'] && Db::value('SELECT id FROM organizations WHERE bin = ?', [$d['bin']])) throw new HttpError(409, 'организация с таким БИН уже есть');
                $now = Db::now();
                Db::insert('organizations', $d + ['created_by' => $u['id'], 'created_at' => $now, 'updated_at' => $now]);
                $created++;
            } catch (HttpError $e) { $errors[] = ['row' => $i + 2, 'error' => $e->getMessage()]; }
        }
        Audit::log($u['id'], 'organization.import', null, null, ['created' => $created, 'errors' => count($errors)], $req->ip);
        return ['created' => $created, 'errors' => $errors];
    }

    /* ------------------------------------------------------------ восстановление (поправки 18.12) */

    private const SNAP_FIELDS = ['name', 'short_name', 'director_name', 'type_id', 'territory_id', 'bin', 'address', 'office', 'phone', 'email', 'has_ppo', 'is_active'];

    /** Копия организации до изменения — по ней можно вернуть прежнюю версию или восстановить удалённую. */
    private static function snapshot(int $id, string $action, ?int $actor): void
    {
        $o = Db::one('SELECT * FROM organizations WHERE id = ?', [$id]);
        if (!$o) return;
        Db::insert('organization_history', ['organization_id' => $id, 'action' => $action, 'snapshot' => json_encode(array_intersect_key($o, array_flip(self::SNAP_FIELDS)), JSON_UNESCAPED_UNICODE),
            'actor_id' => $actor, 'created_at' => Db::now()]);
    }

    /** Удалённые Профкомы своей зоны — для восстановления. */
    public static function deletedOrganizations(Request $req): array
    {
        $u = Auth::require($req);
        Access::require($u, 'organizations.manage');
        [$cond, $p] = Access::orgFilter($u, 'organizations.manage');
        $rows = Db::all("SELECT o.id, o.name, o.short_name, o.updated_at, t.name AS territory_name, ot.name AS type_name,
                (SELECT h.created_at FROM organization_history h WHERE h.organization_id = o.id AND h.action = 'delete' ORDER BY h.id DESC LIMIT 1) AS deleted_at
            FROM organizations o JOIN territories t ON t.id = o.territory_id JOIN organization_types ot ON ot.id = o.type_id WHERE o.is_active = 0 AND $cond ORDER BY o.updated_at DESC LIMIT 500", $p);
        return ['items' => array_map(static fn($r) => ['id' => (int) $r['id'], 'name' => $r['name'], 'short_name' => $r['short_name'], 'territory_name' => $r['territory_name'],
            'type_name' => $r['type_name'], 'deleted_at' => $r['deleted_at'] ?: $r['updated_at']], $rows)];
    }

    /** Вернуть удалённый Профком: организация снова видна в структуре (члены, переведённые при объединении, остаются там, куда переведены). */
    public static function restore(Request $req): array
    {
        $u = Auth::require($req);
        $id = (int) $req->params['id'];
        $o = Db::one('SELECT id, name, territory_id, is_active FROM organizations WHERE id = ?', [$id]) ?? throw new HttpError(404, 'Организация не найдена');
        if (!Access::canTerritory($u, 'organizations.manage', (int) $o['territory_id'])) throw new HttpError(403, 'Нет доступа к этой организации');
        if ((int) $o['is_active'] === 1) throw new HttpError(409, 'Организация не удалена');
        self::snapshot($id, 'restore', $u['id']);
        Db::update('organizations', ['is_active' => 1, 'has_ppo' => 1, 'updated_at' => Db::now()], 'id = ?', [$id]);
        Audit::log($u['id'], 'organization.restore', 'organization', $id, ['name' => $o['name']], $req->ip);
        return ['ok' => true];
    }

    /** История изменений организации: кто, когда и что было до изменения. */
    public static function history(Request $req): array
    {
        $u = Auth::require($req);
        $id = (int) $req->params['id'];
        $o = Db::one('SELECT id, territory_id FROM organizations WHERE id = ?', [$id]) ?? throw new HttpError(404, 'Организация не найдена');
        if (!Access::canTerritory($u, 'organizations.manage', (int) $o['territory_id'])) throw new HttpError(403, 'Нет доступа к этой организации');
        $rows = Db::all('SELECT h.id, h.action, h.snapshot, h.created_at, p.last_name, p.first_name, u.union_org_id FROM organization_history h LEFT JOIN users u ON u.id = h.actor_id
            LEFT JOIN user_profiles p ON p.user_id = h.actor_id WHERE h.organization_id = ? ORDER BY h.id DESC LIMIT 100', [$id]);
        return ['items' => array_map(static fn($r) => ['id' => (int) $r['id'], 'action' => $r['action'], 'created_at' => $r['created_at'],
            'actor' => trim(($r['last_name'] ?? '') . ' ' . ($r['first_name'] ?? '')), 'before' => json_decode((string) $r['snapshot'], true)], $rows)];
    }

    /** Вернуть организацию к версии до выбранного изменения. */
    public static function revert(Request $req): array
    {
        $u = Auth::require($req);
        $id = (int) $req->params['id'];
        $h = Db::one('SELECT * FROM organization_history WHERE id = ? AND organization_id = ?', [(int) $req->params['hid'], $id]) ?? throw new HttpError(404, 'Версия не найдена');
        $o = Db::one('SELECT id, territory_id FROM organizations WHERE id = ?', [$id]) ?? throw new HttpError(404, 'Организация не найдена');
        $snap = array_intersect_key((array) json_decode((string) $h['snapshot'], true), array_flip(self::SNAP_FIELDS));
        if (!Access::canTerritory($u, 'organizations.manage', (int) $o['territory_id']) || !Access::canTerritory($u, 'organizations.manage', (int) ($snap['territory_id'] ?? 0)))
            throw new HttpError(403, 'Нет доступа к этой организации');
        self::snapshot($id, 'revert', $u['id']);
        Db::update('organizations', $snap + ['updated_at' => Db::now()], 'id = ?', [$id]);
        Audit::log($u['id'], 'organization.revert', 'organization', $id, ['history_id' => (int) $h['id']], $req->ip);
        return ['ok' => true];
    }

    private static function validateOrg(array $in): array
    {
        $d = (new V($in))->str('name', 'Полное наименование', true, 255, 3)->str('short_name', 'Краткое наименование', false, 190)->str('director_name', 'ФИО руководителя', false, 190)
            ->int('type_id', 'Вид организации образования')->int('territory_id', 'Населённый пункт / район')
            ->str('bin', 'БИН', false, 12)->str('address', 'Адрес', false, 255)
            ->str('office', 'Офис', false, 32)->str('phone', 'Телефон', false, 32)->str('email', 'Электронная почта', false, 190)->done();
        if ($d['email'] !== null && !filter_var($d['email'], FILTER_VALIDATE_EMAIL)) throw new HttpError(422, 'Некорректный email', ['email' => 'Неверный формат']);
        if ($d['bin'] !== null && !preg_match('/^\d{12}$/', $d['bin'])) throw new HttpError(422, 'БИН должен состоять из 12 цифр', ['bin' => 'Неверный формат']);
        if (!Db::value('SELECT id FROM organization_types WHERE id = ?', [$d['type_id']])) throw new HttpError(422, 'Выберите вид организации из справочника');
        $kind = Db::value('SELECT kind FROM territories WHERE id = ?', [$d['territory_id']]);
        if (!$kind) throw new HttpError(422, 'Территория не найдена');
        if ($kind === 'branches') throw new HttpError(422, 'Сначала добавьте филиал, затем ППО в нём');
        return $d;
    }
}
