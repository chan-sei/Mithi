-- Apply once after importing the marketplace tables.
CREATE TABLE m10_staff (
 user_id BIGINT UNSIGNED PRIMARY KEY,
 duty ENUM('support','finance') NOT NULL,
 FOREIGN KEY (user_id) REFERENCES users(id)
) ENGINE=InnoDB;

CREATE TABLE m10_details (
 return_id BIGINT UNSIGNED PRIMARY KEY,
 kind ENUM('return','refund') NOT NULL,
 description VARCHAR(1000) NOT NULL,
 FOREIGN KEY (return_id) REFERENCES returns(id)
) ENGINE=InnoDB;

CREATE TABLE m10_events (
 id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
 return_id BIGINT UNSIGNED NOT NULL,
 actor_id BIGINT UNSIGNED NOT NULL,
 event VARCHAR(60) NOT NULL,
 note VARCHAR(1000) NOT NULL,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 INDEX (return_id,id),
 FOREIGN KEY (return_id) REFERENCES returns(id),
 FOREIGN KEY (actor_id) REFERENCES users(id)
) ENGINE=InnoDB;

CREATE TABLE m10_evidence (
 id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
 return_id BIGINT UNSIGNED NOT NULL,
 mime VARCHAR(30) NOT NULL,
 image_data MEDIUMBLOB NOT NULL,
 FOREIGN KEY (return_id) REFERENCES returns(id)
) ENGINE=InnoDB;

CREATE TABLE m10_disputes (
 return_id BIGINT UNSIGNED PRIMARY KEY,
 complaint VARCHAR(1000) NOT NULL,
 opened_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 resolution VARCHAR(1000),
 resolved_at DATETIME,
 FOREIGN KEY (return_id) REFERENCES returns(id)
) ENGINE=InnoDB;

CREATE TABLE m10_payouts (
 return_id BIGINT UNSIGNED PRIMARY KEY,
 external_reference VARCHAR(100) NOT NULL UNIQUE,
 recorded_by BIGINT UNSIGNED NOT NULL,
 recorded_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY (return_id) REFERENCES returns(id),
 FOREIGN KEY (recorded_by) REFERENCES users(id)
) ENGINE=InnoDB;
CREATE INDEX m10_item_status ON returns(order_item_id,status);

-- This migration is designed for the existing Mithi V2 marketplace schema.
