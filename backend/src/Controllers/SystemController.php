<?php
declare(strict_types=1);

namespace KS\Controllers;

use KS\Core\{Access, Auth, Db, HttpError, Request};

/** Уведомления, аналитика численности и журнал действий. */
final class SystemController
{
    public static function notifications(Request $req): array
    {
        $u = Auth::require($req);
        return ['items' => Db::all('SELECT id, text, link, icon, read_at, created_at FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 50', [$u['id']]),
            'unread' => (int) Db::value('SELECT COUNT(*) FROM notifications WHERE user_id = ? AND read_at IS NULL', [$u['id']])];
    }

    public static function readNotifications(Request $req): array
    {
        $u = Auth::require($req);
        $id = $req->input('id');
        if ($id) Db::run('UPDATE notifications SET read_at = ? WHERE id = ? AND user_id = ?', [Db::now(), (int) $id, $u['id']]);
        else Db::run('UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL', [Db::now(), $u['id']]);
        return ['ok' => true];
    }

    /** Аналитика по численности в зоне доступа (с опциональной фильтрацией по территории или организации). */
    public static function analytics(Request $req): array
    {
        $u = Auth::require($req);
        Access::require($u, 'analytics.view');
        [$cond, $p] = Access::orgFilter($u, 'analytics.view');
        $where = [$cond];
        if ($tid = $req->q('territory_id')) {
            if (!Access::canTerritory($u, 'analytics.view', (int) $tid) && !Access::zones($u, 'analytics.view')['global']) throw new HttpError(403, 'Нет доступа к этой территории');
            $where[] = 't.path LIKE ?'; $p[] = ((string) Db::value('SELECT path FROM territories WHERE id = ?', [(int) $tid]) ?: '/none/') . '%';
        }
        if ($oid = $req->q('organization_id')) { Access::requireOrg($u, 'analytics.view', (int) $oid); $where[] = 'o.id = ?'; $p[] = (int) $oid; }
        $w = implode(' AND ', $where);
        $base = "FROM user_profiles pr JOIN organizations o ON o.id = pr.organization_id JOIN territories t ON t.id = o.territory_id";
        $status = [];
        foreach (Db::all("SELECT pr.member_status AS s, COUNT(*) AS n $base WHERE $w GROUP BY pr.member_status", $p) as $r) $status[$r['s']] = (int) $r['n'];
        $orgs = (int) Db::value("SELECT COUNT(*) FROM organizations o JOIN territories t ON t.id = o.territory_id WHERE o.is_active = 1 AND $w", $p);
        $byCategory = Db::all("SELECT pc.name_ru AS label, COUNT(*) AS n $base JOIN positions pos ON pos.id = pr.position_id JOIN position_categories pc ON pc.id = pos.category_id WHERE $w AND pr.member_status = 'active' GROUP BY pc.name_ru ORDER BY n DESC", $p);
        $byType = Db::all("SELECT ot.name AS label, COUNT(*) AS n $base JOIN organization_types ot ON ot.id = o.type_id WHERE $w AND pr.member_status = 'active' GROUP BY ot.name ORDER BY n DESC", $p);
        // разбивка по верхнему уровню структуры, доступному пользователю
        $regions = [];
        foreach (Db::all("SELECT t.path, COUNT(*) AS n $base WHERE $w AND pr.member_status = 'active' GROUP BY t.path", $p) as $r) {
            $rootId = (int) explode('/', trim($r['path'], '/'))[0];
            $regions[$rootId] = ($regions[$rootId] ?? 0) + (int) $r['n'];
        }
        $regionRows = [];
        foreach ($regions as $rid => $n) $regionRows[] = ['label' => (string) Db::value('SELECT name FROM territories WHERE id = ?', [$rid]), 'n' => $n];
        usort($regionRows, static fn($a, $b) => $b['n'] <=> $a['n']);
        $growth = [];
        for ($i = 11; $i >= 0; $i--) {
            $end = date('Y-m-t', strtotime("first day of -$i month"));
            $growth[] = ['month' => substr($end, 0, 7), 'n' => (int) Db::value("SELECT COUNT(*) $base WHERE $w AND pr.joined_current_at IS NOT NULL AND pr.joined_current_at <= ? AND (pr.left_at IS NULL OR pr.left_at > ?)", array_merge($p, [$end, $end]))];
        }
        $aid = Db::one("SELECT COUNT(*) AS n, COALESCE(SUM(r.amount),0) AS s FROM requests r JOIN organizations o ON o.id = r.organization_id JOIN territories t ON t.id = o.territory_id
            WHERE $w AND r.type = 'aid' AND r.status = 'paid' AND r.updated_at >= ?", array_merge($p, [date('Y') . '-01-01']));
        $open = (int) Db::value("SELECT COUNT(*) FROM requests r JOIN organizations o ON o.id = r.organization_id JOIN territories t ON t.id = o.territory_id WHERE $w AND r.status IN ('pending','review')", $p);
        return ['members' => $status, 'organizations' => $orgs, 'by_category' => $byCategory, 'by_type' => $byType, 'by_region' => $regionRows,
            'growth' => $growth, 'aid_paid' => ['count' => (int) $aid['n'], 'sum' => (float) $aid['s']], 'open_requests' => $open];
    }

    public static function audit(Request $req): array
    {
        $u = Auth::require($req);
        Access::require($u, 'audit.view');
        $z = Access::zones($u, 'audit.view');
        $where = ['1=1']; $p = [];
        if (!$z['global']) {
            [$cond, $p] = Access::orgFilter($u, 'audit.view');
            $where[] = "a.user_id IN (SELECT pr.user_id FROM user_profiles pr JOIN organizations o ON o.id = pr.organization_id JOIN territories t ON t.id = o.territory_id WHERE $cond)";
        }
        if ($act = $req->q('action')) { $where[] = 'a.action LIKE ?'; $p[] = $act . '%'; }
        $rows = Db::all('SELECT a.id, a.action, a.entity, a.entity_id, a.details, a.ip, a.created_at, pr.last_name, pr.first_name FROM audit_logs a
            LEFT JOIN user_profiles pr ON pr.user_id = a.user_id WHERE ' . implode(' AND ', $where) . ' ORDER BY a.id DESC LIMIT 300', $p);
        return ['items' => array_map(static fn($r) => ['id' => (int) $r['id'], 'action' => $r['action'], 'entity' => $r['entity'], 'entity_id' => $r['entity_id'],
            'details' => $r['details'] ? json_decode($r['details'], true) : null, 'ip' => $r['ip'], 'created_at' => $r['created_at'],
            'actor' => trim(($r['last_name'] ?? '') . ' ' . ($r['first_name'] ?? '')) ?: 'Система'], $rows)];
    }

    public static function health(Request $req): array
    {
        Db::value('SELECT 1');
        return ['ok' => true, 'time' => date('c')];
    }
}
