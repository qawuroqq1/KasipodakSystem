<?php
declare(strict_types=1);

namespace KS\Controllers;

use KS\Core\{Access, Auth, Db, HttpError, Request};

/**
 * Дни рождения формируются из поля «Дата рождения» профиля — отдельной базы нет.
 * Видимость — по роли: ЧП видит коллег своей ППО, админ ППО — свою организацию, город — город, республика — всех.
 * Год рождения не раскрывается: отдаются только день, месяц, ФИО, организация.
 */
final class BirthdaysController
{
    public static function index(Request $req): array
    {
        $u = Auth::require($req);
        if ($u['member_status'] !== 'active' && !Access::can($u, 'members.view')) throw new HttpError(403, 'Раздел доступен действующим членам профсоюза');
        Access::require($u, 'birthdays.view');
        [$cond, $p] = Access::orgFilter($u, 'birthdays.view');
        $where = [$cond, "pr.member_status = 'active'"];
        $month = (int) $req->q('month', 0);
        if ($month < 0 || $month > 12) throw new HttpError(422, 'Некорректный месяц');
        if ($month) { $where[] = 'SUBSTR(pr.birth_date, 6, 2) = ?'; $p[] = str_pad((string) $month, 2, '0', STR_PAD_LEFT); }
        if ($o = $req->q('organization_id')) { $where[] = 'pr.organization_id = ?'; $p[] = (int) $o; }
        if ($tid = $req->q('territory_id')) { $path = Db::value('SELECT path FROM territories WHERE id = ?', [(int) $tid]); $where[] = 't.path LIKE ?'; $p[] = ($path ?: '/none/') . '%'; }
        if ($q = trim((string) $req->q('q', ''))) { $where[] = '(pr.last_name LIKE ? OR pr.first_name LIKE ? OR pr.middle_name LIKE ?)'; array_push($p, "%$q%", "%$q%", "%$q%"); }
        $rows = Db::all('SELECT pr.user_id, pr.last_name, pr.first_name, pr.middle_name, pr.birth_date, o.id AS organization_id, COALESCE(o.short_name, o.name) AS organization
            FROM user_profiles pr JOIN organizations o ON o.id = pr.organization_id JOIN territories t ON t.id = o.territory_id
            WHERE ' . implode(' AND ', $where) . ' ORDER BY SUBSTR(pr.birth_date, 6, 5), pr.last_name LIMIT 2000', $p);
        $today = new \DateTimeImmutable('today');
        $items = array_map(static function ($r) use ($today) {
            [, $m, $d] = array_map('intval', explode('-', $r['birth_date']));
            $next = self::nextOccurrence($today, $m, $d);
            return ['id' => (int) $r['user_id'], 'full_name' => trim("{$r['last_name']} {$r['first_name']} {$r['middle_name']}"),
                'day' => $d, 'month' => $m, 'organization_id' => (int) $r['organization_id'], 'organization' => $r['organization'],
                'days_until' => (int) $today->diff($next)->days];
        }, $rows);
        $upcoming = $items;
        if ($month) {
            // ближайшие считаем по всей зоне, а не только по выбранному месяцу
            $req2 = new Request('GET', '/birthdays', array_diff_key($req->query, ['month' => 1]), [], [], [], $req->ip);
            $req2->user = $u;
            $upcoming = self::index($req2)['items'];
        }
        usort($upcoming, static fn($a, $b) => $a['days_until'] <=> $b['days_until']);
        return ['items' => $items, 'upcoming' => array_slice(array_values(array_filter($upcoming, static fn($x) => $x['days_until'] <= 30)), 0, 12)];
    }

    private static function nextOccurrence(\DateTimeImmutable $today, int $m, int $d): \DateTimeImmutable
    {
        $y = (int) $today->format('Y');
        for ($i = 0; $i < 9; $i++) {
            $yy = $y + $i;
            $dd = ($m === 2 && $d === 29 && !checkdate(2, 29, $yy)) ? 28 : $d;
            $c = new \DateTimeImmutable(sprintf('%04d-%02d-%02d', $yy, $m, $dd));
            if ($c >= $today) return $c;
        }
        return $today;
    }
}
