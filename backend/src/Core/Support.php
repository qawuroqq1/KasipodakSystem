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
    public static function send(string $to, string $subject, string $text): bool
    {
        if (Env::get('MAIL_DRIVER', 'mail') === 'log') {
            @file_put_contents(KS_ROOT . '/storage/mail.log', date('c') . " TO:$to SUBJ:$subject\n$text\n\n", FILE_APPEND);
            return true;
        }
        $from = Env::get('MAIL_FROM', 'no-reply@localhost');
        $headers = "From: =?UTF-8?B?" . base64_encode(Env::get('MAIL_FROM_NAME', 'Kasipodak')) . "?= <{$from}>\r\nMIME-Version: 1.0\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: 8bit";
        return @mail($to, '=?UTF-8?B?' . base64_encode($subject) . '?=', $text, $headers);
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

    /** Тем, у кого есть право $perm на уровне территории (горком) или республики, охватывающем организацию. */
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
 * Профсоюзные билеты: ровно 9 цифр (000000001). Номер — id строки в ticket_numbers,
 * поэтому при одновременной регистрации дубликаты невозможны; плюс UNIQUE-индекс в user_profiles.
 */
final class Tickets
{
    public const DIGITS = 9;

    public static function format(int $n): string
    {
        return str_pad((string) $n, self::DIGITS, '0', STR_PAD_LEFT);
    }

    /** Выдать новый номер пользователю (вызывать внутри транзакции создания профиля). */
    public static function issue(int $userId): string
    {
        $n = Db::insert('ticket_numbers', ['user_id' => $userId, 'created_at' => Db::now()]);
        if ($n >= 10 ** self::DIGITS) throw new HttpError(500, 'Исчерпан диапазон номеров профбилетов');
        $ticket = self::format($n);
        // номер мог быть занят прежним билетом, перенесённым вручную, — берём следующий
        while (Db::value('SELECT user_id FROM user_profiles WHERE ticket_number = ? AND user_id <> ?', [$ticket, $userId])) {
            $ticket = self::format(Db::insert('ticket_numbers', ['user_id' => $userId, 'created_at' => Db::now()]));
        }
        return $ticket;
    }

    /** Привести введённый номер (в т.ч. старый «ПБ-0000123») к 9 цифрам; null — если цифр нет или их больше 9. */
    public static function normalize(?string $raw): ?string
    {
        $d = preg_replace('/\D+/', '', (string) $raw);
        if ($d === '' || strlen($d) > self::DIGITS || (int) $d === 0) return null;
        return self::format((int) $d);
    }
}
