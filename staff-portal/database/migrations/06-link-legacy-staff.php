<?php
declare(strict_types=1);

if (PHP_SAPI !== 'cli') {
    http_response_code(403);
    exit;
}

require dirname(__DIR__, 2).'/back-end/bootstrap.php';

$db = new Database();
$columns = array_column($db->query('SHOW COLUMNS FROM m10_staff')->fetchAll(), null, 'Field');
if (!isset($columns['role'])) {
    if (!isset($columns['user_id'], $columns['duty'])) {
        throw new RuntimeException('Unrecognized m10_staff schema.');
    }
    echo 'The staff table already uses shared user accounts.', PHP_EOL;
    exit;
}

// Keep the legacy values and allow the app to add staff using just a user ID and duty.
$legacyColumns = [
    'first_name' => 'VARCHAR(120)',
    'last_name' => 'VARCHAR(120)',
    'email' => 'VARCHAR(254)',
    'password_hash' => 'VARCHAR(255)',
    'role' => "ENUM('admin','customer support','finance')",
];
$changes = [];
foreach ($legacyColumns as $column => $type) {
    if (!isset($columns[$column])) {
        throw new RuntimeException('Unrecognized m10_staff schema.');
    }
    if ($columns[$column]['Null'] === 'NO') {
        $changes[] = "MODIFY COLUMN $column $type NULL";
    }
}
if (!isset($columns['user_id'])) {
    $changes[] = 'ADD COLUMN user_id BIGINT UNSIGNED NULL';
}
if (!isset($columns['duty'])) {
    $changes[] = "ADD COLUMN duty ENUM('support','finance') NULL";
}
if ($changes) {
    $db->query('ALTER TABLE m10_staff '.implode(', ', $changes));
}
if (!$db->query("SHOW INDEX FROM m10_staff WHERE Key_name = 'uq_m10_staff_user_id'")->fetch()) {
    $db->query('ALTER TABLE m10_staff ADD UNIQUE KEY uq_m10_staff_user_id (user_id)');
}

[$created, $linked] = $db->transaction(static function () use ($db): array {
    $staff = $db->query(
        'SELECT id, first_name, last_name, email, password_hash, role FROM m10_staff
         WHERE role IS NOT NULL AND user_id IS NULL ORDER BY id FOR UPDATE'
    )->fetchAll();
    $created = 0;
    $linked = 0;

    foreach ($staff as $person) {
        $duty = match ($person['role']) {
            'admin' => null,
            'customer support' => 'support',
            'finance' => 'finance',
            default => throw new RuntimeException('Unrecognized legacy staff role.'),
        };
        $role = $duty === null ? 'admin' : 'customer';
        $user = $db->query('SELECT id, role, password_hash FROM users WHERE email = ? FOR UPDATE', [$person['email']])->fetch();

        if (!$user) {
            $name = mb_substr(trim($person['first_name'].' '.$person['last_name']), 0, 120);
            $db->query(
                "INSERT INTO users (name, first_name, last_name, email, password_hash, role, status)
                 VALUES (?, ?, ?, ?, ?, ?, 'active')",
                [$name, mb_substr($person['first_name'], 0, 100), mb_substr($person['last_name'], 0, 100),
                 $person['email'], $person['password_hash'], $role]
            );
            $userId = $db->id();
            $created++;
        } else {
            if ($user['role'] !== $role || ($duty !== null && !hash_equals($person['password_hash'], $user['password_hash']))) {
                throw new RuntimeException('A legacy staff email belongs to another shared account.');
            }
            $userId = $user['id'];
        }

        // Administrators are authorized by users.role.
        if ($duty !== null) {
            $db->query('UPDATE m10_staff SET user_id = ?, duty = ? WHERE id = ?', [$userId, $duty, $person['id']]);
            $linked++;
        }
    }

    return [$created, $linked];
});

echo "Created $created shared accounts and linked $linked employee duties.", PHP_EOL;
