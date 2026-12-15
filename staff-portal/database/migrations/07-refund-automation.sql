-- Apply after the Module 10 and marketplace migrations.
ALTER TABLE order_items ADD COLUMN refund_category_id BIGINT UNSIGNED NULL;

-- Preserve the category available at upgrade time for earlier purchases.
UPDATE order_items i JOIN products p ON p.id=i.product_id
SET i.refund_category_id=p.category_id WHERE p.category_id IS NOT NULL;

ALTER TABLE returns
    ADD COLUMN approval_source ENUM('system','administrator') NULL,
    ADD COLUMN payout_status ENUM('processing','failed') NULL,
    ADD COLUMN payout_attempt INT UNSIGNED NOT NULL DEFAULT 0,
    ADD COLUMN submission_key CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL;

ALTER TABLE returns
    ADD UNIQUE KEY m10_submission_key (user_id, submission_key),
    ADD KEY m10_customer_refund_activity (user_id, requested_at);

CREATE TABLE m10_refund_settings (
    id TINYINT UNSIGNED PRIMARY KEY,
    is_enabled TINYINT(1) NOT NULL DEFAULT 1,
    automatic_limit DECIMAL(12,2) NOT NULL DEFAULT 500.00,
    support_limit DECIMAL(12,2) NOT NULL DEFAULT 3000.00,
    recent_request_limit SMALLINT UNSIGNED NOT NULL DEFAULT 2,
    eligible_reasons VARCHAR(500) NOT NULL,
    updated_by BIGINT UNSIGNED NULL,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

INSERT INTO m10_refund_settings(id, eligible_reasons)
VALUES (1, '["Damaged item","Wrong item","Spoiled item","Contaminated item"]');

CREATE TABLE m10_refund_category_rules (
    category_id BIGINT UNSIGNED PRIMARY KEY,
    profile ENUM('manual','perishable','fragile','clothing','household','electronics') NOT NULL,
    FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE m10_refund_evaluations (
    return_id BIGINT UNSIGNED PRIMARY KEY,
    submitted_event_id BIGINT UNSIGNED NOT NULL,
    decision ENUM('auto_approved','support_review','admin_review') NOT NULL,
    decision_reason VARCHAR(255) NOT NULL,
    category_name VARCHAR(100) NULL,
    profile VARCHAR(30) NOT NULL,
    priority TINYINT(1) NOT NULL DEFAULT 0,
    automatic_limit DECIMAL(12,2) NOT NULL,
    support_limit DECIMAL(12,2) NOT NULL,
    refundable_item_value DECIMAL(12,2) NOT NULL,
    photo_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    KEY m10_evaluation_photo (photo_hash, created_at),
    FOREIGN KEY (return_id) REFERENCES returns(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
