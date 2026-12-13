<?php
declare(strict_types=1);

namespace KS\Controllers;

use KS\Core\{Access, Audit, Auth, Db, HttpError, Request, V};

/**
 * Финансы. Касса ППО ведётся председателем / администратором ППО (права finance.view / finance.manage
 * входят в роль ppo_admin и действуют только на его организацию). Отдельной финансовой роли нет.
 * Горком (и республиканский уровень) по праву finance.audit только просматривает кассы ППО своей зоны
 * (раздел «Профком» → «Финансы»); вносить операции не может. Все проверки — на сервере.
 */
final class FinanceController
{
    /** Кассы, доступные пользователю. */
    public static function units(Request $req): array
    {
        $u = Auth::require($req);
        Access::require($u, 'finance.view');
        $units = [];
        foreach ($u['roles'] as $r) {
            if (!in_array('finance.view', $r['permissions'], true)) continue;
            $key = $r['scope_type'] . ':' . ($r['scope_id'] ?? 0);
            $units[$key] = ['key' => $key, 'type' => $r['scope_type'], 'id' => $r['scope_id'],
                'name' => RolesController::scopeName($r['scope_type'], $r['scope_id']),
                'can_manage' => in_array('finance.manage', $r['permissions'], true) || ($units[$key]['can_manage'] ?? false)];
        }
        return ['items' => array_values($units)];
    }

    public static function categories(Request $req): array
    {
        $u = Auth::require($req);
        if (!Access::can($u, 'finance.view') && !Access::can($u, 'finance.audit')) throw new HttpError(403, 'Недостаточно прав');
        return ['items' => Db::all('SELECT id, type, name, is_system FROM financial_categories ORDER BY type, is_system DESC, name')];
    }

    public static function createCategory(Request $req): array
    {
        $u = Auth::require($req);
        Access::require($u, 'finance.manage');
        $d = (new V($req->body))->enum('type', 'Тип', ['income', 'expense'])->str('name', 'Название', true, 120, 2)->done();
        if (Db::value('SELECT id FROM financial_categories WHERE type = ? AND name = ?', [$d['type'], $d['name']])) throw new HttpError(409, 'Такая категория уже есть');
        $id = Db::insert('financial_categories', $d);
        Audit::log($u['id'], 'finance.category_create', 'financial_category', $id, $d, $req->ip);
        return ['id' => $id];
    }

    public static function list(Request $req): array
    {
        $u = Auth::require($req);
        [$type, $id] = self::unit($u, (string) $req->q('unit', ''), 'finance.view');
        [$where, $p] = self::filters($req, $type, $id);
        $rows = Db::all('SELECT f.id, f.type, f.amount, f.op_date, f.category_id, c.name AS category, f.purpose, f.comment, f.created_at, f.updated_at,
                pc.last_name AS author_last, pc.first_name AS author_first
            FROM financial_transactions f JOIN financial_categories c ON c.id = f.category_id LEFT JOIN user_profiles pc ON pc.user_id = f.created_by
            WHERE ' . $where . ' ORDER BY f.op_date DESC, f.id DESC LIMIT 1000', $p);
        return ['items' => array_map(static fn($r) => array_merge($r, ['id' => (int) $r['id'], 'amount' => (float) $r['amount'], 'category_id' => (int) $r['category_id'],
            'author' => trim(($r['author_last'] ?? '') . ' ' . ($r['author_first'] ?? ''))]), $rows)];
    }

    public static function create(Request $req): array
    {
        $u = Auth::require($req);
        [$type, $id] = self::unit($u, (string) $req->input('unit', ''), 'finance.manage');
        $d = self::validate($req->body);
        $now = Db::now();
        $tid = Db::insert('financial_transactions', $d + ['unit_type' => $type, 'unit_id' => $id, 'created_by' => $u['id'], 'created_at' => $now, 'updated_at' => $now]);
        Audit::log($u['id'], 'finance.create', 'financial_transaction', $tid, ['unit' => "$type:$id", 'type' => $d['type'], 'amount' => $d['amount']], $req->ip);
        return ['id' => $tid];
    }

    public static function update(Request $req): array
    {
        $u = Auth::require($req);
        $t = self::loadTx($u, $req->params['id']);
        $d = self::validate($req->body);
        Db::update('financial_transactions', $d + ['updated_by' => $u['id'], 'updated_at' => Db::now()], 'id = ?', [$t['id']]);
        Audit::log($u['id'], 'finance.update', 'financial_transaction', (int) $t['id'], ['before' => ['amount' => (float) $t['amount'], 'type' => $t['type'], 'op_date' => $t['op_date']], 'after' => ['amount' => $d['amount'], 'type' => $d['type'], 'op_date' => $d['op_date']]], $req->ip);
        return ['ok' => true];
    }

    /** Удаление «мягкое»: операция исчезает из учёта, но остаётся в базе и журнале. */
    public static function delete(Request $req): array
    {
        $u = Auth::require($req);
        $t = self::loadTx($u, $req->params['id']);
        Db::update('financial_transactions', ['deleted_at' => Db::now(), 'updated_by' => $u['id']], 'id = ?', [$t['id']]);
        Audit::log($u['id'], 'finance.delete', 'financial_transaction', (int) $t['id'], ['amount' => (float) $t['amount'], 'type' => $t['type'], 'purpose' => $t['purpose']], $req->ip);
        return ['ok' => true];
    }

    /** Аналитика рассчитывается из операций в базе. */
    public static function summary(Request $req): array
    {
        $u = Auth::require($req);
        [$type, $id] = self::unit($u, (string) $req->q('unit', ''), 'finance.view');
        $unitCond = 'f.deleted_at IS NULL AND f.unit_type = ? AND ' . ($id === null ? 'f.unit_id IS NULL' : 'f.unit_id = ?');
        $up = $id === null ? [$type] : [$type, $id];
        $tot = Db::one("SELECT COALESCE(SUM(CASE WHEN f.type='income' THEN f.amount ELSE 0 END),0) AS income, COALESCE(SUM(CASE WHEN f.type='expense' THEN f.amount ELSE 0 END),0) AS expense FROM financial_transactions f WHERE $unitCond", $up);
        $mStart = date('Y-m-01'); $mEnd = date('Y-m-t');
        $mon = Db::one("SELECT COALESCE(SUM(CASE WHEN f.type='income' THEN f.amount ELSE 0 END),0) AS income, COALESCE(SUM(CASE WHEN f.type='expense' THEN f.amount ELSE 0 END),0) AS expense FROM financial_transactions f WHERE $unitCond AND f.op_date BETWEEN ? AND ?", array_merge($up, [$mStart, $mEnd]));
        $from = $req->q('from') ?: date('Y-m-01', strtotime('-11 months'));
        $to = $req->q('to') ?: date('Y-m-d');
        foreach ([$from, $to] as $dt) if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', (string) $dt)) throw new HttpError(422, 'Некорректный период');
        $per = Db::one("SELECT COALESCE(SUM(CASE WHEN f.type='income' THEN f.amount ELSE 0 END),0) AS income, COALESCE(SUM(CASE WHEN f.type='expense' THEN f.amount ELSE 0 END),0) AS expense, COUNT(*) AS n FROM financial_transactions f WHERE $unitCond AND f.op_date BETWEEN ? AND ?", array_merge($up, [$from, $to]));
        $rows = Db::all("SELECT SUBSTR(f.op_date, 1, 7) AS ym, f.type, SUM(f.amount) AS s FROM financial_transactions f WHERE $unitCond AND f.op_date BETWEEN ? AND ? GROUP BY SUBSTR(f.op_date, 1, 7), f.type", array_merge($up, [$from, $to]));
        $months = [];
        for ($t = strtotime(substr($from, 0, 7) . '-01'); $t <= strtotime($to); $t = strtotime('+1 month', $t)) $months[date('Y-m', $t)] = ['month' => date('Y-m', $t), 'income' => 0.0, 'expense' => 0.0];
        foreach ($rows as $r) if (isset($months[$r['ym']])) $months[$r['ym']][$r['type']] = (float) $r['s'];
        $cats = Db::all("SELECT c.name AS category, f.type, SUM(f.amount) AS s, COUNT(*) AS n FROM financial_transactions f JOIN financial_categories c ON c.id = f.category_id
            WHERE $unitCond AND f.op_date BETWEEN ? AND ? GROUP BY c.name, f.type ORDER BY s DESC", array_merge($up, [$from, $to]));
        return [
            'total' => ['income' => (float) $tot['income'], 'expense' => (float) $tot['expense'], 'balance' => (float) $tot['income'] - (float) $tot['expense']],
            'month' => ['income' => (float) $mon['income'], 'expense' => (float) $mon['expense']],
            'period' => ['from' => $from, 'to' => $to, 'income' => (float) $per['income'], 'expense' => (float) $per['expense'], 'count' => (int) $per['n']],
            'series' => array_values($months),
            'by_category' => array_map(static fn($c) => ['category' => $c['category'], 'type' => $c['type'], 'sum' => (float) $c['s'], 'count' => (int) $c['n']], $cats),
        ];
    }

    /* ------------------------------------------------------------ helpers */

    /** Разбор «organization:5» и проверка, что у пользователя есть финансовая роль именно на эту кассу. */
    private static function unit(array $u, string $key, string $perm): array
    {
        if (!preg_match('/^(global|territory|organization):(\d+)$/', $key, $m)) throw new HttpError(422, 'Не выбрана касса');
        $type = $m[1]; $id = $type === 'global' ? null : (int) $m[2];
        foreach ($u['roles'] as $r) {
            if ($r['scope_type'] === $type && $r['scope_id'] === $id && in_array($perm, $r['permissions'], true)) return [$type, $id];
        }
        // горком: просмотр касс ППО в своей зоне (без права вносить операции)
        if ($perm === 'finance.view' && $type === 'organization' && Access::canOrg($u, 'finance.audit', $id)) return [$type, $id];
        throw new HttpError(403, 'Нет доступа к финансам этой кассы');
    }

    private static function loadTx(array $u, int $id): array
    {
        $t = Db::one('SELECT * FROM financial_transactions WHERE id = ? AND deleted_at IS NULL', [$id]);
        if (!$t) throw new HttpError(404, 'Операция не найдена');
        self::unit($u, $t['unit_type'] . ':' . ($t['unit_id'] ?? 0), 'finance.manage');
        return $t;
    }

    private static function filters(Request $req, string $type, ?int $id): array
    {
        $w = ['f.deleted_at IS NULL', 'f.unit_type = ?']; $p = [$type];
        if ($id === null) $w[] = 'f.unit_id IS NULL'; else { $w[] = 'f.unit_id = ?'; $p[] = $id; }
        if ($t = $req->q('type')) { if (!in_array($t, ['income', 'expense'], true)) throw new HttpError(422, 'Некорректный тип'); $w[] = 'f.type = ?'; $p[] = $t; }
        if ($c = $req->q('category_id')) { $w[] = 'f.category_id = ?'; $p[] = (int) $c; }
        if ($f = $req->q('from')) { $w[] = 'f.op_date >= ?'; $p[] = (string) $f; }
        if ($to = $req->q('to')) { $w[] = 'f.op_date <= ?'; $p[] = (string) $to; }
        if ($q = trim((string) $req->q('q', ''))) { $w[] = '(f.purpose LIKE ? OR f.comment LIKE ?)'; array_push($p, "%$q%", "%$q%"); }
        return [implode(' AND ', $w), $p];
    }

    private static function validate(array $in): array
    {
        $d = (new V($in))->enum('type', 'Тип операции', ['income', 'expense'])->money('amount', 'Сумма')
            ->date('op_date', 'Дата операции', true, '2000-01-01', date('Y-m-d', strtotime('+1 day')))
            ->int('category_id', 'Категория')->str('purpose', 'Назначение платежа', true, 255, 2)->str('comment', 'Комментарий', false, 2000)->done();
        $cat = Db::one('SELECT type FROM financial_categories WHERE id = ?', [$d['category_id']]);
        if (!$cat) throw new HttpError(422, 'Категория не найдена');
        if ($cat['type'] !== $d['type']) throw new HttpError(422, 'Категория не соответствует типу операции');
        return $d;
    }
}
