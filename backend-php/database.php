<?php
$allowedOrigins = [
    'https://mithi-app.onrender.com',
    'http://localhost:5173',
];
$origin = $_SERVER['HTTP_ORIGIN'] ?? '';
if (in_array($origin, $allowedOrigins, true)) {
    header("Access-Control-Allow-Origin: $origin");
    header('Access-Control-Allow-Credentials: true');
    header('Vary: Origin');
}
header('Access-Control-Allow-Headers: Content-Type, Authorization, X-Requested-With, X-CSRF-Token');
header('Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS');


if (($_SERVER['REQUEST_METHOD'] ?? '') === 'OPTIONS') {
    http_response_code(200);
    exit;
}


$envFile = __DIR__ . '/.env';
if (is_file($envFile) && is_readable($envFile)) {
    foreach (file($envFile, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) as $line) {
        $line = trim($line);
        if ($line === '' || strpos($line, '#') === 0 || strpos($line, '=') === false) {
            continue;
        }
        [$k, $v] = explode('=', $line, 2);
        $k = trim($k);
        $v = trim($v, " \t\n\r\0\x0B\"'");
        if (getenv($k) === false) {
            putenv("{$k}={$v}");
        }
    }
}
final class Database
{
    public static function connect(): PDO
    {
        $host = getenv('DB_HOST') ?: 'gateway01.ap-southeast-1.prod.aws.tidbcloud.com';
        $port = getenv('DB_PORT') ?: '4000';
        $name = getenv('DB_NAME') ?: 'mithi_v2';
        $user = getenv('DB_USER') ?: '323ib8gqNPJCmo6.root';
        $password = getenv('DB_PASSWORD') ?: '';

        if ($name === '' || $user === '') {
            throw new RuntimeException('Database configuration is incomplete.');
        }

        $options = [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES => true,
        ];
        if (!in_array($host, ['127.0.0.1', 'localhost', '::1'], true)) {
            $options[PDO::MYSQL_ATTR_SSL_CA] = __DIR__ . '/isrgrootx1.pem';
        }

        $connection = new PDO(
            "mysql:host={$host};port={$port};dbname={$name};charset=utf8mb4",
            $user,
            $password,
            $options
        );
        $connection->exec("SET time_zone = '+00:00'");
        return $connection;
    }

    public static function ensureAddressDetails(PDO $connection): bool
    {
        static $available = null;
        if ($available !== null) {
            return $available;
        }
        try {
            if ($connection->query("SHOW COLUMNS FROM addresses LIKE 'house_no'")->fetch() === false) {
                $connection->exec(
                    'ALTER TABLE addresses
                     ADD COLUMN house_no VARCHAR(50) NULL AFTER street,
                     ADD COLUMN subdivision VARCHAR(100) NULL AFTER house_no,
                     ADD COLUMN landmark VARCHAR(100) NULL AFTER subdivision'
                );
            }
            $available = true;
        } catch (Throwable $error) {
            $available = false;
            try {
                $available = $connection->query("SHOW COLUMNS FROM addresses LIKE 'house_no'")->fetch() !== false;
            } catch (Throwable $retryError) {
                $available = false;
            }
            if (!$available) {
                error_log('Address detail columns unavailable: ' . $error->getMessage());
            }
        }
        return $available;
    }

    public static function ensureFinancialTables(PDO $connection): void
    {
        foreach ([
            'reference_no' => 'VARCHAR(120) NULL',
            'verified_by' => 'BIGINT UNSIGNED NULL',
            'verified_at' => 'DATETIME NULL',
            'failure_reason' => 'VARCHAR(500) NULL',
        ] as $column => $definition) {
            $check = $connection->query("SHOW COLUMNS FROM payments LIKE " . $connection->quote($column));
            if ($check->fetch() === false) {
                $connection->exec("ALTER TABLE payments ADD COLUMN `{$column}` {$definition}");
            }
        }
        $referenceIndex = $connection->query(
            "SHOW INDEX FROM payments WHERE Key_name = 'uq_payments_method_reference'"
        );
        if ($referenceIndex->fetch() === false) {
            $connection->exec(
                'CREATE UNIQUE INDEX uq_payments_method_reference ON payments (method, reference_no)'
            );
        }

        if ($connection->query("SHOW TABLES LIKE 'payment_verifications'")->fetch() === false) {
        $connection->exec("
            CREATE TABLE IF NOT EXISTS payment_verifications (
                id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
                payment_id BIGINT UNSIGNED NOT NULL,
                verifier_id BIGINT UNSIGNED NOT NULL,
                previous_status VARCHAR(20) NOT NULL,
                new_status VARCHAR(20) NOT NULL,
                notes VARCHAR(500) NULL,
                created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                KEY idx_payment_verifications_payment (payment_id, created_at),
                CONSTRAINT fk_payment_verifications_payment
                    FOREIGN KEY (payment_id) REFERENCES payments(id)
                    ON UPDATE CASCADE ON DELETE RESTRICT,
                CONSTRAINT fk_payment_verifications_user
                    FOREIGN KEY (verifier_id) REFERENCES users(id)
                    ON UPDATE CASCADE ON DELETE RESTRICT
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
        ");
        }

        if ($connection->query("SHOW TABLES LIKE 'refund_requests'")->fetch() === false) {
        $connection->exec("
            CREATE TABLE IF NOT EXISTS refund_requests (
                id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
                payment_id BIGINT UNSIGNED NOT NULL,
                order_id BIGINT UNSIGNED NOT NULL,
                user_id BIGINT UNSIGNED NOT NULL,
                amount DECIMAL(12,2) NOT NULL,
                reason VARCHAR(500) NOT NULL,
                status ENUM('pending','approved','rejected','completed') NOT NULL DEFAULT 'pending',
                admin_notes VARCHAR(1000) NULL,
                provider_reference VARCHAR(100) NULL,
                reviewed_by BIGINT UNSIGNED NULL,
                requested_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                reviewed_at DATETIME NULL,
                KEY idx_refund_requests_payment (payment_id, status),
                KEY idx_refund_requests_user (user_id, requested_at),
                CONSTRAINT fk_refund_requests_payment
                    FOREIGN KEY (payment_id) REFERENCES payments(id)
                    ON UPDATE CASCADE ON DELETE RESTRICT,
                CONSTRAINT fk_refund_requests_order
                    FOREIGN KEY (order_id) REFERENCES orders(id)
                    ON UPDATE CASCADE ON DELETE RESTRICT,
                CONSTRAINT fk_refund_requests_user
                    FOREIGN KEY (user_id) REFERENCES users(id)
                    ON UPDATE CASCADE ON DELETE RESTRICT,
                CONSTRAINT fk_refund_requests_reviewer
                    FOREIGN KEY (reviewed_by) REFERENCES users(id)
                    ON UPDATE CASCADE ON DELETE SET NULL
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
        ");
        }
    }

    public static function ensureProfileImage(PDO $connection): void
    {
        if ($connection->query("SHOW COLUMNS FROM users LIKE 'profile_image_url'")->fetch() === false) {
            $connection->exec('ALTER TABLE users ADD COLUMN profile_image_url VARCHAR(255) NULL');
        }
    }

    public static function ensureStoreFollowers(PDO $connection): void
    {
        $connection->exec(
            'CREATE TABLE IF NOT EXISTS store_followers (
                store_id INT NOT NULL,
                user_id INT NOT NULL,
                created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY (store_id, user_id),
                KEY idx_store_followers_user (user_id)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4'
        );
    }
}
