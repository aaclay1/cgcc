<?php
/* Data access for the invoice API. Every query uses prepared statements. */
declare(strict_types=1);

const SETTING_KEYS = [
    'next_invoice_number', 'default_tax_rate',
    'business_name', 'business_owner', 'business_address', 'business_phone', 'business_email',
    'default_notes', 'footer',
];
const STATUSES = ['draft', 'sent', 'paid', 'void'];
const DOC_TYPES = ['invoice', 'estimate'];

/* ---------- helpers ---------- */
function str($v, int $max = 0): ?string
{
    if ($v === null) return null;
    $s = trim((string)$v);
    if ($s === '') return null;
    return $max > 0 ? mb_substr($s, 0, $max) : $s;
}

function money($v): float
{
    return round((float)$v, 2);
}

function validDate($v): ?string
{
    $s = trim((string)($v ?? ''));
    if ($s === '') return null;
    $d = DateTime::createFromFormat('!Y-m-d', $s);
    if (!$d || $d->format('Y-m-d') !== $s) fail("Invalid date: $s");
    return $s;
}

/* ---------- settings ---------- */
function getSettings(PDO $pdo): array
{
    $out = [];
    foreach ($pdo->query('SELECT setting_key, setting_value FROM settings') as $r) {
        $out[$r['setting_key']] = $r['setting_value'];
    }
    return $out;
}

function saveSettings(PDO $pdo, array $b): array
{
    $st = $pdo->prepare('INSERT INTO settings (setting_key, setting_value) VALUES (?, ?)
                         ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value)');
    foreach (SETTING_KEYS as $k) {
        if (!array_key_exists($k, $b)) continue;
        $v = (string)$b[$k];
        if ($k === 'next_invoice_number') {
            $n = (int)$v;
            if ($n < 1) fail('Next invoice number must be 1 or more.');
            $v = (string)$n;
        } elseif ($k === 'default_tax_rate') {
            $v = (string)max(0, (float)$v);
        }
        $st->execute([$k, mb_substr($v, 0, 5000)]);
    }
    return getSettings($pdo);
}

function bumpInvoiceNumber(PDO $pdo, int $used): void
{
    $cur = (int)($pdo->query("SELECT setting_value FROM settings WHERE setting_key = 'next_invoice_number'")
        ->fetchColumn() ?: 0);
    if ($used + 1 > $cur) {
        $pdo->prepare("INSERT INTO settings (setting_key, setting_value) VALUES ('next_invoice_number', ?)
                       ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value)")
            ->execute([(string)($used + 1)]);
    }
}

/* ---------- customers ---------- */
function customerOut(array $r): array
{
    return [
        'id' => (int)$r['id'],
        'name' => $r['name'],
        'contactName' => $r['contact_name'] ?? '',
        'email' => $r['email'] ?? '',
        'phone' => $r['phone'] ?? '',
        'address1' => $r['address1'] ?? '',
        'address2' => $r['address2'] ?? '',
        'city' => $r['city'] ?? '',
        'state' => $r['state'] ?? '',
        'zip' => $r['zip'] ?? '',
        'notes' => $r['notes'] ?? '',
    ];
}

function listCustomers(PDO $pdo): array
{
    $rows = $pdo->query('SELECT * FROM customers ORDER BY name')->fetchAll();
    return array_map('customerOut', $rows);
}

/** Insert or update a customer: by id when given, else by exact name. Returns the id. */
function upsertCustomer(PDO $pdo, array $c): int
{
    $name = str($c['name'] ?? null, 200);
    if ($name === null) fail('Customer name is required.');
    $vals = [
        $name,
        str($c['contactName'] ?? null, 150),
        str($c['email'] ?? null, 200),
        str($c['phone'] ?? null, 50),
        str($c['address1'] ?? null, 200),
        str($c['address2'] ?? null, 200),
        str($c['city'] ?? null, 100),
        str($c['state'] ?? null, 50),
        str($c['zip'] ?? null, 20),
    ];

    $id = (int)($c['id'] ?? 0);
    if ($id > 0) {
        $st = $pdo->prepare('SELECT id FROM customers WHERE id = ?');
        $st->execute([$id]);
        if (!$st->fetchColumn()) $id = 0;
    }
    if ($id === 0) {
        $st = $pdo->prepare('SELECT id FROM customers WHERE name = ? ORDER BY id LIMIT 1');
        $st->execute([$name]);
        $id = (int)($st->fetchColumn() ?: 0);
    }

    if ($id > 0) {
        $pdo->prepare('UPDATE customers SET name=?, contact_name=?, email=?, phone=?, address1=?, address2=?,
                       city=?, state=?, zip=? WHERE id=?')
            ->execute([...$vals, $id]);
        if (array_key_exists('notes', $c)) {
            $pdo->prepare('UPDATE customers SET notes=? WHERE id=?')->execute([str($c['notes']), $id]);
        }
        return $id;
    }
    $pdo->prepare('INSERT INTO customers (name, contact_name, email, phone, address1, address2, city, state, zip, notes)
                   VALUES (?,?,?,?,?,?,?,?,?,?)')
        ->execute([...$vals, str($c['notes'] ?? null)]);
    return (int)$pdo->lastInsertId();
}

function getCustomer(PDO $pdo, int $id): array
{
    $st = $pdo->prepare('SELECT * FROM customers WHERE id = ?');
    $st->execute([$id]);
    $r = $st->fetch();
    if (!$r) fail('Customer not found.', 404);
    return customerOut($r);
}

function saveCustomer(PDO $pdo, array $b): array
{
    return getCustomer($pdo, upsertCustomer($pdo, $b));
}

function deleteCustomer(PDO $pdo, int $id): array
{
    $st = $pdo->prepare('SELECT COUNT(*) FROM invoices WHERE customer_id = ?');
    $st->execute([$id]);
    $n = (int)$st->fetchColumn();
    if ($n > 0) fail("This customer has $n invoice(s). Delete or reassign those first.", 409);
    $pdo->prepare('DELETE FROM customers WHERE id = ?')->execute([$id]);
    return ['deleted' => $id];
}

/* ---------- invoices ---------- */
function listInvoices(PDO $pdo): array
{
    $rows = $pdo->query('SELECT i.id, i.invoice_number, i.doc_type, i.invoice_date, i.due_date, i.status, i.total,
                                c.name AS customer_name
                         FROM invoices i JOIN customers c ON c.id = i.customer_id
                         ORDER BY i.invoice_number DESC')->fetchAll();
    return array_map(fn($r) => [
        'id' => (int)$r['id'],
        'invoiceNumber' => (int)$r['invoice_number'],
        'docType' => $r['doc_type'],
        'invoiceDate' => $r['invoice_date'],
        'dueDate' => $r['due_date'],
        'status' => $r['status'],
        'total' => (float)$r['total'],
        'customerName' => $r['customer_name'],
    ], $rows);
}

function getInvoice(PDO $pdo, int $id): array
{
    $st = $pdo->prepare('SELECT * FROM invoices WHERE id = ?');
    $st->execute([$id]);
    $r = $st->fetch();
    if (!$r) fail('Invoice not found.', 404);

    $items = $pdo->prepare('SELECT sku, description, quantity, unit_price, line_total
                            FROM invoice_items WHERE invoice_id = ? ORDER BY line_no');
    $items->execute([$id]);

    return [
        'id' => (int)$r['id'],
        'invoiceNumber' => (int)$r['invoice_number'],
        'docType' => $r['doc_type'],
        'customerId' => (int)$r['customer_id'],
        'customer' => getCustomer($pdo, (int)$r['customer_id']),
        'poNumber' => $r['po_number'] ?? '',
        'invoiceDate' => $r['invoice_date'],
        'dueDate' => $r['due_date'] ?? '',
        'terms' => $r['terms'] ?? '',
        'status' => $r['status'],
        'taxRate' => (float)$r['tax_rate'],
        'shipping' => (float)$r['shipping'],
        'subtotal' => (float)$r['subtotal'],
        'taxAmount' => (float)$r['tax_amount'],
        'total' => (float)$r['total'],
        'notes' => $r['notes'] ?? '',
        'shipSame' => (bool)$r['ship_same'],
        'shipName' => $r['ship_name'] ?? '',
        'shipAddress' => $r['ship_address'] ?? '',
        'shipVia' => $r['ship_via'] ?? '',
        'items' => array_map(fn($i) => [
            'sku' => $i['sku'] ?? '',
            'description' => $i['description'],
            'quantity' => (float)$i['quantity'],
            'unitPrice' => (float)$i['unit_price'],
            'lineTotal' => (float)$i['line_total'],
        ], $items->fetchAll()),
    ];
}

/** Writes one invoice. Caller owns the transaction. Returns the invoice id. */
function writeInvoice(PDO $pdo, array $b): int
{
    $number = (int)($b['invoiceNumber'] ?? 0);
    if ($number < 1) fail('Invoice number must be a whole number, 1 or more.');
    $date = validDate($b['invoiceDate'] ?? null) ?? fail('Invoice date is required.');
    $status = $b['status'] ?? 'draft';
    if (!in_array($status, STATUSES, true)) fail('Invalid status.');
    $docType = $b['docType'] ?? 'invoice';
    if (!in_array($docType, DOC_TYPES, true)) fail('Invalid document type.');
    if (!is_array($b['customer'] ?? null)) fail('Customer is required.');

    $customerId = upsertCustomer($pdo, $b['customer']);

    // Totals are always worked out here, so the stored numbers add up.
    $lines = [];
    $subtotal = 0.0;
    foreach (($b['items'] ?? []) as $it) {
        $sku = str($it['sku'] ?? null, 50);
        $desc = str($it['description'] ?? null, 500);
        $qty = round((float)($it['quantity'] ?? 0), 2);
        $price = money($it['unitPrice'] ?? 0);
        if ($sku === null && $desc === null && $price == 0.0) continue; // blank line
        $lineTotal = money($qty * $price);
        $subtotal += $lineTotal;
        $lines[] = [$sku, $desc ?? '', $qty, $price, $lineTotal];
    }
    $subtotal = money($subtotal);
    $taxRate = max(0, round((float)($b['taxRate'] ?? 0), 3));
    $taxAmount = money($subtotal * $taxRate / 100);
    $shipping = money($b['shipping'] ?? 0);
    $total = money($subtotal + $taxAmount + $shipping);

    $id = (int)($b['id'] ?? 0);
    $st = $pdo->prepare('SELECT id FROM invoices WHERE invoice_number = ?');
    $st->execute([$number]);
    $owner = (int)($st->fetchColumn() ?: 0);
    if ($owner && $owner !== $id) fail("Number $number is already used. Open it from Saved invoices, or use another number.", 409);

    $vals = [
        $number, $docType, $customerId, str($b['poNumber'] ?? null, 100), $date, validDate($b['dueDate'] ?? null),
        str($b['terms'] ?? null, 50), $status, $taxRate, $shipping, $subtotal, $taxAmount, $total,
        str($b['notes'] ?? null),
        empty($b['shipSame']) ? 0 : 1, str($b['shipName'] ?? null, 200), str($b['shipAddress'] ?? null),
        str($b['shipVia'] ?? null, 100),
    ];
    $cols = 'invoice_number=?, doc_type=?, customer_id=?, po_number=?, invoice_date=?, due_date=?, terms=?, status=?,
             tax_rate=?, shipping=?, subtotal=?, tax_amount=?, total=?, notes=?,
             ship_same=?, ship_name=?, ship_address=?, ship_via=?';

    if ($id > 0) {
        $chk = $pdo->prepare('SELECT id FROM invoices WHERE id = ?');
        $chk->execute([$id]);
        if (!$chk->fetchColumn()) fail('Invoice not found. It may have been deleted.', 404);
        $pdo->prepare("UPDATE invoices SET $cols WHERE id = ?")->execute([...$vals, $id]);
        $pdo->prepare('DELETE FROM invoice_items WHERE invoice_id = ?')->execute([$id]);
    } else {
        $pdo->prepare("INSERT INTO invoices SET $cols")->execute($vals);
        $id = (int)$pdo->lastInsertId();
    }

    $ins = $pdo->prepare('INSERT INTO invoice_items (invoice_id, line_no, sku, description, quantity, unit_price, line_total)
                          VALUES (?,?,?,?,?,?,?)');
    foreach ($lines as $n => $l) $ins->execute([$id, $n + 1, ...$l]);

    bumpInvoiceNumber($pdo, $number);
    return $id;
}

function saveInvoice(PDO $pdo, array $b): array
{
    $pdo->beginTransaction();
    try {
        $id = writeInvoice($pdo, $b);
        $pdo->commit();
    } catch (Throwable $e) {
        $pdo->rollBack();
        throw $e;
    }
    return getInvoice($pdo, $id);
}

function deleteInvoice(PDO $pdo, int $id): array
{
    $pdo->prepare('DELETE FROM invoices WHERE id = ?')->execute([$id]); // items cascade
    return ['deleted' => $id];
}

/* ---------- import / export ---------- */
function importAll(PDO $pdo, array $b): array
{
    $result = ['customers' => 0, 'invoices' => 0, 'skipped' => []];
    $pdo->beginTransaction();
    try {
        foreach (($b['customers'] ?? []) as $c) {
            if (str($c['name'] ?? null) === null) continue;
            unset($c['id']); // ids from another database mean nothing here; match by name
            upsertCustomer($pdo, $c);
            $result['customers']++;
        }
        $exists = $pdo->prepare('SELECT 1 FROM invoices WHERE invoice_number = ?');
        foreach (($b['invoices'] ?? []) as $inv) {
            $exists->execute([(int)($inv['invoiceNumber'] ?? 0)]);
            if ($exists->fetchColumn()) {
                $result['skipped'][] = (int)$inv['invoiceNumber'];
                continue;
            }
            unset($inv['id'], $inv['customerId']);
            if (is_array($inv['customer'] ?? null)) unset($inv['customer']['id']);
            writeInvoice($pdo, $inv);
            $result['invoices']++;
        }
        if (is_array($b['settings'] ?? null)) {
            // Keep the higher invoice counter; fill in business details only where empty.
            $cur = getSettings($pdo);
            $s = [];
            foreach (SETTING_KEYS as $k) {
                if (!isset($b['settings'][$k])) continue;
                if ($k === 'next_invoice_number') {
                    $s[$k] = max((int)($cur[$k] ?? 0), (int)$b['settings'][$k]);
                } elseif (($cur[$k] ?? '') === '') {
                    $s[$k] = $b['settings'][$k];
                }
            }
            saveSettings($pdo, $s);
        }
        $pdo->commit();
    } catch (Throwable $e) {
        $pdo->rollBack();
        throw $e;
    }
    return $result;
}

function exportAll(PDO $pdo): array
{
    $ids = $pdo->query('SELECT id FROM invoices ORDER BY invoice_number')->fetchAll(PDO::FETCH_COLUMN);
    return [
        'app' => 'cgcc-invoice',
        'version' => 2,
        'exportedAt' => gmdate('c'),
        'settings' => getSettings($pdo),
        'customers' => listCustomers($pdo),
        'invoices' => array_map(fn($id) => getInvoice($pdo, (int)$id), $ids),
    ];
}
