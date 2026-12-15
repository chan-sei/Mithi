<?php
declare(strict_types=1);

final class CaseService
{
    private const STANDARD_REASON = 'Other';
    public const REASONS = [
        'Damaged item', 'Defective item', 'Wrong item', 'Missing parts', 'Item differs from listing',
        'Spoiled item', 'Contaminated item', self::STANDARD_REASON,
    ];
    private const RESTRICTED_CATEGORY_SLUGS = [
        'perishable', 'perishables', 'perishable-goods',
        'personal-care', 'hygiene', 'personal-hygiene', 'beauty-personal-care', 'beauty-and-personal-care',
        'intimate-apparel', 'lingerie', 'underwear',
        'customized-products', 'personalized-products', 'made-to-order',
        'digital-downloads', 'digital-goods',
    ];
    private const PAID_ITEM_AMOUNT = 'LEAST(o.total,GREATEST(0,TRUNCATE(i.subtotal*(o.subtotal-o.discount)/NULLIF(o.subtotal,0),2)))';
    private const SELECT_CASE = "SELECT r.id,r.order_id,r.order_item_id,r.user_id,r.reason,r.status,r.refund_amount,r.requested_at,r.approval_source,r.payout_status,r.payout_attempt,
        ae.decision AS automation_result,ae.decision_reason AS automation_reason,ae.priority AS refund_priority,
        ae.submitted_event_id,ae.created_at AS evaluated_at,
        ae.category_name,ae.profile AS category_profile,ae.automatic_limit,ae.support_limit,ae.refundable_item_value,
        COALESCE(d.kind,'return') AS kind,d.description,o.order_no,o.total AS order_total,o.payment_status AS order_payment_status,
        i.product_name,u.name AS customer,
        i.size,i.color,i.quantity,i.subtotal AS item_subtotal,r.resolved_at,
        (SELECT pi.url FROM product_images pi WHERE pi.product_id=i.product_id ORDER BY pi.sort_order,pi.id LIMIT 1) AS product_image,
        s.owner_id AS seller_id,s.name AS store,ds.complaint,ds.resolution,pa.external_reference,pa.recorded_at AS refund_processed_at,
        (ds.return_id IS NOT NULL AND ds.resolution IS NULL AND EXISTS(
            SELECT 1 FROM m10_events e WHERE e.return_id=r.id AND e.event='Escalated to administrator'
            AND e.id>COALESCE((SELECT MAX(a.id) FROM m10_events a WHERE a.return_id=r.id AND a.event='Dispute opened'),0)
        )) AS escalated,
        EXISTS(SELECT 1 FROM m10_events a WHERE a.return_id=r.id AND a.event='Dispute opened') AS customer_appealed,
        (SELECT pm.method FROM payments pm WHERE pm.order_id=r.order_id ORDER BY pm.id DESC LIMIT 1) AS payment_method,
        (SELECT pm.amount FROM payments pm WHERE pm.order_id=r.order_id ORDER BY pm.id DESC LIMIT 1) AS payment_amount,
        (SELECT pm.status FROM payments pm WHERE pm.order_id=r.order_id ORDER BY pm.id DESC LIMIT 1) AS payment_status
        FROM returns r JOIN orders o ON o.id=r.order_id
        LEFT JOIN m10_details d ON d.return_id=r.id LEFT JOIN users u ON u.id=r.user_id
        LEFT JOIN order_items i ON i.id=r.order_item_id LEFT JOIN products p ON p.id=i.product_id
        LEFT JOIN stores s ON s.id=p.store_id LEFT JOIN m10_disputes ds ON ds.return_id=r.id
        LEFT JOIN m10_payouts pa ON pa.return_id=r.id LEFT JOIN m10_refund_evaluations ae ON ae.return_id=r.id";

    public function __construct(private Database $db, private array $user) {}

    private function scope(): array
    {
        return match ($this->user['role']) {
            'customer' => ['r.user_id=?', [$this->user['id']]],
            'seller' => ['s.owner_id=?', [$this->user['id']]],
            'admin','support','finance' => ['1=1', []],
            default => throw new HttpError('Unknown role.', 403),
        };
    }

    public function overview(): array
    {
        [$scope,$args] = $this->scope();
        $rows = $this->db->query(self::SELECT_CASE." WHERE $scope ORDER BY r.id DESC", $args)->fetchAll();
        $rows = array_map(fn (array $row): array => $this->present($row), $rows);
        $items = [];
        if ($this->user['role'] === 'customer') {
            $deadline = RefundRequestWindow::deadlineSql();
            $amount = self::PAID_ITEM_AMOUNT;
            $items = $this->db->query("SELECT i.id,i.product_name,o.order_no,COALESCE(i.refund_category_id,p.category_id) AS category_id,
                UTC_TIMESTAMP() >= $deadline AS refund_window_expired,
                $amount - COALESCE((SELECT SUM(r.refund_amount) FROM returns r
                    WHERE r.order_item_id=i.id AND r.status='refunded'),0) AS refundable_amount
                FROM order_items i JOIN orders o ON o.id=i.order_id LEFT JOIN products p ON p.id=i.product_id
                WHERE o.user_id=? AND o.status='delivered' AND o.payment_status='paid'
                AND NOT EXISTS(SELECT 1 FROM returns r WHERE r.order_id=o.id AND (
                    r.order_item_id IS NULL OR (r.order_item_id=i.id AND (r.status<>'refunded' OR r.refund_amount IS NULL))))
                HAVING refundable_amount>0
                ORDER BY o.id DESC,i.id", [$this->user['id']])->fetchAll();
            $restricted = $items === [] ? [] : $this->restrictedCategoryIds();
            foreach ($items as &$item) {
                $item['standard_request_blocker'] = self::standardRequestBlocker($item, $restricted);
                unset($item['category_id'], $item['refund_window_expired']);
            }
            unset($item);
        }
        return ['cases'=>$rows,'items'=>$items,'reasons'=>self::REASONS,'standard_reason'=>self::STANDARD_REASON];
    }

    private function present(array $row): array
    {
        $row['workflow_status'] = match (true) {
            $row['complaint'] !== null && $row['resolution'] === null => $row['escalated'] ? 'pending_admin_approval'
                : ($row['status'] === 'rejected' ? 'disputed' : 'under_review'),
            $row['payout_status'] !== null => $row['payout_status'],
            $row['status'] === 'approved' && $row['approval_source'] === 'system' => 'auto_approved',
            $row['status'] === 'requested' && $row['automation_result'] !== null => 'under_review',
            default => $row['status'],
        };
        if (in_array($this->user['role'], ['customer','seller'], true)) {
            unset($row['automation_result'], $row['automation_reason'], $row['refund_priority'], $row['category_profile'],
                $row['automatic_limit'], $row['support_limit'], $row['refundable_item_value']);
        }
        unset($row['submitted_event_id'], $row['evaluated_at']);
        return $row;
    }

    private function restrictedCategoryIds(): array
    {
        $placeholders = implode(',', array_fill(0, count(self::RESTRICTED_CATEGORY_SLUGS), '?'));
        $ids = $this->db->query("WITH RECURSIVE restricted_categories (id) AS (
            SELECT id FROM categories WHERE slug IN ($placeholders)
            UNION DISTINCT
            SELECT c.id FROM categories c JOIN restricted_categories r ON c.parent_id = r.id
        ) SELECT id FROM restricted_categories", self::RESTRICTED_CATEGORY_SLUGS)->fetchAll(PDO::FETCH_COLUMN);

        return array_fill_keys($ids, true);
    }

    private static function standardRequestBlocker(array $item, array $restrictedCategories): ?string
    {
        if ($item['refund_window_expired']) {
            $days = RefundRequestWindow::DAYS;
            return "The $days-day standard return and refund window has closed.";
        }
        $categoryId = $item['category_id'];
        if ($categoryId !== null && isset($restrictedCategories[$categoryId])) {
            return 'This product category is excluded from standard returns and refunds.';
        }
        return null;
    }

    private function caseRecord(int $id): array
    {
        [$scope,$args] = $this->scope();
        $row = $this->db->query(self::SELECT_CASE." WHERE r.id=? AND $scope", [$id,...$args])->fetch();
        if (!$row) throw new HttpError('Case unavailable.',404);
        $row['actions'] = $this->actions($row);
        return $row;
    }

    public function detail(int $id): array
    {
        $row = $this->caseRecord($id);
        $history = $this->db->query("SELECT e.id,e.event,e.note,e.created_at,u.name FROM m10_events e
            JOIN users u ON u.id=e.actor_id WHERE e.return_id=? ORDER BY e.id", [$id])->fetchAll();
        if ($row['automation_result'] !== null) {
            $staff = in_array($this->user['role'], ['admin','support','finance'], true);
            $approved = $row['automation_result'] === 'auto_approved';
            $message = $approved ? 'Your refund was automatically approved and is awaiting payout.'
                : 'Your request is with Customer Support for review.';
            $submitted = array_search($row['submitted_event_id'], array_column($history, 'id'));
            array_splice($history, $submitted === false ? 0 : $submitted + 1, 0, [[
                'event' => $approved ? 'Automatically approved' : 'Routed for review',
                'note' => $staff ? $row['automation_reason'] : $message,
                'created_at' => $row['evaluated_at'],
                'name' => 'System',
            ]]);
        }
        $row['history'] = $history;
        $row['evidence'] = $this->db->query('SELECT id FROM m10_evidence WHERE return_id=? ORDER BY id',[$id])->fetchAll(PDO::FETCH_COLUMN);
        if (array_intersect(['start-payout','record'], $row['actions'])) {
            $row['payout_review'] = $this->payoutReview($row)['details'];
        }
        return $this->present($row);
    }

    private function actions(array $r): array
    {
        $role = $this->user['role'];
        if ($r['complaint'] !== null && $r['resolution'] === null) {
            return match ($role) {
                'support' => $r['escalated'] ? ['support-note'] : ['support-note','escalate'],
                'admin' => $r['escalated'] ? ['approve','reject'] : [],
                default => [],
            };
        }
        return match ($r['status']) {
            'requested' => match ($role) {
                'seller' => ['respond'],
                'support' => ['support-note','escalate'],
                default => [],
            },
            'rejected' => $role === 'customer' && !$r['customer_appealed'] ? ['dispute'] : [],
            'approved' => match ($role) {
                'finance' => $r['payout_status'] === 'processing' ? ['record','fail-payout'] : ['start-payout'],
                'admin' => $r['approval_source'] === 'system' && $r['payout_status'] !== 'processing' ? ['override'] : [],
                default => [],
            },
            default => [],
        };
    }

    private function event(int $id,string $event,string $note): int
    {
        $this->db->query('INSERT INTO m10_events(return_id,actor_id,event,note) VALUES (?,?,?,?)',
            [$id,$this->user['id'],$event,$note]);
        return $this->db->id();
    }

    private function insertRecord(string $table, array $fields): int
    {
        $columns = implode(',', array_keys($fields));
        $parameters = implode(',', array_fill(0, count($fields), '?'));
        $values = array_values($fields);
        $column = $this->db->query("SHOW COLUMNS FROM $table LIKE 'id'")->fetch();
        if (str_contains($column['Extra'] ?? '', 'auto_increment')) {
            $this->db->query("INSERT INTO $table ($columns) VALUES ($parameters)", $values);
            return $this->db->id();
        }

        // The TiDB reference tables for returns and notifications require explicit IDs.
        for ($attempt = 1; ; $attempt++) {
            $latest = $this->db->query("SELECT id FROM $table ORDER BY id DESC LIMIT 1 FOR UPDATE")->fetchColumn();
            $id = (int) $latest + 1;
            try {
                $this->db->query("INSERT INTO $table (id,$columns) VALUES (?,$parameters)", [$id, ...$values]);
                return $id;
            } catch (PDOException $error) {
                if ((int) ($error->errorInfo[1] ?? 0) !== 1062 || $attempt >= 3) {
                    throw $error;
                }
            }
        }
    }

    private function notify(int $id, mixed $recipient,string $action,bool $includeActor = false): void
    {
        if ($recipient && ($includeActor || $recipient != $this->user['id'])) {
            $this->insertRecord('notifications', [
                'user_id' => $recipient,
                'title' => "Case #$id",
                'message' => "Case #$id · $action",
                'kind' => 'return',
            ]);
        }
    }

    public static function note(mixed $value,int $max=1000): string
    {
        $note = is_string($value) ? trim($value) : '';
        if ($note === '' || strlen($note)>$max) throw new HttpError("Enter a note of 1–$max bytes.",422);
        return $note;
    }

    public function submit(array $input, ?array $photo, ?array $packaging = null): array
    {
        if ($this->user['role'] !== 'customer') throw new HttpError('Customer access required.',403);
        if ($photo === null) {
            throw new HttpError('Attach a JPEG or PNG evidence photo to file a request.', 422);
        }
        $packetLimit = (int) $this->db->query('SELECT @@SESSION.max_allowed_packet')->fetchColumn();
        foreach (array_filter([$photo, $packaging]) as $image) {
            if (strlen($image[1]) + 1024 > $packetLimit) {
                throw new HttpError('This photo exceeds the server upload limit. Try a smaller JPEG or PNG.', 422);
            }
        }

        $kind = $input['kind'] ?? '';
        $reason = $input['reason'] ?? '';
        if (!in_array($kind, ['return','refund'], true) || !in_array($reason, self::REASONS, true)) {
            throw new HttpError('Select a request type and reason.', 422);
        }
        $note = self::note($input['note'] ?? '');
        $key = $input['submission_key'] ?? null;
        if ($key !== null && (!is_string($key) ||
            !preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/D', $key))) {
            throw new HttpError('Refresh the page and submit the request again.', 422);
        }

        return $this->db->transaction(function () use ($input, $kind, $reason, $note, $photo, $packaging, $key) {
            $itemId = filter_var($input['item'] ?? null, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
            $customer = (int) $this->user['id'];
            $order = $this->db->query('SELECT o.id FROM orders o
                WHERE o.id=(SELECT i.order_id FROM order_items i WHERE i.id=?) AND o.user_id=? FOR UPDATE',
                [$itemId ?: 0, $customer])->fetchColumn();
            if (!$order) throw new HttpError('Choose a delivered, paid item with refundable value.', 422);

            // Serializes this customer's submissions across orders before checking their recent activity.
            $this->db->query('SELECT id FROM users WHERE id=? FOR UPDATE', [$customer])->fetchColumn();
            if ($key !== null) {
                $existing = $this->db->query('SELECT id,order_item_id FROM returns WHERE user_id=? AND submission_key=?',
                    [$customer, $key])->fetch();
                if ($existing) {
                    if ((int) $existing['order_item_id'] !== $itemId) {
                        throw new HttpError('This request was already submitted for another item.', 409);
                    }
                    return $this->receipt($this->caseRecord((int) $existing['id']));
                }
            }
            $deadline = RefundRequestWindow::deadlineSql();
            $amount = self::PAID_ITEM_AMOUNT;
            $item = $this->db->query("SELECT i.id,i.order_id,o.status,o.payment_status,o.total AS order_total,
                s.owner_id,i.refund_category_id AS category_id,COALESCE(i.refund_category_id,p.category_id) AS standard_category_id,
                UTC_TIMESTAMP() >= $deadline AS refund_window_expired,$amount AS amount
                FROM order_items i JOIN orders o ON o.id=i.order_id LEFT JOIN products p ON p.id=i.product_id
                LEFT JOIN stores s ON s.id=p.store_id WHERE i.id=? AND o.id=?",
                [$itemId, $order])->fetch();
            if (!$item || $item['status'] !== 'delivered' || $item['payment_status'] !== 'paid' || $item['amount'] <= 0) {
                throw new HttpError('Choose a delivered, paid item with refundable value.', 422);
            }
            $previous = $this->db->query('SELECT order_item_id,status,refund_amount FROM returns
                WHERE order_id=? AND (order_item_id=? OR order_item_id IS NULL)', [$order, $itemId])->fetchAll();
            $remaining = RefundAutomationService::cents($item['amount']);
            foreach ($previous as $case) {
                if ($case['order_item_id'] === null || $case['status'] !== 'refunded' || $case['refund_amount'] === null) {
                    throw new HttpError('This purchase already has a case.', 409);
                }
                $remaining -= RefundAutomationService::cents($case['refund_amount']);
            }
            if ($remaining <= 0 || ($previous && $key === null)) {
                throw new HttpError('This purchase already has a case. Refresh to check the remaining balance.', 409);
            }
            $requested = $input['requested_amount'] ?? '';
            $requested = $requested === '' ? $remaining : RefundAutomationService::parseAmount($requested);
            if ($requested === null || $requested < 1 || $requested > $remaining) {
                throw new HttpError('Enter a refund amount within the remaining paid item value.', 422);
            }

            if ($reason === self::STANDARD_REASON) {
                $blocker = self::standardRequestBlocker(['category_id' => $item['standard_category_id']] + $item, $this->restrictedCategoryIds());
                if ($blocker !== null) throw new HttpError($blocker, 422);
                if (($input['standard_conditions'] ?? '') !== '1') {
                    throw new HttpError('Confirm that the item meets the standard return and refund conditions.', 422);
                }
            }

            $amount = $requested / 100;
            $payment = $this->payoutReview([
                'order_id' => $order, 'order_total' => $item['order_total'],
                'order_payment_status' => $item['payment_status'], 'refund_amount' => $amount,
            ], true, true);
            $automation = new RefundAutomationService($this->db);
            $evaluation = $automation->evaluate($item, $requested, $kind, $reason,
                ($input['condition'] ?? '') === 'as_received', $photo, $packaging, $customer, $payment['details']['blocker']);
            $approved = $evaluation['decision'] === 'auto_approved';
            $id = $this->insertRecord('returns', [
                'order_id' => $order, 'order_item_id' => $itemId, 'user_id' => $customer, 'reason' => $reason,
                'refund_amount' => $amount, 'submission_key' => $key,
                'status' => $approved ? 'approved' : 'requested', 'approval_source' => $approved ? 'system' : null,
            ]);
            $this->db->query('INSERT INTO m10_details VALUES (?,?,?)', [$id,$kind,$note]);
            foreach (array_filter([$photo, $packaging]) as $image) {
                $this->db->query('INSERT INTO m10_evidence(return_id,mime,image_data) VALUES (?,?,?)', [$id,...$image]);
            }
            $event = $this->event($id, 'Request submitted', $note);
            $automation->log($id, $event, $evaluation);
            $this->notify($id, $item['owner_id'], $approved ? 'Refund automatically approved' : 'Request filed');
            $customerUpdate = $approved ? 'Refund automatically approved and awaiting payout' : 'Request sent to Customer Support';
            $this->notify($id, $customer, $customerUpdate, true);
            return $this->receipt($this->caseRecord($id));
        });
    }

    private function receipt(array $case): array
    {
        return array_intersect_key($this->present($case), array_flip(['id','status','workflow_status','refund_amount','approval_source']));
    }

    public function transition(int $id,string $action,array $input): void
    {
        $note = self::note($input['note'] ?? '');
        $this->db->transaction(function () use ($id,$action,$input,$note) {
            $this->db->query('SELECT o.id FROM orders o JOIN returns r ON r.order_id=o.id WHERE r.id=? FOR UPDATE',[$id])->fetch();
            $r = $this->caseRecord($id);
            if (!in_array($action,$r['actions'],true)) throw new HttpError('Action unavailable for this role or case state.',409);
            $state = $r['status'];
            $payout = $r['payout_status'];
            $source = $r['approval_source'];
            $attempt = (int) $r['payout_attempt'];
            if (in_array($action, ['start-payout','fail-payout','record'], true) &&
                (string) ($input['payout_attempt'] ?? '') !== (string) $attempt) {
                throw new HttpError('The payout has changed. Reopen the case to continue.', 409);
            }

            $label = match ($action) {
                'respond'=>'Seller response','approve'=>'Request approved','reject'=>'Request rejected',
                'dispute'=>'Dispute opened','record'=>'Refund recorded','override'=>'Automatic approval overturned',
                'start-payout'=>'Refund payout started','fail-payout'=>'Refund payout failed',
                'support-note'=>'Support response added','escalate'=>'Escalated to administrator',
            };
            if ($action==='dispute') {
                $this->db->query("INSERT INTO m10_disputes(return_id,complaint) VALUES (?,?)
                    ON DUPLICATE KEY UPDATE complaint=VALUES(complaint),opened_at=NOW(),resolution=NULL,resolved_at=NULL",[$id,$note]);
            }
            if ($action==='escalate' && $r['complaint'] === null) {
                $this->db->query('INSERT INTO m10_disputes(return_id,complaint) VALUES (?,?)',[$id,$note]);
            }
            if (in_array($action,['approve','reject'],true) && $r['complaint']!==null) {
                $this->db->query('UPDATE m10_disputes SET resolution=?,resolved_at=NOW() WHERE return_id=?',[$note,$id]);
            }
            if ($action === 'approve') {
                $state = 'approved';
                $source = 'administrator';
            }
            if (in_array($action, ['reject','override'], true)) {
                $state = 'rejected';
                $payout = null;
                $source = null;
            }
            if ($action === 'start-payout') {
                $this->requirePayoutBalance($r);
                $attempt++;
                $payout = 'processing';
            }
            if ($action === 'fail-payout') $payout = 'failed';
            if ($action === 'record') {
                $this->recordRefund($r, $input['external_reference'] ?? '');
                $state = 'refunded';
                $payout = null;
            }
            if (in_array($action, ['approve','reject','override','start-payout','fail-payout','record'], true)) {
                $this->db->query("UPDATE returns SET status=?,approval_source=?,payout_status=?,payout_attempt=?,
                    resolved_at=IF(? IN ('refunded','rejected'),NOW(),NULL) WHERE id=?",[$state,$source,$payout,$attempt,$state,$id]);
            }
            $this->event($id,$label,$note);
            $this->notify($id,$r['user_id'],$label);
            $this->notify($id,$r['seller_id'],$label);
        });
    }

    private function payoutReview(array $case, bool $lock = false, bool $includeApproved = false): array
    {
        $sql = "SELECT p.id,p.amount,p.paid_at,o.total AS order_total,o.payment_status AS order_payment_status
            FROM payments p JOIN orders o ON o.id=p.order_id WHERE p.order_id=? AND p.status='paid'";
        $payments = $this->db->query($sql.($lock ? ' FOR UPDATE' : ''), [$case['order_id']])->fetchAll();
        $paidCount = count($payments);
        $capture = $paidCount === 1 ? $payments[0] : null;
        $orderTotal = $capture['order_total'] ?? $case['order_total'];
        $orderPaymentStatus = $capture['order_payment_status'] ?? $case['order_payment_status'];
        $refundSql = "SELECT refund_amount FROM returns WHERE order_id=? AND status='refunded'";
        $refunds = $this->db->query($refundSql.($lock ? ' FOR UPDATE' : ''), [$case['order_id']])->fetchAll(PDO::FETCH_COLUMN);

        $otherPayouts = "SELECT refund_amount FROM returns WHERE order_id=? AND id<>?
            AND status='approved'".($includeApproved ? '' : " AND payout_status='processing'");
        $reserved = $this->db->query($otherPayouts.($lock ? ' FOR UPDATE' : ''),
            [$case['order_id'], $case['id'] ?? 0])->fetchAll(PDO::FETCH_COLUMN);
        $cents = [RefundAutomationService::class, 'cents'];
        $previous = array_sum(array_map($cents, $refunds));
        $reservedAmount = array_sum(array_map($cents, $reserved));
        $approved = $cents($case['refund_amount']);
        $marketplaceRefund = false;
        if ($this->db->query("SHOW TABLES LIKE 'refund_requests'")->fetchColumn() !== false) {
            $marketplaceRefund = (bool)$this->db->query("SELECT 1 FROM refund_requests WHERE order_id=? AND status IN ('pending','approved','completed') LIMIT 1", [$case['order_id']])->fetchColumn();
        }
        $paid = $capture === null ? null : $cents($capture['amount']);
        $totalRefunded = $previous + $approved;
        $blocker = match (true) {
            $marketplaceRefund => 'This order also has a marketplace refund request. Reconcile both records before recording a payout.',
            $paidCount === 0 => 'No paid payment record was found for this order. Check Payment verification and reconcile the original payment.',
            $paidCount > 1 => 'This order has multiple paid payment records. Reconcile them before recording the refund.',
            $orderPaymentStatus !== 'paid' => 'The order must have a Paid payment status before Finance can record this refund.',
            $capture['paid_at'] === null => 'The payment record has no capture date. Reconcile the original payment.',
            $paid !== $cents($orderTotal) => 'The recorded paid amount differs from the order total. Reconcile the original payment.',
            $approved <= 0 => 'The approved refund amount must be greater than zero. Review the case amount.',
            in_array(null, $refunds, true) || in_array(null, $reserved, true) => 'An earlier refund has no recorded amount. Reconcile it before continuing.',
            $totalRefunded + $reservedAmount > $paid => 'This refund plus previous and reserved payouts exceeds the recorded paid amount.',
            default => null,
        };

        return [
            'payment_id' => $capture['id'] ?? null,
            'fully_refunded' => $paid !== null && $totalRefunded === $paid,
            'details' => [
                'order_total' => $orderTotal,
                'order_payment_status' => $orderPaymentStatus,
                'captured_amount' => $capture['amount'] ?? null,
                'previous_refund_amount' => $previous / 100,
                'reserved_refund_amount' => $reservedAmount / 100,
                'approved_refund_amount' => $case['refund_amount'],
                'blocker' => $blocker,
            ],
        ];
    }

    private function requirePayoutBalance(array $case): array
    {
        $review = $this->payoutReview($case, true);
        if ($review['details']['blocker'] !== null) {
            throw new HttpError($review['details']['blocker'], 409);
        }
        return $review;
    }

    private function recordRefund(array $r, mixed $reference): void
    {
        $review = $this->requirePayoutBalance($r);
        $reference = self::note($reference, 100);
        try {
            $this->db->query('INSERT INTO m10_payouts(return_id,external_reference,recorded_by) VALUES (?,?,?)',[$r['id'],$reference,$this->user['id']]);
        } catch (PDOException $error) {
            if ((int) ($error->errorInfo[1] ?? 0) === 1062) throw new HttpError('This refund reference has already been recorded.',409);
            throw $error;
        }
        if ($review['fully_refunded']) {
            $this->db->query("UPDATE payments SET status='refunded' WHERE id=?",[$review['payment_id']]);
            $this->db->query("UPDATE orders SET payment_status='refunded' WHERE id=?",[$r['order_id']]);
        }
    }

    public function photo(int $case,int $photo): array
    {
        $this->caseRecord($case);
        return $this->db->query('SELECT mime,image_data FROM m10_evidence WHERE id=? AND return_id=?',[$photo,$case])->fetch()
            ?: throw new HttpError('Evidence unavailable.',404);
    }
}
