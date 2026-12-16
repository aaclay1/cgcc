<?php
/* Emails an invoice or estimate PDF through SMTP (PHPMailer, vendored in api/vendor). */
declare(strict_types=1);

use PHPMailer\PHPMailer\PHPMailer;
use PHPMailer\PHPMailer\Exception as MailException;

require_once __DIR__ . '/vendor/PHPMailer/Exception.php';
require_once __DIR__ . '/vendor/PHPMailer/PHPMailer.php';
require_once __DIR__ . '/vendor/PHPMailer/SMTP.php';

const MAX_PDF_BYTES = 8 * 1024 * 1024;

function emailInvoice(PDO $pdo, array $config, array $b): array
{
    $smtp = $config['smtp'] ?? null;
    if (!is_array($smtp) || ($smtp['pass'] ?? 'CHANGE-ME') === 'CHANGE-ME' || empty($smtp['host'])) {
        fail('Email isn\'t set up yet. Add the smtp settings to api/config.php.', 500);
    }

    // Recipients: one or more addresses, separated by commas or semicolons.
    $to = array_values(array_filter(array_map('trim', preg_split('/[,;]/', (string)($b['to'] ?? '')))));
    if (!$to || count($to) > 5) fail('Enter one to five email addresses.');
    foreach ($to as $addr) {
        if (!PHPMailer::validateAddress($addr)) fail("Not a valid email address: $addr");
    }

    $subject = str($b['subject'] ?? null, 200) ?? fail('Subject is required.');
    $message = mb_substr((string)($b['message'] ?? ''), 0, 5000);

    $pdf = base64_decode((string)($b['pdf'] ?? ''), true);
    if ($pdf === false || strncmp($pdf, '%PDF', 4) !== 0) fail('The PDF attachment is missing or damaged.');
    if (strlen($pdf) > MAX_PDF_BYTES) fail('The PDF is too large to email.');

    $filename = preg_replace('/[^\w .,()#-]+/u', '', (string)($b['filename'] ?? 'invoice.pdf'));
    $filename = trim($filename) ?: 'invoice.pdf';
    if (!preg_match('/\.pdf$/i', $filename)) $filename .= '.pdf';

    $settings = getSettings($pdo);
    $bizEmail = trim($settings['business_email'] ?? '');
    $bizName = trim($settings['business_name'] ?? '') ?: 'Cougar Guy Customs';

    $mail = new PHPMailer(true);
    try {
        $mail->isSMTP();
        $mail->Host = $smtp['host'];
        $mail->Port = (int)($smtp['port'] ?? 587);
        $secure = $smtp['secure'] ?? 'tls';
        if ($secure === 'ssl') $mail->SMTPSecure = PHPMailer::ENCRYPTION_SMTPS;
        elseif ($secure === 'tls') $mail->SMTPSecure = PHPMailer::ENCRYPTION_STARTTLS;
        else { $mail->SMTPSecure = ''; $mail->SMTPAutoTLS = false; }
        $mail->SMTPAuth = ($smtp['user'] ?? '') !== '';
        $mail->Username = $smtp['user'] ?? '';
        $mail->Password = $smtp['pass'] ?? '';
        $mail->CharSet = PHPMailer::CHARSET_UTF8;
        $mail->Timeout = 20;

        // Most mail servers only let you send as the account you signed in with,
        // so "From" is that account and replies go to the business email.
        $from = $smtp['from'] ?? $smtp['user'] ?? $bizEmail;
        $mail->setFrom($from, $bizName);
        if ($bizEmail !== '' && strcasecmp($bizEmail, $from) !== 0) $mail->addReplyTo($bizEmail, $bizName);

        foreach ($to as $addr) $mail->addAddress($addr);
        if (!empty($b['copyToMe']) && $bizEmail !== '') $mail->addBCC($bizEmail);

        $mail->Subject = $subject;
        $mail->Body = $message;
        $mail->isHTML(false);
        $mail->addStringAttachment($pdf, $filename, PHPMailer::ENCODING_BASE64, 'application/pdf');
        $mail->send();
    } catch (MailException $e) {
        error_log('cgcc mail: ' . $mail->ErrorInfo);
        fail('The email could not be sent: ' . $mail->ErrorInfo, 502);
    }

    // A draft that has gone to the customer is now "sent".
    $status = null;
    $id = (int)($b['invoiceId'] ?? 0);
    if ($id > 0) {
        $pdo->prepare("UPDATE invoices SET status = 'sent' WHERE id = ? AND status = 'draft'")->execute([$id]);
        $st = $pdo->prepare('SELECT status FROM invoices WHERE id = ?');
        $st->execute([$id]);
        $status = $st->fetchColumn() ?: null;
    }
    return ['sentTo' => $to, 'status' => $status];
}
