<?php
declare(strict_types=1);

namespace KS\Core;

/** Журнал важных действий: кто, что, над чем, с какого IP. */
final class Audit
{
    public static function log(?int $userId, string $action, ?string $entity = null, ?int $entityId = null, array $details = [], ?string $ip = null): void
    {
        Db::insert('audit_logs', [
            'user_id' => $userId, 'action' => $action, 'entity' => $entity, 'entity_id' => $entityId,
            'details' => $details ? json_encode($details, JSON_UNESCAPED_UNICODE) : null,
            'ip' => $ip ?? ($_SERVER['REMOTE_ADDR'] ?? null), 'created_at' => Db::now(),
        ]);
    }
}

/** Ограничение частоты запросов (подбор паролей, массовые операции). */
final class RateLimit
{
    public static function hit(string $bucket, int $max, int $windowSec): void
    {
        $max = (int) ceil($max * max(1.0, (float) Env::get('RATE_LIMIT_MULTIPLIER', '1')));
        $row = Db::one('SELECT hits, window_start FROM rate_limits WHERE bucket = ?', [$bucket]);
        $now = time();
        if (!$row || $now - strtotime($row['window_start']) > $windowSec) {
            Db::run('DELETE FROM rate_limits WHERE bucket = ?', [$bucket]);
            Db::insert('rate_limits', ['bucket' => $bucket, 'hits' => 1, 'window_start' => Db::now()]);
            return;
        }
        if ((int) $row['hits'] >= $max) throw new HttpError(429, 'Слишком много попыток. Попробуйте позже.');
        Db::run('UPDATE rate_limits SET hits = hits + 1 WHERE bucket = ?', [$bucket]);
    }
}

/** Пол члена профсоюза: м / ж из файла или формы; если не указан — по отчеству, затем по фамилии. */
final class Gender
{
    public static function parse(mixed $v): ?string
    {
        $v = mb_strtolower(trim((string) $v));
        return match (true) { $v === '' => null, in_array($v, ['m', 'м', 'муж', 'муж.', 'мужской', 'мужчина'], true) => 'm', in_array($v, ['f', 'ж', 'жен', 'жен.', 'женский', 'женщина'], true) => 'f', default => '?' };
    }

    public static function guess(?string $middle, ?string $last): ?string
    {
        foreach ([[$middle, '/(вич|ьич|улы|ұлы|оглы)$/u', '/(вна|ична|қызы|кызы|гызы)$/u'], [$last, '/(ов|ев|ёв|ин|ын|ский)$/u', '/(ова|ева|ёва|ина|ына|ская)$/u']] as [$n, $m, $f]) {
            $n = mb_strtolower(trim((string) $n));
            if ($n === '') continue;
            if (preg_match($f, $n)) return 'f';
            if (preg_match($m, $n)) return 'm';
        }
        return null;
    }
}

/** Валидация входных данных: явный список полей, никакой массовой подстановки. */
final class V
{
    private array $errors = [];
    private array $out = [];

    public function __construct(private readonly array $in) {}

    public function str(string $k, string $label, bool $required = true, int $max = 255, int $min = 1): self
    {
        $v = isset($this->in[$k]) && is_scalar($this->in[$k]) ? trim((string) $this->in[$k]) : '';
        $v = preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F]/u', '', $v) ?? '';
        if ($v === '') { if ($required) $this->errors[$k] = "Заполните поле «{$label}»"; else $this->out[$k] = null; return $this; }
        if (mb_strlen($v) < $min) $this->errors[$k] = "Поле «{$label}» слишком короткое";
        elseif (mb_strlen($v) > $max) $this->errors[$k] = "Поле «{$label}» длиннее {$max} символов";
        else $this->out[$k] = $v;
        return $this;
    }

    /** Ограничение по числу слов (вызывать после str для того же поля). */
    public function words(string $k, string $label, int $max): self
    {
        if (!isset($this->errors[$k]) && ($this->out[$k] ?? null) !== null && count(preg_split('/\s+/u', trim((string) $this->out[$k]), -1, PREG_SPLIT_NO_EMPTY)) > $max)
            $this->errors[$k] = "Поле «{$label}» — не более {$max} слов";
        return $this;
    }

    public function name(string $k, string $label, bool $required = true): self
    {
        $this->str($k, $label, $required, 100);
        if (isset($this->out[$k]) && $this->out[$k] !== null && !preg_match('/^[\p{L}\-\'\s]+$/u', $this->out[$k])) $this->errors[$k] = "Поле «{$label}» может содержать только буквы";
        return $this;
    }

    public function email(string $k, bool $required = true): self
    {
        $this->str($k, 'Email', $required, 190);
        if (!empty($this->out[$k])) {
            $e = mb_strtolower($this->out[$k]);
            if (!filter_var($e, FILTER_VALIDATE_EMAIL)) $this->errors[$k] = 'Некорректный email'; else $this->out[$k] = $e;
        }
        return $this;
    }

    public function phone(string $k, bool $required = true): self
    {
        $this->str($k, 'Телефон', $required, 30);
        if (!empty($this->out[$k])) {
            $p = Auth::normalizePhone($this->out[$k]);
            if ($p === '') $this->errors[$k] = 'Укажите телефон в формате +7 7XX XXX XX XX'; else $this->out[$k] = $p;
        }
        return $this;
    }

    public function date(string $k, string $label, bool $required = true, ?string $min = null, ?string $max = null): self
    {
        $v = isset($this->in[$k]) && is_string($this->in[$k]) ? trim($this->in[$k]) : '';
        if ($v === '') { if ($required) $this->errors[$k] = "Укажите «{$label}»"; else $this->out[$k] = null; return $this; }
        $d = \DateTime::createFromFormat('!Y-m-d', $v);
        if (!$d || $d->format('Y-m-d') !== $v) { $this->errors[$k] = "Некорректная дата: «{$label}»"; return $this; }
        if ($min && $v < $min) { $this->errors[$k] = "«{$label}»: дата слишком ранняя"; return $this; }
        if ($max && $v > $max) { $this->errors[$k] = "«{$label}»: дата в будущем"; return $this; }
        $this->out[$k] = $v;
        return $this;
    }

    public function int(string $k, string $label, bool $required = true, int $min = 1, int $max = PHP_INT_MAX): self
    {
        $v = $this->in[$k] ?? null;
        if ($v === null || $v === '') { if ($required) $this->errors[$k] = "Выберите «{$label}»"; else $this->out[$k] = null; return $this; }
        if (!is_numeric($v) || (int) $v != $v || (int) $v < $min || (int) $v > $max) { $this->errors[$k] = "Некорректное значение: «{$label}»"; return $this; }
        $this->out[$k] = (int) $v;
        return $this;
    }

    public function money(string $k, string $label): self
    {
        $v = $this->in[$k] ?? null;
        if (!is_numeric($v) || (float) $v <= 0 || (float) $v > 1_000_000_000) { $this->errors[$k] = "Некорректная сумма: «{$label}»"; return $this; }
        $this->out[$k] = round((float) $v, 2);
        return $this;
    }

    public function enum(string $k, string $label, array $allowed, bool $required = true): self
    {
        $v = $this->in[$k] ?? null;
        if ($v === null || $v === '') { if ($required) $this->errors[$k] = "Выберите «{$label}»"; else $this->out[$k] = null; return $this; }
        if (!in_array($v, $allowed, true)) $this->errors[$k] = "Недопустимое значение: «{$label}»"; else $this->out[$k] = $v;
        return $this;
    }

    public function bool(string $k): self { $this->out[$k] = !empty($this->in[$k]) && $this->in[$k] !== 'false' && $this->in[$k] !== '0'; return $this; }

    public function check(bool $cond, string $k, string $msg): self { if (!$cond && !isset($this->errors[$k])) $this->errors[$k] = $msg; return $this; }

    public function has(string $k): bool { return array_key_exists($k, $this->in); }

    public function done(): array
    {
        if ($this->errors) throw new HttpError(422, reset($this->errors), $this->errors);
        return $this->out;
    }
}

/** Отправка писем через mail() хостинга (Plesk/Hoster.kz) либо запись в лог в режиме разработки. */
final class Mailer
{
    /** Причина последней неудачи — для проверки почты на сервере. */
    public static string $error = '';

    /** Умеет ли сервер отправлять письма: MAIL_DRIVER=smtp (почтовый ящик) или mail (программа sendmail на сервере). */
    public static function ready(): bool
    {
        return match (Env::get('MAIL_DRIVER', 'mail')) {
            'log' => true,
            'smtp' => (string) Env::get('SMTP_HOST', '') !== '',
            'mail' => PHP_OS_FAMILY === 'Windows' || is_executable(explode(' ', (string) ini_get('sendmail_path'))[0] ?: '/usr/sbin/sendmail'),
            default => false,
        };
    }

    public static function send(string $to, string $subject, string $text): bool
    {
        self::$error = '';
        if (Env::get('MAIL_DRIVER', 'mail') === 'log') {
            @file_put_contents(KS_ROOT . '/storage/mail.log', date('c') . " TO:$to SUBJ:$subject\n$text\n\n", FILE_APPEND);
            return true;
        }
        if (!self::ready() || preg_match('/[\r\n<>\s]/', $to)) return false;
        $from = Env::get('MAIL_FROM', 'no-reply@localhost');
        $headers = "From: =?UTF-8?B?" . base64_encode(Env::get('MAIL_FROM_NAME', 'Kasipodak')) . "?= <{$from}>\r\nMIME-Version: 1.0\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: ";
        $subj = '=?UTF-8?B?' . base64_encode($subject) . '?=';
        if (Env::get('MAIL_DRIVER', 'mail') === 'smtp') {
            try {
                self::smtp($from, $to, "Date: " . date('r') . "\r\nMessage-ID: <" . bin2hex(random_bytes(12)) . '@' . (explode('@', $from)[1] ?? 'localhost') . ">\r\nTo: <{$to}>\r\nSubject: {$subj}\r\n{$headers}base64\r\n\r\n" . chunk_split(base64_encode($text)));
                return true;
            } catch (\Throwable $e) { self::$error = $e->getMessage(); error_log('[kasipodak] почта: ' . $e->getMessage()); return false; }
        }
        return @mail($to, $subj, $text, $headers . '8bit');
    }

    /** Отправка через почтовый ящик: порт 465 — сразу шифрование, остальные — STARTTLS. Без шифрования пароль не передаётся. */
    private static function smtp(string $from, string $to, string $message): void
    {
        $host = (string) Env::get('SMTP_HOST'); $port = (int) Env::get('SMTP_PORT', '465');
        $ssl = $port === 465;
        $ctx = stream_context_create(['ssl' => ['verify_peer' => true, 'verify_peer_name' => true, 'peer_name' => $host] + (Env::get('SMTP_CAFILE') ? ['cafile' => Env::get('SMTP_CAFILE')] : [])]);
        $s = @stream_socket_client(($ssl ? 'ssl://' : 'tcp://') . "$host:$port", $no, $err, 15, STREAM_CLIENT_CONNECT, $ctx);
        if (!$s) throw new \RuntimeException("нет связи с $host:$port ($err)");
        stream_set_timeout($s, 15);
        try {
            $read = static function (int $ok) use ($s): void {
                do { $l = fgets($s, 2048); if ($l === false) throw new \RuntimeException('почтовый сервер не ответил'); } while (($l[3] ?? '') === '-');
                if ((int) $l !== $ok) throw new \RuntimeException('почтовый сервер ответил: ' . trim($l));
            };
            $cmd = static function (string $c, int $ok) use ($s, $read): void { fwrite($s, $c . "\r\n"); $read($ok); };
            $me = parse_url((string) Env::get('APP_URL', ''), PHP_URL_HOST) ?: 'localhost';
            $read(220); $cmd("EHLO $me", 250);
            if (!$ssl) {
                $cmd('STARTTLS', 220);
                if (!@stream_socket_enable_crypto($s, true, STREAM_CRYPTO_METHOD_TLS_CLIENT)) throw new \RuntimeException('не удалось включить шифрование');
                $cmd("EHLO $me", 250);
            }
            $cmd('AUTH LOGIN', 334); $cmd(base64_encode((string) Env::get('SMTP_USER', '')), 334); $cmd(base64_encode((string) Env::get('SMTP_PASSWORD', '')), 235);
            $cmd("MAIL FROM:<$from>", 250); $cmd("RCPT TO:<$to>", 250); $cmd('DATA', 354);
            $cmd(preg_replace('/^\./m', '..', rtrim($message)) . "\r\n.", 250);
            @fwrite($s, "QUIT\r\n");
        } finally { fclose($s); }
    }
}

/** Уведомления пользователям. */
final class Notify
{
    public static function user(int $userId, string $text, ?string $link = null, string $icon = 'bell'): void
    {
        Db::insert('notifications', ['user_id' => $userId, 'text' => mb_substr($text, 0, 500), 'link' => $link, 'icon' => $icon, 'created_at' => Db::now()]);
    }

    /** Всем, у кого есть право $perm в зоне организации. */
    public static function orgAdmins(int $orgId, string $perm, string $text, ?string $link = null, string $icon = 'bell'): void
    {
        $ids = Db::all("SELECT DISTINCT ur.user_id FROM user_roles ur JOIN role_permissions rp ON rp.role_id = ur.role_id JOIN permissions p ON p.id = rp.permission_id
            WHERE p.code = ? AND ur.scope_type = 'organization' AND ur.scope_id = ?", [$perm, $orgId]);
        foreach ($ids as $r) self::user((int) $r['user_id'], $text, $link, $icon);
    }

    /** Тем, у кого есть право $perm на уровне территории (Горком) или республики, охватывающем организацию. */
    public static function upperAdmins(int $orgId, string $perm, string $text, ?string $link = null, string $icon = 'bell'): void
    {
        $path = (string) Db::value('SELECT t.path FROM organizations o JOIN territories t ON t.id = o.territory_id WHERE o.id = ?', [$orgId]);
        $rows = Db::all("SELECT DISTINCT ur.user_id, ur.scope_type, t.path FROM user_roles ur JOIN role_permissions rp ON rp.role_id = ur.role_id JOIN permissions p ON p.id = rp.permission_id
            LEFT JOIN territories t ON ur.scope_type = 'territory' AND t.id = ur.scope_id WHERE p.code = ? AND ur.scope_type IN ('territory', 'global')", [$perm]);
        $sent = [];
        foreach ($rows as $r) {
            if ($r['scope_type'] === 'territory' && !($r['path'] && $path && str_starts_with($path, $r['path']))) continue;
            if (isset($sent[$r['user_id']])) continue;
            $sent[$r['user_id']] = true;
            self::user((int) $r['user_id'], $text, $link, $icon);
        }
    }

    public static function members(int $orgId, string $text, ?string $link = null, string $icon = 'bell', ?int $except = null): void
    {
        $ids = Db::all("SELECT user_id FROM user_profiles WHERE organization_id = ? AND member_status = 'active'", [$orgId]);
        $now = Db::now();
        foreach ($ids as $r) if ((int) $r['user_id'] !== $except) Db::insert('notifications', ['user_id' => (int) $r['user_id'], 'text' => mb_substr($text, 0, 500), 'link' => $link, 'icon' => $icon, 'created_at' => $now]);
    }
}

/**
 * Профсоюзные билеты (коды заказчика 14.12.2026): 10 цифр «01 01 000001».
 *   01      — отраслевой Профсоюз (01 — ЦК Профсоюза образования и науки);
 *   01      — регион по организации ЧП (01 Астана, 02 Алматы, … 20 ВКО);
 *   000001  — порядковый номер ЧП в регионе.
 * Хранится без пробелов (0101000001), показывается с пробелами. Счётчик — ticket_seq (строка на регион),
 * плюс UNIQUE-индекс в user_profiles, поэтому номер не повторяется.
 */
final class Tickets
{
    public const UNION_CODE = '01';
    /** Коды регионов — по названию территории верхнего уровня справочника. */
    public const REGIONS = [
        'Астана' => '01', 'Алматы' => '02', 'Шымкент' => '03', 'Абайская область' => '04', 'Акмолинская область' => '05',
        'Актюбинская область' => '06', 'Алматинская область' => '07', 'Атырауская область' => '08', 'Западно-Казахстанская область' => '09',
        'Жамбылская область' => '10', 'Жетысуская область' => '11', 'Карагандинская область' => '12', 'Костанайская область' => '13',
        'Кызылординская область' => '14', 'Мангистауская область' => '15', 'Павлодарская область' => '16', 'Северо-Казахстанская область' => '17',
        'Туркестанская область' => '18', 'Улытауская область' => '19', 'Восточно-Казахстанская область' => '20',
    ];

    public static function regionOf(?int $orgId): string
    {
        if (!$orgId) return '00';
        $path = (string) Db::value('SELECT t.path FROM organizations o JOIN territories t ON t.id = o.territory_id WHERE o.id = ?', [$orgId]);
        $root = (int) explode('/', trim($path, '/'))[0];
        $name = $root ? (string) Db::value('SELECT name FROM territories WHERE id = ?', [$root]) : '';
        return self::REGIONS[$name] ?? '00';
    }

    /** Выдать новый номер пользователю (вызывать внутри транзакции создания профиля). */
    public static function issue(int $userId, ?int $orgId = null): string
    {
        $orgId = $orgId ?? (int) Db::value('SELECT organization_id FROM user_profiles WHERE user_id = ?', [$userId]);
        $prefix = self::UNION_CODE . self::regionOf($orgId ?: null);
        do {
            if (!Db::value('SELECT prefix FROM ticket_seq WHERE prefix = ?', [$prefix])) {
                $max = 0;
                foreach (Db::all('SELECT ticket_number FROM user_profiles WHERE ticket_number LIKE ?', [$prefix . '%']) as $r) if (preg_match('/^\d{10}$/', (string) $r['ticket_number'])) $max = max($max, (int) substr($r['ticket_number'], 4));
                Db::insert('ticket_seq', ['prefix' => $prefix, 'last_no' => $max]);
            }
            Db::run('UPDATE ticket_seq SET last_no = last_no + 1 WHERE prefix = ?', [$prefix]);
            $n = (int) Db::value('SELECT last_no FROM ticket_seq WHERE prefix = ?', [$prefix]);
            if ($n > 999999) throw new HttpError(500, 'Исчерпан диапазон номеров профбилетов региона');
            $ticket = $prefix . str_pad((string) $n, 6, '0', STR_PAD_LEFT);
        } while (Db::value('SELECT user_id FROM user_profiles WHERE ticket_number = ? AND user_id <> ?', [$ticket, $userId]));
        return $ticket;
    }

    /** Номер в формате ЦСП (10 цифр, пробелы допускаются) или null. */
    public static function own(?string $raw): ?string
    {
        $d = preg_replace('/\s+/', '', (string) $raw);
        return preg_match('/^\d{10}$/', $d) ? $d : null;
    }

    /** Прежний билет (старые билеты разных Профсоюзов, могут быть буквы): как ввёл человек, без лишних пробелов. */
    public static function previous(?string $raw): ?string
    {
        $s = trim(preg_replace('/\s+/u', ' ', (string) $raw));
        return $s === '' ? null : mb_substr(mb_strtoupper($s), 0, 30);
    }
}
