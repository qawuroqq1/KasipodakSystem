<?php
declare(strict_types=1);

namespace KS\Controllers;

use KS\Core\{Access, Audit, Auth, Db, HttpError, Request, Response, V};

/**
 * Архив документов ППО, Горкома и республики.
 * Доступ — по праву content.manage в зоне документа (ППО видит свою организацию, Горком — свою территорию
 * и организации на ней, республика — всё). Файлы лежат в хранилище вне webroot и выдаются только через API.
 * Удаление «мягкое» (deleted_at): запись и файл сохраняются для восстановления и аудита.
 */
final class ArchiveController
{
    public const CATEGORIES = [
        'protocol' => 'Протоколы', 'resolution' => 'Постановления', 'plan' => 'Планы работы', 'application' => 'Заявления',
        'agreement' => 'Коллективные договоры', 'report' => 'Отчёты', 'finance' => 'Финансовые документы', 'award' => 'Награждение', 'other' => 'Прочее',
    ];
    private const TEMPLATES = ['join', 'dues', 'aidApp', 'aidPet', 'create', 'report', 'meeting', 'plan', 'award', 'finReport', 'finAct'];

    public static function index(Request $req): array
    {
        $u = Auth::require($req);
        Access::require($u, 'content.manage');
        $where = ['a.deleted_at IS NULL']; $p = [];
        if ($c = $req->q('category')) { $where[] = 'a.category = ?'; $p[] = (string) $c; }
        if ($q = trim((string) $req->q('q', ''))) { $where[] = 'a.title LIKE ?'; $p[] = '%' . $q . '%'; }
        $dir = $req->q('sort') === 'asc' ? 'ASC' : 'DESC';
        $rows = Db::all('SELECT a.*, f.original_name, f.mime, f.size, pr.last_name, pr.first_name FROM archive_documents a JOIN files f ON f.id = a.file_id
            LEFT JOIN user_profiles pr ON pr.user_id = a.created_by WHERE ' . implode(' AND ', $where) . " ORDER BY COALESCE(a.doc_date, a.created_at) $dir, a.id $dir LIMIT 2000", $p);
        $rows = array_values(array_filter($rows, static fn($r) => self::canSee($u, $r)));
        return ['items' => array_map(static fn($r) => self::shape($u, $r), $rows), 'categories' => self::CATEGORIES, 'targets' => self::targets($u)];
    }

    public static function show(Request $req): array
    {
        $u = Auth::require($req);
        $r = self::load($u, (int) $req->params['id']);
        return ['item' => self::shape($u, $r) + ['data' => $r['data_json'] ? json_decode($r['data_json'], true) : null]];
    }

    /** «Добавить документ» (PDF/DOC/DOCX) или «Сохранить в архив» из конструктора (source=builder: Word-документ + данные формы). */
    public static function create(Request $req): array
    {
        $u = Auth::require($req);
        $builder = ($req->body['source'] ?? '') === 'builder';
        $v = (new V($req->body))->str('title', 'Название документа', true, 255, 2)->enum('category', 'Категория', array_keys(self::CATEGORIES))
            ->date('doc_date', 'Дата документа', false, '1990-01-01', date('Y-m-d', strtotime('+1 year')));
        if ($builder) $v->enum('template', 'Шаблон', self::TEMPLATES)->str('data_json', 'Данные документа', true, 500000, 2);
        $d = $v->done();
        if ($builder && json_decode($d['data_json'], true) === null) throw new HttpError(422, 'Некорректные данные документа');
        [$type, $sid] = self::target($u, $req);
        $f = $req->files['file'] ?? null;
        if (!$f || $f['error'] !== UPLOAD_ERR_OK) throw new HttpError(422, $builder ? 'Не удалось сформировать документ' : 'Прикрепите файл документа (PDF, DOC или DOCX)', ['file' => 'Обязательно']);
        $id = Db::tx(function () use ($u, $d, $type, $sid, $f, $builder) {
            $fid = RequestsController::store(['name' => $f['name'], 'tmp_name' => $f['tmp_name'], 'size' => $f['size']], $u['id'], $builder ? 'word' : 'archive');
            return Db::insert('archive_documents', ['scope_type' => $type, 'scope_id' => $sid, 'category' => $d['category'], 'title' => $d['title'],
                'doc_date' => $d['doc_date'] ?: date('Y-m-d'), 'file_id' => $fid, 'source' => $builder ? 'builder' : 'upload',
                'template' => $builder ? $d['template'] : null, 'data_json' => $builder ? $d['data_json'] : null, 'created_by' => $u['id'], 'created_at' => Db::now()]);
        });
        Audit::log($u['id'], 'archive.create', 'archive_document', $id, ['title' => $d['title'], 'source' => $builder ? 'builder' : 'upload'], $req->ip);
        return ['id' => $id];
    }

    public static function file(Request $req): array
    {
        $u = Auth::require($req);
        $r = self::load($u, (int) $req->params['id']);
        Response::file(RequestsController::path($r['stored_path']), $r['mime'], $r['original_name']);
    }

    public static function delete(Request $req): array
    {
        $u = Auth::require($req);
        $r = self::load($u, (int) $req->params['id']);
        if (!self::canDelete($u, $r)) throw new HttpError(403, 'Удалить документ может автор или администратор этого уровня');
        Db::update('archive_documents', ['deleted_at' => Db::now()], 'id = ?', [$r['id']]);
        Audit::log($u['id'], 'archive.delete', 'archive_document', (int) $r['id'], ['title' => $r['title']], $req->ip);
        return ['ok' => true];
    }

    /* ------------------------------------------------------------ helpers */

    private static function load(array $u, int $id): array
    {
        $r = Db::one('SELECT a.*, f.original_name, f.mime, f.size, f.stored_path, pr.last_name, pr.first_name FROM archive_documents a JOIN files f ON f.id = a.file_id
            LEFT JOIN user_profiles pr ON pr.user_id = a.created_by WHERE a.id = ? AND a.deleted_at IS NULL', [$id]);
        if (!$r || !self::canSee($u, $r)) throw new HttpError(404, 'Документ не найден');
        return $r;
    }

    private static function canSee(array $u, array $r): bool
    {
        return Access::canScope($u, 'content.manage', $r['scope_type'], $r['scope_id'] !== null ? (int) $r['scope_id'] : null);
    }

    private static function canDelete(array $u, array $r): bool
    {
        if ((int) $r['created_by'] === $u['id']) return true;
        // администратор того же или более высокого уровня, чем документ
        $lvl = Access::levelIn($u, $r['scope_type'], $r['scope_id'] !== null ? (int) $r['scope_id'] : null);
        return $lvl >= 2 && self::canSee($u, $r);
    }

    /** Куда пользователь может положить документ: организации/территории его ролей с content.manage. */
    private static function targets(array $u): array
    {
        $out = [];
        foreach ($u['roles'] as $r) {
            if (!in_array('content.manage', $r['permissions'], true)) continue;
            $id = $r['scope_id'] !== null ? (int) $r['scope_id'] : null;
            $out[$r['scope_type'] . ':' . ($id ?? 0)] = ['scope_type' => $r['scope_type'], 'scope_id' => $id, 'name' => RolesController::scopeName($r['scope_type'], $id)];
        }
        return array_values($out);
    }

    private static function target(array $u, Request $req): array
    {
        $type = (string) $req->input('scope_type', '');
        $id = $req->input('scope_id');
        if ($type === '') { $t = self::targets($u)[0] ?? throw new HttpError(403, 'Недостаточно прав'); return [$t['scope_type'], $t['scope_id']]; }
        if (!in_array($type, ['organization', 'territory', 'global'], true)) throw new HttpError(422, 'Некорректный уровень архива');
        $id = $type === 'global' ? null : (int) $id;
        if (!Access::canScope($u, 'content.manage', $type, $id)) throw new HttpError(403, 'Нет прав добавлять документы на этот уровень');
        return [$type, $id];
    }

    private static function shape(array $u, array $r): array
    {
        return ['id' => (int) $r['id'], 'title' => $r['title'], 'category' => $r['category'], 'category_label' => self::CATEGORIES[$r['category']] ?? $r['category'],
            'doc_date' => $r['doc_date'], 'created_at' => $r['created_at'], 'source' => $r['source'], 'template' => $r['template'],
            'file_name' => $r['original_name'], 'mime' => $r['mime'], 'size' => (int) $r['size'],
            'author' => trim(($r['last_name'] ?? '') . ' ' . ($r['first_name'] ?? '')) ?: null,
            'scope_type' => $r['scope_type'], 'scope_name' => RolesController::scopeName($r['scope_type'], $r['scope_id'] !== null ? (int) $r['scope_id'] : null),
            'can_delete' => self::canDelete($u, $r)];
    }
}
