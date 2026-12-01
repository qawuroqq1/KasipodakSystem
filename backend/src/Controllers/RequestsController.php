<?php
declare(strict_types=1);

namespace KS\Controllers;

use KS\Core\{Access, Audit, Auth, Db, Env, HttpError, Notify, RateLimit, Request, Response, V};

/** Заявки ЧП: материальная помощь (по Положению от 19.12.2025), удержание взносов, выход из профсоюза. */
final class RequestsController
{
    private const STATUS = ['pending' => 'Новая', 'review' => 'На рассмотрении', 'approved' => 'Одобрена', 'paid' => 'Выплачено', 'rejected' => 'Отклонена'];
    private const FLOW = ['pending' => ['review', 'approved', 'rejected'], 'review' => ['approved', 'rejected'], 'approved' => ['paid'], 'paid' => [], 'rejected' => []];

    public static function index(Request $req): array
    {
        $u = Auth::require($req);
        $scope = $req->q('scope', 'mine');
        if ($scope === 'org') {
            Access::require($u, 'requests.review');
            [$cond, $p] = Access::orgFilter($u, 'requests.review');
            $where = [$cond];
        } else { $where = ['r.user_id = ?']; $p = [$u['id']]; }
        if ($s = $req->q('status')) {
            $map = ['open' => ['pending', 'review'], 'done' => ['approved', 'paid']];
            $list = $map[$s] ?? [$s];
            $where[] = 'r.status IN (' . Db::in($list) . ')'; $p = array_merge($p, $list);
        }
        if ($t = $req->q('type')) { $where[] = 'r.type = ?'; $p[] = (string) $t; }
        if ($q = trim((string) $req->q('q', ''))) { $where[] = '(pr.last_name LIKE ? OR pr.first_name LIKE ?)'; array_push($p, "%$q%", "%$q%"); }
        $rows = Db::all('SELECT r.*, pr.last_name, pr.first_name, pr.middle_name, COALESCE(o.short_name, o.name) AS organization, pos.name AS position
            FROM requests r JOIN user_profiles pr ON pr.user_id = r.user_id LEFT JOIN organizations o ON o.id = r.organization_id
            LEFT JOIN territories t ON t.id = o.territory_id LEFT JOIN positions pos ON pos.id = pr.position_id
            WHERE ' . implode(' AND ', $where) . ' ORDER BY r.created_at DESC LIMIT 300', $p);
        return ['items' => array_map([self::class, 'shape'], $rows)];
    }

    public static function show(Request $req): array
    {
        $u = Auth::require($req);
        $r = self::load($u, $req->params['id']);
        $files = Db::all('SELECT f.id, f.original_name, f.mime, f.size, rf.doc_label FROM request_files rf JOIN files f ON f.id = rf.file_id WHERE rf.request_id = ?', [$r['id']]);
        $hist = Db::all('SELECT h.status, h.comment, h.created_at, p.last_name, p.first_name FROM request_history h LEFT JOIN user_profiles p ON p.user_id = h.actor_id WHERE h.request_id = ? ORDER BY h.id', [$r['id']]);
        return ['request' => self::shape($r) + ['files' => $files, 'history' => $hist,
            'can_review' => Access::canOrg($u, 'requests.review', $r['organization_id'] !== null ? (int) $r['organization_id'] : null)]];
    }

    public static function create(Request $req): array
    {
        $u = Auth::require($req);
        RateLimit::hit('req:' . $u['id'], 20, 3600);
        if ($u['member_status'] !== 'active') throw new HttpError(403, 'Подавать заявки могут действующие члены профсоюза');
        $d = (new V($req->body))->enum('type', 'Тип заявки', ['aid', 'dues', 'leave'])->str('reason', 'Обоснование', false, 2000)->done();
        if ($d['type'] === 'aid' && $d['reason'] !== null && count(preg_split('/\s+/u', $d['reason'], -1, PREG_SPLIT_NO_EMPTY)) > 100)
            throw new HttpError(422, 'Комментарий к заявке — не более 100 слов', ['reason' => 'Не более 100 слов']);
        $amount = null; $aidType = null; $docs = [];
        if ($d['type'] === 'aid') {
            $aidType = (string) $req->input('aid_type', '');
            $t = RefController::aidType($aidType) ?? throw new HttpError(422, 'Выберите вид помощи из списка');
            $amount = $t['amount'];
            // Положение п. 6–7: непрерывный стаж не менее последнего года; не чаще раза в год (кроме смерти близких)
            $since = $u['union_joined_at'] ?: $u['joined_current_at'];
            if (!$since || strtotime($since) > strtotime('-1 year')) throw new HttpError(422, 'Право на материальную помощь возникает при непрерывном стаже членства не менее 1 года');
            if ($aidType !== 'death_relative' && Db::value("SELECT COUNT(*) FROM requests WHERE user_id = ? AND type = 'aid' AND aid_type <> 'death_relative' AND status <> 'rejected' AND created_at >= ?", [$u['id'], date('Y-m-d H:i:s', strtotime('-1 year'))]))
                throw new HttpError(422, 'Материальная помощь оказывается не более одного раза в год (кроме смерти близких родственников)');
            $docs = $t['docs'];
            $uploaded = self::collectUploads($req);
            foreach ($docs as $i => $label) if (empty($uploaded[$i])) throw new HttpError(422, 'Приложите документ: ' . $label);
        } elseif ($d['type'] === 'dues' && $u['dues_deduction']) {
            throw new HttpError(422, 'Удержание взносов уже оформлено');
        }
        $id = Db::tx(function () use ($u, $d, $aidType, $amount, $docs, $req) {
            $now = Db::now();
            $id = Db::insert('requests', ['user_id' => $u['id'], 'organization_id' => $u['organization_id'], 'type' => $d['type'], 'aid_type' => $aidType, 'amount' => $amount,
                'reason' => $d['reason'], 'status' => 'pending', 'created_at' => $now, 'updated_at' => $now]);
            Db::insert('request_history', ['request_id' => $id, 'status' => 'pending', 'comment' => 'Заявка создана', 'actor_id' => $u['id'], 'created_at' => $now]);
            if ($docs) {
                $uploaded = self::collectUploads($req);
                foreach ($docs as $i => $label) {
                    $fid = self::store($uploaded[$i], $u['id']);
                    Db::insert('request_files', ['request_id' => $id, 'file_id' => $fid, 'doc_label' => $label]);
                }
            }
            return $id;
        });
        if ($u['organization_id']) Notify::orgAdmins($u['organization_id'], 'requests.review', "Новая заявка от {$u['last_name']} {$u['first_name']}", '#/requests/' . $id, 'inbox');
        Audit::log($u['id'], 'request.create', 'request', $id, ['type' => $d['type'], 'aid_type' => $aidType], $req->ip);
        return ['id' => $id];
    }

    public static function setStatus(Request $req): array
    {
        $u = Auth::require($req);
        $r = self::load($u, $req->params['id']);
        $d = (new V($req->body))->enum('status', 'Статус', array_keys(self::STATUS))->str('comment', 'Комментарий', false, 500)->done();
        $mine = (int) $r['user_id'] === $u['id'];
        $withdraw = $mine && $d['status'] === 'rejected' && $r['status'] === 'pending';
        if (!$withdraw) {
            Access::requireOrg($u, 'requests.review', $r['organization_id'] !== null ? (int) $r['organization_id'] : null);
            if ($mine) throw new HttpError(403, 'Нельзя рассматривать собственную заявку');
        }
        if (!in_array($d['status'], self::FLOW[$r['status']], true)) throw new HttpError(400, 'Недопустимый переход статуса');
        if ($d['status'] === 'rejected' && !$withdraw && !$d['comment']) throw new HttpError(422, 'Укажите причину отказа', ['comment' => 'Обязательно']);
        if ($d['status'] === 'paid' && $r['type'] !== 'aid') throw new HttpError(400, 'Выплата возможна только по матпомощи');
        Db::tx(function () use ($r, $d, $u, $withdraw) {
            Db::update('requests', ['status' => $d['status'], 'updated_at' => Db::now()], 'id = ?', [$r['id']]);
            Db::insert('request_history', ['request_id' => (int) $r['id'], 'status' => $d['status'], 'comment' => $withdraw ? 'Отозвана заявителем' : $d['comment'], 'actor_id' => $u['id'], 'created_at' => Db::now()]);
            if ($d['status'] === 'approved') {
                if ($r['type'] === 'dues') Db::update('user_profiles', ['dues_deduction' => 1], 'user_id = ?', [$r['user_id']]);
                if ($r['type'] === 'leave') {
                    Db::update('user_profiles', ['member_status' => 'left', 'left_at' => date('Y-m-d'), 'dues_deduction' => 0], 'user_id = ?', [$r['user_id']]);
                    Db::run("DELETE FROM user_roles WHERE user_id = ? AND role_id <> (SELECT id FROM roles WHERE code = 'member')", [$r['user_id']]);
                    Db::insert('membership_history', ['user_id' => (int) $r['user_id'], 'organization_id' => $r['organization_id'], 'event' => 'left', 'note' => 'По собственному желанию', 'actor_id' => $u['id'], 'created_at' => Db::now()]);
                }
            }
        });
        if (!$withdraw) Notify::user((int) $r['user_id'], 'Заявка №' . $r['id'] . ': ' . mb_strtolower(self::STATUS[$d['status']]), '#/requests/' . $r['id'], $d['status'] === 'rejected' ? 'alert' : 'check-circle');
        Audit::log($u['id'], 'request.status', 'request', (int) $r['id'], ['from' => $r['status'], 'to' => $d['status']], $req->ip);
        return ['ok' => true];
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
        if ((int) $r['user_id'] !== $u['id'] && !Access::canOrg($u, 'requests.review', $r['organization_id'] !== null ? (int) $r['organization_id'] : null)) throw new HttpError(404, 'Заявка не найдена');
        return $r;
    }

    private static function shape(array $r): array
    {
        $t = $r['aid_type'] ? RefController::aidType($r['aid_type']) : null;
        return ['id' => (int) $r['id'], 'user_id' => (int) $r['user_id'], 'type' => $r['type'], 'aid_type' => $r['aid_type'], 'aid_label' => $t['label'] ?? null,
            'amount' => $r['amount'] !== null ? (float) $r['amount'] : null, 'amount_note' => $t['amount_note'] ?? null, 'reason' => $r['reason'], 'status' => $r['status'],
            'applicant' => trim("{$r['last_name']} {$r['first_name']} {$r['middle_name']}"), 'position' => $r['position'] ?? null, 'organization' => $r['organization'] ?? null,
            'organization_id' => $r['organization_id'] !== null ? (int) $r['organization_id'] : null, 'created_at' => $r['created_at'], 'updated_at' => $r['updated_at']];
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

    public static function store(array $file, int $owner): int
    {
        $max = (int) Env::get('UPLOAD_MAX_MB', '10') * 1024 * 1024;
        if ($file['size'] <= 0 || $file['size'] > $max) throw new HttpError(422, 'Файл «' . $file['name'] . '» больше допустимого размера');
        $mime = (new \finfo(FILEINFO_MIME_TYPE))->file($file['tmp_name']);
        $ext = ['application/pdf' => 'pdf', 'image/jpeg' => 'jpg', 'image/png' => 'png'][$mime] ?? throw new HttpError(422, 'Допустимы только PDF, JPG и PNG: «' . $file['name'] . '»');
        $rel = date('Y/m') . '/' . bin2hex(random_bytes(16)) . '.' . $ext;
        $abs = self::path($rel);
        if (!is_dir(dirname($abs))) mkdir(dirname($abs), 0750, true);
        if (!(is_uploaded_file($file['tmp_name']) ? move_uploaded_file($file['tmp_name'], $abs) : copy($file['tmp_name'], $abs))) throw new HttpError(500, 'Не удалось сохранить файл');
        return Db::insert('files', ['owner_id' => $owner, 'original_name' => mb_substr(basename($file['name']), 0, 255), 'stored_path' => $rel, 'mime' => $mime, 'size' => (int) $file['size'], 'created_at' => Db::now()]);
    }

    public static function path(string $rel): string
    {
        return rtrim(Env::get('STORAGE_PATH', KS_ROOT . '/storage/uploads'), '/') . '/' . $rel;
    }
}
