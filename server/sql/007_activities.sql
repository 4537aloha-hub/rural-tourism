-- 阶段 5B：活动资料；无报名、支付或预订能力。
CREATE TABLE IF NOT EXISTS activities (
 id INT AUTO_INCREMENT PRIMARY KEY, village_id INT NOT NULL,
 demo_key VARCHAR(64) UNIQUE, title VARCHAR(100) NOT NULL, description TEXT NOT NULL,
 start_date DATE NOT NULL, end_date DATE NOT NULL, price DECIMAL(9,2) NOT NULL,
 unit VARCHAR(100) NOT NULL, source_type ENUM('demo','manual') NOT NULL,
 status ENUM('active','disabled') NOT NULL DEFAULT 'active',
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
 FOREIGN KEY(village_id) REFERENCES villages(id) ON DELETE RESTRICT,
 INDEX idx_activity_village(village_id,status,start_date),
 CONSTRAINT chk_activity_dates CHECK(end_date>=start_date), CONSTRAINT chk_activity_price CHECK(price>=0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
