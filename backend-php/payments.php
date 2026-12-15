<?php
declare(strict_types=1);

ini_set('display_errors', '0');
ini_set('log_errors', '1');

require_once __DIR__ . '/database.php';
require_once __DIR__ . '/Auth.php';

require_once __DIR__ . '/PaymentManagement.php';

function paymentRespond(int $status, array $body): never
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode($body, JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE);
    exit;
}

try {
    $sessions = new SessionManager();
    $sessions->start();
    $userId = filter_var($_SESSION['user_id'] ?? null, FILTER_VALIDATE_INT);
    if ($userId === false || $userId === null || $userId <= 0) {
        throw new PaymentManagementException(401, 'Please log in first.');
    }

    $database = Database::connect();
    Database::ensureFinancialTables($database);
    $service = new PaymentManagement($database);
    $user = $service->user((int) $userId);
    $method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

    if ($method === 'GET') {
        $action = trim((string) ($_GET['action'] ?? 'history'));
        if ($action === 'history' && in_array($user['role'], ['customer', 'seller'], true)) {
            paymentRespond(200, ['success' => true, 'data' => $service->history($user['id'])]);
        }
        if (in_array($action, ['earnings', 'seller_finance'], true) && $user['role'] === 'seller') {
            $storeQuery = $database->prepare('SELECT id FROM stores WHERE owner_id = :owner_id LIMIT 1');
            $storeQuery->execute(['owner_id' => $user['id']]);
            $storeId = $storeQuery->fetchColumn();
            if ($action === 'seller_finance') {
                paymentRespond(200, ['success' => true, 'data' => $service->sellerFinance($storeId === false ? -1 : (int) $storeId)]);
            }
            if ($storeId === false) {
                paymentRespond(200, ['success' => true, 'data' => $service->earnings(-1)]);
            }
            paymentRespond(200, ['success' => true, 'data' => $service->earnings((int) $storeId)]);
        }
        if (in_array($user['role'], ['admin'], true)) {
            if ($action === 'sales_trend') {
                paymentRespond(200, ['success' => true, 'data' => $service->salesTrend()]);
            }
            if ($action === 'payments') {
                paymentRespond(200, ['success' => true, 'data' => $service->adminPayments($_GET)]);
            }
            if ($action === 'refunds') {
                paymentRespond(200, ['success' => true, 'data' => $service->refunds($user['id'], true)]);
            }
            if ($action === 'summary') {
                paymentRespond(200, ['success' => true, 'data' => $service->summary($_GET)]);
            }
        }
        if ($action === 'refunds' && in_array($user['role'], ['customer', 'seller'], true)) {
            paymentRespond(200, ['success' => true, 'data' => $service->refunds($user['id'], false)]);
        }
        throw new PaymentManagementException(403, 'You are not allowed to view this financial information.');
    }

    if ($method !== 'POST') {
        header('Allow: GET, POST');
        throw new PaymentManagementException(405, 'Method not allowed.');
    }
    $input = json_decode(file_get_contents('php://input') ?: '', true);
    if (!is_array($input)) {
        throw new PaymentManagementException(400, 'Send a valid JSON request.');
    }
    $action = trim((string) ($input['action'] ?? ''));
    if ($action === 'request_refund' && in_array($user['role'], ['customer', 'seller'], true)) {
        paymentRespond(201, [
            'success' => true,
            'data' => $service->requestRefund($user['id'], $input),
        ]);
    }
    if ($user['role'] === 'admin' && $action === 'verify_payment') {
        $paymentId = filter_var($input['payment_id'] ?? null, FILTER_VALIDATE_INT);
        if ($paymentId === false || $paymentId === null || $paymentId <= 0) {
            throw new PaymentManagementException(422, 'A valid payment ID is required.');
        }
        paymentRespond(200, [
            'success' => true,
            'data' => $service->verify((int) $paymentId, $user['id'], $input),
        ]);
    }
    if ($user['role'] === 'admin' && $action === 'review_refund') {
        $refundId = filter_var($input['refund_id'] ?? null, FILTER_VALIDATE_INT);
        if ($refundId === false || $refundId === null || $refundId <= 0) {
            throw new PaymentManagementException(422, 'A valid refund ID is required.');
        }
        paymentRespond(200, [
            'success' => true,
            'data' => $service->reviewRefund((int) $refundId, $user['id'], $input),
        ]);
    }
    throw new PaymentManagementException(403, 'You are not allowed to perform this financial action.');
} catch (PaymentManagementException $error) {
    paymentRespond($error->httpStatus, ['success' => false, 'message' => $error->getMessage()]);
} catch (PDOException $error) {
    error_log('[payments] ' . $error->getMessage());
    paymentRespond(500, ['success' => false, 'message' => 'The payment service is temporarily unavailable.']);
} catch (Throwable $error) {
    error_log('[payments] ' . $error->getMessage());
    paymentRespond(500, ['success' => false, 'message' => 'The payment request could not be completed.']);
}
