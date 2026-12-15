-- Additive migration for the payment and finance module (mithi_v2 schema).
-- Existing payment methods, statuses, records and references are retained.
-- Requires the existing users, orders and payments tables from a compatible
-- mithi_v2 database. Back up the target and resolve duplicate references first.
-- This file defines module schema only; it does not copy accounts, products,
-- orders, payment history, or the local test database. Seller finance reports
-- are calculated from existing order, payment and refund records in the app.
-- The wallet attempts table below supports simulated local payments only;
-- creating it does not enable demo mode or connect a real payment provider.
ALTER TABLE payments
  MODIFY method ENUM('gcash','cod','card','maya','bank') NOT NULL,
  MODIFY status ENUM('pending','paid','failed','refunded','cancelled') NOT NULL DEFAULT 'pending';

-- MySQL 8 does not support ADD COLUMN IF NOT EXISTS.
SET @finance_column_sql = IF(EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'payments' AND column_name = 'reference_no'), 'SELECT 1', 'ALTER TABLE payments ADD COLUMN reference_no VARCHAR(120) DEFAULT NULL');
PREPARE finance_column_statement FROM @finance_column_sql; EXECUTE finance_column_statement; DEALLOCATE PREPARE finance_column_statement;
SET @finance_column_sql = IF(EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'payments' AND column_name = 'verified_by'), 'SELECT 1', 'ALTER TABLE payments ADD COLUMN verified_by BIGINT UNSIGNED DEFAULT NULL');
PREPARE finance_column_statement FROM @finance_column_sql; EXECUTE finance_column_statement; DEALLOCATE PREPARE finance_column_statement;
SET @finance_column_sql = IF(EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'payments' AND column_name = 'verified_at'), 'SELECT 1', 'ALTER TABLE payments ADD COLUMN verified_at DATETIME DEFAULT NULL');
PREPARE finance_column_statement FROM @finance_column_sql; EXECUTE finance_column_statement; DEALLOCATE PREPARE finance_column_statement;
SET @finance_column_sql = IF(EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'payments' AND column_name = 'failure_reason'), 'SELECT 1', 'ALTER TABLE payments ADD COLUMN failure_reason VARCHAR(500) DEFAULT NULL');
PREPARE finance_column_statement FROM @finance_column_sql; EXECUTE finance_column_statement; DEALLOCATE PREPARE finance_column_statement;

UPDATE payments SET reference_no = reference WHERE reference_no IS NULL AND reference IS NOT NULL;

-- Resolve duplicate non-NULL (method, reference_no) pairs before running this
-- migration. The unique index protects against duplicate payment references.
SET @finance_index_exists = (
  SELECT COUNT(*) FROM information_schema.statistics
  WHERE table_schema = DATABASE() AND table_name = 'payments'
    AND index_name = 'uq_payments_method_reference'
);
SET @finance_index_sql = IF(@finance_index_exists = 0,
  'CREATE UNIQUE INDEX uq_payments_method_reference ON payments (method, reference_no)',
  'SELECT 1');
PREPARE finance_index_statement FROM @finance_index_sql;
EXECUTE finance_index_statement;
DEALLOCATE PREPARE finance_index_statement;

ALTER TABLE orders
  MODIFY payment_status ENUM('unpaid','paid','refunded','pending','failed') NOT NULL DEFAULT 'unpaid';

CREATE TABLE IF NOT EXISTS payment_verifications (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  payment_id BIGINT UNSIGNED NOT NULL,
  verifier_id BIGINT UNSIGNED NOT NULL,
  previous_status VARCHAR(20) NOT NULL,
  new_status VARCHAR(20) NOT NULL,
  notes VARCHAR(500) DEFAULT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_payment_verifications_payment (payment_id, created_at),
  CONSTRAINT fk_payment_verifications_payment FOREIGN KEY (payment_id) REFERENCES payments(id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_payment_verifications_user FOREIGN KEY (verifier_id) REFERENCES users(id)
    ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Local simulated GCash/Maya attempt tracking. Also available as the separate
-- gcash_demo_migration.sql for databases that already applied this migration.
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

CREATE TABLE IF NOT EXISTS refund_requests (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  payment_id BIGINT UNSIGNED NOT NULL,
  order_id BIGINT UNSIGNED NOT NULL,
  user_id BIGINT UNSIGNED NOT NULL,
  amount DECIMAL(12,2) NOT NULL,
  reason VARCHAR(500) NOT NULL,
  status ENUM('pending','approved','rejected','completed') NOT NULL DEFAULT 'pending',
  admin_notes VARCHAR(1000) DEFAULT NULL,
  provider_reference VARCHAR(100) DEFAULT NULL,
  reviewed_by BIGINT UNSIGNED DEFAULT NULL,
  requested_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  reviewed_at DATETIME DEFAULT NULL,
  KEY idx_refund_requests_payment (payment_id, status),
  KEY idx_refund_requests_user (user_id, requested_at),
  CONSTRAINT fk_refund_requests_payment FOREIGN KEY (payment_id) REFERENCES payments(id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_refund_requests_order FOREIGN KEY (order_id) REFERENCES orders(id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_refund_requests_user FOREIGN KEY (user_id) REFERENCES users(id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_refund_requests_reviewer FOREIGN KEY (reviewed_by) REFERENCES users(id)
    ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
