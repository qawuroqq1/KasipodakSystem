<?php
declare(strict_types=1);

namespace KS\Controllers;

use KS\Core\{Audit, Auth, Db, Env, HttpError, Mailer, RateLimit, Request, Totp};

/**
 * Вход с кодом (24.12.2026). Обязателен для тех, кто видит чужие данные: ЦК, Горкомы (Админ-1, Админ-2) и председатели ППО.
 * Остальные включают по желанию. Основной способ — Google Authenticator, запасной — код на почту.
 * TWO_FACTOR_REQUIRED в .env: admins (по умолчанию), all — для всех, none — ни для кого.
 */
final class TwoFactorController
{
    private const TTL = 600;
    private const TRIES = 5;

    public static function required(array $u): bool
    {
        $mode = Env::get('TWO_FACTOR_REQUIRED', 'admins');
        if ($mode === 'none') return false;
        if ($mode === 'all' || $u['union_org_id'] !== null) return true;
        return (bool) Db::value("SELECT ur.id FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = ? AND (r.code = 'ppo_admin' OR r.scope_type <> 'organization')", [$u['id']]);
    }

    /** Для интерфейса: включён ли Authenticator, обязателен ли код и работает ли почта. */
    public static function state(array $u): array
    {
        return ['enabled' => (bool) Db::value('SELECT totp_enabled_at FROM users WHERE id = ?', [$u['id']]), 'required' => self::required($u), 'mail' => Mailer::ready()];
    }

    /** Пароль верен. null — код не нужен; иначе — ответ «введите код». $u — строка таблицы users. */
    public static function begin(array $u, Request $req): ?array
    {
        $on = (bool) $u['totp_enabled_at'];
        if (!$on && !self::required($u)) return null;
        $dev = (string) $req->input('device', '');
        if ($dev !== '' && Db::value('SELECT id FROM trusted_devices WHERE token_hash = ? AND user_id = ? AND expires_at > ?', [hash('sha256', $dev), $u['id'], Db::now()])) return null;
        if ($on) {
            [$t] = self::open((int) $u['id'], 'totp');
            return ['step' => 'totp', 'ticket' => $t, 'can_mail' => self::mailAllowed($u)];
        }
        if (Mailer::ready()) {
            [$t, $id] = self::open((int) $u['id'], 'mail');
            self::mail($id, $t, $u, $req);
            return ['step' => 'mail', 'ticket' => $t, 'to' => self::mask($u['email'])];
        }
        // почта не настроена и Authenticator ещё не подключён — подключаем при входе
        $s = Totp::secret();
        [$t] = self::open((int) $u['id'], 'enroll', $s);
        return ['step' => 'enroll', 'ticket' => $t, 'secret' => $s, 'uri' => Totp::uri($s, $u['email'])];
    }

    /** POST /auth/login/code — второй шаг входа. */
    public static function verify(Request $req): array
    {
        RateLimit::hit('code-ip:' . $req->ip, 30, 900);
        $ch = self::challenge($req, ['totp', 'mail', 'enroll']);
        $u = Db::one('SELECT * FROM users WHERE id = ?', [$ch['user_id']]);
        if ($u['is_blocked']) throw new HttpError(403, 'Аккаунт заблокирован.');
        if ($u['locked_until'] && strtotime($u['locked_until']) > time()) throw new HttpError(429, 'Слишком много неверных кодов. Попробуйте через 15 минут.');
        $code = self::code($req);
        $how = null;
        if ($ch['purpose'] === 'enroll') {
            if ($step = Totp::match($s = Totp::decrypt($ch['secret']), $code)) { self::store((int) $u['id'], $s, $step); $how = 'authenticator'; }
        } else {
            if ($u['totp_enabled_at'] && $ch['purpose'] === 'totp' && ($step = Totp::match(Totp::decrypt($u['totp_secret']), $code, (int) $u['totp_last_step']))) {
                // один и тот же код второй раз не принимается, даже если запросы пришли одновременно
                if (Db::run('UPDATE users SET totp_last_step = ? WHERE id = ? AND (totp_last_step IS NULL OR totp_last_step < ?)', [$step, $u['id'], $step])->rowCount()) $how = 'authenticator';
            }
            if (!$how && $ch['code_hash'] && hash_equals($ch['code_hash'], self::mailHash($code, (string) $req->input('ticket')))) $how = 'mail';
        }
        if (!$how) self::wrong($ch, $u, $req);
        self::close($ch);
        $out = [];
        if ($req->input('remember')) {
            $dev = bin2hex(random_bytes(32));
            Db::insert('trusted_devices', ['user_id' => (int) $u['id'], 'token_hash' => hash('sha256', $dev), 'created_at' => Db::now(), 'expires_at' => date('Y-m-d H:i:s', time() + 30 * 86400)]);
            $out['device'] = $dev;
        }
        return $out + AuthController::finishLogin($u, $req, $how);
    }

    /** POST /auth/login/mail — прислать код на почту (первый раз или ещё раз). */
    public static function sendMail(Request $req): array
    {
        RateLimit::hit('code-mail-ip:' . $req->ip, 10, 3600);
        $ch = self::challenge($req, ['totp', 'mail']);
        $u = Db::one('SELECT * FROM users WHERE id = ?', [$ch['user_id']]);
        if (!self::mailAllowed($u)) throw new HttpError(403, 'Код на почту сейчас недоступен. Введите код из приложения.');
        if ((int) $ch['mails'] >= 3) throw new HttpError(429, 'Код уже отправляли три раза. Войдите заново.');
        self::mail((int) $ch['id'], (string) $req->input('ticket'), $u, $req);
        return ['ok' => true, 'to' => self::mask($u['email'])];
    }

    /* ------------------------------------------------------------ настройка в профиле */

    /** POST /auth/2fa/setup {password, code?} — новый ключ; если Authenticator уже включён, нужен и текущий код. */
    public static function setup(Request $req): array
    {
        $u = self::confirm($req);
        $s = Totp::secret();
        [$t] = self::open((int) $u['id'], 'setup', $s);
        return ['ticket' => $t, 'secret' => $s, 'uri' => Totp::uri($s, $u['email'])];
    }

    /** POST /auth/2fa/enable {ticket, code} — включается, только когда код из приложения подошёл. */
    public static function enable(Request $req): array
    {
        $me = Auth::require($req);
        RateLimit::hit('2fa:' . $me['id'], 20, 900);
        $ch = self::challenge($req, ['setup']);
        if ((int) $ch['user_id'] !== $me['id']) throw new HttpError(403, 'Недостаточно прав');
        $u = Db::one('SELECT * FROM users WHERE id = ?', [$me['id']]);
        $s = Totp::decrypt($ch['secret']);
        $step = Totp::match($s, self::code($req)) ?? self::wrong($ch, $u, $req);
        self::close($ch);
        self::forgetDevices($me['id']);
        self::store($me['id'], $s, $step);
        Auth::revokeAll($me['id'], $me['session_id']);
        Audit::log($me['id'], 'auth.2fa_on', 'user', $me['id'], [], $req->ip);
        return ['ok' => true];
    }

    /** POST /auth/2fa/disable {password, code} */
    public static function disable(Request $req): array
    {
        $me = Auth::require($req);
        if (self::required($me)) throw new HttpError(403, 'Для вашей роли код обязателен. Можно подключить другой телефон.');
        $u = self::confirm($req);
        self::reset((int) $u['id']);
        Audit::log($me['id'], 'auth.2fa_off', 'user', $me['id'], [], $req->ip);
        return ['ok' => true];
    }

    /** Снять Authenticator и забыть компьютеры (новый пароль входа, команда на сервере). */
    public static function reset(int $userId): void
    {
        Db::update('users', ['totp_secret' => null, 'totp_enabled_at' => null, 'totp_last_step' => null], 'id = ?', [$userId]);
        self::forgetDevices($userId);
    }

    public static function forgetDevices(int $userId): void { Db::run('DELETE FROM trusted_devices WHERE user_id = ?', [$userId]); }

    /* ------------------------------------------------------------ внутреннее */

    /** Повторная проверка пароля (и текущего кода) перед изменением настроек входа. */
    private static function confirm(Request $req): array
    {
        $me = Auth::require($req);
        RateLimit::hit('2fa:' . $me['id'], 20, 900);
        $u = Db::one('SELECT * FROM users WHERE id = ?', [$me['id']]);
        if (!password_verify((string) $req->input('password', ''), $u['password_hash'])) throw new HttpError(422, 'Пароль указан неверно', ['password' => 'Неверно']);
        if ($u['totp_enabled_at']) {
            $step = Totp::match(Totp::decrypt($u['totp_secret']), self::code($req), (int) $u['totp_last_step']);
            if (!$step) throw new HttpError(422, 'Код из приложения не подошёл', ['code' => 'Неверно']);
            Db::update('users', ['totp_last_step' => $step], 'id = ?', [$u['id']]);
        }
        return $u;
    }

    private static function code(Request $req): string
    {
        $c = preg_replace('/\D/', '', (string) $req->input('code', ''));
        if (strlen($c) !== 6) throw new HttpError(422, 'Введите 6 цифр кода', ['code' => '6 цифр']);
        return $c;
    }

    private static function open(int $userId, string $purpose, ?string $secret = null): array
    {
        Db::run('DELETE FROM login_challenges WHERE expires_at < ?', [Db::now()]);
        $t = bin2hex(random_bytes(32));
        $id = Db::insert('login_challenges', ['user_id' => $userId, 'purpose' => $purpose, 'ticket_hash' => hash('sha256', $t), 'secret' => $secret !== null ? Totp::encrypt($secret) : null,
            'created_at' => Db::now(), 'expires_at' => date('Y-m-d H:i:s', time() + self::TTL)]);
        return [$t, $id];
    }

    private static function challenge(Request $req, array $purposes): array
    {
        $ch = Db::one('SELECT * FROM login_challenges WHERE ticket_hash = ? AND used_at IS NULL', [hash('sha256', (string) $req->input('ticket', ''))]);
        if (!$ch || !in_array($ch['purpose'], $purposes, true) || strtotime($ch['expires_at']) < time() || (int) $ch['attempts'] >= self::TRIES) throw new HttpError(410, 'Время на ввод кода вышло. Войдите заново.');
        return $ch;
    }

    private static function close(array $ch): void
    {
        if (!Db::run('UPDATE login_challenges SET used_at = ? WHERE id = ? AND used_at IS NULL', [Db::now(), $ch['id']])->rowCount()) throw new HttpError(410, 'Код уже использован. Войдите заново.');
    }

    /** Неверные коды считаются вместе с неверными паролями: 5 подряд — блокировка входа на 15 минут. */
    private static function wrong(array $ch, array $u, Request $req): never
    {
        Db::run('UPDATE login_challenges SET attempts = attempts + 1 WHERE id = ?', [$ch['id']]);
        if ($ch['purpose'] !== 'setup') {
            Db::run('UPDATE users SET failed_logins = failed_logins + 1 WHERE id = ?', [$u['id']]);
            if ((int) Db::value('SELECT failed_logins FROM users WHERE id = ?', [$u['id']]) >= 5) {
                Db::update('users', ['locked_until' => date('Y-m-d H:i:s', time() + 900)], 'id = ?', [$u['id']]);
                Audit::log((int) $u['id'], 'auth.locked', 'user', (int) $u['id'], [], $req->ip);
            }
        }
        throw new HttpError(422, 'Код не подошёл. Проверьте цифры или дождитесь следующего кода.', ['code' => 'Неверный код']);
    }

    private static function store(int $userId, string $secret, int $step): void
    {
        Db::update('users', ['totp_secret' => Totp::encrypt($secret), 'totp_enabled_at' => Db::now(), 'totp_last_step' => $step], 'id = ?', [$userId]);
    }

    /** Если пароль только что сбросили по ссылке из почты, код на ту же почту не заменяет Authenticator (сутки). */
    private static function mailAllowed(array $u): bool
    {
        if (!Mailer::ready()) return false;
        return !$u['totp_enabled_at'] || !Db::value('SELECT id FROM password_resets WHERE user_id = ? AND used_at > ?', [$u['id'], date('Y-m-d H:i:s', time() - 86400)]);
    }

    private static function mailHash(string $code, string $ticket): string { return hash_hmac('sha256', $code, $ticket); }

    private static function mail(int $id, string $ticket, array $u, Request $req): void
    {
        RateLimit::hit('code-mail:' . $u['id'], 10, 3600);
        $code = str_pad((string) random_int(0, 999999), 6, '0', STR_PAD_LEFT);
        Db::run('UPDATE login_challenges SET code_hash = ?, mails = mails + 1 WHERE id = ?', [self::mailHash($code, $ticket), $id]);
        $ok = Mailer::send($u['email'], 'Код для входа — Kasipodak', "Код для входа в ЦСП: {$code}\n\nДействует 10 минут. Никому его не сообщайте.\n\nЕсли вы не входили в систему, смените пароль: его кто-то знает.");
        if (!$ok) throw new HttpError(502, 'Не удалось отправить письмо с кодом. Попробуйте позже.');
    }

    private static function mask(string $email): string
    {
        [$n, $d] = explode('@', $email, 2) + ['', ''];
        return mb_substr($n, 0, 2) . '***@' . $d;
    }
}
