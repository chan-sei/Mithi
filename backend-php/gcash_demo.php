<?php
declare(strict_types=1);
require_once __DIR__ . '/database.php';
require_once __DIR__ . '/Auth.php';
require_once __DIR__ . '/gcash_demo_config.php';

function walletDemoReply(int $status, array $body): never
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode($body);
    exit;
}

try {
    if (!gcashDemoEnabled()) walletDemoReply(404, ['success' => false, 'message' => 'Demo payments are unavailable.']);
    (new SessionManager())->start();
    $userId = filter_var($_SESSION['user_id'] ?? null, FILTER_VALIDATE_INT);
    if (!$userId) walletDemoReply(401, ['success' => false, 'message' => 'Please log in.']);
    $db = Database::connect();
    $userQuery = $db->prepare('SELECT role, status FROM users WHERE id = ? LIMIT 1');
    $userQuery->execute([$userId]);
    $user = $userQuery->fetch();
    if (!$user || !in_array(strtolower((string) $user['role']), ['customer', 'seller'], true) || strtolower((string) $user['status']) !== 'active') {
        walletDemoReply(403, ['success' => false, 'message' => 'Only active customer or seller accounts can use demo payments.']);
    }
    $method = $_SERVER['REQUEST_METHOD'] ?? '';
    if (!in_array($method, ['GET', 'POST'], true)) walletDemoReply(405, ['success' => false, 'message' => 'Method not allowed.']);
    $input = $method === 'GET' ? $_GET : json_decode(file_get_contents('php://input') ?: '', true);
    if (!is_array($input)) walletDemoReply(400, ['success' => false, 'message' => 'Invalid request.']);
    $orderId = filter_var($input['order_id'] ?? null, FILTER_VALIDATE_INT);
    if (!$orderId || $orderId < 1) walletDemoReply(400, ['success' => false, 'message' => 'Invalid order.']);

    $db->beginTransaction();
    $query = $db->prepare('SELECT id, order_no, total, payment_status, status FROM orders WHERE id = ? AND user_id = ? FOR UPDATE');
    $query->execute([$orderId, $userId]);
    $order = $query->fetch();
    if (!$order) { $db->rollBack(); walletDemoReply(404, ['success' => false, 'message' => 'Order not found.']); }
    $query = $db->prepare("SELECT p.id, p.status, p.method FROM payments p WHERE p.order_id = ? AND p.method IN ('gcash','maya') AND EXISTS (SELECT 1 FROM gcash_demo_attempts a WHERE a.payment_id = p.id AND a.order_id = p.order_id) ORDER BY p.id DESC LIMIT 1 FOR UPDATE");
    $query->execute([$orderId]);
    $payment = $query->fetch();
    if (!$payment) { $db->rollBack(); walletDemoReply(404, ['success' => false, 'message' => 'Demo payment not found.']); }
    $attemptQuery = $db->prepare('SELECT id, reference_no, status, created_at, resolved_at FROM gcash_demo_attempts WHERE order_id = ? AND payment_id = ? ORDER BY id DESC LIMIT 1 FOR UPDATE');
    $attemptQuery->execute([$orderId, $payment['id']]);
    $attempt = $attemptQuery->fetch();
    $action = $method === 'GET' ? 'view' : (string) ($input['action'] ?? '');
    if ($action === 'retry') {
        if (!$attempt || $attempt['status'] !== 'failed' || $order['status'] === 'cancelled' || $order['payment_status'] === 'paid' || $payment['status'] === 'paid') {
            $db->rollBack(); walletDemoReply(409, ['success' => false, 'message' => 'This payment cannot be retried.']);
        }
        $reference = 'MTH-' . ($payment['method'] === 'maya' ? 'MY' : 'GC') . '-' . gmdate('Y') . '-' . strtoupper(bin2hex(random_bytes(8)));
        $db->prepare("INSERT INTO gcash_demo_attempts (order_id, payment_id, user_id, reference_no, status) VALUES (?, ?, ?, ?, 'pending')")->execute([$orderId, $payment['id'], $userId, $reference]);
        $db->prepare("UPDATE payments SET status = 'pending', reference_no = ? WHERE id = ?")->execute([$reference, $payment['id']]);
        $db->prepare("UPDATE orders SET payment_status = 'pending' WHERE id = ?")->execute([$orderId]);
    } elseif (in_array($action, ['success', 'fail'], true)) {
        $attemptId = filter_var($input['attempt_id'] ?? null, FILTER_VALIDATE_INT);
        if (!$attempt || !$attemptId || (int) $attempt['id'] !== (int) $attemptId || $attempt['status'] !== 'pending' || $payment['status'] !== 'pending' || $order['payment_status'] === 'paid' || $order['status'] === 'cancelled') {
            $db->rollBack(); walletDemoReply(409, ['success' => false, 'message' => 'This payment cannot be verified again.']);
        }
        $status = $action === 'success' ? 'paid' : 'failed';
        $db->prepare('UPDATE gcash_demo_attempts SET status = ?, resolved_at = NOW() WHERE id = ?')->execute([$status, $attemptId]);
        $db->prepare('UPDATE payments SET status = ?, paid_at = ' . ($status === 'paid' ? 'NOW()' : 'NULL') . ', reference_no = ? WHERE id = ?')->execute([$status, $attempt['reference_no'], $payment['id']]);
        $db->prepare('UPDATE orders SET payment_status = ? WHERE id = ?')->execute([$status, $orderId]);
    } elseif ($action !== 'view') {
        $db->rollBack(); walletDemoReply(400, ['success' => false, 'message' => 'Invalid action.']);
    }
    $attemptQuery->execute([$orderId, $payment['id']]);
    $attempt = $attemptQuery->fetch();
    $db->commit();
    walletDemoReply(200, ['success' => true, 'data' => ['order_id' => (int) $orderId, 'order_no' => $order['order_no'], 'amount' => (float) $order['total'], 'method' => $payment['method'], 'attempt' => $attempt ?: null]]);
} catch (Throwable $error) {
    if (isset($db) && $db->inTransaction()) $db->rollBack();
    error_log('Wallet demo: ' . $error->getMessage());
    walletDemoReply(500, ['success' => false, 'message' => 'Demo payment is unavailable. Check the database migration and server configuration.']);
}
