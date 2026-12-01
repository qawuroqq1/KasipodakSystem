<?php
declare(strict_types=1);

namespace KS\Controllers;

use KS\Core\{Access, Audit, Auth, Db, HttpError, Notify, Request, Response, V};

/**
 * Объявления, мероприятия, предложения и документы.
 * Контент принадлежит ППО (organization), территории (город) или республике (global).
 * ЧП видит контент своей ППО и вышестоящих уровней; админы — в пределах своей зоны.
 */
final class ContentController
{
    /* ------------------------------------------------------------ контекст */

    /** Для какой ППО запрошен контент: своя или (для админа) выбранная в зоне. */
    private static function orgContext(array $u, Request $req, string $perm = 'content.manage'): ?int
    {
        $org = $req->q('organization_id') ?? $req->input('organization_id');
        if ($org === null || (int) $org === $u['organization_id']) return $u['organization_id'];
        Access::requireOrg($u, $perm, (int) $org);
        return (int) $org;
    }

    /** SQL-условие видимости контента для ППО: сама ППО + её территории-предки + global. */
    private static function visibleFor(?int $orgId, string $alias): array
    {
        $parts = ["$alias.scope_type = 'global'"]; $p = [];
        if ($orgId) {
            $parts[] = "($alias.scope_type = 'organization' AND $alias.scope_id = ?)"; $p[] = $orgId;
            $path = (string) Db::value('SELECT t.path FROM organizations o JOIN territories t ON t.id = o.territory_id WHERE o.id = ?', [$orgId]);
            $ids = array_map('intval', array_filter(explode('/', $path)));
            if ($ids) { $parts[] = "($alias.scope_type = 'territory' AND $alias.scope_id IN (" . Db::in($ids) . '))'; $p = array_merge($p, $ids); }
        }
        return ['(' . implode(' OR ', $parts) . ')', $p];
    }

    /** Куда публикуется материал: ППО (по умолчанию своя), территория или вся республика. */
    private static function targetScope(array $u, Request $req): array
    {
        $type = (string) $req->input('scope_type', 'organization');
        $id = $req->input('scope_id');
        if ($type === 'organization') $id = $id ? (int) $id : $u['organization_id'];
        elseif ($type === 'territory') $id = (int) $id;
        elseif ($type === 'global') $id = null;
        else throw new HttpError(422, 'Некорректная зона публикации');
        if (!Access::canScope($u, 'content.manage', $type, $id)) throw new HttpError(403, 'Нет прав публиковать в этой зоне');
        return [$type, $id];
    }

    private static function canEdit(array $u, array $row): bool
    {
        return Access::canScope($u, 'content.manage', $row['scope_type'], $row['scope_id'] !== null ? (int) $row['scope_id'] : null);
    }

    /* ------------------------------------------------------------ объявления */

    public static function announcements(Request $req): array
    {
        $u = Auth::require($req);
        $org = self::orgContext($u, $req);
        [$cond, $p] = self::visibleFor($org, 'a');
        $rows = Db::all("SELECT a.*, pr.last_name, pr.first_name FROM announcements a LEFT JOIN user_profiles pr ON pr.user_id = a.author_id WHERE $cond ORDER BY a.pinned DESC, a.created_at DESC LIMIT 200", $p);
        return ['items' => array_map(static fn($a) => ['id' => (int) $a['id'], 'title' => $a['title'], 'body' => $a['body'], 'tag' => $a['tag'], 'pinned' => (bool) $a['pinned'],
            'scope_type' => $a['scope_type'], 'scope_name' => RolesController::scopeName($a['scope_type'], $a['scope_id'] !== null ? (int) $a['scope_id'] : null),
            'author' => trim(($a['first_name'] ?? '') . ' ' . ($a['last_name'] ?? '')), 'created_at' => $a['created_at'], 'can_edit' => self::canEdit($u, $a)], $rows),
            'can_create' => Access::can($u, 'content.manage')];
    }

    public static function saveAnnouncement(Request $req): array
    {
        $u = Auth::require($req);
        $d = (new V($req->body))->str('title', 'Заголовок', true, 255, 3)->str('body', 'Текст', true, 10000, 3)->str('tag', 'Рубрика', true, 64)->bool('pinned')->done();
        $id = $req->params['id'] ?? null;
        if ($id) {
            $row = Db::one('SELECT * FROM announcements WHERE id = ?', [$id]) ?? throw new HttpError(404, 'Объявление не найдено');
            if (!self::canEdit($u, $row)) throw new HttpError(403, 'Недостаточно прав');
            Db::update('announcements', $d + ['updated_at' => Db::now()], 'id = ?', [$id]);
        } else {
            [$type, $sid] = self::targetScope($u, $req);
            $id = Db::insert('announcements', $d + ['scope_type' => $type, 'scope_id' => $sid, 'author_id' => $u['id'], 'created_at' => Db::now(), 'updated_at' => Db::now()]);
            if ($type === 'organization') Notify::members($sid, 'Новое объявление: «' . $d['title'] . '»', '#/announcements', 'megaphone', $u['id']);
        }
        Audit::log($u['id'], 'announcement.save', 'announcement', (int) $id, ['title' => $d['title']], $req->ip);
        return ['id' => (int) $id];
    }

    public static function deleteAnnouncement(Request $req): array
    {
        $u = Auth::require($req);
        $row = Db::one('SELECT * FROM announcements WHERE id = ?', [$req->params['id']]) ?? throw new HttpError(404, 'Объявление не найдено');
        if (!self::canEdit($u, $row)) throw new HttpError(403, 'Недостаточно прав');
        Db::run('DELETE FROM announcements WHERE id = ?', [$row['id']]);
        Audit::log($u['id'], 'announcement.delete', 'announcement', (int) $row['id'], ['title' => $row['title']], $req->ip);
        return ['ok' => true];
    }

    /* ------------------------------------------------------------ мероприятия */

    public static function events(Request $req): array
    {
        $u = Auth::require($req);
        $org = self::orgContext($u, $req);
        [$cond, $p] = self::visibleFor($org, 'e');
        $rows = Db::all("SELECT e.*, (SELECT COUNT(*) FROM event_registrations r WHERE r.event_id = e.id) AS registered,
            (SELECT COUNT(*) FROM event_registrations r WHERE r.event_id = e.id AND r.user_id = ?) AS going
            FROM events e WHERE $cond ORDER BY e.starts_at DESC LIMIT 300", array_merge([$u['id']], $p));
        return ['items' => array_map(static fn($e) => ['id' => (int) $e['id'], 'title' => $e['title'], 'category' => $e['category'], 'starts_at' => $e['starts_at'], 'place' => $e['place'],
            'description' => $e['description'], 'capacity' => (int) $e['capacity'], 'registered' => (int) $e['registered'], 'going' => (bool) $e['going'],
            'scope_name' => RolesController::scopeName($e['scope_type'], $e['scope_id'] !== null ? (int) $e['scope_id'] : null), 'can_edit' => self::canEdit($u, $e)], $rows),
            'can_create' => Access::can($u, 'content.manage')];
    }

    public static function createEvent(Request $req): array
    {
        $u = Auth::require($req);
        $d = (new V($req->body))->str('title', 'Название', true, 255, 3)->str('category', 'Категория', true, 64)->str('starts_at', 'Дата и время', true, 19)
            ->str('place', 'Место', true, 255)->str('description', 'Описание', false, 5000)->int('capacity', 'Количество мест', true, 1, 100000)->done();
        $ts = strtotime($d['starts_at']);
        if (!$ts) throw new HttpError(422, 'Некорректная дата мероприятия');
        [$type, $sid] = self::targetScope($u, $req);
        $id = Db::insert('events', array_merge($d, ['starts_at' => date('Y-m-d H:i:s', $ts), 'scope_type' => $type, 'scope_id' => $sid, 'author_id' => $u['id'], 'created_at' => Db::now()]));
        if ($type === 'organization') Notify::members($sid, 'Новое мероприятие: «' . $d['title'] . '»', '#/events', 'calendar', $u['id']);
        Audit::log($u['id'], 'event.create', 'event', $id, ['title' => $d['title']], $req->ip);
        return ['id' => $id];
    }

    public static function deleteEvent(Request $req): array
    {
        $u = Auth::require($req);
        $row = Db::one('SELECT * FROM events WHERE id = ?', [$req->params['id']]) ?? throw new HttpError(404, 'Мероприятие не найдено');
        if (!self::canEdit($u, $row)) throw new HttpError(403, 'Недостаточно прав');
        Db::run('DELETE FROM events WHERE id = ?', [$row['id']]);
        Audit::log($u['id'], 'event.delete', 'event', (int) $row['id'], ['title' => $row['title']], $req->ip);
        return ['ok' => true];
    }

    public static function rsvp(Request $req): array
    {
        $u = Auth::require($req);
        if ($u['member_status'] !== 'active') throw new HttpError(403, 'Регистрация доступна действующим членам профсоюза');
        $e = Db::one('SELECT * FROM events WHERE id = ?', [$req->params['id']]) ?? throw new HttpError(404, 'Мероприятие не найдено');
        [$cond, $p] = self::visibleFor($u['organization_id'], 'e');
        if (!Db::value("SELECT e.id FROM events e WHERE e.id = ? AND $cond", array_merge([$e['id']], $p))) throw new HttpError(404, 'Мероприятие не найдено');
        if (strtotime($e['starts_at']) < time()) throw new HttpError(400, 'Мероприятие уже прошло');
        $going = Db::value('SELECT 1 FROM event_registrations WHERE event_id = ? AND user_id = ?', [$e['id'], $u['id']]);
        if ($going) Db::run('DELETE FROM event_registrations WHERE event_id = ? AND user_id = ?', [$e['id'], $u['id']]);
        else {
            if ((int) Db::value('SELECT COUNT(*) FROM event_registrations WHERE event_id = ?', [$e['id']]) >= (int) $e['capacity']) throw new HttpError(409, 'Свободных мест нет');
            Db::insert('event_registrations', ['event_id' => (int) $e['id'], 'user_id' => $u['id'], 'created_at' => Db::now()]);
        }
        return ['going' => !$going];
    }

    public static function participants(Request $req): array
    {
        $u = Auth::require($req);
        $e = Db::one('SELECT * FROM events WHERE id = ?', [$req->params['id']]) ?? throw new HttpError(404, 'Мероприятие не найдено');
        if (!self::canEdit($u, $e)) throw new HttpError(403, 'Недостаточно прав');
        return ['items' => Db::all('SELECT pr.user_id AS id, pr.last_name, pr.first_name, pr.middle_name, pos.name AS position, COALESCE(o.short_name, o.name) AS organization
            FROM event_registrations r JOIN user_profiles pr ON pr.user_id = r.user_id LEFT JOIN positions pos ON pos.id = pr.position_id LEFT JOIN organizations o ON o.id = pr.organization_id
            WHERE r.event_id = ? ORDER BY pr.last_name', [$e['id']])];
    }

    /* ------------------------------------------------------------ предложения */

    public static function proposals(Request $req): array
    {
        $u = Auth::require($req);
        $org = self::orgContext($u, $req);
        if (!$org) return ['items' => []];
        $rows = Db::all('SELECT pp.*, pr.last_name, pr.first_name, (SELECT COUNT(*) FROM proposal_votes v WHERE v.proposal_id = pp.id) AS votes,
            (SELECT COUNT(*) FROM proposal_votes v WHERE v.proposal_id = pp.id AND v.user_id = ?) AS voted
            FROM proposals pp JOIN user_profiles pr ON pr.user_id = pp.user_id WHERE pp.organization_id = ? ORDER BY pp.created_at DESC LIMIT 300', [$u['id'], $org]);
        $manage = Access::canOrg($u, 'content.manage', $org);
        return ['items' => array_map(static fn($r) => ['id' => (int) $r['id'], 'text' => $r['text'], 'status' => $r['status'], 'reply' => $r['reply'], 'created_at' => $r['created_at'],
            'anon' => (bool) $r['anon'], 'author' => $r['anon'] ? null : trim($r['first_name'] . ' ' . $r['last_name']), 'mine' => (int) $r['user_id'] === $u['id'],
            'votes' => (int) $r['votes'], 'voted' => (bool) $r['voted']], $rows), 'can_reply' => $manage];
    }

    public static function createProposal(Request $req): array
    {
        $u = Auth::require($req);
        if ($u['member_status'] !== 'active' || !$u['organization_id']) throw new HttpError(403, 'Предложения могут оставлять действующие члены профсоюза');
        $d = (new V($req->body))->str('text', 'Текст предложения', true, 3000, 10)->words('text', 'Текст предложения', 200)->bool('anon')->done();
        $id = Db::insert('proposals', ['organization_id' => $u['organization_id'], 'user_id' => $u['id'], 'anon' => $d['anon'] ? 1 : 0, 'text' => $d['text'], 'status' => 'new', 'created_at' => Db::now()]);
        Db::insert('proposal_votes', ['proposal_id' => $id, 'user_id' => $u['id']]);
        Notify::orgAdmins($u['organization_id'], 'content.manage', 'Новое предложение от участника', '#/proposals', 'lightbulb');
        return ['id' => $id];
    }

    public static function vote(Request $req): array
    {
        $u = Auth::require($req);
        $p = Db::one('SELECT * FROM proposals WHERE id = ?', [$req->params['id']]);
        if (!$p || (int) $p['organization_id'] !== $u['organization_id'] || $u['member_status'] !== 'active') throw new HttpError(404, 'Предложение не найдено');
        if (Db::value('SELECT 1 FROM proposal_votes WHERE proposal_id = ? AND user_id = ?', [$p['id'], $u['id']])) { Db::run('DELETE FROM proposal_votes WHERE proposal_id = ? AND user_id = ?', [$p['id'], $u['id']]); return ['voted' => false]; }
        Db::insert('proposal_votes', ['proposal_id' => (int) $p['id'], 'user_id' => $u['id']]);
        return ['voted' => true];
    }

    public static function reply(Request $req): array
    {
        $u = Auth::require($req);
        $p = Db::one('SELECT * FROM proposals WHERE id = ?', [$req->params['id']]) ?? throw new HttpError(404, 'Предложение не найдено');
        Access::requireOrg($u, 'content.manage', (int) $p['organization_id']);
        $d = (new V($req->body))->enum('status', 'Статус', ['new', 'review', 'done'])->str('reply', 'Ответ', false, 2000)->done();
        Db::update('proposals', $d, 'id = ?', [$p['id']]);
        if ((int) $p['user_id'] !== $u['id']) Notify::user((int) $p['user_id'], 'Профком ответил на ваше предложение', '#/proposals', 'message');
        Audit::log($u['id'], 'proposal.reply', 'proposal', (int) $p['id'], ['status' => $d['status']], $req->ip);
        return ['ok' => true];
    }

    /* ------------------------------------------------------------ документы */

    public static function documents(Request $req): array
    {
        $u = Auth::require($req);
        $org = self::orgContext($u, $req);
        [$cond, $p] = self::visibleFor($org, 'd');
        $rows = Db::all("SELECT d.*, f.original_name, f.size, f.mime FROM documents d LEFT JOIN files f ON f.id = d.file_id WHERE $cond ORDER BY d.category, d.lang DESC, d.created_at DESC", $p);
        return ['items' => array_map(static fn($d) => ['id' => (int) $d['id'], 'category' => $d['category'], 'title' => $d['title'], 'description' => $d['description'], 'lang' => $d['lang'],
            'public_url' => $d['public_url'], 'has_file' => (bool) $d['file_id'], 'file_name' => $d['original_name'], 'size' => $d['size'] !== null ? (int) $d['size'] : null,
            'signed_at' => $d['signed_at'], 'reg_number' => $d['reg_number'], 'reg_date' => $d['reg_date'], 'scope_type' => $d['scope_type'],
            'scope_name' => RolesController::scopeName($d['scope_type'], $d['scope_id'] !== null ? (int) $d['scope_id'] : null), 'created_at' => $d['created_at'],
            'can_edit' => self::canEdit($u, $d)], $rows), 'organization_id' => $org, 'can_upload' => $org ? Access::canOrg($u, 'content.manage', $org) : false];
    }

    /** Загрузка PDF: коллективный договор ППО (с датой подписания и регистрацией в инспекции труда), документы профкома, положения. */
    public static function uploadDocument(Request $req): array
    {
        $u = Auth::require($req);
        $v = (new V($req->body))->enum('category', 'Раздел', ['regulation', 'collective_agreement', 'aid_rules', 'committee'])
            ->str('title', 'Название', true, 255, 3)->str('description', 'Описание', false, 4000)->enum('lang', 'Язык', ['ru', 'kz']);
        if (($req->body['category'] ?? '') === 'collective_agreement') $v->date('signed_at', 'Дата подписания')->str('reg_number', '№ регистрации в инспекции труда', true, 64)->date('reg_date', 'Дата регистрации');
        $d = $v->done();
        [$type, $sid] = self::targetScope($u, $req);
        if (in_array($d['category'], ['regulation', 'aid_rules'], true) && $type === 'organization') throw new HttpError(403, 'Положения и правила загружает городской или республиканский уровень');
        $f = $req->files['file'] ?? null;
        if (!$f || $f['error'] !== UPLOAD_ERR_OK) throw new HttpError(422, 'Прикрепите файл документа (PDF)');
        $fid = RequestsController::store(['name' => $f['name'], 'tmp_name' => $f['tmp_name'], 'size' => $f['size']], $u['id']);
        if (Db::value('SELECT mime FROM files WHERE id = ?', [$fid]) !== 'application/pdf') throw new HttpError(422, 'Документ должен быть в формате PDF');
        $id = Db::insert('documents', $d + ['scope_type' => $type, 'scope_id' => $sid, 'file_id' => $fid, 'created_by' => $u['id'], 'created_at' => Db::now()]);
        Audit::log($u['id'], 'document.upload', 'document', $id, ['title' => $d['title'], 'category' => $d['category']], $req->ip);
        return ['id' => $id];
    }

    public static function documentFile(Request $req): array
    {
        $u = Auth::require($req);
        $d = Db::one('SELECT d.*, f.stored_path, f.mime, f.original_name FROM documents d JOIN files f ON f.id = d.file_id WHERE d.id = ?', [$req->params['id']]) ?? throw new HttpError(404, 'Документ не найден');
        $visible = self::canEdit($u, $d);
        if (!$visible) {
            [$cond, $p] = self::visibleFor($u['organization_id'], 'd');
            $visible = (bool) Db::value("SELECT d.id FROM documents d WHERE d.id = ? AND $cond", array_merge([$d['id']], $p));
        }
        if (!$visible) throw new HttpError(404, 'Документ не найден');
        Response::file(RequestsController::path($d['stored_path']), $d['mime'], $d['original_name']);
    }

    public static function deleteDocument(Request $req): array
    {
        $u = Auth::require($req);
        $d = Db::one('SELECT * FROM documents WHERE id = ?', [$req->params['id']]) ?? throw new HttpError(404, 'Документ не найден');
        if (!self::canEdit($u, $d) || $d['public_url']) throw new HttpError(403, 'Недостаточно прав');
        Db::run('DELETE FROM documents WHERE id = ?', [$d['id']]);
        Audit::log($u['id'], 'document.delete', 'document', (int) $d['id'], ['title' => $d['title']], $req->ip);
        return ['ok' => true];
    }
}
