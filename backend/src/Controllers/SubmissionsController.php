<?php
declare(strict_types=1);

namespace KS\Controllers;

use KS\Core\{Access, Audit, Auth, Db, HttpError, Notify, RateLimit, Request, V};

/**
 * Документы, которые Председатель Профкома отправляет в Горком (задание заказчика 30.12.2026):
 *   award      — ходатайство о награждении (Положение о наградах, Приложение № 1);
 *   fin_report — отчёт по финансам за год;
 *   fin_act    — акт проверки Ревизионной комиссии.
 * Цепочка: черновик → в Горкоме → принято / возвращено (после возврата ППО исправляет и отправляет снова).
 * Название организации, ФИО председателя, ФИО и должность награждаемого подставляет сервер, а не браузер.
 */
final class SubmissionsController
{
    private const KINDS = ['award', 'fin_report', 'fin_act'];
    public const AWARDS = ['gramota' => 'Грамота', 'letter' => 'Благодарственное письмо'];
    /** Основания из п. 2.1 Положения. Для праздников — месяц и день, для юбилеев — возраст. */
    private const OCCASIONS = [
        'mar8' => ['8 марта (Международный женский день)', 'date' => '03-08'], 'may7' => ['7 мая (День защитника Отечества)', 'date' => '05-07'],
        'teacher' => ['День учителя (5 октября)', 'date' => '10-05'], 'age50' => ['Юбилей 50 лет', 'age' => 50], 'age60' => ['Юбилей 60 лет', 'age' => 60],
        'age70' => ['Юбилей 70 лет', 'age' => 70], 'pension' => ['Достижение пенсионного возраста'],
    ];
    private const EXPENSES = ['culture', 'aid', 'sport', 'tour', 'camp', 'office', 'other'];
    private const LABELS = ['award' => ['draft' => 'Черновик', 'sent' => 'На согласовании', 'approved' => 'Согласовано', 'rejected' => 'Отказано'],
        'fin' => ['draft' => 'Черновик', 'sent' => 'Отправлен в Горком', 'approved' => 'Принят', 'rejected' => 'Возвращён на доработку']];

    /** GET /submissions?group=award|finance&status=&year= */
    public static function index(Request $req): array
    {
        $u = Auth::require($req);
        self::requireAny($u);
        $kinds = $req->q('group') === 'finance' ? ['fin_report', 'fin_act'] : ($req->q('group') === 'award' ? ['award'] : self::KINDS);
        [$c1, $p1] = self::ownFilter($u);
        [$c2, $p2] = Access::orgFilter($u, 'requests.final');
        [$c3, $p3] = Access::orgFilter($u, 'requests.view');
        $where = ['s.deleted_at IS NULL', 's.kind IN (' . Db::in($kinds) . ')', "($c1 OR (s.status <> 'draft' AND ($c2 OR $c3)))"];
        $p = array_merge($kinds, $p1, $p2, $p3);
        if (($st = $req->q('status')) && isset(self::LABELS['fin'][$st])) { $where[] = 's.status = ?'; $p[] = $st; }
        $rows = Db::all(self::SELECT . ' WHERE ' . implode(' AND ', $where) . ' ORDER BY s.updated_at DESC, s.id DESC LIMIT 1000', $p);
        return ['items' => array_map([self::class, 'shape'], $rows), 'can_create' => self::ownOrg($u) !== null];
    }

    public static function show(Request $req): array
    {
        $u = Auth::require($req);
        $r = self::load($u, (int) $req->params['id']);
        $own = self::isOwn($u, (int) $r['organization_id']);
        $hist = Db::all('SELECT h.status, h.comment, h.created_at, p.last_name, p.first_name FROM ppo_submission_history h LEFT JOIN user_profiles p ON p.user_id = h.actor_id WHERE h.submission_id = ? ORDER BY h.id', [$r['id']]);
        foreach ($hist as &$h) $h['label'] = self::label($r['kind'], $h['status']);
        return ['item' => self::shape($r) + ['data' => json_decode($r['data_json'], true), 'history' => $hist,
            'warnings' => $r['kind'] === 'award' ? self::warnings($r) : [],
            'can_edit' => $own && in_array($r['status'], ['draft', 'rejected'], true),
            'can_delete' => $own && $r['status'] === 'draft',
            'can_decide' => !$own && $r['status'] === 'sent' && Access::canOrg($u, 'requests.final', (int) $r['organization_id'])]];
    }

    /** GET /submissions/people?q= — действующие члены своей ППО для ходатайства. Кого нет в системе, того сначала вносят. */
    public static function people(Request $req): array
    {
        $u = Auth::require($req);
        $org = self::ownOrg($u) ?? throw new HttpError(403, 'Ходатайство о награждении подаёт Председатель Профкома');
        $where = ["p.organization_id = ?", "p.member_status = 'active'"]; $p = [$org];
        foreach (array_slice(preg_split('/\s+/u', trim((string) $req->q('q', '')), -1, PREG_SPLIT_NO_EMPTY), 0, 3) as $w) {
            $where[] = '(p.last_name LIKE ? OR p.first_name LIKE ? OR p.middle_name LIKE ?)'; $w = mb_convert_case($w, MB_CASE_TITLE, 'UTF-8') . '%'; array_push($p, $w, $w, $w);
        }
        $rows = Db::all('SELECT p.user_id, p.last_name, p.first_name, p.middle_name, p.birth_date, p.union_joined_at, p.joined_current_at, pos.name AS position FROM user_profiles p
            LEFT JOIN positions pos ON pos.id = p.position_id WHERE ' . implode(' AND ', $where) . ' ORDER BY p.last_name, p.first_name LIMIT 12', $p);
        return ['items' => array_map(static fn($r) => ['id' => (int) $r['user_id'], 'name' => self::fio($r), 'position' => $r['position'], 'birth_date' => $r['birth_date'],
            'since' => $r['union_joined_at'] ?: $r['joined_current_at']], $rows)];
    }

    public static function create(Request $req): array
    {
        $u = Auth::require($req);
        RateLimit::hit('sub:' . $u['id'], 60, 3600);
        $org = self::ownOrg($u) ?? throw new HttpError(403, 'Документ составляет Председатель Профкома');
        $kind = (new V($req->body))->enum('kind', 'Вид документа', self::KINDS)->done()['kind'];
        $send = (bool) $req->input('send');
        $row = self::prepare($u, $org, $kind, (array) $req->input('data', []), $send);
        $id = Db::tx(function () use ($u, $org, $kind, $row, $send) {
            $now = Db::now();
            $id = Db::insert('ppo_submissions', $row + ['kind' => $kind, 'organization_id' => $org, 'status' => 'draft', 'created_by' => $u['id'], 'created_at' => $now, 'updated_at' => $now]);
            self::log($id, 'draft', 'Документ создан', $u['id']);
            return $id;
        });
        Audit::log($u['id'], 'submission.create', 'submission', $id, ['kind' => $kind], $req->ip);
        if ($send) self::doSend($u, $id, $req->ip);
        return ['id' => $id];
    }

    public static function update(Request $req): array
    {
        $u = Auth::require($req);
        $r = self::load($u, (int) $req->params['id']);
        self::requireEdit($u, $r);
        $send = (bool) $req->input('send');
        $row = self::prepare($u, (int) $r['organization_id'], $r['kind'], (array) $req->input('data', []), $send, (int) $r['id']);
        if (!Db::update('ppo_submissions', $row + ['updated_at' => Db::now()], 'id = ? AND status = ?', [$r['id'], $r['status']])) throw new HttpError(409, 'Документ уже изменён — обновите страницу');
        Audit::log($u['id'], 'submission.update', 'submission', (int) $r['id'], [], $req->ip);
        if ($send) self::doSend($u, (int) $r['id'], $req->ip);
        return ['id' => (int) $r['id']];
    }

    /** POST /submissions/{id}/send — отправить сохранённый документ. */
    public static function send(Request $req): array
    {
        $u = Auth::require($req);
        $r = self::load($u, (int) $req->params['id']);
        self::requireEdit($u, $r);
        // человек мог выйти из профсоюза, а суммы — остаться пустыми: проверяем ещё раз
        $row = self::prepare($u, (int) $r['organization_id'], $r['kind'], json_decode($r['data_json'], true) ?: [], true, (int) $r['id']);
        Db::update('ppo_submissions', $row, 'id = ? AND status = ?', [$r['id'], $r['status']]);
        self::doSend($u, (int) $r['id'], $req->ip);
        return ['ok' => true];
    }

    /** POST /submissions/{id}/decision — решение Горкома. */
    public static function decide(Request $req): array
    {
        $u = Auth::require($req);
        $r = self::load($u, (int) $req->params['id']);
        $d = (new V($req->body))->enum('status', 'Решение', ['approved', 'rejected'])->str('comment', 'Комментарий', false, 500)->done();
        $org = (int) $r['organization_id'];
        if (self::isOwn($u, $org) || !Access::canOrg($u, 'requests.final', $org)) throw new HttpError(403, 'Решение принимает Горком');
        if ($r['status'] !== 'sent') throw new HttpError(409, 'По документу уже принято решение — обновите страницу');
        if ($d['status'] === 'rejected' && !$d['comment']) throw new HttpError(422, 'Укажите причину', ['comment' => 'Обязательно']);
        $now = Db::now();
        Db::tx(function () use ($r, $d, $u, $now) {
            if (!Db::update('ppo_submissions', ['status' => $d['status'], 'decided_at' => $now, 'decided_by' => $u['id'], 'decision_comment' => $d['comment'], 'updated_at' => $now], "id = ? AND status = 'sent'", [$r['id']]))
                throw new HttpError(409, 'По документу уже принято решение — обновите страницу');
            self::log((int) $r['id'], $d['status'], $d['comment'], $u['id']);
        });
        $ok = $d['status'] === 'approved';
        Notify::orgAdmins($org, 'requests.review', "Горком: {$r['title']} — " . mb_strtolower(self::label($r['kind'], $d['status'])) . ($ok ? '' : '. Причина: ' . $d['comment']), '#/submissions/' . $r['id'], $ok ? 'check-circle' : 'alert');
        Audit::log($u['id'], 'submission.decision', 'submission', (int) $r['id'], ['to' => $d['status']], $req->ip);
        return ['ok' => true];
    }

    public static function delete(Request $req): array
    {
        $u = Auth::require($req);
        $r = self::load($u, (int) $req->params['id']);
        if (!self::isOwn($u, (int) $r['organization_id']) || $r['status'] !== 'draft') throw new HttpError(403, 'Удалить можно только черновик своей организации');
        Db::update('ppo_submissions', ['deleted_at' => Db::now()], 'id = ?', [$r['id']]);
        Audit::log($u['id'], 'submission.delete', 'submission', (int) $r['id'], ['title' => $r['title']], $req->ip);
        return ['ok' => true];
    }

    /* ------------------------------------------------------------ подготовка данных */

    private static function prepare(array $u, int $org, string $kind, array $in, bool $send, int $id = 0): array
    {
        $o = Db::one('SELECT name, territory_id FROM organizations WHERE id = ? AND is_active = 1', [$org]) ?? throw new HttpError(422, 'Организация не найдена');
        $base = ['org' => $o['name'], 'chair' => self::fio($u)];
        $v = new V($in);
        if ($kind === 'award') {
            $d = $v->enum('award', 'Вид награды', array_keys(self::AWARDS))->enum('occasion', 'Основание', array_keys(self::OCCASIONS))->str('note', 'Дополнительно', false, 500)
                ->date('date', 'Дата', false, '2020-01-01', date('Y-m-d', strtotime('+1 year')))->done();
            $m = Db::one("SELECT p.user_id, p.last_name, p.first_name, p.middle_name, pos.name AS position FROM user_profiles p LEFT JOIN positions pos ON pos.id = p.position_id
                WHERE p.user_id = ? AND p.organization_id = ? AND p.member_status = 'active'", [(int) ($in['member_id'] ?? 0), $org])
                ?? throw new HttpError(422, 'Этого человека нет среди членов Профсоюза вашей организации в ЦСП. Сначала внесите его в раздел «Члены Профсоюза», потом выберите из списка', ['member' => 'Выберите из списка']);
            $dup = Db::value("SELECT id FROM ppo_submissions WHERE kind = 'award' AND subject_user_id = ? AND status = 'sent' AND deleted_at IS NULL AND id <> ?", [$m['user_id'], $id]);
            if ($send && $dup) throw new HttpError(409, "По этому человеку ходатайство №$dup уже на согласовании в Горкоме");
            $up = UnionOrgsController::upperRow((int) $o['territory_id']);
            $data = $base + $d + ['member_id' => (int) $m['user_id'], 'member' => self::fio($m), 'position' => (string) $m['position'],
                'upper' => (string) ($up['short_name'] ?? '') ?: (string) ($up['name'] ?? ''), 'head' => (string) ($up['head_name'] ?? '')];
            return ['subject_user_id' => (int) $m['user_id'], 'title' => mb_substr(self::AWARDS[$d['award']] . ' — ' . $data['member'], 0, 255), 'doc_date' => $d['date'], 'doc_year' => null, 'data_json' => self::json($data)];
        }
        $year = (int) ($in['year'] ?? 0);
        if ($year < 2020 || $year > (int) date('Y')) throw new HttpError(422, 'Укажите отчётный год', ['year' => 'От 2020 до ' . date('Y')]);
        $sum = static function (string $k, string $label) use ($in): ?float {
            $raw = str_replace([' ', "\u{00A0}", ','], ['', '', '.'], trim((string) ($in[$k] ?? '')));
            if ($raw === '') return null;
            if (!preg_match('/^\d{1,12}(\.\d{1,2})?$/', $raw)) throw new HttpError(422, "«{$label}»: укажите сумму цифрами", [$k => 'Только цифры']);
            return (float) $raw;
        };
        $data = $base + ['year' => $year, 'held' => $sum('held', 'Удержано взносов'), 'paid' => $sum('paid', 'Перечислено взносов')];
        if ($send) foreach (['held' => 'Удержано взносов', 'paid' => 'Перечислено взносов'] as $k => $l) if ($data[$k] === null) throw new HttpError(422, "Заполните: $l", [$k => 'Обязательно']);
        foreach (self::EXPENSES as $k) $data[$k] = $sum($k, 'Расходы');
        if ($send) {
            $dup = Db::value("SELECT id FROM ppo_submissions WHERE kind = ? AND organization_id = ? AND doc_year = ? AND status IN ('sent', 'approved') AND deleted_at IS NULL AND id <> ?", [$kind, $org, $year, $id]);
            if ($dup) throw new HttpError(409, "Документ за $year год уже отправлен в Горком (№$dup)");
        }
        $text = (new V($in))->str('director', 'Руководитель организации', false, 190)->str('city', 'Город', false, 100)->str('reason_irregular', 'Причина нерегулярных перечислений', false, 1000)
            ->str('reason_debt', 'Причина долга или переплаты', false, 1000)->str('krk_chair', 'Председатель Ревизионной комиссии', false, 190)->str('krk', 'Члены Ревизионной комиссии', false, 1000)
            ->str('members', 'Члены Профкома', false, 1500)->date('date', 'Дата', false, '2020-01-01', date('Y-m-d', strtotime('+1 year')))->done();
        if ($kind === 'fin_report') $data += ['opening' => $sum('opening', 'Остаток взносов'), 'rest' => $sum('rest', 'Остаток средств'), 'director' => $text['director']];
        else {
            $data += array_diff_key($text, ['director' => 1]) + ['regular' => ($in['regular'] ?? '') === 'нерегулярно' ? 'нерегулярно' : 'регулярно'];
            if ($data['regular'] === 'регулярно') $data['reason_irregular'] = null;
        }
        $name = $kind === 'fin_report' ? 'Отчёт по финансам' : 'Акт Ревизионной комиссии';
        return ['subject_user_id' => null, 'title' => "$name за $year год", 'doc_year' => $year, 'doc_date' => $kind === 'fin_report' ? "$year-12-31" : $text['date'], 'data_json' => self::json($data)];
    }

    /** Подсказки по Положению о наградах. Отправку не запрещают: решает Горком. */
    private static function warnings(array $r): array
    {
        $d = json_decode($r['data_json'], true) ?: []; $out = [];
        $m = Db::one('SELECT birth_date, union_joined_at, joined_current_at FROM user_profiles WHERE user_id = ?', [$r['subject_user_id']]);
        $base = $r['sent_at'] && $r['status'] !== 'rejected' ? substr((string) $r['sent_at'], 0, 10) : date('Y-m-d');
        $since = $m ? ($m['union_joined_at'] ?: $m['joined_current_at']) : null;
        if (($d['award'] ?? '') === 'gramota') {
            if (!$since || $since > date('Y-m-d', strtotime("$base -3 years"))) $out[] = 'Стаж в Профсоюзе меньше 3 лет. Грамотой награждают непрерывных членов Профсоюза со стажем не менее 3 лет (п. 3.1.4 Положения)';
            $prev = Db::value("SELECT MAX(decided_at) FROM ppo_submissions WHERE kind = 'award' AND status = 'approved' AND subject_user_id = ? AND id <> ? AND title LIKE 'Грамота%' AND deleted_at IS NULL", [$r['subject_user_id'], $r['id']]);
            if ($prev && substr((string) $prev, 0, 10) > date('Y-m-d', strtotime("$base -3 years"))) $out[] = 'Грамоту уже согласовали ' . date('d.m.Y', strtotime((string) $prev)) . '. Повторно ею награждают не раньше чем через 3 года';
        }
        $oc = self::OCCASIONS[$d['occasion'] ?? ''] ?? null; $due = null;
        if (isset($oc['date'])) { $due = substr($base, 0, 4) . '-' . $oc['date']; if ($due < $base) $due = ((int) substr($base, 0, 4) + 1) . '-' . $oc['date']; }
        if (isset($oc['age']) && $m && $m['birth_date']) {
            $due = ((int) substr($m['birth_date'], 0, 4) + $oc['age']) . substr($m['birth_date'], 4);
            if (abs((int) substr($due, 0, 4) - (int) substr($base, 0, 4)) > 1) { $out[] = "По дате рождения {$oc['age']} лет исполняется " . date('d.m.Y', strtotime($due)) . '. Проверьте основание'; $due = null; }
        }
        if ($due && $due >= $base && $due < date('Y-m-d', strtotime("$base +1 month"))) $out[] = 'До ' . date('d.m.Y', strtotime($due)) . ' меньше месяца. Ходатайство подают не позднее чем за 1 месяц до вручения (п. 2.2 Положения)';
        return $out;
    }

    /* ------------------------------------------------------------ помощники */

    private const SELECT = 'SELECT s.*, COALESCE(o.short_name, o.name) AS organization, pa.last_name AS a_last, pa.first_name AS a_first, pd.last_name AS d_last, pd.first_name AS d_first FROM ppo_submissions s
        JOIN organizations o ON o.id = s.organization_id JOIN territories t ON t.id = o.territory_id LEFT JOIN user_profiles pa ON pa.user_id = s.created_by LEFT JOIN user_profiles pd ON pd.user_id = s.decided_by';

    private static function doSend(array $u, int $id, ?string $ip): void
    {
        $now = Db::now();
        Db::tx(function () use ($u, $id, $now) {
            if (!Db::update('ppo_submissions', ['status' => 'sent', 'sent_at' => $now, 'sent_by' => $u['id'], 'decided_at' => null, 'decided_by' => null, 'decision_comment' => null, 'updated_at' => $now], "id = ? AND status IN ('draft', 'rejected')", [$id]))
                throw new HttpError(409, 'Документ уже отправлен');
            self::log($id, 'sent', null, $u['id']);
        });
        $r = Db::one(self::SELECT . ' WHERE s.id = ?', [$id]);
        Notify::upperAdmins((int) $r['organization_id'], 'requests.final', ($r['kind'] === 'award' ? 'Ходатайство о награждении' : 'Финансовый документ') . " из {$r['organization']}: {$r['title']}", '#/submissions/' . $id, $r['kind'] === 'award' ? 'award' : 'wallet');
        Audit::log($u['id'], 'submission.send', 'submission', $id, [], $ip);
    }

    private static function load(array $u, int $id): array
    {
        $r = Db::one(self::SELECT . ' WHERE s.id = ? AND s.deleted_at IS NULL', [$id]);
        $org = $r ? (int) $r['organization_id'] : 0;
        if (!$r || !(self::isOwn($u, $org) || ($r['status'] !== 'draft' && (Access::canOrg($u, 'requests.final', $org) || Access::canOrg($u, 'requests.view', $org))))) throw new HttpError(404, 'Документ не найден');
        return $r;
    }

    private static function requireEdit(array $u, array $r): void
    {
        if (!self::isOwn($u, (int) $r['organization_id'])) throw new HttpError(403, 'Исправить документ может только Профком, который его составил');
        if (!in_array($r['status'], ['draft', 'rejected'], true)) throw new HttpError(409, 'Документ уже в Горкоме: исправить его можно после возврата');
    }

    private static function requireAny(array $u): void
    {
        if (!self::ownOrgs($u) && !Access::can($u, 'requests.final') && !Access::can($u, 'requests.view')) throw new HttpError(403, 'Недостаточно прав');
    }

    /** Организации, где пользователь — Председатель Профкома (роль назначена на саму ППО). */
    private static function ownOrgs(array $u): array
    {
        $ids = [];
        foreach ($u['roles'] as $r) if ($r['scope_type'] === 'organization' && $r['scope_id'] && in_array('requests.review', $r['permissions'], true)) $ids[] = (int) $r['scope_id'];
        return array_values(array_unique($ids));
    }
    private static function ownOrg(array $u): ?int { return self::ownOrgs($u)[0] ?? null; }
    private static function isOwn(array $u, int $org): bool { return in_array($org, self::ownOrgs($u), true); }
    private static function ownFilter(array $u): array { $o = self::ownOrgs($u); return $o ? ['s.organization_id IN (' . Db::in($o) . ')', $o] : ['1=0', []]; }

    private static function log(int $id, string $status, ?string $comment, int $actor): void
    {
        Db::insert('ppo_submission_history', ['submission_id' => $id, 'status' => $status, 'comment' => $comment, 'actor_id' => $actor, 'created_at' => Db::now()]);
    }
    private static function label(string $kind, string $status): string { return self::LABELS[$kind === 'award' ? 'award' : 'fin'][$status] ?? $status; }
    private static function fio(array $r): string { return trim(preg_replace('/\s+/u', ' ', "{$r['last_name']} {$r['first_name']} " . ($r['middle_name'] ?? ''))); }
    private static function json(array $d): string { return json_encode($d, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR); }

    private static function shape(array $r): array
    {
        return ['id' => (int) $r['id'], 'kind' => $r['kind'], 'title' => $r['title'], 'status' => $r['status'], 'status_label' => self::label($r['kind'], $r['status']),
            'organization_id' => (int) $r['organization_id'], 'organization' => $r['organization'], 'year' => $r['doc_year'] !== null ? (int) $r['doc_year'] : null, 'doc_date' => $r['doc_date'],
            'author' => trim(($r['a_last'] ?? '') . ' ' . ($r['a_first'] ?? '')), 'created_at' => $r['created_at'], 'updated_at' => $r['updated_at'], 'sent_at' => $r['sent_at'],
            'decided_at' => $r['decided_at'], 'decided_by' => trim(($r['d_last'] ?? '') . ' ' . ($r['d_first'] ?? '')) ?: null, 'decision_comment' => $r['decision_comment']];
    }
}
