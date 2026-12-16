<?php
declare(strict_types=1);

final class StorePaymentPreferences
{
    public const MODES = ['all', 'both', 'cod_only', 'ewallet_only'];

    public static function ensureTable(PDO $db): void
    {
        $db->exec("CREATE TABLE IF NOT EXISTS store_payment_preferences (
            store_id BIGINT NOT NULL PRIMARY KEY,
            mode VARCHAR(20) NOT NULL DEFAULT 'all',
            updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
        )");
    }

    public static function forStores(PDO $db, array $storeIds): array
    {
        $ids = array_values(array_unique(array_filter(array_map('intval', $storeIds), static fn(int $id): bool => $id > 0)));
        if ($ids === []) return [];
        $modes = array_fill_keys($ids, 'all');
        if ($db->query("SHOW TABLES LIKE 'store_payment_preferences'")->fetchColumn() === false) return $modes;
        $placeholders = implode(',', array_fill(0, count($ids), '?'));
        $query = $db->prepare("SELECT store_id, mode FROM store_payment_preferences WHERE store_id IN ($placeholders)");
        $query->execute($ids);
        foreach ($query->fetchAll() as $row) {
            $mode = (string) $row['mode'];
            if (!in_array($mode, self::MODES, true)) throw new RuntimeException('Invalid store payment preference.');
            $modes[(int) $row['store_id']] = $mode;
        }
        return $modes;
    }

    public static function productTableExists(PDO $db): bool
    {
        return $db->query("SHOW TABLES LIKE 'product_payment_preferences'")->fetchColumn() !== false;
    }

    public static function ensureProductTable(PDO $db): void
    {
        $db->exec("CREATE TABLE IF NOT EXISTS product_payment_preferences (
            product_id BIGINT NOT NULL PRIMARY KEY,
            mode VARCHAR(20) NOT NULL,
            updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
        )");
    }

    public static function forProducts(PDO $db, array $productIds): array
    {
        $ids = array_values(array_unique(array_filter(array_map('intval', $productIds), static fn(int $id): bool => $id > 0)));
        if ($ids === []) return [];
        $modes = array_fill_keys($ids, 'inherit');
        if (!self::productTableExists($db)) return $modes;
        $placeholders = implode(',', array_fill(0, count($ids), '?'));
        $query = $db->prepare("SELECT product_id, mode FROM product_payment_preferences WHERE product_id IN ($placeholders)");
        $query->execute($ids);
        foreach ($query->fetchAll() as $row) {
            $mode = (string) $row['mode'];
            if (!in_array($mode, self::MODES, true)) throw new RuntimeException('Invalid product payment preference.');
            $modes[(int) $row['product_id']] = $mode;
        }
        return $modes;
    }

    public static function allows(string $mode, string $method): bool
    {
        return match ($mode) {
            'inherit' => true,
            'all' => in_array($method, ['cod', 'gcash', 'maya', 'bank', 'card'], true),
            'both' => in_array($method, ['cod', 'gcash', 'maya'], true),
            'cod_only' => $method === 'cod',
            'ewallet_only' => in_array($method, ['gcash', 'maya'], true),
            default => false,
        };
    }
}
