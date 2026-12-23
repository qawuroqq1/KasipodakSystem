<?php
declare(strict_types=1);

/** Проверка отправки писем.  php bin/test-mail.php --to=кому@почта.kz */
require dirname(__DIR__) . '/src/bootstrap.php';

use KS\Core\Mailer;

if (PHP_SAPI !== 'cli') exit("CLI only\n");
$to = trim(getopt('', ['to:'])['to'] ?? '');
if (!filter_var($to, FILTER_VALIDATE_EMAIL)) { fwrite(STDERR, "Укажите --to=адрес\n"); exit(1); }
if (Mailer::send($to, 'Проверка почты ЦСП', "Письма из ЦСП отправляются. Отвечать на это письмо не нужно.")) { echo "✓ письмо отправлено на $to\n"; exit(0); }
fwrite(STDERR, 'Письмо не отправлено: ' . (Mailer::$error ?: 'почта не настроена') . "\n"); exit(1);
