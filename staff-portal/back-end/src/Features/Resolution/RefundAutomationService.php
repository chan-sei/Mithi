<?php
declare(strict_types=1);

final class RefundAutomationService
{
    private const PROFILE_REASONS = [
        'perishable' => ['Spoiled item', 'Contaminated item', 'Damaged item'],
        'fragile' => ['Damaged item'],
        'clothing' => ['Damaged item', 'Wrong item'],
        'household' => ['Damaged item', 'Wrong item'],
    ];
    private const DEFAULT_SLUGS = [
        'perishable' => ['perishable', 'perishables', 'perishable-goods', 'perishable-food', 'fresh-produce', 'meat-and-seafood', 'dairy', 'bakery'],
        'fragile' => ['fragile', 'fragile-products', 'glassware', 'ceramics', 'mirrors'],
        'clothing' => ['clothing', 'apparel', 'fashion', 'clothes', 'footwear', 'shoes'],
        'household' => ['household', 'household-products', 'home-goods'],
        'electronics' => ['electronics', 'consumer-electronics', 'computers', 'laptops', 'phones', 'mobile-phones', 'appliances'],
    ];
    private const PROFILES = [
        'inherit' => 'Use category default',
        'manual' => 'Manual review',
        'perishable' => 'Perishable',
        'fragile' => 'Fragile',
        'clothing' => 'Clothing',
        'household' => 'Household',
        'electronics' => 'Electronics / high risk',
    ];
    private const AUTO_REASONS = ['Damaged item', 'Wrong item', 'Spoiled item', 'Contaminated item'];

    public function __construct(private Database $db) {}

    public static function cents(mixed $amount): int
    {
        return (int) round((float) $amount * 100);
    }

    public static function parseAmount(mixed $amount): ?int
    {
        if (!is_string($amount) || !preg_match('/^\d{1,10}(?:\.\d{1,2})?$/D', $amount)) {
            return null;
        }
        return self::cents($amount);
    }

    private function settings(): array
    {
        $settings = $this->db->query('SELECT * FROM m10_refund_settings WHERE id=1')->fetch();
        if (!$settings) {
            throw new RuntimeException('Refund automation settings are missing.');
        }
        $settings['eligible_reasons'] = json_decode($settings['eligible_reasons'], true, flags: JSON_THROW_ON_ERROR);
        return $settings;
    }

    private function categories(): array
    {
        return $this->db->query("SELECT c.id,c.parent_id,c.name,c.slug,r.profile
            FROM categories c LEFT JOIN m10_refund_category_rules r ON r.category_id=c.id
            ORDER BY c.name,c.id")->fetchAll(PDO::FETCH_UNIQUE | PDO::FETCH_ASSOC);
    }

    private function classify(mixed $id, array $categories): string
    {
        $profile = null;
        $visited = [];
        while ($id !== null && isset($categories[$id]) && !isset($visited[$id])) {
            $visited[$id] = true;
            $category = $categories[$id];
            $default = null;
            foreach (self::DEFAULT_SLUGS as $candidate => $slugs) {
                if (in_array($category['slug'], $slugs, true)) {
                    $default = $candidate;
                    break;
                }
            }
            if ($default === 'electronics' || $category['profile'] === 'electronics') {
                return 'electronics';
            }
            $profile ??= $category['profile'] ?? $default;
            $id = $category['parent_id'];
        }
        return $profile ?? 'manual';
    }

    public function configuration(): array
    {
        $settings = $this->settings();
        $categories = $this->categories();
        $rows = [];
        foreach ($categories as $id => $category) {
            $parentId = $category['parent_id'];
            $rows[] = [
                'id' => $id,
                'name' => $category['name'],
                'parent' => $parentId === null ? null : ($categories[$parentId]['name'] ?? null),
                'profile' => $category['profile'] ?? 'inherit',
                'effective_profile' => $this->classify($id, $categories),
            ];
        }
        return [
            'rows' => $rows,
            'options' => ['settings' => $settings, 'profiles' => self::PROFILES, 'reasons' => self::AUTO_REASONS],
        ];
    }

    public function update(array $input, int $actor): array
    {
        if (($input['action'] ?? '') === 'update-policy') {
            $automatic = self::parseAmount($input['automatic_limit'] ?? null);
            $support = self::parseAmount($input['support_limit'] ?? null);
            $rate = filter_var($input['recent_request_limit'] ?? null, FILTER_VALIDATE_INT,
                ['options' => ['min_range' => 1, 'max_range' => 100]]);
            $enabled = $input['is_enabled'] ?? '';
            $reasons = $input['eligible_reasons'] ?? [];
            if ($automatic === null || $automatic < 1 || $support === null || $support < $automatic ||
                $rate === false || !in_array($enabled, ['0', '1'], true) || !is_array($reasons)) {
                throw new HttpError('Enter valid thresholds, an activity limit, and an automation setting.', 422);
            }
            foreach ($reasons as $reason) {
                if (!in_array($reason, self::AUTO_REASONS, true)) {
                    throw new HttpError('Choose eligible refund reasons from the list.', 422);
                }
            }
            $this->db->query("UPDATE m10_refund_settings SET is_enabled=?,automatic_limit=?,support_limit=?,
                recent_request_limit=?,eligible_reasons=?,updated_by=?,updated_at=CURRENT_TIMESTAMP WHERE id=1",
                [$enabled, $automatic / 100, $support / 100, $rate, json_encode(array_values(array_unique($reasons))), $actor]);
            return ['success' => true];
        }

        $id = filter_var($input['id'] ?? null, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
        $profile = $input['profile'] ?? '';
        if (($input['action'] ?? '') !== 'update-category' || !$id || !is_string($profile) || !isset(self::PROFILES[$profile])) {
            throw new HttpError('Choose a category and refund profile.', 422);
        }
        if (!$this->db->query('SELECT id FROM categories WHERE id=?', [$id])->fetchColumn()) {
            throw new HttpError('Category unavailable.', 404);
        }
        if ($profile === 'inherit') {
            $this->db->query('DELETE FROM m10_refund_category_rules WHERE category_id=?', [$id]);
        } else {
            $this->db->query('INSERT INTO m10_refund_category_rules(category_id,profile) VALUES (?,?)
                ON DUPLICATE KEY UPDATE profile=VALUES(profile)', [$id, $profile]);
        }
        return ['success' => true];
    }

    public function evaluate(
        array $item, int $amount, string $kind, string $reason, bool $asReceived, array $photo, ?array $packaging,
        int $customerId, ?string $paymentBlocker
    ): array {
        $rules = $this->settings();
        $categories = $this->categories();
        $categoryId = $item['category_id'];
        $profile = $this->classify($categoryId, $categories);
        $priority = $profile === 'perishable';
        $categoryName = $categoryId === null ? null : ($categories[$categoryId]['name'] ?? null);
        $hash = hash('sha256', $photo[1]);
        $itemValue = self::cents($item['amount']);
        $activity = $this->db->query('SELECT COUNT(*) FROM returns
            WHERE user_id=? AND requested_at>=CURRENT_TIMESTAMP - INTERVAL 30 DAY', [$customerId])->fetchColumn();
        $reusedPhoto = $this->db->query('SELECT 1 FROM m10_refund_evaluations
            WHERE photo_hash=? AND created_at>=CURRENT_TIMESTAMP - INTERVAL 30 DAY LIMIT 1', [$hash])->fetchColumn();
        $packagingValid = $packaging !== null && hash('sha256', $packaging[1]) !== $hash;

        $adminReason = match (true) {
            $itemValue > self::cents($rules['support_limit']) => 'The paid item value exceeds the Customer Support limit.',
            $profile === 'electronics' => 'This category requires additional verification and Administrator review.',
            $reusedPhoto !== false => 'The product photo matches evidence on a recent request.',
            $activity >= (int) $rules['recent_request_limit'] => 'The customer reached the recent refund request limit.',
            default => null,
        };
        $supportReason = match (true) {
            !(bool) $rules['is_enabled'] => 'Automatic approval is disabled.',
            $kind !== 'refund' => 'A return request requires review of the item and return arrangements.',
            $amount > self::cents($rules['automatic_limit']) => 'The requested refund exceeds the automatic approval limit.',
            !isset(self::PROFILE_REASONS[$profile]) => 'The category requires manual review.',
            !in_array($reason, self::PROFILE_REASONS[$profile], true) || !in_array($reason, $rules['eligible_reasons'], true)
                => 'The selected reason requires review under the category policy.',
            !$asReceived => 'The customer did not confirm the item is in its as-received condition.',
            (bool) $item['refund_window_expired'] => 'The request is outside the automatic evaluation window.',
            $profile === 'fragile' && !$packagingValid => 'A separate photo of the packaging is required for automatic approval.',
            $paymentBlocker !== null => $paymentBlocker,
            default => null,
        };
        $decision = $adminReason !== null ? 'admin_review' : ($supportReason !== null ? 'support_review' : 'auto_approved');
        return [
            'decision' => $decision,
            'reason' => $adminReason ?? $supportReason ?? 'The requested refund is within the automatic approval limit and meets the eligibility requirements.',
            'category' => $categoryName,
            'profile' => $profile,
            'priority' => (int) $priority,
            'automatic_limit' => $rules['automatic_limit'],
            'support_limit' => $rules['support_limit'],
            'item_value' => $item['amount'],
            'photo_hash' => $hash,
        ];
    }

    public function log(int $id, int $eventId, array $evaluation): void
    {
        $this->db->query('INSERT INTO m10_refund_evaluations
            (return_id,submitted_event_id,decision,decision_reason,category_name,profile,priority,
             automatic_limit,support_limit,refundable_item_value,photo_hash)
            VALUES (?,?,?,?,?,?,?,?,?,?,?)', [$id, $eventId, ...array_values($evaluation)]);
    }
}
