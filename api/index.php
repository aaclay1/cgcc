<?php
/*
 * Cougar Guy Customs invoice API.
 *
 *   GET  api/?action=...            reads
 *   POST api/?action=...            writes, JSON body, Content-Type: application/json
 *
 * Every action except "login" and "session" needs a signed-in session.
 */
declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');

set_exception_handler(function (Throwable $e) {
    error_log('cgcc api: ' . $e);
    fail('Server error. Check the PHP error log on Hostinger.', 500);
});

function fail(string $message, int $status = 400): never
{
    http_response_code($status);
    echo json_encode(['error' => $message]);
    exit;
}

function ok(array $data = []): never
{
    echo json_encode(['ok' => true] + $data);
    exit;
}

/* ---------- config ---------- */
$configFile = __DIR__ . '/config.php';
if (!is_file($configFile)) {
    fail('api/config.php is missing. Copy api/config.sample.php to api/config.php and fill it in.', 500);
}
$config = require $configFile;
if (($config['app_password'] ?? 'CHANGE-ME') === 'CHANGE-ME' || $config['app_password'] === '') {
    fail('Set app_password in api/config.php before using the app.', 500);
}

/* ---------- session ---------- */
$days = (int)($config['session_days'] ?? 30);
session_name('cgcc_session');
session_set_cookie_params([
    'lifetime' => $days * 86400,
    'path' => '/',
    'secure' => !empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off',
    'httponly' => true,
    'samesite' => 'Strict',
]);
ini_set('session.gc_maxlifetime', (string)($days * 86400));
session_start();

/* ---------- request ---------- */
$method = $_SERVER['REQUEST_METHOD'];
$action = $_GET['action'] ?? '';
$body = [];
if ($method === 'POST') {
    // Requiring a JSON content type blocks cross-site form posts (CSRF).
    if (stripos($_SERVER['CONTENT_TYPE'] ?? '', 'application/json') !== 0) {
        fail('Expected a JSON request.', 415);
    }
    $body = json_decode(file_get_contents('php://input') ?: '{}', true);
    if (!is_array($body)) fail('Invalid JSON.');
}

/* ---------- auth ---------- */
if ($action === 'session') {
    ok(['signedIn' => !empty($_SESSION['signed_in'])]);
}
if ($action === 'login' && $method === 'POST') {
    // A small delay slows down password guessing.
    usleep(400000);
    if (!hash_equals((string)$config['app_password'], (string)($body['password'] ?? ''))) {
        fail('Wrong password.', 401);
    }
    session_regenerate_id(true);
    $_SESSION['signed_in'] = true;
    ok();
}
if ($action === 'logout' && $method === 'POST') {
    $_SESSION = [];
    session_destroy();
    ok();
}
if (empty($_SESSION['signed_in'])) {
    fail('Please sign in.', 401);
}
session_write_close(); // nothing below writes to the session

/* ---------- database ---------- */
$pdo = new PDO(
    "mysql:host={$config['db_host']};dbname={$config['db_name']};charset=utf8mb4",
    $config['db_user'],
    $config['db_pass'],
    [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
        PDO::ATTR_STRINGIFY_FETCHES => false,
    ]
);

require __DIR__ . '/lib.php';
require __DIR__ . '/mail.php';

$routes = [
    'GET' => [
        'settings' => fn() => ok(['settings' => getSettings($pdo)]),
        'customers' => fn() => ok(['customers' => listCustomers($pdo)]),
        'invoices' => fn() => ok(['invoices' => listInvoices($pdo)]),
        'invoice' => fn() => ok(['invoice' => getInvoice($pdo, (int)($_GET['id'] ?? 0))]),
        'export' => fn() => ok(exportAll($pdo)),
    ],
    'POST' => [
        'settings' => fn() => ok(['settings' => saveSettings($pdo, $body)]),
        'customer' => fn() => ok(['customer' => saveCustomer($pdo, $body)]),
        'customer_delete' => fn() => ok(deleteCustomer($pdo, (int)($body['id'] ?? 0))),
        'invoice' => fn() => ok(['invoice' => saveInvoice($pdo, $body)]),
        'invoice_delete' => fn() => ok(deleteInvoice($pdo, (int)($body['id'] ?? 0))),
        'import' => fn() => ok(importAll($pdo, $body)),
        'email' => fn() => ok(emailInvoice($pdo, $config, $body)),
    ],
];

$handler = $routes[$method][$action] ?? null;
if (!$handler) fail('Unknown action.', 404);
$handler();
