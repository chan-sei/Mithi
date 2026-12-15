<?php
declare(strict_types=1);

ini_set('display_errors', '0');
ini_set('log_errors', '1');

require_once __DIR__ . '/database.php';
require_once __DIR__ . '/Auth.php';

final class PaymentManagementException extends RuntimeException
{
    public function __construct(public readonly int $httpStatus, string $message)
    {
        parent::__construct($message);
    }
}

final class PaymentManagement
{
    private const COMMISSION_RATE = 0.10;

    public function __construct(private PDO $database)
    {
    }

    public function user(int $userId): array
    {
        $query = $this->database->prepare(
            'SELECT id, role, status FROM users WHERE id = :id LIMIT 1'
        );
        $query->execute(['id' => $userId]);
        $user = $query->fetch(PDO::FETCH_ASSOC);
        if ($user === false || strtolower((string) $user['status']) !== 'active') {
            throw new PaymentManagementException(401, 'Please log in first.');
        }

        return [
            'id' => (int) $user['id'],
            'role' => strtolower((string) $user['role']),
        ];
    }

    public function history(int $userId): array
    {
        $query = $this->database->prepare("
            SELECT p.id AS payment_id, p.order_id, o.order_no, p.method, p.amount,
                   p.status, p.reference_no, p.paid_at, o.status AS order_status,
                   o.created_at AS created_at
            FROM payments p
            INNER JOIN orders o ON o.id = p.order_id
            WHERE o.user_id = :user_id
            ORDER BY p.id DESC
            LIMIT 200
        ");
        $query->execute(['user_id' => $userId]);
        $payments = $query->fetchAll(PDO::FETCH_ASSOC);
        if ($payments === []) {
            return [];
        }

        $paymentIds = array_map(static fn(array $payment): int => (int) $payment['payment_id'], $payments);
        $refunds = $this->refundsForPayments($paymentIds);
        foreach ($payments as &$payment) {
            $payment['payment_id'] = (int) $payment['payment_id'];
            $payment['order_id'] = (int) $payment['order_id'];
            $payment['amount'] = (float) $payment['amount'];
            $payment['refunds'] = $refunds[$payment['payment_id']] ?? [];
        }
        unset($payment);

        return $payments;
    }

    public function salesTrend(): array
    {
        $query = $this->database->query("
            SELECT DATE(o.created_at) AS sales_date, p.status AS payment_status,
                   COUNT(*) AS payment_count, COALESCE(SUM(p.amount), 0) AS total
            FROM payments p
            INNER JOIN orders o ON o.id = p.order_id
            GROUP BY DATE(o.created_at), p.status
            ORDER BY sales_date ASC
        ");
        return array_map(static fn(array $row): array => [
            'date' => $row['sales_date'],
            'status' => $row['payment_status'],
            'payment_count' => (int) $row['payment_count'],
            'total' => (float) $row['total'],
        ], $query->fetchAll(PDO::FETCH_ASSOC));
    }

    public function adminPayments(array $input): array
    {
        $where = [];
        $parameters = [];
        $statusInput = $input['status'] ?? '';
        if (!is_string($statusInput)) {
            throw new PaymentManagementException(422, 'Invalid payment status filter.');
        }
        $status = strtolower(trim($statusInput));
        if ($status !== '' && !in_array($status, ['pending', 'paid', 'failed', 'refunded', 'cancelled'], true)) {
            throw new PaymentManagementException(422, 'Invalid payment status filter.');
        }
        if ($status !== '') {
            $where[] = 'p.status = :status';
            $parameters['status'] = $status;
        }
        foreach (['date_from' => '>=', 'date_to' => '<'] as $field => $operator) {
            $dateInput = $input[$field] ?? '';
            if (!is_string($dateInput)) {
                throw new PaymentManagementException(422, 'Enter valid report dates.');
            }
            $date = trim($dateInput);
            if ($date === '') {
                continue;
            }
            $parsed = DateTimeImmutable::createFromFormat('!Y-m-d', $date);
            if ($parsed === false || $parsed->format('Y-m-d') !== $date) {
                throw new PaymentManagementException(422, 'Enter valid report dates.');
            }
            $where[] = 'o.created_at ' . $operator . ' :' . $field;
            $parameters[$field] = $field === 'date_to'
                ? $parsed->modify('+1 day')->format('Y-m-d')
                : $parsed->format('Y-m-d');
        }
        $whereSql = $where === [] ? '' : 'WHERE ' . implode(' AND ', $where);
        $query = $this->database->prepare("
            SELECT p.id AS payment_id, p.order_id, o.order_no, p.method, p.amount,
                   p.status, p.reference_no, p.paid_at, p.verified_at, p.failure_reason,
                   EXISTS (SELECT 1 FROM payment_verifications pv WHERE pv.payment_id = p.id AND pv.new_status = 'paid') AS admin_verified,
                   o.status AS order_status, u.id AS customer_id, TRIM(CONCAT_WS(' ', u.first_name, u.last_name)) AS customer_name,
                   u.email AS customer_email, o.created_at AS created_at
            FROM payments p
            INNER JOIN orders o ON o.id = p.order_id
            INNER JOIN users u ON u.id = o.user_id
            {$whereSql}
            ORDER BY p.id DESC
            LIMIT 500
        ");
        $query->execute($parameters);

        return array_map(static function (array $payment): array {
            $payment['payment_id'] = (int) $payment['payment_id'];
            $payment['order_id'] = (int) $payment['order_id'];
            $payment['amount'] = (float) $payment['amount'];
            return $payment;
        }, $query->fetchAll(PDO::FETCH_ASSOC));
    }

    public function refunds(int $userId, bool $admin): array
    {
        $sql = "
            SELECT r.id, r.payment_id, r.order_id, o.order_no, r.user_id,
                   TRIM(CONCAT_WS(' ', u.first_name, u.last_name)) AS customer_name, r.amount, r.reason, r.status,
                   r.admin_notes, r.provider_reference, r.requested_at, r.reviewed_at
            FROM refund_requests r
            INNER JOIN orders o ON o.id = r.order_id
            INNER JOIN users u ON u.id = r.user_id
        ";
        if (!$admin) {
            $sql .= ' WHERE r.user_id = :user_id';
        }
        $sql .= ' ORDER BY r.requested_at DESC, r.id DESC LIMIT 500';
        $query = $this->database->prepare($sql);
        $query->execute($admin ? [] : ['user_id' => $userId]);

        return array_map(static function (array $refund): array {
            $refund['id'] = (int) $refund['id'];
            $refund['payment_id'] = (int) $refund['payment_id'];
            $refund['order_id'] = (int) $refund['order_id'];
            $refund['user_id'] = (int) $refund['user_id'];
            $refund['amount'] = (float) $refund['amount'];
            return $refund;
        }, $query->fetchAll(PDO::FETCH_ASSOC));
    }

    public function summary(array $input): array
    {
        $paymentQuery = $this->database->query("
            SELECT COUNT(*) AS payment_count,
                   COALESCE(SUM(status = 'pending'), 0) AS pending_count,
                   COALESCE(SUM(CASE WHEN status = 'paid' THEN amount ELSE 0 END), 0) AS paid_amount,
                   COALESCE(SUM(status = 'failed'), 0) AS failed_count,
                   COALESCE(SUM(status = 'refunded'), 0) AS refunded_count
            FROM payments
        ");
        $summary = $paymentQuery->fetch(PDO::FETCH_ASSOC) ?: [];
        $refundQuery = $this->database->query("
            SELECT COALESCE(SUM(amount), 0)
            FROM refund_requests
            WHERE status = 'completed'
        ");

        return [
            'payment_count' => (int) ($summary['payment_count'] ?? 0),
            'pending_count' => (int) ($summary['pending_count'] ?? 0),
            'paid_amount' => round((float) ($summary['paid_amount'] ?? 0), 2),
            'failed_count' => (int) ($summary['failed_count'] ?? 0),
            'refunded_count' => (int) ($summary['refunded_count'] ?? 0),
            'refunded_amount' => round((float) $refundQuery->fetchColumn(), 2),
            'commission_amount' => $this->earnings(null)['commission_total'],
        ];
    }

    public function sellerFinance(int $storeId): array
    {
        $query = $this->database->prepare("
            SELECT o.id, o.order_no, o.created_at, o.status, o.payment_status, o.ship_name,
                   pay.method, COALESCE(pay.reference_no, pay.reference) AS payment_reference,
                   o.subtotal, o.discount, o.total, SUM(oi.subtotal) AS shop_subtotal,
                   COALESCE(r.completed_refunds, 0) AS completed_refunds
            FROM orders o
            JOIN order_items oi ON oi.order_id = o.id
            JOIN products pr ON pr.id = oi.product_id AND pr.store_id = :store_id
            LEFT JOIN payments pay ON pay.id = (SELECT MAX(p2.id) FROM payments p2 WHERE p2.order_id = o.id)
            LEFT JOIN (SELECT order_id, SUM(amount) AS completed_refunds
                       FROM refund_requests WHERE status = 'completed' GROUP BY order_id) r ON r.order_id = o.id
            GROUP BY o.id, o.order_no, o.created_at, o.status, o.payment_status, o.ship_name, pay.method, pay.reference_no, pay.reference,
                     o.subtotal, o.discount, o.total, r.completed_refunds
            ORDER BY o.created_at DESC, o.id DESC
        ");
        $query->execute(['store_id' => $storeId]);
        $summary = ['paid_sales' => 0.0, 'pending_sales' => 0.0, 'refunds' => 0.0, 'commission' => 0.0, 'income' => 0.0, 'monthly_income' => 0.0, 'orders' => []];
        $month = gmdate('Y-m');
        foreach ($query->fetchAll(PDO::FETCH_ASSOC) as $row) {
            $subtotal = (float) $row['subtotal'];
            $shopSubtotal = (float) $row['shop_subtotal'];
            $shopSales = max(0.0, round($shopSubtotal - ($subtotal > 0 ? (float) $row['discount'] * $shopSubtotal / $subtotal : 0), 2));
            $orderTotal = (float) $row['total'];
            $refund = min($shopSales, round($orderTotal > 0 ? (float) $row['completed_refunds'] * $shopSales / $orderTotal : 0, 2));
            $paymentStatus = (string) $row['payment_status'];
            $orderStatus = (string) $row['status'];
            $isPaid = in_array($paymentStatus, ['paid', 'refunded'], true);
            $eligible = $isPaid && $orderStatus === 'delivered';
            $netSales = max(0.0, $shopSales - $refund);
            $commission = $eligible ? round($netSales * self::COMMISSION_RATE, 2) : 0.0;
            $income = $eligible ? round($netSales - $commission, 2) : 0.0;
            if ($isPaid) $summary['paid_sales'] += $shopSales;
            if (in_array($paymentStatus, ['pending', 'unpaid'], true) && $orderStatus !== 'cancelled') $summary['pending_sales'] += $shopSales;
            $summary['refunds'] += $refund;
            $summary['commission'] += $commission;
            $summary['income'] += $income;
            if (substr((string) $row['created_at'], 0, 7) === $month) $summary['monthly_income'] += $income;
            $summary['orders'][] = ['order_no' => $row['order_no'], 'created_at' => $row['created_at'], 'payment_status' => $paymentStatus, 'order_status' => $orderStatus, 'customer_name' => $row['ship_name'], 'method' => $row['method'], 'reference' => $row['payment_reference'], 'sales' => $shopSales, 'refund' => $refund, 'commission' => $commission, 'income' => $income];
        }
        $refundQuery = $this->database->prepare("
            SELECT r.id, r.order_id, r.status, r.reason, r.amount, r.requested_at,
                   o.order_no, o.ship_name, o.subtotal, o.discount, o.total,
                   SUM(oi.subtotal) AS shop_subtotal
            FROM refund_requests r
            JOIN orders o ON o.id = r.order_id
            JOIN order_items oi ON oi.order_id = o.id
            JOIN products pr ON pr.id = oi.product_id AND pr.store_id = :store_id
            GROUP BY r.id, r.order_id, r.status, r.reason, r.amount, r.requested_at,
                     o.order_no, o.ship_name, o.subtotal, o.discount, o.total
            ORDER BY r.requested_at DESC, r.id DESC
        ");
        $refundQuery->execute(['store_id' => $storeId]);
        $summary['refund_records'] = [];
        foreach ($refundQuery->fetchAll(PDO::FETCH_ASSOC) as $row) {
            $subtotal = (float) $row['subtotal'];
            $shopSubtotal = (float) $row['shop_subtotal'];
            $shopSales = max(0.0, $shopSubtotal - ($subtotal > 0 ? (float) $row['discount'] * $shopSubtotal / $subtotal : 0));
            $share = (float) $row['total'] > 0 ? min($shopSales, round((float) $row['amount'] * $shopSales / (float) $row['total'], 2)) : 0.0;
            $summary['refund_records'][] = ['id' => (int) $row['id'], 'order_no' => $row['order_no'], 'customer_name' => $row['ship_name'], 'status' => $row['status'], 'reason' => $row['reason'], 'requested_at' => $row['requested_at'], 'amount' => $share];
        }
        foreach (['paid_sales', 'pending_sales', 'refunds', 'commission', 'income', 'monthly_income'] as $key) $summary[$key] = round($summary[$key], 2);
        return $summary;
    }

    public function earnings(?int $storeId): array
    {
        $parameters = [];
        $storeFilter = '';
        if ($storeId !== null) {
            $storeFilter = ' AND s.id = :store_id';
            $parameters['store_id'] = $storeId;
        }
        $query = $this->database->prepare("
            SELECT o.id AS order_id, o.order_no, o.subtotal, o.discount,
                   o.created_at, s.id AS store_id, s.name AS store_name,
                   SUM(oi.subtotal) AS item_subtotal
            FROM orders o
            INNER JOIN payments p ON p.order_id = o.id AND p.status = 'paid'
            INNER JOIN order_items oi ON oi.order_id = o.id
            INNER JOIN products pr ON pr.id = oi.product_id
            INNER JOIN stores s ON s.id = pr.store_id
            WHERE o.status = 'delivered'{$storeFilter}
            GROUP BY o.id, o.order_no, o.subtotal, o.discount, o.created_at, s.id, s.name
            ORDER BY o.created_at DESC, o.id DESC
            LIMIT 1000
        ");
        $query->execute($parameters);
        $sales = $query->fetchAll(PDO::FETCH_ASSOC);
        if ($sales === []) {
            return [
                'commission_rate' => self::COMMISSION_RATE,
                'item_sales_total' => 0.0,
                'commission_total' => 0.0,
                'refund_total' => 0.0,
                'earnings_total' => 0.0,
                'sales' => [],
            ];
        }

        $orderIds = array_values(array_unique(array_map(
            static fn(array $sale): int => (int) $sale['order_id'],
            $sales
        )));
        $refundMap = $this->completedRefundTotals($orderIds);
        $orderMerchandiseTotals = [];
        foreach ($sales as $sale) {
            $id = (int) $sale['order_id'];
            $orderMerchandiseTotals[$id] = ($orderMerchandiseTotals[$id] ?? 0.0) + (float) $sale['item_subtotal'];
        }

        $report = [
            'commission_rate' => self::COMMISSION_RATE,
            'item_sales_total' => 0.0,
            'commission_total' => 0.0,
            'refund_total' => 0.0,
            'earnings_total' => 0.0,
            'sales' => [],
        ];
        foreach ($sales as $sale) {
            $orderId = (int) $sale['order_id'];
            $orderSubtotal = (float) $sale['subtotal'];
            $itemSubtotal = (float) $sale['item_subtotal'];
            $discount = $orderSubtotal > 0
                ? round((float) $sale['discount'] * $itemSubtotal / $orderSubtotal, 2)
                : 0.0;
            $discountedSales = max(0.0, $itemSubtotal - $discount);
            $commission = round($discountedSales * self::COMMISSION_RATE, 2);
            $orderSales = $orderMerchandiseTotals[$orderId] ?? 0.0;
            $refundShare = $orderSales > 0
                ? round(($refundMap[$orderId] ?? 0.0) * $discountedSales / max(0.01, $orderSales - (float) $sale['discount']), 2)
                : 0.0;
            $refundShare = min($refundShare, $discountedSales);
            $sellerRefund = round($refundShare * (1 - self::COMMISSION_RATE), 2);
            $earnings = max(0.0, $discountedSales - $commission - $sellerRefund);
            $netCommission = max(0.0, $commission - round($refundShare * self::COMMISSION_RATE, 2));
            $report['item_sales_total'] += $discountedSales;
            $report['commission_total'] += $netCommission;
            $report['refund_total'] += $refundShare;
            $report['earnings_total'] += $earnings;
            $report['sales'][] = [
                'order_id' => $orderId,
                'order_no' => $sale['order_no'],
                'store_id' => (int) $sale['store_id'],
                'store_name' => $sale['store_name'],
                'sale_amount' => round($discountedSales, 2),
                'commission_amount' => round($netCommission, 2),
                'refund_amount' => round($refundShare, 2),
                'seller_earnings' => round($earnings, 2),
                'created_at' => $sale['created_at'],
            ];
        }
        foreach (['item_sales_total', 'commission_total', 'refund_total', 'earnings_total'] as $key) {
            $report[$key] = round($report[$key], 2);
        }

        return $report;
    }

    public function verify(int $paymentId, int $adminId, array $input): array
    {
        $status = strtolower(trim((string) ($input['status'] ?? '')));
        if (!in_array($status, ['paid', 'failed'], true)) {
            throw new PaymentManagementException(422, 'Choose paid or failed as the verification result.');
        }
        $notesInput = $input['notes'] ?? '';
        if (!is_string($notesInput)) {
            throw new PaymentManagementException(422, 'Verification notes must be text.');
        }
        $notes = trim($notesInput);
        if (strlen($notes) > 500) {
            throw new PaymentManagementException(422, 'Verification notes must be 500 characters or fewer.');
        }

        return $this->transaction(function () use ($paymentId, $adminId, $status, $notes): array {
            $payment = $this->lockedPayment($paymentId);
            if ($payment === null) {
                throw new PaymentManagementException(404, 'Payment not found.');
            }
            if (!in_array($payment['method'], ['gcash', 'maya'], true)) {
                throw new PaymentManagementException(409, 'Only GCash and Maya references need manual verification.');
            }
            if ($payment['status'] !== 'pending') {
                throw new PaymentManagementException(409, 'Only pending payments can be verified.');
            }
            if (trim((string) ($payment['reference_no'] ?? '')) === '') {
                throw new PaymentManagementException(409, 'The payment has no reference number to verify.');
            }

            $this->database->prepare("
                UPDATE payments
                SET status = :status,
                    paid_at = CASE WHEN :paid_status = 'paid' THEN NOW() ELSE paid_at END,
                    verified_by = :admin_id,
                    verified_at = NOW(),
                    failure_reason = :failure_reason
                WHERE id = :payment_id
            ")->execute([
                'status' => $status,
                'paid_status' => $status,
                'admin_id' => $adminId,
                'failure_reason' => $status === 'failed' ? ($notes ?: 'Payment reference not verified.') : null,
                'payment_id' => $paymentId,
            ]);
            $this->database->prepare(
                'UPDATE orders SET payment_status = :status, updated_at = NOW() WHERE id = :order_id'
            )->execute(['status' => $status, 'order_id' => (int) $payment['order_id']]);
            $this->database->prepare("
                INSERT INTO payment_verifications
                    (payment_id, verifier_id, previous_status, new_status, notes)
                VALUES (:payment_id, :verifier_id, 'pending', :new_status, :notes)
            ")->execute([
                'payment_id' => $paymentId,
                'verifier_id' => $adminId,
                'new_status' => $status,
                'notes' => $notes === '' ? null : $notes,
            ]);

            return ['payment_id' => $paymentId, 'status' => $status];
        });
    }

    public function requestRefund(int $userId, array $input): array
    {
        $paymentId = $this->positiveId($input['payment_id'] ?? null, 'payment_id');
        $amountInput = $input['amount'] ?? null;
        $amountText = is_string($amountInput) || is_int($amountInput) || is_float($amountInput)
            ? trim((string) $amountInput)
            : '';
        $reasonInput = $input['reason'] ?? '';
        if (!is_string($reasonInput)) {
            throw new PaymentManagementException(422, 'Enter a refund reason.');
        }
        $reason = trim($reasonInput);
        if (!preg_match('/^\d{1,8}(?:\.\d{1,2})?$/', $amountText) || (float) $amountText <= 0) {
            throw new PaymentManagementException(422, 'Enter a refund amount greater than zero.');
        }
        if ($reason === '' || strlen($reason) > 500) {
            throw new PaymentManagementException(422, 'Enter a refund reason (500 characters or fewer).');
        }

        return $this->transaction(function () use ($userId, $paymentId, $amountText, $reason): array {
            $payment = $this->lockedPayment($paymentId);
            if ($payment === null || (int) $payment['user_id'] !== $userId) {
                throw new PaymentManagementException(404, 'Payment not found.');
            }
            if ($payment['status'] !== 'paid' || !in_array($payment['order_status'], ['delivered', 'cancelled'], true)) {
                throw new PaymentManagementException(409, 'Refunds can be requested for paid, delivered or cancelled orders.');
            }
            $requested = round((float) $amountText, 2);
            $balanceQuery = $this->database->prepare("
                SELECT COALESCE(SUM(amount), 0)
                FROM refund_requests
                WHERE payment_id = :payment_id
                  AND status IN ('pending', 'approved', 'completed')
            ");
            $balanceQuery->execute(['payment_id' => $paymentId]);
            $remaining = round((float) $payment['amount'] - (float) $balanceQuery->fetchColumn(), 2);
            if ($requested > $remaining) {
                throw new PaymentManagementException(409, 'The refund amount exceeds the remaining refundable balance.');
            }
            $insert = $this->database->prepare("
                INSERT INTO refund_requests (payment_id, order_id, user_id, amount, reason)
                VALUES (:payment_id, :order_id, :user_id, :amount, :reason)
            ");
            $insert->execute([
                'payment_id' => $paymentId,
                'order_id' => (int) $payment['order_id'],
                'user_id' => $userId,
                'amount' => number_format($requested, 2, '.', ''),
                'reason' => $reason,
            ]);

            return ['refund_id' => (int) $this->database->lastInsertId(), 'status' => 'pending'];
        });
    }

    public function reviewRefund(int $refundId, int $adminId, array $input): array
    {
        $actionInput = $input['review_action'] ?? '';
        if (!is_string($actionInput)) {
            throw new PaymentManagementException(422, 'Choose approve, reject, or complete.');
        }
        $action = strtolower(trim($actionInput));
        $status = match ($action) {
            'approve' => 'approved',
            'reject' => 'rejected',
            'complete' => 'completed',
            default => throw new PaymentManagementException(422, 'Choose approve, reject, or complete.'),
        };
        $notesInput = $input['notes'] ?? '';
        $referenceInput = $input['provider_reference'] ?? '';
        if (!is_string($notesInput) || !is_string($referenceInput)) {
            throw new PaymentManagementException(422, 'Refund details must be text.');
        }
        $notes = trim($notesInput);
        $reference = trim($referenceInput);
        if (strlen($notes) > 1000 || strlen($reference) > 100) {
            throw new PaymentManagementException(422, 'Refund details exceed the allowed length.');
        }
        if ($action === 'reject' && $notes === '') {
            throw new PaymentManagementException(422, 'Provide a reason when rejecting a refund.');
        }
        if ($action === 'complete' && $reference === '') {
            throw new PaymentManagementException(422, 'Enter the refund reference before completing the refund.');
        }

        return $this->transaction(function () use ($refundId, $adminId, $action, $status, $notes, $reference): array {
            $find = $this->database->prepare("
                SELECT r.id, r.payment_id, r.order_id, r.amount, r.status,
                       p.amount AS payment_amount, p.status AS payment_status
                FROM refund_requests r
                INNER JOIN payments p ON p.id = r.payment_id
                WHERE r.id = :id
                LIMIT 1 FOR UPDATE
            ");
            $find->execute(['id' => $refundId]);
            $refund = $find->fetch(PDO::FETCH_ASSOC);
            if ($refund === false) {
                throw new PaymentManagementException(404, 'Refund request not found.');
            }
            $payment = $this->lockedPayment((int) $refund['payment_id']);
            if ($payment === null || $payment['status'] !== 'paid') {
                throw new PaymentManagementException(409, 'The linked payment is not available for refund processing.');
            }
            $allowed = match ($action) {
                'approve', 'reject' => $refund['status'] === 'pending',
                'complete' => $refund['status'] === 'approved',
            };
            if (!$allowed) {
                throw new PaymentManagementException(409, 'This refund request cannot make that status transition.');
            }
            $completedBalance = $this->database->prepare("
                SELECT COALESCE(SUM(amount), 0)
                FROM refund_requests
                WHERE payment_id = :payment_id AND status = 'completed' AND id <> :refund_id
            ");
            $completedBalance->execute([
                'payment_id' => (int) $refund['payment_id'],
                'refund_id' => $refundId,
            ]);
            $completed = (float) $completedBalance->fetchColumn();
            if ($action === 'complete' && $completed + (float) $refund['amount'] > (float) $payment['amount']) {
                throw new PaymentManagementException(409, 'Completed refunds cannot exceed the payment amount.');
            }

            $this->database->prepare("
                UPDATE refund_requests
                SET status = :status,
                    admin_notes = :notes,
                    provider_reference = :reference,
                    reviewed_by = :admin_id,
                    reviewed_at = NOW()
                WHERE id = :id
            ")->execute([
                'status' => $status,
                'notes' => $notes === '' ? null : $notes,
                'reference' => $action === 'complete' ? $reference : null,
                'admin_id' => $adminId,
                'id' => $refundId,
            ]);

            if ($action === 'complete') {
                $totalQuery = $this->database->prepare("
                    SELECT COALESCE(SUM(amount), 0)
                    FROM refund_requests
                    WHERE payment_id = :payment_id AND status = 'completed'
                ");
                $totalQuery->execute(['payment_id' => (int) $refund['payment_id']]);
                if ((float) $totalQuery->fetchColumn() >= (float) $payment['amount']) {
                    $this->database->prepare("UPDATE payments SET status = 'refunded' WHERE id = :id")
                        ->execute(['id' => (int) $refund['payment_id']]);
                    $this->database->prepare("
                        UPDATE orders SET payment_status = 'refunded', updated_at = NOW()
                        WHERE id = :order_id
                    ")->execute(['order_id' => (int) $refund['order_id']]);
                }
            }

            return ['refund_id' => $refundId, 'status' => $status];
        });
    }

    private function lockedPayment(int $paymentId): ?array
    {
        $query = $this->database->prepare("
            SELECT p.id, p.order_id, p.method, p.amount, p.status, p.reference_no,
                   o.user_id, o.status AS order_status
            FROM payments p
            INNER JOIN orders o ON o.id = p.order_id
            WHERE p.id = :id
            LIMIT 1 FOR UPDATE
        ");
        $query->execute(['id' => $paymentId]);
        $payment = $query->fetch(PDO::FETCH_ASSOC);

        return $payment === false ? null : $payment;
    }

    private function completedRefundTotals(array $orderIds): array
    {
        $placeholders = implode(',', array_fill(0, count($orderIds), '?'));
        $query = $this->database->prepare("
            SELECT order_id, SUM(amount) AS total
            FROM refund_requests
            WHERE order_id IN ({$placeholders}) AND status = 'completed'
            GROUP BY order_id
        ");
        $query->execute($orderIds);
        $totals = [];
        foreach ($query->fetchAll(PDO::FETCH_ASSOC) as $row) {
            $totals[(int) $row['order_id']] = (float) $row['total'];
        }

        return $totals;
    }

    private function refundsForPayments(array $paymentIds): array
    {
        $placeholders = implode(',', array_fill(0, count($paymentIds), '?'));
        $query = $this->database->prepare("
            SELECT id, payment_id, amount, reason, status, admin_notes,
                   provider_reference, requested_at, reviewed_at
            FROM refund_requests
            WHERE payment_id IN ({$placeholders})
            ORDER BY requested_at DESC, id DESC
        ");
        $query->execute($paymentIds);
        $result = [];
        foreach ($query->fetchAll(PDO::FETCH_ASSOC) as $refund) {
            $refund['id'] = (int) $refund['id'];
            $refund['amount'] = (float) $refund['amount'];
            $result[(int) $refund['payment_id']][] = $refund;
        }

        return $result;
    }

    private function positiveId(mixed $value, string $field): int
    {
        $id = filter_var($value, FILTER_VALIDATE_INT);
        if ($id === false || $id <= 0) {
            throw new PaymentManagementException(422, 'A valid ' . $field . ' is required.');
        }

        return $id;
    }

    private function transaction(callable $operation): array
    {
        $this->database->beginTransaction();
        try {
            $result = $operation();
            $this->database->commit();
            return $result;
        } catch (Throwable $error) {
            if ($this->database->inTransaction()) {
                $this->database->rollBack();
            }
            throw $error;
        }
    }
}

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
