<?php
declare(strict_types=1);

final class PortalService
{
    private const TICKETS = ['tickets' => 'ticket', 'complaints' => 'complaint', 'inquiries' => 'inquiry'];
    private const EVENTS = ['promotions' => 'promotion', 'campaigns' => 'campaign', 'flash-sales' => 'flash_sale'];
    private const TERMS = ['brands' => 'brand', 'attributes' => 'attribute', 'tags' => 'tag'];

    public function __construct(private Database $db, private array $user) {}

    public function records(string $module): array
    {
        PortalAccess::requireModule($this->user['role'], $module);
        $uid = $this->user['id'];
        $options = [];
        $orderPayment = '(SELECT pm.method FROM payments pm WHERE pm.order_id=o.id ORDER BY pm.id DESC LIMIT 1) AS payment_method';
        switch ($module) {
            case 'marketplace-refunds':
                $rows = (new PaymentManagement($this->db->pdo()))->refunds((int)$uid, true);
                break;
            case 'refund-automation':
                return (new RefundAutomationService($this->db))->configuration();
            case 'announcements':
                $options['audiences'] = array_map(static fn(array $role): string => $role[1], PortalAccess::ROLES);
                $rows = $this->listRows("SELECT a.id,a.title,a.message,a.audience,a.created_at,u.name AS author,
                    IF(r.user_id IS NULL,'unread','read') AS status
                    FROM portal_announcements a JOIN users u ON u.id=a.author_id
                    LEFT JOIN portal_announcement_reads r ON r.announcement_id=a.id AND r.user_id=?
                    WHERE (?='admin' OR a.audience IN ('all',?)) ORDER BY a.id DESC", [$uid, $this->user['role'], $this->user['role']]);
                break;
            case 'notifications':
                $rows = $this->listRows("SELECT id,title,message,kind,created_at,IF(is_read,'read','unread') AS status
                    FROM notifications WHERE user_id=? ORDER BY id DESC", [$uid]);
                break;
            case 'tickets':
            case 'complaints':
            case 'inquiries':
                $rows = $this->listRows('SELECT id,subject,contact,message,resolution,status,created_at
                    FROM portal_tickets WHERE kind=? ORDER BY id DESC', [self::TICKETS[$module]]);
                break;
            case 'payments':
                $rows = $this->listRows('SELECT p.id,o.order_no,o.status AS order_status,p.method,p.amount,COALESCE(NULLIF(p.reference_no,\'\'),p.reference) AS reference,p.status,p.created_at
                    FROM payments p JOIN orders o ON o.id=p.order_id ORDER BY p.id DESC');
                break;
            case 'commissions':
                $report = (new PaymentManagement($this->db->pdo()))->earnings(null);
                $rows = array_map(static fn(array $sale): array => [
                    'id' => $sale['order_id'], 'order_no' => $sale['order_no'], 'store' => $sale['store_name'],
                    'total' => $sale['sale_amount'], 'amount' => $sale['commission_amount'], 'recorded_at' => $sale['created_at'],
                ], $report['sales']);
                break;
            case 'earnings':
                $report = (new PaymentManagement($this->db->pdo()))->earnings(null);
                $rows = array_map(static fn(array $sale): array => [
                    'id' => $sale['order_id'], 'order_no' => $sale['order_no'], 'store' => $sale['store_name'],
                    'total' => $sale['sale_amount'], 'refunds' => $sale['refund_amount'],
                    'commission' => $sale['commission_amount'], 'balance' => $sale['seller_earnings'],
                ], $report['sales']);
                break;
            case 'transactions':
            case 'checkout':
                $where = $module === 'checkout' ? "WHERE o.status<>'cancelled' AND (o.status='pending' OR o.payment_status='unpaid')" : '';
                $rows = $this->listRows("SELECT o.id,o.order_no,u.name AS customer,o.total,o.status,o.payment_status,o.created_at,
                    $orderPayment
                    FROM orders o LEFT JOIN users u ON u.id=o.user_id $where ORDER BY o.id DESC");
                break;
            case 'financial-reports':
                $financialRows = $this->listRows("SELECT period,SUM(captured) AS captured,SUM(refunds) AS refunds FROM (
                    SELECT DATE_FORMAT(paid_at,'%Y-%m') AS period,amount AS captured,0 AS refunds
                    FROM payments WHERE status IN ('paid','refunded') AND paid_at IS NOT NULL
                    UNION ALL
                    SELECT DATE_FORMAT(p.recorded_at,'%Y-%m'),0,r.refund_amount FROM m10_payouts p
                    JOIN returns r ON r.id=p.return_id WHERE r.status='refunded'
                    UNION ALL
                    SELECT DATE_FORMAT(reviewed_at,'%Y-%m'),0,amount FROM refund_requests WHERE status='completed' AND reviewed_at IS NOT NULL
                    ) reporting GROUP BY period ORDER BY period DESC");
                $byPeriod = [];
                foreach ($financialRows as $row) {
                    $period = (string)$row['period'];
                    $byPeriod[$period] = ['period'=>$period, 'captured'=>(float)$row['captured'], 'refunds'=>(float)$row['refunds'], 'commission'=>0.0];
                }
                $report = (new PaymentManagement($this->db->pdo()))->earnings(null);
                foreach ($report['sales'] as $sale) {
                    $period = substr((string)$sale['created_at'], 0, 7);
                    $byPeriod[$period] ??= ['period'=>$period, 'captured'=>0.0, 'refunds'=>0.0, 'commission'=>0.0];
                    $byPeriod[$period]['commission'] += (float)$sale['commission_amount'];
                }
                krsort($byPeriod);
                $rows = array_values(array_map(static function (array $row): array {
                    $row['net_captures'] = $row['captured'] - $row['refunds'];
                    return $row;
                }, $byPeriod));
                break;
            case 'vouchers':
                $rows = $this->listRows("SELECT id,code,type,value,min_subtotal,starts_at,ends_at,usage_limit,used_count,
                    CASE WHEN NOT is_active THEN 'disabled' WHEN NOW()>=ends_at THEN 'ended'
                    WHEN usage_limit IS NOT NULL AND used_count>=usage_limit THEN 'used_up'
                    WHEN NOW()<starts_at THEN 'scheduled' ELSE 'active' END AS status
                    FROM coupons ORDER BY id DESC");
                break;
            case 'promotions':
            case 'campaigns':
            case 'flash-sales':
                $rows = $this->listRows("SELECT id,name,description,starts_at,ends_at,
                    CASE WHEN NOT enabled THEN 'disabled' WHEN NOW()>=ends_at THEN 'ended'
                    WHEN NOW()<starts_at THEN 'scheduled' ELSE 'active' END AS status
                    FROM portal_marketing_events WHERE kind=? ORDER BY starts_at DESC,id DESC", [self::EVENTS[$module]]);
                break;
            case 'reviews':
            case 'reported-reviews':
            case 'inappropriate-content':
                $where = match ($module) {
                    'reported-reviews' => "WHERE r.status IN ('reported','removal_requested')",
                    'inappropriate-content' => "WHERE r.reason='inappropriate'",
                    default => '',
                };
                $rows = $this->listRows("SELECT r.id,p.name AS product,r.source_reference,r.excerpt,r.reason,
                    r.status,r.decision,r.created_at FROM portal_review_reports r JOIN products p ON p.id=r.product_id
                    $where ORDER BY r.id DESC");
                if ($module === 'reviews') {
                    $options['products'] = $this->listRows('SELECT id,name FROM products ORDER BY name,id');
                }
                break;
            case 'seller-approvals':
            case 'storefronts':
                $where = $module === 'seller-approvals' ? "WHERE s.status='pending'" : '';
                $rows = $this->listRows("SELECT s.id,s.name,s.description,s.region,s.status,s.created_at,
                    u.name AS owner,u.status AS owner_status FROM stores s JOIN users u ON u.id=s.owner_id $where
                    ORDER BY s.id DESC");
                break;
            case 'seller-accounts':
                $rows = $this->listRows("SELECT id,name,email,status,created_at FROM users
                    WHERE role='seller' AND status IN ('active','suspended') ORDER BY name,id");
                break;
            case 'categories':
            case 'subcategories':
                $join = $module === 'subcategories' ? 'JOIN' : 'LEFT JOIN';
                $where = $module === 'categories' ? 'WHERE c.parent_id IS NULL' : '';
                $rows = $this->listRows("SELECT c.id,c.name,c.slug,c.description,c.parent_id,p.name AS parent,
                    IF(c.is_active,'active','disabled') AS status
                    FROM categories c $join categories p ON p.id=c.parent_id $where ORDER BY c.sort_order,c.name,c.id");
                if ($module === 'subcategories') {
                    $options['parents'] = $this->listRows('SELECT id,name FROM categories WHERE parent_id IS NULL ORDER BY name,id');
                }
                break;
            case 'brands':
            case 'attributes':
            case 'tags':
                $rows = $this->listRows("SELECT id,name,description,IF(is_active,'active','disabled') AS status
                    FROM portal_catalog_terms WHERE kind=? ORDER BY name,id", [self::TERMS[$module]]);
                break;
            default:
                throw new HttpError('Open this feature in the Resolution Desk.', 404);
        }
        return ['rows' => $rows, 'options' => $options];
    }

    public function update(string $module, array $input): array
    {
        PortalAccess::requireModule($this->user['role'], $module);
        if ($module === 'refund-automation') {
            return (new RefundAutomationService($this->db))->update($input, (int) $this->user['id']);
        }
        $action = (string)($input['action'] ?? '');
        $id = (int)($input['id'] ?? 0);
        if ($module === 'payments' && $this->user['role'] !== 'finance') {
            throw new HttpError('Only finance staff can update payment status.', 403);
        }
        if ($module === 'marketplace-refunds') {
            $allowed = $this->user['role'] === 'admin' ? ['approve', 'reject'] : ['complete'];
            if (!in_array($action, $allowed, true)) throw new HttpError('This refund action is unavailable to your role.', 403);
            try {
                return (new PaymentManagement($this->db->pdo()))->reviewRefund($id, (int)$this->user['id'], [
                    'review_action' => $action,
                    'notes' => $input['notes'] ?? '',
                    'provider_reference' => $input['provider_reference'] ?? '',
                ]);
            } catch (PaymentManagementException $error) {
                throw new HttpError($error->getMessage(), $error->httpStatus);
            }
        }
        try {
            $result = match ([$module, $action]) {
                ['announcements','publish'] => $this->publish($input),
                ['announcements','read'] => $this->readAnnouncement($id),
                ['notifications','read'] => $this->db->query('UPDATE notifications SET is_read=1 WHERE id=? AND user_id=?', [$id, $this->user['id']]),
                ['tickets','create'], ['complaints','create'], ['inquiries','create'],
                ['tickets','update'], ['complaints','update'], ['inquiries','update'] => $this->saveTicket(self::TICKETS[$module], $action, $id, $input),
                ['payments','verify'], ['payments','fail'], ['payments','record-cod'] => $this->verifyPayment($id, $action, $input),
                ['vouchers','create'] => $this->createVoucher($input),
                ['vouchers','enable'], ['vouchers','disable'] => $this->db->query('UPDATE coupons SET is_active=? WHERE id=?', [(int)($action === 'enable'),$id]),
                ['promotions','create'], ['campaigns','create'], ['flash-sales','create'],
                ['promotions','update'], ['campaigns','update'], ['flash-sales','update'] => $this->saveEvent(self::EVENTS[$module], $action, $id, $input),
                ['reviews','create'] => $this->createReviewReport($input),
                ['reviews','update'], ['reported-reviews','update'], ['inappropriate-content','update'] => $this->updateReviewReport($module, $id, $input),
                ['seller-approvals','approve'] => $this->approveSeller($id),
                ['seller-accounts','suspend'], ['seller-accounts','restore'] => $this->changeSellerStatus($id, $action),
                ['storefronts','update'] => $this->saveStore($id, $input),
                ['categories','create'], ['subcategories','create'], ['categories','update'], ['subcategories','update'] => $this->saveCategory($module, $action, $id, $input),
                ['brands','create'], ['attributes','create'], ['tags','create'],
                ['brands','update'], ['attributes','update'], ['tags','update'] => $this->saveTerm(self::TERMS[$module], $action, $id, $input),
                default => throw new HttpError('This action is unavailable.', 405),
            };
        } catch (PDOException $error) {
            if ((int)($error->errorInfo[1] ?? 0) === 1062) {
                throw new HttpError('A record with this unique value already exists.', 409);
            }
            throw $error;
        }
        if ($module === 'payments' && in_array($action, ['verify', 'fail', 'record-cod'], true)) {
            return ['success' => true, 'reference' => $result];
        }
        return ['success' => true];
    }

    private function listRows(string $sql, array $args = []): array
    {
        return $this->db->query($sql, $args)->fetchAll();
    }

    private static function text(array $input, string $key, int $max, bool $required = true): string
    {
        $value = is_string($input[$key] ?? null) ? trim($input[$key]) : '';
        if (($required && $value === '') || mb_strlen($value) > $max) {
            throw new HttpError('Check the length of the '.str_replace('_', ' ', $key).' field.', 422);
        }
        return $value;
    }

    private static function choice(array $input, string $key, array $options): string
    {
        $value = self::text($input, $key, 40);
        if (!in_array($value, $options, true)) {
            throw new HttpError('Select a valid '.str_replace('_', ' ', $key).'.', 422);
        }
        return $value;
    }

    private static function amount(array $input, string $key, bool $allowZero = false): string
    {
        $value = self::text($input, $key, 13);
        if (!preg_match('/^\d{1,10}(?:\.\d{1,2})?$/D', $value) || (!$allowZero && (float)$value <= 0)) {
            throw new HttpError('Enter a valid '.str_replace('_', ' ', $key).' with up to two decimal places.', 422);
        }
        return $value;
    }

    private static function dateRange(array $input): array
    {
        $dates = [];
        foreach (['starts_at', 'ends_at'] as $key) {
            $value = self::text($input, $key, 16);
            $date = DateTimeImmutable::createFromFormat('!Y-m-d\TH:i', $value);
            if (!$date || $date->format('Y-m-d\TH:i') !== $value || $date->format('Y') < '1000') {
                throw new HttpError('Enter a valid start and end time.', 422);
            }
            $dates[] = $date->format('Y-m-d H:i:s');
        }
        if ($dates[0] >= $dates[1]) {
            throw new HttpError('The end time must follow the start time.', 422);
        }
        return $dates;
    }

    private function publish(array $input): void
    {
        if ($this->user['role'] !== 'admin') {
            throw new HttpError('Administrator access required.', 403);
        }
        $audience = self::choice($input, 'audience', ['all', ...array_keys(PortalAccess::ROLES)]);
        $this->db->query('INSERT INTO portal_announcements (title,message,audience,author_id) VALUES (?,?,?,?)',
            [self::text($input, 'title', 180), self::text($input, 'message', 4000), $audience, $this->user['id']]);
    }

    private function readAnnouncement(int $id): void
    {
        $this->db->query("INSERT INTO portal_announcement_reads (announcement_id,user_id)
            SELECT id,? FROM portal_announcements WHERE id=? AND (?='admin' OR audience IN ('all',?))
            ON DUPLICATE KEY UPDATE user_id=portal_announcement_reads.user_id",
            [$this->user['id'], $id, $this->user['role'], $this->user['role']]);
    }

    private function saveTicket(string $kind, string $action, int $id, array $input): void
    {
        $uid = $this->user['id'];
        if ($action === 'create') {
            $this->db->query('INSERT INTO portal_tickets (kind,subject,contact,message,created_by,updated_by) VALUES (?,?,?,?,?,?)',
                [$kind, self::text($input, 'subject', 180), self::text($input, 'contact', 190),
                    self::text($input, 'message', 4000), $uid, $uid]);
            return;
        }
        $status = self::choice($input, 'status', ['open','in_progress','resolved']);
        $resolution = self::text($input, 'resolution', 4000, $status === 'resolved');
        $this->db->query('UPDATE portal_tickets SET status=?,resolution=?,updated_by=? WHERE id=? AND kind=?',
            [$status, $resolution, $uid, $id, $kind]);
    }

    private function verifyPayment(int $id, string $action, array $input): string
    {
        return $this->db->transaction(function () use ($id, $action, $input): string {
            $payment = $this->db->query('SELECT order_id FROM payments WHERE id=?', [$id])->fetch();
            if (!$payment) {
                throw new HttpError('Payment not found.', 404);
            }
            $order = $this->db->query('SELECT total,status,payment_status FROM orders WHERE id=? FOR UPDATE', [$payment['order_id']])->fetch();
            $payment = $this->db->query('SELECT order_id,method,amount,status,COALESCE(NULLIF(reference_no,\'\'),reference) AS reference FROM payments WHERE id=? FOR UPDATE', [$id])->fetch();
            if (!$order || !$payment || $payment['status'] !== 'pending' || !in_array($order['payment_status'], ['unpaid', 'pending'], true)
                || $order['status'] === 'cancelled' || (float)$payment['amount'] !== (float)$order['total']) {
                throw new HttpError('Payment is no longer pending or its amount differs from the order total.', 409);
            }
            $method = strtolower((string)$payment['method']);
            if ($action === 'record-cod' && ($method !== 'cod' || $order['status'] !== 'delivered')) {
                throw new HttpError('COD collection can be recorded only after delivery.', 409);
            }
            if ($action !== 'record-cod' && !in_array($method, ['gcash', 'maya'], true)) throw new HttpError('Only GCash and Maya references can be verified here.', 409);
            $reference = (string)$payment['reference'];
            if ($action !== 'record-cod' && trim($reference) === '') {
                throw new HttpError('The payment has no reference number to verify.', 409);
            }
            $status = $action === 'fail' ? 'failed' : 'paid';
            $note = $action === 'fail' ? self::text($input, 'notes', 500) : null;
            $this->db->query("UPDATE payments SET status=?,reference_no=?,paid_at=IF(?='paid',NOW(),NULL),verified_by=?,verified_at=NOW(),failure_reason=? WHERE id=?", [$status, $reference !== '' ? $reference : null, $status, $this->user['id'], $note, $id]);
            $this->db->query('UPDATE orders SET payment_status=?,updated_at=NOW() WHERE id=?', [$status, $payment['order_id']]);
            $this->db->query("INSERT INTO payment_verifications (payment_id,verifier_id,previous_status,new_status,notes) VALUES (?,?,'pending',?,?)", [$id, $this->user['id'], $status, $note]);
            return $reference;
        });
    }

    private function recordCommission(array $input): void
    {
        $id = (int)($input['order_id'] ?? 0);
        $amount = self::amount($input, 'amount', true);
        $note = self::text($input, 'note', 500);
        $this->db->transaction(function () use ($id, $amount, $note): void {
            $order = $this->db->query('SELECT total,status,payment_status FROM orders WHERE id=? FOR UPDATE', [$id])->fetch();
            if (!$order || $order['status'] !== 'delivered' || $order['payment_status'] !== 'paid') {
                throw new HttpError('Select a delivered, paid order.', 422);
            }
            $refunds = $this->db->query('SELECT COALESCE(SUM(r.refund_amount),0) FROM returns r
                JOIN m10_payouts p ON p.return_id=r.id WHERE r.order_id=?', [$id])->fetchColumn();
            $cents = static fn($value): int => (int)round((float)$value * 100);
            if ($cents($amount) > $cents($order['total']) - $cents($refunds)) {
                throw new HttpError('The commission exceeds the order balance after refunds.', 422);
            }
            $this->db->query('INSERT INTO portal_commissions (order_id,amount,note,recorded_by) VALUES (?,?,?,?)',
                [$id, $amount, $note, $this->user['id']]);
        });
    }

    private function createVoucher(array $input): void
    {
        $code = strtoupper(self::text($input, 'code', 40));
        $type = self::choice($input, 'type', ['fixed','percent']);
        $value = self::amount($input, 'value');
        $minimum = self::amount($input, 'min_subtotal', true);
        [$start, $end] = self::dateRange($input);
        $limit = self::text($input, 'usage_limit', 10, false);
        if (!preg_match('/^[A-Z0-9_-]+$/D', $code) || ($type === 'percent' && (float)$value > 100)
            || ($limit !== '' && !filter_var($limit, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1, 'max_range' => 2147483647]]))) {
            throw new HttpError('Check the voucher code, discount value, and usage limit.', 422);
        }
        $this->db->query('INSERT INTO coupons (code,type,value,min_subtotal,starts_at,ends_at,usage_limit) VALUES (?,?,?,?,?,?,?)',
            [$code, $type, $value, $minimum, $start, $end, $limit === '' ? null : (int)$limit]);
    }

    private function saveEvent(string $kind, string $action, int $id, array $input): void
    {
        [$start, $end] = self::dateRange($input);
        $fields = [self::text($input, 'name', 150), self::text($input, 'description', 4000), $start, $end,
            (int)self::choice($input, 'enabled', ['0','1'])];
        if ($action === 'create') {
            $this->db->query('INSERT INTO portal_marketing_events (name,description,starts_at,ends_at,enabled,kind,created_by) VALUES (?,?,?,?,?,?,?)',
                [...$fields, $kind, $this->user['id']]);
            return;
        }
        $this->db->query('UPDATE portal_marketing_events SET name=?,description=?,starts_at=?,ends_at=?,enabled=? WHERE id=? AND kind=?',
            [...$fields, $id, $kind]);
    }

    private function createReviewReport(array $input): void
    {
        $product = (int)($input['product_id'] ?? 0);
        if (!$this->db->query('SELECT id FROM products WHERE id=?', [$product])->fetchColumn()) {
            throw new HttpError('Select an existing product.', 422);
        }
        $uid = $this->user['id'];
        $this->db->query('INSERT INTO portal_review_reports (product_id,source_reference,excerpt,reason,created_by,updated_by) VALUES (?,?,?,?,?,?)',
            [$product, self::text($input, 'source_reference', 190), self::text($input, 'excerpt', 4000),
                self::choice($input, 'reason', ['inappropriate','spam','other']), $uid, $uid]);
    }

    private function updateReviewReport(string $module, int $id, array $input): void
    {
        $status = self::choice($input, 'status', ['reported','removal_requested','dismissed','removed']);
        $note = self::text($input, 'decision', 4000, $status !== 'reported');
        $scope = match ($module) {
            'reported-reviews' => "AND status IN ('reported','removal_requested')",
            'inappropriate-content' => "AND reason='inappropriate'",
            default => '',
        };
        $this->db->query("UPDATE portal_review_reports SET status=?,decision=?,updated_by=? WHERE id=? $scope",
            [$status, $note, $this->user['id'], $id]);
    }

    private function approveSeller(int $id): void
    {
        $changed = $this->db->query("UPDATE stores s JOIN users u ON u.id=s.owner_id SET s.status='active'
            WHERE s.id=? AND s.status='pending' AND u.role='seller' AND u.status='active'", [$id])->rowCount();
        if (!$changed) {
            throw new HttpError('The store is no longer pending or its seller account is unavailable.', 409);
        }
    }

    private function changeSellerStatus(int $id, string $action): void
    {
        [$from, $to] = $action === 'suspend' ? ['active','suspended'] : ['suspended','active'];
        $changed = $this->db->query("UPDATE users SET status=? WHERE id=? AND role='seller' AND status=?", [$to, $id, $from])->rowCount();
        if (!$changed) {
            throw new HttpError('The seller account state has already changed.', 409);
        }
    }

    private function saveStore(int $id, array $input): void
    {
        $name = self::text($input, 'name', 120);
        $description = self::text($input, 'description', 4000, false);
        $status = self::choice($input, 'status', ['active','suspended','pending']);
        $this->db->transaction(function () use ($id, $name, $description, $status): void {
            $store = $this->db->query('SELECT status,owner_id FROM stores WHERE id=? FOR UPDATE', [$id])->fetch();
            if (!$store) {
                throw new HttpError('Storefront not found.', 404);
            }
            if (($store['status'] === 'pending') !== ($status === 'pending')) {
                throw new HttpError('Use Seller approvals to activate a pending store.', 409);
            }
            if ($status === 'active' && $store['status'] !== 'active' &&
                !$this->db->query("SELECT id FROM users WHERE id=? AND status='active' FOR UPDATE", [$store['owner_id']])->fetch()) {
                throw new HttpError('Restore the seller account first.', 409);
            }
            $this->db->query('UPDATE stores SET name=?,description=?,status=? WHERE id=?', [$name, $description, $status, $id]);
        });
    }

    private function saveCategory(string $module, string $action, int $id, array $input): void
    {
        $name = self::text($input, 'name', 100);
        $slug = strtolower(self::text($input, 'slug', 120));
        if (!preg_match('/^[a-z0-9]+(?:-[a-z0-9]+)*$/D', $slug)) {
            throw new HttpError('Use letters, numbers, and single hyphens in the URL slug.', 422);
        }
        $description = self::text($input, 'description', 500, false);
        $enabled = (int)self::choice($input, 'enabled', ['0','1']);
        $parent = $module === 'subcategories' ? (int)($input['parent_id'] ?? 0) : null;
        $this->db->transaction(function () use ($action, $id, $name, $slug, $description, $enabled, $parent): void {
            if ($parent !== null && (!$parent || $id === $parent ||
                !$this->db->query('SELECT id FROM categories WHERE id=? AND parent_id IS NULL FOR UPDATE', [$parent])->fetchColumn())) {
                throw new HttpError('Select a top-level parent category.', 422);
            }
            if ($action === 'create') {
                $this->db->query('INSERT INTO categories (name,slug,description,is_active,parent_id) VALUES (?,?,?,?,?)',
                    [$name, $slug, $description, $enabled, $parent]);
                return;
            }
            $scope = $parent === null ? 'IS NULL' : 'IS NOT NULL';
            $this->db->query("UPDATE categories SET name=?,slug=?,description=?,is_active=?,parent_id=? WHERE id=? AND parent_id $scope",
                [$name, $slug, $description, $enabled, $parent, $id]);
        });
    }

    private function saveTerm(string $kind, string $action, int $id, array $input): void
    {
        $name = self::text($input, 'name', 100);
        $description = self::text($input, 'description', 500, false);
        $enabled = (int)self::choice($input, 'enabled', ['0','1']);
        if ($action === 'create') {
            $this->db->query('INSERT INTO portal_catalog_terms (kind,name,description,is_active) VALUES (?,?,?,?)',
                [$kind, $name, $description, $enabled]);
            return;
        }
        $this->db->transaction(function () use ($kind, $id, $name, $description, $enabled): void {
            $term = $this->db->query('SELECT name FROM portal_catalog_terms WHERE id=? AND kind=? FOR UPDATE', [$id, $kind])->fetch();
            if (!$term) {
                throw new HttpError('Catalog entry not found.', 404);
            }
            $this->db->query('UPDATE portal_catalog_terms SET name=?,description=?,is_active=? WHERE id=? AND kind=?',
                [$name, $description, $enabled, $id, $kind]);
            if ($kind === 'brand' && $term['name'] !== $name) {
                $this->db->query('UPDATE products SET brand=? WHERE brand=?', [$name, $term['name']]);
            }
        });
    }
}
