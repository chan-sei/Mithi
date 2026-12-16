<?php
declare(strict_types=1);

final class WalletPaymentPending extends RuntimeException {}

final class OrderPaymentGuard
{
    /** Call inside a transaction after locking the order row. */
    public static function requireFulfillable(PDO $db, array $order): void
    {
        $query = $db->prepare('SELECT method FROM payments WHERE order_id = ? ORDER BY id DESC LIMIT 1');
        $query->execute([(int) $order['id']]);
        $method = strtolower(trim((string) ($query->fetchColumn() ?: '')));
        $status = strtolower(trim((string) ($order['payment_status'] ?? '')));
        if (in_array($method, ['gcash', 'maya'], true) && $status !== 'paid') {
            throw new WalletPaymentPending('This e-wallet order is on hold until the payment is marked paid.');
        }
    }
}
