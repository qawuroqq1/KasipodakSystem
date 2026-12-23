<?php
declare(strict_types=1);

namespace KS\Core;

/** Коды Google Authenticator (RFC 6238: SHA-1, 6 цифр, 30 секунд). Ключ в базе хранится зашифрованным. */
final class Totp
{
    private const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

    public static function secret(): string
    {
        $s = '';
        foreach (str_split(random_bytes(32)) as $b) $s .= self::ALPHABET[ord($b) & 31];
        return $s;
    }

    public static function uri(string $secret, string $account): string
    {
        return 'otpauth://totp/' . rawurlencode('Kasipodak:' . $account) . '?secret=' . $secret . '&issuer=Kasipodak';
    }

    public static function at(string $secret, int $step): string
    {
        $bits = '';
        foreach (str_split($secret) as $c) $bits .= str_pad(decbin((int) strpos(self::ALPHABET, $c)), 5, '0', STR_PAD_LEFT);
        $key = '';
        foreach (str_split($bits, 8) as $b) if (strlen($b) === 8) $key .= chr((int) bindec($b));
        $h = hash_hmac('sha1', pack('J', $step), $key, true);
        $o = ord($h[19]) & 15;
        $n = ((ord($h[$o]) & 127) << 24) | (ord($h[$o + 1]) << 16) | (ord($h[$o + 2]) << 8) | ord($h[$o + 3]);
        return str_pad((string) ($n % 1000000), 6, '0', STR_PAD_LEFT);
    }

    /** Номер 30-секундного шага, которому соответствует код, или null. Часы телефона могут отличаться на полминуты. */
    public static function match(string $secret, string $code, int $lastStep = 0): ?int
    {
        $now = intdiv(time(), 30);
        foreach ([0, -1, 1] as $d) if ($now + $d > $lastStep && hash_equals(self::at($secret, $now + $d), $code)) return $now + $d;
        return null;
    }

    /* ------------------------------------------------------------ шифрование ключа */

    private static function key(): string
    {
        if ($k = Env::get('APP_KEY')) return hash('sha256', $k, true);
        $f = (Env::get('STORAGE_PATH') ?: KS_ROOT . '/storage') . '/app.key';
        if (!is_file($f)) {
            if (!is_dir(dirname($f))) mkdir(dirname($f), 0750, true);
            // «x» — если два запроса создают ключ одновременно, останется первый
            if ($h = @fopen($f, 'x')) { fwrite($h, bin2hex(random_bytes(32))); fclose($h); @chmod($f, 0600); }
        }
        $k = is_file($f) ? trim((string) file_get_contents($f)) : '';
        if (strlen($k) < 32) throw new \RuntimeException('Не удалось прочитать ключ шифрования storage/app.key');
        return hash('sha256', $k, true);
    }

    public static function encrypt(string $plain): string
    {
        $iv = random_bytes(12); $tag = '';
        $c = openssl_encrypt($plain, 'aes-256-gcm', self::key(), OPENSSL_RAW_DATA, $iv, $tag);
        return base64_encode($iv . $tag . $c);
    }

    public static function decrypt(string $data): string
    {
        $r = (string) base64_decode($data, true);
        $p = openssl_decrypt(substr($r, 28), 'aes-256-gcm', self::key(), OPENSSL_RAW_DATA, substr($r, 0, 12), substr($r, 12, 16));
        if ($p === false) throw new \RuntimeException('Не удалось расшифровать ключ Authenticator');
        return $p;
    }
}
