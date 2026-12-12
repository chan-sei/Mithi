-- Additive migration. Apply only to a compatible Mithi database.
CREATE TABLE IF NOT EXISTS gcash_demo_attempts (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    order_id BIGINT UNSIGNED NOT NULL,
    payment_id BIGINT UNSIGNED NOT NULL,
    user_id BIGINT UNSIGNED NOT NULL,
    reference_no VARCHAR(80) NOT NULL,
    status ENUM('pending','paid','failed') NOT NULL DEFAULT 'pending',
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    resolved_at DATETIME NULL,
    UNIQUE KEY uq_gcash_demo_reference (reference_no),
    KEY idx_gcash_demo_order (order_id, id),
    CONSTRAINT fk_gcash_demo_order FOREIGN KEY (order_id) REFERENCES orders(id),
    CONSTRAINT fk_gcash_demo_payment FOREIGN KEY (payment_id) REFERENCES payments(id),
    CONSTRAINT fk_gcash_demo_user FOREIGN KEY (user_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
