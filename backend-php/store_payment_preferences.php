<?php
declare(strict_types=1);
require_once __DIR__ . '/database.php';
require_once __DIR__ . '/StorePaymentPreferences.php';
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
try {
    if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'GET') {
        http_response_code(405);
        echo json_encode(['success' => false, 'message' => 'Method not allowed.']);
        exit;
    }
    $raw = (string) ($_GET['store_ids'] ?? '');
    if (!preg_match('/^\d+(,\d+){0,99}$/', $raw)) {
        http_response_code(400);
        echo json_encode(['success' => false, 'message' => 'Invalid stores.']);
        exit;
    }
    $db = Database::connect();
    $stores = StorePaymentPreferences::forStores($db, explode(',', $raw));
    if (!isset($_GET['product_ids'])) {
        echo json_encode(['success' => true, 'data' => $stores]);
        exit;
    }
    $productsRaw = (string) $_GET['product_ids'];
    if (!preg_match('/^\d+(,\d+){0,99}$/', $productsRaw)) {
        http_response_code(400);
        echo json_encode(['success' => false, 'message' => 'Invalid products.']);
        exit;
    }
    echo json_encode(['success' => true, 'data' => [
        'stores' => $stores,
        'products' => StorePaymentPreferences::forProducts($db, explode(',', $productsRaw)),
    ]]);
} catch (Throwable $error) {
    error_log('Store payment preferences: ' . $error->getMessage());
    http_response_code(503);
    echo json_encode(['success' => false, 'message' => 'Payment options are temporarily unavailable.']);
}
