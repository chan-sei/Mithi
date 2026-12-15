-- Apply after 02-module10.sql. Existing Module 10 staff duties retain their values.
ALTER TABLE m10_staff
    MODIFY duty ENUM('support','finance','employee','marketing','moderator','marketplace-admin','catalog-admin') NOT NULL;

CREATE TABLE IF NOT EXISTS portal_announcements (
    id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
    title VARCHAR(180) NOT NULL,
    message TEXT NOT NULL,
    audience VARCHAR(30) NOT NULL DEFAULT 'all',
    author_id BIGINT UNSIGNED NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (author_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS portal_announcement_reads (
    announcement_id BIGINT UNSIGNED NOT NULL,
    user_id BIGINT UNSIGNED NOT NULL,
    PRIMARY KEY (announcement_id, user_id),
    FOREIGN KEY (announcement_id) REFERENCES portal_announcements(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS portal_tickets (
    id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
    kind ENUM('ticket','complaint','inquiry') NOT NULL,
    contact VARCHAR(190) NOT NULL,
    subject VARCHAR(180) NOT NULL,
    message TEXT NOT NULL,
    status ENUM('open','in_progress','resolved') NOT NULL DEFAULT 'open',
    resolution TEXT,
    created_by BIGINT UNSIGNED NOT NULL,
    updated_by BIGINT UNSIGNED NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (created_by) REFERENCES users(id),
    FOREIGN KEY (updated_by) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS portal_commissions (
    order_id BIGINT UNSIGNED PRIMARY KEY,
    amount DECIMAL(12,2) NOT NULL,
    note VARCHAR(500) NOT NULL,
    recorded_by BIGINT UNSIGNED NOT NULL,
    recorded_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (order_id) REFERENCES orders(id),
    FOREIGN KEY (recorded_by) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS portal_marketing_events (
    id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
    kind ENUM('promotion','campaign','flash_sale') NOT NULL,
    name VARCHAR(150) NOT NULL,
    description TEXT NOT NULL,
    starts_at DATETIME NOT NULL,
    ends_at DATETIME NOT NULL,
    enabled TINYINT(1) NOT NULL DEFAULT 1,
    created_by BIGINT UNSIGNED NOT NULL,
    FOREIGN KEY (created_by) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS portal_review_reports (
    id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
    product_id BIGINT UNSIGNED NOT NULL,
    source_reference VARCHAR(190) NOT NULL,
    excerpt TEXT NOT NULL,
    reason ENUM('inappropriate','spam','other') NOT NULL,
    status ENUM('reported','removal_requested','dismissed','removed') NOT NULL DEFAULT 'reported',
    decision TEXT,
    created_by BIGINT UNSIGNED NOT NULL,
    updated_by BIGINT UNSIGNED NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY (product_id, source_reference),
    FOREIGN KEY (product_id) REFERENCES products(id),
    FOREIGN KEY (created_by) REFERENCES users(id),
    FOREIGN KEY (updated_by) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS portal_catalog_terms (
    id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
    kind ENUM('brand','attribute','tag') NOT NULL,
    name VARCHAR(100) NOT NULL,
    description VARCHAR(500) NOT NULL DEFAULT '',
    is_active TINYINT(1) NOT NULL DEFAULT 1,
    UNIQUE KEY (kind, name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Seed the brand vocabulary from marketplace products without replacing catalog entries.
INSERT INTO portal_catalog_terms (kind, name)
SELECT DISTINCT 'brand', TRIM(brand) FROM products WHERE NULLIF(TRIM(brand), '') IS NOT NULL
ON DUPLICATE KEY UPDATE id=portal_catalog_terms.id;
