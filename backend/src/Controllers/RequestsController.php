<?php
declare(strict_types=1);

namespace KS\Controllers;

use KS\Core\{Access, Audit, Auth, Db, Env, HttpError, Notify, RateLimit, Request, Response, V};

/**
 * Заявки ЧП: материальная помощь (по Положению от 19.12.2025), заявление о вступлении, удержание взносов, выход из профсоюза.
 * Цепочка: ЧП → ППО (профком) → Горком (Профсоюз работников образования города Астаны).
 * Матпомощь: профком отправляет заявку в Горком, Горком одобряет или отказывает.
 * Вступление, удержание взносов и выход решает профком. Заявления самого председателя/администратора ППО
 * сразу направляются в Горком (по своей заявке решение принимать нельзя).
 */
final class RequestsController
{
    private const STATUS = ['pending' => 'Новая', 'review' => 'На рассмотрении в профкоме', 'sent' => 'Отправлена в Горком', 'approved' => 'Одобрена', 'paid' => 'Выплачено', 'rejected' => 'Отказано'];
    private const FLOW_AID = ['pending' => ['review', 'sent', 'rejected'], 'review' => ['sent', 'rejected'], 'sent' => ['approved', 'rejected'], 'approved' => ['paid'], 'paid' => [], 'rejected' => []];
    private const FLOW = ['pending' => ['review', 'approved', 'rejected'], 'review' => ['approved', 'rejected'], 'sent' => ['approved', 'rejected'], 'approved' => [], 'paid' => [], 'rejected' => []];
    /** Подпись статуса для заявлений (не матпомощь): «Подтверждено» / «Отказано». */
    private const STATUS_DOC = ['approved' => 'Подтверждено'];
    /** Что видит заявитель после рассмотрения любого заявления. */
    public const REVIEWED_NOTE = 'Ваше заявление рассмотрено. Для ознакомления и подписания необходимых документов обратитесь, пожалуйста, в Профком вашей организации.';
    private const TYPES = ['aid', 'join', 'dues', 'leave'];

    public static function index(Request $req): array
    {
        $u = Auth::require($req);
        $scope = $req->q('scope', 'mine');
        if ($scope === 'org') {
            if (!Access::can($u, 'requests.review') && !Access::can($u, 'requests.final') && !Access::can($u, 'requests.view')) throw new HttpError(403, 'Недостаточно прав');
            [$c1, $p1] = Access::orgFilter($u, Access::can($u, 'requests.review') ? 'requests.review' : 'requests.view');
            [$c2, $p2] = Access::orgFilter($u, 'requests.final');
            $where = ["($c1 OR ($c2 AND (r.type = 'aid' OR r.sent_at IS NOT NULL) AND r.status IN ('sent', 'approved', 'paid', 'rejected')))"]; $p = array_merge($p1, $p2);
        } else { $where = ['r.user_id = ?']; $p = [$u['id']]; }
        if ($s = $req->q('status')) {
            $map = ['open' => ['pending', 'review', 'sent'], 'done' => ['approved', 'paid'], 'city' => ['sent']];
            $list = $map[$s] ?? [$s];
            $where[] = 'r.status IN (' . Db::in($list) . ')'; $p = array_merge($p, $list);
        }
        if ($t = $req->q('type')) { $where[] = 'r.type = ?'; $p[] = (string) $t; }
        if ($oid = (int) $req->q('organization_id', 0)) { $where[] = 'r.organization_id = ?'; $p[] = $oid; }
        if ($q = trim((string) $req->q('q', ''))) { $where[] = '(pr.last_name LIKE ? OR pr.first_name LIKE ?)'; array_push($p, "%$q%", "%$q%"); }
        $from = 'FROM requests r JOIN user_profiles pr ON pr.user_id = r.user_id LEFT JOIN organizations o ON o.id = r.organization_id
            LEFT JOIN territories t ON t.id = o.territory_id LEFT JOIN positions pos ON pos.id = pr.position_id';
        // годы, за которые есть заявки (для распределения по годам), — до фильтра по году
        $years = array_map('intval', array_column(Db::all('SELECT DISTINCT SUBSTR(r.created_at, 1, 4) AS y ' . $from . ' WHERE ' . implode(' AND ', $where) . ' ORDER BY y DESC', $p), 'y'));
        if ($y = (int) $req->q('year', 0)) { $where[] = 'r.created_at >= ? AND r.created_at < ?'; array_push($p, sprintf('%04d-01-01', $y), sprintf('%04d-01-01', $y + 1)); }
        $rows = Db::all('SELECT r.*, pr.last_name, pr.first_name, pr.middle_name, COALESCE(o.short_name, o.name) AS organization, pos.name AS position '
            . $from . ' WHERE ' . implode(' AND ', $where) . ' ORDER BY r.created_at DESC LIMIT 2000', $p);
        return ['items' => array_map([self::class, 'shape'], $rows), 'years' => $years];
    }

    public static function show(Request $req): array
    {
        $u = Auth::require($req);
        $r = self::load($u, $req->params['id']);
        $files = Db::all('SELECT f.id, f.original_name, f.mime, f.size, rf.doc_label FROM request_files rf JOIN files f ON f.id = rf.file_id WHERE rf.request_id = ?', [$r['id']]);
        $hist = Db::all('SELECT h.status, h.comment, h.created_at, p.last_name, p.first_name FROM request_history h LEFT JOIN user_profiles p ON p.user_id = h.actor_id WHERE h.request_id = ? ORDER BY h.id', [$r['id']]);
        $actions = array_values(array_filter(self::flow($r)[$r['status']], static fn($to) => self::allowed($u, $r, $to)));
        $who = static fn($id) => $id ? Db::one('SELECT last_name, first_name FROM user_profiles WHERE user_id = ?', [$id]) : null;
        return ['request' => self::shape($r) + ['files' => $files, 'history' => $hist, 'actions' => $actions,
            'can_review' => (bool) $actions, 'petition' => $r['petition'] ?? null, 'sent_at' => $r['sent_at'] ?? null, 'sent_by' => $who($r['sent_by'] ?? null),
            'decided_at' => $r['decided_at'] ?? null, 'decided_by' => $who($r['decided_by'] ?? null), 'reject_reason' => $r['reject_reason'] ?? null]];
    }

    /** Можно ли сейчас подать матпомощь по каждому основанию (те же правила, что и при подаче). */
    public static function aidEligibility(Request $req): array
    {
        $u = Auth::require($req);
        $out = [];
        foreach (RefController::aidTypes() as $t) $out[] = ['aid_type' => $t['id'], 'problem' => self::aidLimitProblem($u, $t)];
        return ['items' => $out];
    }

    /**
     * Ограничения Положения (настраиваются в reference.json → aid_types[].repeat_months, aid_limits):
     * стаж не менее membership_months; по одному основанию — не чаще раза в repeat_months
     * (считается от даты одобрения прежней заявки, а пока она не рассмотрена — от даты подачи). null — без ограничения.
     */
    public static function aidLimitProblem(array $u, array $t): ?string
    {
        $lim = RefController::reference()['aid_limits'] ?? [];
        $months = (int) ($lim['membership_months'] ?? 12);
        $since = $u['union_joined_at'] ?: $u['joined_current_at'];
        if (!$since || strtotime($since) > strtotime("-$months months")) return "Право на материальную помощь возникает при непрерывном стаже членства не менее $months мес. (п. 6 Положения)";
        $repeat = $t['repeat_months'] ?? 12;
        if ($repeat === null) return null;
        $statuses = $lim['counted_statuses'] ?? ['pending', 'review', 'sent', 'approved', 'paid'];
        $prev = Db::one('SELECT id, status, created_at, decided_at FROM requests WHERE user_id = ? AND type = \'aid\' AND aid_type = ? AND status IN (' . Db::in($statuses) . ') ORDER BY created_at DESC LIMIT 1',
            array_merge([$u['id'], $t['id']], $statuses));
        if (!$prev) return null;
        $basis = in_array($prev['status'], ['approved', 'paid'], true) && $prev['decided_at'] ? $prev['decided_at'] : $prev['created_at'];
        $until = strtotime($basis . " +$repeat months");
        if ($until <= time()) return null;
        $what = in_array($prev['status'], ['approved', 'paid'], true) ? 'одобрена ' . date('d.m.Y', strtotime($basis)) : 'подана ' . date('d.m.Y', strtotime($prev['created_at'])) . ' и ещё рассматривается';
        return "По основанию «{$t['label']}» заявка №{$prev['id']} уже $what. Повторно по этому основанию можно обратиться с " . date('d.m.Y', $until) . ' (п. 7 Положения: не более одного раза в год).';
    }

    public static function create(Request $req): array
    {
        $u = Auth::require($req);
        RateLimit::hit('req:' . $u['id'], 20, 3600);
        $d = (new V($req->body))->enum('type', 'Тип заявки', self::TYPES)->str('reason', 'Обоснование', false, 2000)->done();
        if ($d['type'] === 'join') {
            if ($u['member_status'] === 'active') throw new HttpError(422, 'Вы уже состоите в Профсоюзе');
            if (!$u['organization_id']) throw new HttpError(422, 'Укажите организацию образования в профиле');
        } elseif ($u['member_status'] !== 'active') throw new HttpError(403, 'Подавать заявки могут действующие члены профсоюза');
        if ($d['type'] === 'aid' && $d['reason'] !== null && count(preg_split('/\s+/u', $d['reason'], -1, PREG_SPLIT_NO_EMPTY)) > 100)
            throw new HttpError(422, 'Комментарий к заявке — не более 100 слов', ['reason' => 'Не более 100 слов']);
        $amount = null; $aidType = null; $docs = [];
        if ($d['type'] === 'aid') {
            $aidType = (string) $req->input('aid_type', '');
            $t = RefController::aidType($aidType) ?? throw new HttpError(422, 'Выберите вид помощи из списка');
            $amount = $t['amount'];
            if ($e = self::aidLimitProblem($u, $t)) throw new HttpError(422, $e, ['aid_type' => $e]);
            $docs = $t['docs'];
            $uploaded = self::collectUploads($req);
            foreach ($docs as $i => $label) if (empty($uploaded[$i])) throw new HttpError(422, 'Приложите документ: ' . $label);
        } elseif ($d['type'] === 'dues' && $u['dues_deduction']) {
            throw new HttpError(422, 'Удержание взносов уже оформлено');
        }
        if ($d['type'] !== 'aid' && Db::value("SELECT id FROM requests WHERE user_id = ? AND type = ? AND status IN ('pending', 'review', 'sent')", [$u['id'], $d['type']]))
            throw new HttpError(422, 'Такое заявление уже отправлено и рассматривается');
        $statement = self::statementUpload($req);
        // Заявление председателя/администратора ППО по своей организации — сразу в Горком (вышестоящую организацию)
        $toCity = $u['organization_id'] && self::isPpoReviewer($u, (int) $u['organization_id']);
        $id = Db::tx(function () use ($u, $d, $aidType, $amount, $docs, $req, $statement, $toCity) {
            // повторная проверка внутри транзакции с блокировкой пользователя: две одновременные отправки не пройдут обе
            if (Db::driver() !== 'sqlite') Db::run('SELECT id FROM users WHERE id = ? FOR UPDATE', [$u['id']]);
            if ($aidType && ($e = self::aidLimitProblem($u, RefController::aidType($aidType)))) throw new HttpError(422, $e, ['aid_type' => $e]);
            $now = Db::now();
            $id = Db::insert('requests', ['user_id' => $u['id'], 'organization_id' => $u['organization_id'], 'type' => $d['type'], 'aid_type' => $aidType, 'amount' => $amount,
                'reason' => $d['reason'], 'status' => $toCity ? 'sent' : 'pending', 'created_at' => $now, 'updated_at' => $now]
                + ($toCity ? ['sent_at' => $now, 'sent_by' => $u['id']] : []));
            Db::insert('request_history', ['request_id' => $id, 'status' => 'pending', 'comment' => 'Заявка создана', 'actor_id' => $u['id'], 'created_at' => $now]);
            if ($toCity) Db::insert('request_history', ['request_id' => $id, 'status' => 'sent', 'comment' => 'Заявление председателя (администратора) ППО — направлено в Горком', 'actor_id' => $u['id'], 'created_at' => $now]);
            if ($d['type'] === 'join' && $u['member_status'] !== 'pending') {
                // повторное заявление после отказа или выхода — снова «ожидает» в разделе «Члены профсоюза»
                Db::update('user_profiles', ['member_status' => 'pending'], 'user_id = ?', [$u['id']]);
                Db::insert('membership_history', ['user_id' => $u['id'], 'organization_id' => $u['organization_id'], 'event' => 'applied', 'note' => 'Заявление о вступлении', 'actor_id' => $u['id'], 'created_at' => $now]);
            }
            if ($statement) Db::insert('request_files', ['request_id' => $id, 'file_id' => self::store($statement, $u['id'], 'word'), 'doc_label' => 'Заявление (утверждённая форма)']);
            if ($docs) {
                $uploaded = self::collectUploads($req);
                foreach ($docs as $i => $label) {
                    $fid = self::store($uploaded[$i], $u['id']);
                    Db::insert('request_files', ['request_id' => $id, 'file_id' => $fid, 'doc_label' => $label]);
                }
            }
            return $id;
        });
        $what = ['join' => 'Новое заявление о вступлении', 'dues' => 'Новое заявление на удержание взносов', 'leave' => 'Новое заявление о выходе', 'aid' => 'Новая заявка на матпомощь'][$d['type']];
        if ($toCity) Notify::upperAdmins((int) $u['organization_id'], 'requests.final', "$what от председателя ППО: {$u['last_name']} {$u['first_name']}", '#/requests/' . $id, 'inbox');
        elseif ($u['organization_id']) Notify::orgAdmins($u['organization_id'], 'requests.review', "$what от {$u['last_name']} {$u['first_name']}", '#/requests/' . $id, 'inbox');
        Audit::log($u['id'], 'request.create', 'request', $id, ['type' => $d['type'], 'aid_type' => $aidType], $req->ip);
        return ['id' => $id, 'status' => $toCity ? 'sent' : 'pending'];
    }

    public static function setStatus(Request $req): array
    {
        $u = Auth::require($req);
        $r = self::load($u, $req->params['id']);
        $d = (new V($req->body))->enum('status', 'Статус', array_keys(self::STATUS))->str('comment', 'Комментарий', false, 500)->str('petition', 'Ходатайство профкома', false, 2000)->done();
        $to = $d['status'];
        $mine = (int) $r['user_id'] === $u['id'];
        $withdraw = $mine && $to === 'rejected' && $r['status'] === 'pending';
        if (!in_array($to, self::flow($r)[$r['status']], true)) {
            if ($r['type'] === 'aid' && $to === 'approved' && in_array($r['status'], ['pending', 'review'], true))
                throw new HttpError(403, 'Одобрить заявку на матпомощь может только Горком (городской профсоюз). Профком отправляет заявку в Горком.');
            throw new HttpError(400, 'Недопустимый переход статуса');
        }
        if (!$withdraw) {
            if ($mine) throw new HttpError(403, 'Нельзя рассматривать собственную заявку');
            if (!self::allowed($u, $r, $to)) throw new HttpError(403, $r['type'] === 'aid' && in_array($to, ['approved', 'paid'], true)
                ? 'Одобрить заявку на матпомощь может только Горком (городской профсоюз)'
                : ($r['type'] === 'aid' && $r['status'] === 'sent' ? 'Заявка уже отправлена в Горком и рассматривается там' : 'Недостаточно прав'));
        }
        if ($to === 'rejected' && !$withdraw && !$d['comment']) throw new HttpError(422, 'Укажите причину отказа', ['comment' => 'Обязательно']);
        $now = Db::now();
        $comment = $withdraw ? 'Отозвана заявителем' : $d['comment'];
        $upd = ['status' => $to, 'updated_at' => $now];
        if ($to === 'sent') $upd += ['sent_at' => $now, 'sent_by' => $u['id'], 'petition' => $d['petition']];
        if (in_array($to, ['approved', 'rejected'], true) && !$withdraw) $upd += ['decided_at' => $now, 'decided_by' => $u['id'], 'reject_reason' => $to === 'rejected' ? $d['comment'] : null];
        Db::tx(function () use ($r, $to, $u, $upd, $comment, $now, $withdraw) {
            // переход только из того статуса, который видел пользователь: параллельное решение не перезапишется
            if (!Db::update('requests', $upd, 'id = ? AND status = ?', [$r['id'], $r['status']])) throw new HttpError(409, 'Статус заявки уже изменён другим пользователем — обновите страницу');
            Db::insert('request_history', ['request_id' => (int) $r['id'], 'status' => $to, 'comment' => $comment, 'actor_id' => $u['id'], 'created_at' => $now]);
            if ($to === 'rejected' && $r['type'] === 'join' && !$withdraw) {
                Db::update('user_profiles', ['member_status' => 'rejected'], 'user_id = ? AND member_status = ?', [$r['user_id'], 'pending']);
                Db::insert('membership_history', ['user_id' => (int) $r['user_id'], 'organization_id' => $r['organization_id'], 'event' => 'rejected', 'note' => $comment, 'actor_id' => $u['id'], 'created_at' => $now]);
            }
            if ($to === 'approved') {
                if ($r['type'] === 'dues') Db::update('user_profiles', ['dues_deduction' => 1], 'user_id = ?', [$r['user_id']]);
                if ($r['type'] === 'leave') {
                    Db::update('user_profiles', ['member_status' => 'left', 'left_at' => date('Y-m-d'), 'dues_deduction' => 0], 'user_id = ?', [$r['user_id']]);
                    Db::run("DELETE FROM user_roles WHERE user_id = ? AND role_id <> (SELECT id FROM roles WHERE code = 'member')", [$r['user_id']]);
                    Db::insert('membership_history', ['user_id' => (int) $r['user_id'], 'organization_id' => $r['organization_id'], 'event' => 'left', 'note' => 'По собственному желанию', 'actor_id' => $u['id'], 'created_at' => $now]);
                }
            }
        });
        if ($to === 'approved' && $r['type'] === 'join') {
            $row = MembersController::row((int) $r['user_id']);
            if ($row && in_array($row['member_status'], ['pending', 'rejected'], true)) MembersController::activate($u, $row, null, false);
        }
        if (!$withdraw) {
            $link = '#/requests/' . $r['id'];
            $final = in_array($to, ['approved', 'rejected', 'paid'], true);
            Notify::user((int) $r['user_id'], 'Заявка №' . $r['id'] . ': ' . mb_strtolower(self::label($r['type'], $to)) . ($to === 'rejected' && $d['comment'] ? '. Причина: ' . $d['comment'] : '') . ($final ? '. ' . self::REVIEWED_NOTE : ''), $link, $to === 'rejected' ? 'alert' : 'check-circle');
            if ($to === 'sent' && $r['organization_id']) Notify::upperAdmins((int) $r['organization_id'], 'requests.final', "Новая заявка на матпомощь из {$r['organization']}: {$r['last_name']} {$r['first_name']}", $link, 'inbox');
            if (in_array($to, ['approved', 'rejected', 'paid'], true) && ($r['type'] === 'aid' || $r['sent_at']) && $r['status'] !== 'pending' && $r['organization_id'])
                Notify::orgAdmins((int) $r['organization_id'], 'requests.review', 'Горком: заявка №' . $r['id'] . ' — ' . mb_strtolower(self::STATUS[$to]), $link, $to === 'rejected' ? 'alert' : 'check-circle');
        }
        Audit::log($u['id'], 'request.status', 'request', (int) $r['id'], ['from' => $r['status'], 'to' => $to], $req->ip);
        return ['ok' => true];
    }

    private static function flow(array $r): array { return $r['type'] === 'aid' ? self::FLOW_AID : self::FLOW; }

    private static function label(string $type, string $status): string { return ($type !== 'aid' ? (self::STATUS_DOC[$status] ?? null) : null) ?? self::STATUS[$status] ?? $status; }

    /** Решение по заявлению о вступлении, принятое в разделе «Члены профсоюза», закрывает открытое заявление-заявку. */
    public static function closeJoin(int $userId, string $to, int $actorId, ?string $comment): void
    {
        $now = Db::now();
        foreach (Db::all("SELECT id FROM requests WHERE user_id = ? AND type = 'join' AND status IN ('pending', 'review', 'sent')", [$userId]) as $r) {
            Db::update('requests', ['status' => $to, 'updated_at' => $now, 'decided_at' => $now, 'decided_by' => $actorId, 'reject_reason' => $to === 'rejected' ? $comment : null], 'id = ?', [$r['id']]);
            Db::insert('request_history', ['request_id' => (int) $r['id'], 'status' => $to, 'comment' => $comment, 'actor_id' => $actorId, 'created_at' => $now]);
        }
    }

    /** Заявление по утверждённой форме из конструктора (Word) — необязательное вложение «statement». */
    private static function statementUpload(Request $req): ?array
    {
        $f = $req->files['statement'] ?? null;
        if (!$f || is_array($f['name']) || ($f['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) return null;
        return ['name' => $f['name'], 'tmp_name' => $f['tmp_name'], 'size' => $f['size']];
    }

    /** Кто какой переход может сделать. Профком — право requests.review в своей организации; Горком — requests.final по территории. */
    private static function allowed(array $u, array $r, string $to): bool
    {
        if ((int) $r['user_id'] === $u['id']) return false;
        $org = $r['organization_id'] !== null ? (int) $r['organization_id'] : null;
        if ($r['type'] !== 'aid') return $r['status'] === 'sent' ? Access::canOrg($u, 'requests.final', $org) : Access::canOrg($u, 'requests.review', $org);
        if (in_array($r['status'], ['pending', 'review'], true)) return self::isPpoReviewer($u, $org);       // профком: в работу, отправить в Горком, отказать
        if (in_array($r['status'], ['sent', 'approved'], true)) return Access::canOrg($u, 'requests.final', $org); // Горком: одобрить, отказать, выплата
        return false;
    }

    /** Право рассматривать заявки на уровне самой ППО (роль, назначенная на организацию). */
    private static function isPpoReviewer(array $u, ?int $org): bool
    {
        if (!$org) return false;
        foreach ($u['roles'] as $role) if ($role['scope_type'] === 'organization' && (int) $role['scope_id'] === $org && in_array('requests.review', $role['permissions'], true)) return true;
        return false;
    }

    /** Файл вложения — только заявителю и рассматривающим. */
    public static function file(Request $req): array
    {
        $u = Auth::require($req);
        $r = self::load($u, $req->params['id']);
        $f = Db::one('SELECT f.* FROM request_files rf JOIN files f ON f.id = rf.file_id WHERE rf.request_id = ? AND f.id = ?', [$r['id'], $req->params['fid']]);
        if (!$f) throw new HttpError(404, 'Файл не найден');
        Response::file(self::path($f['stored_path']), $f['mime'], $f['original_name']);
    }

    /* ------------------------------------------------------------ helpers */

    private static function load(array $u, int $id): array
    {
        $r = Db::one('SELECT r.*, pr.last_name, pr.first_name, pr.middle_name, COALESCE(o.short_name, o.name) AS organization, pos.name AS position
            FROM requests r JOIN user_profiles pr ON pr.user_id = r.user_id LEFT JOIN organizations o ON o.id = r.organization_id LEFT JOIN positions pos ON pos.id = pr.position_id WHERE r.id = ?', [$id]);
        if (!$r) throw new HttpError(404, 'Заявка не найдена');
        $org = $r['organization_id'] !== null ? (int) $r['organization_id'] : null;
        $final = ($r['type'] === 'aid' || $r['sent_at']) && in_array($r['status'], ['sent', 'approved', 'paid', 'rejected'], true) && Access::canOrg($u, 'requests.final', $org);
        if ((int) $r['user_id'] !== $u['id'] && !Access::canOrg($u, 'requests.review', $org) && !Access::canOrg($u, 'requests.view', $org) && !$final) throw new HttpError(404, 'Заявка не найдена');
        return $r;
    }

    private static function shape(array $r): array
    {
        $t = $r['aid_type'] ? RefController::aidType($r['aid_type']) : null;
        return ['id' => (int) $r['id'], 'user_id' => (int) $r['user_id'], 'type' => $r['type'], 'aid_type' => $r['aid_type'], 'aid_label' => $t['label'] ?? null,
            'amount' => $r['amount'] !== null ? (float) $r['amount'] : null, 'amount_note' => $t['amount_note'] ?? null, 'reason' => $r['reason'], 'status' => $r['status'],
            'applicant' => trim("{$r['last_name']} {$r['first_name']} {$r['middle_name']}"), 'position' => $r['position'] ?? null, 'organization' => $r['organization'] ?? null,
            'organization_id' => $r['organization_id'] !== null ? (int) $r['organization_id'] : null, 'created_at' => $r['created_at'], 'updated_at' => $r['updated_at'],
            // отозванная заявителем: «отказано» без решения и причины
            'withdrawn' => ($wd = $r['status'] === 'rejected' && empty($r['decided_at']) && empty($r['reject_reason'])),
            'status_label' => $wd ? 'Отозвана' : self::label($r['type'], $r['status']), 'reviewed_note' => !$wd && in_array($r['status'], ['approved', 'rejected', 'paid'], true) ? self::REVIEWED_NOTE : null, 'sent_at' => $r['sent_at'] ?? null, 'decided_at' => $r['decided_at'] ?? null, 'reject_reason' => $r['reject_reason'] ?? null];
    }

    /** Файлы приходят как files[0], files[1]... в порядке обязательных документов. */
    private static function collectUploads(Request $req): array
    {
        $f = $req->files['files'] ?? null;
        if (!$f || !is_array($f['name'])) return [];
        $out = [];
        foreach ($f['name'] as $i => $name) {
            if (($f['error'][$i] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) continue;
            $out[(int) $i] = ['name' => $name, 'tmp_name' => $f['tmp_name'][$i], 'size' => $f['size'][$i]];
        }
        return $out;
    }

    /**
     * Сохранить загруженный файл вне webroot. $kind: 'attachment' — PDF/JPG/PNG (вложения заявок, документы),
     * 'archive' — PDF/DOC/DOCX (архив документов), 'word' — документ Word из конструктора (HTML-разметка Word, .doc).
     * Тип определяется по содержимому файла, а не по имени.
     */
    public static function store(array $file, int $owner, string $kind = 'attachment'): int
    {
        $max = (int) Env::get('UPLOAD_MAX_MB', '10') * 1024 * 1024;
        if ($file['size'] <= 0 || $file['size'] > $max) throw new HttpError(422, 'Файл «' . $file['name'] . '» больше допустимого размера');
        $mime = (new \finfo(FILEINFO_MIME_TYPE))->file($file['tmp_name']);
        $nameExt = strtolower(pathinfo((string) $file['name'], PATHINFO_EXTENSION));
        if ($kind === 'word') {
            if (!in_array($mime, ['text/html', 'text/plain', 'application/xml', 'text/xml'], true)) throw new HttpError(422, 'Некорректный документ конструктора');
            [$mime, $ext] = ['application/msword', 'doc'];
        } elseif ($kind === 'archive') {
            $docx = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
            if ($mime === 'application/pdf') $ext = 'pdf';
            elseif (in_array($mime, ['application/msword', 'application/CDFV2', 'application/x-ole-storage', 'application/vnd.ms-office'], true) && $nameExt === 'doc') [$mime, $ext] = ['application/msword', 'doc'];
            elseif (in_array($mime, [$docx, 'application/zip', 'application/octet-stream'], true) && $nameExt === 'docx' && self::isDocx($file['tmp_name'])) [$mime, $ext] = [$docx, 'docx'];
            else throw new HttpError(422, 'Допустимы только PDF, DOC и DOCX: «' . $file['name'] . '»');
        } else {
            $ext = ['application/pdf' => 'pdf', 'image/jpeg' => 'jpg', 'image/png' => 'png'][$mime] ?? throw new HttpError(422, 'Допустимы только PDF, JPG и PNG: «' . $file['name'] . '»');
        }
        $rel = date('Y/m') . '/' . bin2hex(random_bytes(16)) . '.' . $ext;
        $abs = self::path($rel);
        if (!is_dir(dirname($abs))) mkdir(dirname($abs), 0750, true);
        if (!(is_uploaded_file($file['tmp_name']) ? move_uploaded_file($file['tmp_name'], $abs) : copy($file['tmp_name'], $abs))) throw new HttpError(500, 'Не удалось сохранить файл');
        return Db::insert('files', ['owner_id' => $owner, 'original_name' => mb_substr(basename($file['name']), 0, 255), 'stored_path' => $rel, 'mime' => $mime, 'size' => (int) $file['size'], 'created_at' => Db::now()]);
    }

    private static function isDocx(string $path): bool
    {
        if (!class_exists(\ZipArchive::class)) return file_get_contents($path, false, null, 0, 2) === 'PK';
        $z = new \ZipArchive();
        if ($z->open($path) !== true) return false;
        $ok = $z->locateName('word/document.xml') !== false;
        $z->close();
        return $ok;
    }

    public static function path(string $rel): string
    {
        return rtrim(Env::get('STORAGE_PATH') ?: KS_ROOT . '/storage/uploads', '/') . '/' . $rel;
    }
}
