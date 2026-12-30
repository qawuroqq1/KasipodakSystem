<?php
declare(strict_types=1);

namespace KS\Controllers;

use KS\Core\{Access, Audit, Auth, Db, HttpError, Request, Response, V};

/**
 * Страницы профсоюзных организаций выше ППО (поправки заказчика 18.12.2026):
 * Райком, Горком, Обком (в т.ч. Астана, Алматы, Шымкент), ЦК.
 * У каждой — профиль организации и два входа: Админ-1 (управление) и Админ-2 (только просмотр, для аппарата).
 */
final class UnionOrgsController
{
    public const LEVELS = ['central' => 'ЦК', 'oblast' => 'Обком', 'city' => 'Горком', 'district' => 'Райком'];

    /** Профорганизация столицы и городов республиканского значения по статусу — Обком, но называется Горкомом. */
    public static function label(array $o): string
    {
        if ($o['level'] === 'oblast' && $o['territory_id'] && Db::value('SELECT kind FROM territories WHERE id = ?', [$o['territory_id']]) === 'city_republican') return 'Горком';
        return self::LEVELS[$o['level']] ?? '';
    }

    /** Вышестоящая организация: Райком/Горком области → Обком → ЦК → ФПРК (поправки 21.12). */
    public static function upperName(array $o): string
    {
        if ($o['level'] === 'central') return 'Федерация профсоюзов Республики Казахстан';
        return self::upperForTerritory((int) $o['territory_id'], false);
    }

    /** Вышестоящая организация для ППО или новой профорганизации на этой территории: Райком → Горком/Обком → ЦК (поправки 22.12). */
    public static function upperForTerritory(int $territoryId, bool $self = true): string
    {
        $o = self::upperRow($territoryId, $self);
        return $o ? (string) ($o['short_name'] ?? $o['name']) : 'ЦК Профсоюза';
    }

    public static function upperRow(int $territoryId, bool $self = true): ?array
    {
        $path = (string) Db::value('SELECT path FROM territories WHERE id = ?', [$territoryId]);
        foreach (array_reverse(array_map('intval', array_filter(explode('/', $path)))) as $tid) {
            if (!$self && $tid === $territoryId) continue;
            if ($o = Db::one('SELECT name, short_name, head_name FROM union_orgs WHERE territory_id = ? AND is_active = 1', [$tid])) return $o;
        }
        return Db::one("SELECT name, short_name, head_name FROM union_orgs WHERE level = 'central' AND is_active = 1");
    }

    public static function shape(?array $o): ?array
    {
        if (!$o) return null;
        $years = $o['member_since'] ? (int) (new \DateTime($o['member_since']))->diff(new \DateTime('today'))->y : null;
        return ['id' => (int) $o['id'], 'level' => $o['level'], 'level_label' => self::label($o), 'territory_id' => $o['territory_id'] !== null ? (int) $o['territory_id'] : null,
            'territory_name' => $o['territory_id'] ? Db::value('SELECT name FROM territories WHERE id = ?', [$o['territory_id']]) : null,
            'name' => $o['name'], 'short_name' => $o['short_name'] ?: $o['name'], 'name_kz' => $o['name_kz'] ?? null, 'head_name' => $o['head_name'] ?? null, 'upper_name' => self::upperName($o), 'bin' => $o['bin'], 'kind_label' => $o['kind_label'],
            'city' => $o['city'], 'street' => $o['street'], 'house' => $o['house'], 'office' => $o['office'], 'phone' => $o['phone'], 'email' => $o['email'],
            'member_since' => $o['member_since'], 'member_years' => $years, 'member_text' => $o['member_text'], 'has_logo' => (bool) $o['logo_path'],
            'logo_v' => $o['logo_path'] ? substr(md5((string) $o['logo_path']), 0, 8) : null];
    }

    /** Кто меняет страницу: её Админ-1 или Админ-1 вышестоящей организации в пределах своей зоны. ЦК страницы членских организаций не меняет (поправки 22.12). */
    private static function canManage(array $u, array $o): bool
    {
        if (Access::isSuper($u)) return true;
        if ($u['union_org_id'] === (int) $o['id']) return Access::can($u, 'organizations.manage');
        if (!$o['territory_id']) return self::isCentral($u);
        $own = $u['union_org_id'] ? Db::value('SELECT territory_id FROM union_orgs WHERE id = ?', [$u['union_org_id']]) : null;
        if ($own && (int) $own === (int) $o['territory_id']) return false;   // равный уровень — не управляет
        return Access::canTerritory($u, 'organizations.manage', (int) $o['territory_id']);
    }

    private static function isCentral(array $u): bool { return Access::zones($u, 'structure.manage')['central']; }

    /** ЦК создаёт страницы своих членских организаций (Обкомов и Горкомов республиканского значения). */
    private static function canCreate(array $u, array $t): bool
    {
        if (self::isCentral($u)) return $t['level'] === 'region' && in_array($t['kind'], ['oblast', 'city_republican'], true);
        return self::canManage($u, ['id' => 0, 'territory_id' => (int) $t['id']]);
    }

    /** Завести вход может и ЦК (первый вход Админ-1 / Админ-2 членской организации), изменить готовый — нет. */
    private static function canIssue(array $u, array $o): bool { return self::canManage($u, $o) || (self::isCentral($u) && $o['level'] === 'oblast'); }

    /** Права текущего пользователя на страницу — для интерфейса. */
    private static function rights(array $u, array $o): array
    {
        $issue = self::canIssue($u, $o);
        return ['can_manage' => self::canManage($u, $o), 'can_issue' => $issue, 'accounts' => $issue ? self::accounts((int) $o['id']) : []];
    }

    private static function find(int $id): array
    {
        return Db::one('SELECT * FROM union_orgs WHERE id = ? AND is_active = 1', [$id]) ?? throw new HttpError(404, 'Профорганизация не найдена');
    }

    private static function accounts(int $id): array
    {
        return array_map(static fn($a) => ['id' => (int) $a['id'], 'email' => $a['email'], 'phone' => $a['phone'], 'slot' => str_ends_with($a['code'], '_viewer') ? 2 : 1, 'last_login_at' => $a['last_login_at']],
            Db::all('SELECT u.id, u.email, u.phone, u.last_login_at, r.code FROM users u JOIN user_roles ur ON ur.user_id = u.id JOIN roles r ON r.id = ur.role_id WHERE u.union_org_id = ? ORDER BY u.id', [$id]));
    }

    /** GET /union-orgs?territory_id= — страница профорганизации территории (или ЦК без параметра central=1). */
    public static function index(Request $req): array
    {
        $u = Auth::require($req);
        if (!Access::can($u, 'structure.view') && !$u['union_org_id']) throw new HttpError(403, 'Недостаточно прав');
        if ($req->q('central')) $rows = Db::all("SELECT * FROM union_orgs WHERE level = 'central' AND is_active = 1");
        elseif ($tid = $req->q('territory_id')) $rows = Db::all('SELECT * FROM union_orgs WHERE territory_id = ? AND is_active = 1', [(int) $tid]);
        else $rows = Db::all('SELECT * FROM union_orgs WHERE is_active = 1 ORDER BY level, name');
        return ['items' => array_map(static fn($o) => self::shape($o) + self::rights($u, $o), $rows)];
    }

    public static function show(Request $req): array
    {
        $u = Auth::require($req);
        $o = self::find((int) $req->params['id']);
        if ($u['union_org_id'] !== (int) $o['id'] && !Access::can($u, 'structure.view')) throw new HttpError(403, 'Недостаточно прав');
        return ['item' => self::shape($o) + self::rights($u, $o)];
    }

    private static function validate(array $in, bool $create): array
    {
        $v = (new V($in))->str('name', 'Полное наименование', true, 255, 3)->str('short_name', 'Краткое наименование', false, 255)->str('name_kz', 'Наименование на казахском', false, 255)->str('head_name', 'Председатель', false, 190)->str('bin', 'БИН', false, 12)
            ->str('kind_label', 'Вид организации', false, 255)->str('city', 'Город', false, 100)->str('street', 'Улица', false, 255)->str('house', 'Дом', false, 32)
            ->str('office', 'Офис', false, 32)->str('phone', 'Телефон', false, 32)->str('email', 'Электронная почта', false, 190)
            ->str('member_since', 'Дата начала членства в ЦК', false, 10)->str('member_text', 'Текст под номером', false, 500);
        $d = $v->done();
        if ($d['bin'] !== null && !preg_match('/^\d{12}$/', $d['bin'])) throw new HttpError(422, 'БИН должен состоять из 12 цифр', ['bin' => 'Неверный формат']);
        if ($d['member_since'] !== null && !preg_match('/^\d{4}-\d{2}-\d{2}$/', $d['member_since'])) throw new HttpError(422, 'Некорректная дата', ['member_since' => 'ГГГГ-ММ-ДД']);
        if ($d['email'] !== null && !filter_var($d['email'], FILTER_VALIDATE_EMAIL)) throw new HttpError(422, 'Некорректный email', ['email' => 'Неверный формат']);
        return $d;
    }

    /** POST /union-orgs — завести страницу Обкома / Горкома / Райкома для территории. */
    public static function create(Request $req): array
    {
        $u = Auth::require($req);
        $tid = (int) $req->input('territory_id');
        $t = Db::one('SELECT id, level, kind, parent_id FROM territories WHERE id = ?', [$tid]) ?? throw new HttpError(422, 'Территория не найдена');
        if (Db::value('SELECT id FROM union_orgs WHERE territory_id = ? AND is_active = 1', [$tid])) throw new HttpError(409, 'У этой территории уже есть страница профорганизации');
        $level = $t['level'] === 'region' ? 'oblast' : ($t['level'] === 'district' ? 'district' : 'city');
        if (!self::canCreate($u, $t)) throw new HttpError(403, 'Нельзя создавать профорганизации вне своей зоны');
        $d = self::validate($req->body, true);
        $id = Db::insert('union_orgs', $d + ['level' => $level, 'territory_id' => $tid, 'created_at' => Db::now(), 'updated_at' => Db::now()]);
        Audit::log($u['id'], 'union_org.create', 'union_org', $id, ['name' => $d['name']], $req->ip);
        return ['id' => $id];
    }

    public static function update(Request $req): array
    {
        $u = Auth::require($req);
        $o = self::find((int) $req->params['id']);
        if (!self::canManage($u, $o)) throw new HttpError(403, 'Недостаточно прав');
        $in = $req->body + array_intersect_key($o, array_flip(['name', 'short_name', 'name_kz', 'head_name', 'bin', 'kind_label', 'city', 'street', 'house', 'office', 'phone', 'email', 'member_since', 'member_text']));
        if (isset($in['bin'])) $in['bin'] = preg_replace('/\s+/', '', (string) $in['bin']);
        $d = self::validate($in, false);
        Db::update('union_orgs', $d + ['updated_at' => Db::now()], 'id = ?', [$o['id']]);
        // во входах профорганизации вместо ФИО — краткое наименование
        Db::run('UPDATE user_profiles SET last_name = ? WHERE user_id IN (SELECT id FROM users WHERE union_org_id = ?)', [mb_substr((string) ($d['short_name'] ?: $d['name']), 0, 100), $o['id']]);
        Audit::log($u['id'], 'union_org.update', 'union_org', (int) $o['id'], ['name' => $d['name']], $req->ip);
        return ['ok' => true];
    }

    /** Логотип вместо фото в круге: PNG или JPG до 2 МБ. */
    public static function uploadLogo(Request $req): array
    {
        $u = Auth::require($req);
        $o = self::find((int) $req->params['id']);
        if (!self::canManage($u, $o)) throw new HttpError(403, 'Недостаточно прав');
        $f = $req->files['file'] ?? null;
        if (!$f || $f['error'] !== UPLOAD_ERR_OK) throw new HttpError(422, 'Прикрепите файл логотипа (PNG или JPG)');
        if ($f['size'] > 2 * 1024 * 1024) throw new HttpError(422, 'Логотип больше 2 МБ');
        $mime = (new \finfo(FILEINFO_MIME_TYPE))->file($f['tmp_name']);
        $ext = ['image/png' => 'png', 'image/jpeg' => 'jpg'][$mime] ?? throw new HttpError(422, 'Логотип должен быть в формате PNG или JPG');
        $rel = 'logos/union-' . $o['id'] . '-' . bin2hex(random_bytes(4)) . '.' . $ext;
        $abs = RequestsController::path($rel);
        if (!is_dir(dirname($abs))) mkdir(dirname($abs), 0750, true);
        if (!move_uploaded_file($f['tmp_name'], $abs) && !rename($f['tmp_name'], $abs)) throw new HttpError(500, 'Не удалось сохранить файл');
        if ($o['logo_path'] && is_file(RequestsController::path($o['logo_path']))) @unlink(RequestsController::path($o['logo_path']));
        Db::update('union_orgs', ['logo_path' => $rel, 'updated_at' => Db::now()], 'id = ?', [$o['id']]);
        Audit::log($u['id'], 'union_org.logo', 'union_org', (int) $o['id'], [], $req->ip);
        return ['ok' => true];
    }

    /** Логотип отдаётся без входа: он показывается на странице и в шапке. */
    public static function logo(Request $req): array
    {
        $o = Db::one('SELECT logo_path FROM union_orgs WHERE id = ?', [(int) $req->params['id']]);
        if (!$o || !$o['logo_path'] || !is_file(RequestsController::path($o['logo_path']))) throw new HttpError(404, 'Логотип не загружен');
        $p = RequestsController::path($o['logo_path']);
        Response::file($p, str_ends_with($p, '.png') ? 'image/png' : 'image/jpeg', basename($p), true);
        return [];
    }

    /**
     * Вход в систему для страницы профорганизации: slot 1 — Админ-1 (управление), slot 2 — Админ-2 (просмотр, для аппарата).
     * Если вход уже есть — меняет email/телефон и задаёт новый пароль. Админ-2 своей организации может завести её Админ-1.
     */
    public static function setAccount(Request $req): array
    {
        $u = Auth::require($req);
        $o = self::find((int) $req->params['id']);
        if (!self::canIssue($u, $o)) throw new HttpError(403, 'Недостаточно прав');
        $slot = (int) $req->input('slot');
        if (!in_array($slot, [1, 2], true)) throw new HttpError(422, 'Укажите, какой вход: Админ-1 или Админ-2');
        if ($u['union_org_id'] === (int) $o['id'] && $slot === 1) throw new HttpError(403, 'Свой вход Админ-1 меняется в разделе «Безопасность»');
        $d = (new V($req->body))->email('email')->phone('phone')->done();
        $pw = (string) $req->input('password', '');
        $prefix = $o['level'] === 'central' ? 'republic' : 'city';
        $code = $prefix . ($slot === 1 ? '_admin' : '_viewer');
        $roleId = (int) Db::value('SELECT id FROM roles WHERE code = ?', [$code]);
        $scopeType = $o['level'] === 'central' ? 'global' : 'territory';
        $scopeId = $o['level'] === 'central' ? null : (int) $o['territory_id'];
        // для Горкома города республиканского значения зона — сам город (как у прежних админов Горкома)
        if ($scopeId && ($city = Db::value("SELECT id FROM territories WHERE parent_id = ? AND level = 'city' AND kind = 'city_republican'", [$scopeId]))) $scopeId = (int) $city;
        $existing = array_values(array_filter(self::accounts((int) $o['id']), static fn($a) => $a['slot'] === $slot))[0] ?? null;
        if ($existing && !self::canManage($u, $o)) throw new HttpError(403, 'Вход уже создан: логин и пароль меняет сама организация');
        if (Db::value('SELECT id FROM users WHERE email = ? AND id <> ?', [$d['email'], $existing['id'] ?? 0])) throw new HttpError(409, 'Этот email уже используется', ['email' => 'Занят']);
        if (Db::value('SELECT id FROM users WHERE phone = ? AND id <> ?', [$d['phone'], $existing['id'] ?? 0])) throw new HttpError(409, 'Этот телефон уже используется', ['phone' => 'Занят']);
        if (!$existing || $pw !== '') { if ($p = Auth::passwordProblem($pw)) throw new HttpError(422, $p, ['password' => $p]); }
        $id = Db::tx(function () use ($existing, $d, $pw, $o, $roleId, $scopeType, $scopeId) {
            $now = Db::now();
            if ($existing) {
                $upd = $d + ['updated_at' => $now];
                if ($pw !== '') $upd += ['password_hash' => password_hash($pw, PASSWORD_DEFAULT), 'password_changed_at' => $now];
                Db::update('users', $upd, 'id = ?', [$existing['id']]);
                // новый пароль — новый человек: прежние сеансы и подключённые телефоны больше не действуют
                if ($pw !== '') { Db::run('DELETE FROM sessions WHERE user_id = ?', [$existing['id']]); TwoFactorController::reset((int) $existing['id']); }
                return (int) $existing['id'];
            }
            $uid = Db::insert('users', $d + ['password_hash' => password_hash($pw, PASSWORD_DEFAULT), 'union_org_id' => (int) $o['id'], 'password_changed_at' => $now, 'created_at' => $now, 'updated_at' => $now]);
            Db::insert('user_profiles', ['user_id' => $uid, 'last_name' => mb_substr((string) ($o['short_name'] ?: $o['name']), 0, 100), 'first_name' => '', 'birth_date' => '1900-01-01', 'member_status' => 'org']);
            Db::insert('user_roles', ['user_id' => $uid, 'role_id' => $roleId, 'scope_type' => $scopeType, 'scope_id' => $scopeId, 'granted_by' => null, 'created_at' => $now]);
            return $uid;
        });
        Audit::log($u['id'], 'union_org.account', 'union_org', (int) $o['id'], ['slot' => $slot, 'user_id' => $id], $req->ip);
        return ['ok' => true, 'user_id' => $id];
    }

    /**
     * Сводка по республике для ЦК (Структура, Аналитика): областные, районные и первичные организации, филиалы, члены профсоюза.
     */
    public static function summary(Request $req): array
    {
        $u = Auth::require($req);
        if (!Access::can($u, 'structure.view') && !Access::can($u, 'analytics.view')) throw new HttpError(403, 'Недостаточно прав');
        $ppoRoot = (string) Db::value("SELECT path FROM territories WHERE parent_id IS NULL AND kind = 'central_ppo'");
        $branchRoot = (int) Db::value("SELECT id FROM territories WHERE parent_id IS NULL AND kind = 'branches'");
        return [
            'oblast_orgs' => (int) Db::value("SELECT COUNT(*) FROM union_orgs WHERE level = 'oblast' AND is_active = 1"),
            'district_orgs' => (int) Db::value("SELECT COUNT(*) FROM union_orgs WHERE level IN ('city', 'district') AND is_active = 1"),
            'primary_orgs' => (int) Db::value('SELECT COUNT(*) FROM organizations WHERE is_active = 1'),
            'branches' => $branchRoot ? (int) Db::value('SELECT COUNT(*) FROM territories WHERE parent_id = ?', [$branchRoot]) : 0,
            'central_ppo' => $ppoRoot ? (int) Db::value('SELECT COUNT(*) FROM organizations o JOIN territories t ON t.id = o.territory_id WHERE o.is_active = 1 AND t.path LIKE ?', [$ppoRoot . '%']) : 0,
            'members' => (int) Db::value("SELECT COUNT(*) FROM user_profiles WHERE member_status = 'active'"),
        ];
    }
}
