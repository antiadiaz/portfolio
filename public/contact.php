<?php
declare(strict_types=1);

header('Content-Type: application/json; charset=UTF-8');
header('X-Content-Type-Options: nosniff');
header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['success' => false, 'error' => 'method_not_allowed']);
    exit;
}

// Enforce same-origin when browser sends an Origin header
if (!empty($_SERVER['HTTP_ORIGIN']) && !empty($_SERVER['HTTP_HOST'])) {
    $originHost = parse_url($_SERVER['HTTP_ORIGIN'], PHP_URL_HOST);
    $serverHost = preg_replace('/:\d+$/', '', $_SERVER['HTTP_HOST']);
    if ($originHost && $serverHost && strcasecmp($originHost, $serverHost) !== 0) {
        http_response_code(403);
        echo json_encode(['success' => false, 'error' => 'forbidden_origin']);
        exit;
    }
}

$rawBody = file_get_contents('php://input');
$data = json_decode($rawBody ?: '', true);
if (!is_array($data)) {
    $data = $_POST;
}

if (!is_array($data)) {
    http_response_code(400);
    echo json_encode(['success' => false, 'error' => 'invalid_payload']);
    exit;
}

// Silent honeypot check
$honeypot = trim((string)($data['_honey'] ?? $data['website'] ?? ''));
if ($honeypot !== '') {
    echo json_encode(['success' => true]);
    exit;
}

// Strip header-injection characters from single-line inputs
$cleanLine = static function (string $value, int $maxLen): string {
    $sanitized = preg_replace('/[\r\n\0]+/', ' ', trim($value)) ?? '';
    if (function_exists('mb_substr')) {
        return mb_substr($sanitized, 0, $maxLen, 'UTF-8');
    }
    return substr($sanitized, 0, $maxLen);
};

$name = $cleanLine((string)($data['name'] ?? ''), 120);
$email = $cleanLine((string)($data['email'] ?? ''), 160);
$rawSubject = $cleanLine((string)($data['subject'] ?? ''), 180);
$space = $cleanLine((string)($data['space'] ?? 'Portfolio'), 60);
$message = trim(str_replace("\0", '', (string)($data['message'] ?? '')));
$consent = trim((string)($data['gdpr_consent'] ?? ''));

if (strlen($message) > 10000) {
    $message = substr($message, 0, 10000);
}

if ($name === '' || !filter_var($email, FILTER_VALIDATE_EMAIL) || $message === '' || $consent === '') {
    http_response_code(422);
    echo json_encode(['success' => false, 'error' => 'validation_failed']);
    exit;
}

$recipient = 'hola@antiadiaz.com';
$fromEmail = 'hola@antiadiaz.com';

$subjectText = $rawSubject !== ''
    ? "[antiadiaz.com · {$space}] {$rawSubject}"
    : "[antiadiaz.com · {$space}] New message from {$name}";
$encodedSubject = '=?UTF-8?B?' . base64_encode($subjectText) . '?=';

$host = $cleanLine((string)($_SERVER['HTTP_HOST'] ?? 'antiadiaz.com'), 120);
$bodyLines = [
    'Nuevo mensaje desde el formulario de contacto de antiadiaz.com',
    '------------------------------------------------------------',
    "Sección: {$space}",
    "Dominio: {$host}",
    "Nombre: {$name}",
    "Email: {$email}",
    'Asunto: ' . ($rawSubject !== '' ? $rawSubject : '(sin asunto)'),
    "Privacidad RGPD / LOPDGDD: {$consent}",
    '------------------------------------------------------------',
    '',
    $message,
    '',
];
$body = implode("\r\n", $bodyLines);

$headers = [
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: 8bit',
    "From: Antia Diaz Portfolio <{$fromEmail}>",
    "Reply-To: {$email}",
    'X-Mailer: PHP/' . phpversion(),
];
$headerString = implode("\r\n", $headers);

$sent = @mail($recipient, $encodedSubject, $body, $headerString, "-f{$fromEmail}");
if (!$sent) {
    $sent = @mail($recipient, $encodedSubject, $body, $headerString);
}

if ($sent) {
    echo json_encode(['success' => true]);
    exit;
}

http_response_code(500);
echo json_encode(['success' => false, 'error' => 'mail_failed']);
