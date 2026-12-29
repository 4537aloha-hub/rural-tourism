-- 阶段8：游客信息纠错反馈表（支撑四层数据治理闭环：游客纠错 -> 管理员复核）。
CREATE TABLE IF NOT EXISTS village_corrections (
  id INT NOT NULL AUTO_INCREMENT,
  village_id INT NOT NULL,
  user_id INT NOT NULL,
  field_path VARCHAR(64) NOT NULL,
  description VARCHAR(500) NOT NULL,
  suggested_value VARCHAR(300) NOT NULL DEFAULT '',
  status ENUM('pending', 'resolved', 'dismissed') NOT NULL DEFAULT 'pending',
  resolution_note VARCHAR(500) NOT NULL DEFAULT '',
  handled_by INT NULL,
  handled_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_corrections_village_status (village_id, status),
  KEY idx_corrections_created (created_at),
  CONSTRAINT fk_corrections_village FOREIGN KEY (village_id) REFERENCES villages(id) ON DELETE CASCADE,
  CONSTRAINT fk_corrections_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_corrections_handler FOREIGN KEY (handled_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
