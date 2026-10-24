-- MySQL >=8.0.16; UTC; 禁止把本文件改为 DROP/重建迁移。
CREATE TABLE IF NOT EXISTS users (
 id INT AUTO_INCREMENT PRIMARY KEY, openid VARCHAR(128) UNIQUE,
 demo_key VARCHAR(32) UNIQUE, nickname VARCHAR(50) NOT NULL, avatar VARCHAR(500) NOT NULL DEFAULT '',
 role ENUM('tourist','village_admin','system_admin') NOT NULL DEFAULT 'tourist',
 auth_mode ENUM('demo','password','wechat') NOT NULL,
 status ENUM('active','disabled') NOT NULL DEFAULT 'active',
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
 CONSTRAINT chk_demo_tourist CHECK (demo_key IS NULL OR (role='tourist' AND auth_mode='demo'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS admin_credentials (
 user_id INT PRIMARY KEY, username VARCHAR(64) NOT NULL UNIQUE, password_hash VARCHAR(255) NOT NULL,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS villages (
 id INT AUTO_INCREMENT PRIMARY KEY, name VARCHAR(100) NOT NULL, subtitle VARCHAR(200) NOT NULL,
 address VARCHAR(300) NOT NULL, introduction TEXT NOT NULL, cover VARCHAR(500) NOT NULL, gallery JSON NOT NULL,
 longitude DECIMAL(10,7) NOT NULL, latitude DECIMAL(10,7) NOT NULL, average_cost DECIMAL(9,2) NOT NULL,
 tourism_score DECIMAL(5,2) NOT NULL, transport_score DECIMAL(5,2) NOT NULL, accommodation_score DECIMAL(5,2) NOT NULL,
 season VARCHAR(100) NOT NULL, opening_hours VARCHAR(100) NOT NULL,
 source_type ENUM('demo','manual','monitor') NOT NULL DEFAULT 'demo', status ENUM('active','disabled') NOT NULL DEFAULT 'active',
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
 INDEX idx_village_status_id(status,id),
 CONSTRAINT chk_coordinates CHECK(longitude BETWEEN -180 AND 180 AND latitude BETWEEN -90 AND 90),
 CONSTRAINT chk_village_scores CHECK(tourism_score BETWEEN 0 AND 100 AND transport_score BETWEEN 0 AND 100 AND accommodation_score BETWEEN 0 AND 100),
 CONSTRAINT chk_village_cost CHECK(average_cost>=0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS tags (
 id INT PRIMARY KEY, name VARCHAR(50) NOT NULL UNIQUE, symbol VARCHAR(10) NOT NULL,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS village_tags (
 village_id INT NOT NULL, tag_id INT NOT NULL, PRIMARY KEY(village_id,tag_id), INDEX idx_tag_village(tag_id,village_id),
 FOREIGN KEY(village_id) REFERENCES villages(id) ON DELETE RESTRICT, FOREIGN KEY(tag_id) REFERENCES tags(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS village_admins (
 user_id INT NOT NULL, village_id INT NOT NULL, PRIMARY KEY(user_id,village_id),
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE RESTRICT, FOREIGN KEY(village_id) REFERENCES villages(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS scenic_spots (
 id INT AUTO_INCREMENT PRIMARY KEY, village_id INT NOT NULL, name VARCHAR(100) NOT NULL, description TEXT NOT NULL,
 price DECIMAL(9,2) NOT NULL, unit VARCHAR(100) NOT NULL, status ENUM('active','disabled') NOT NULL DEFAULT 'active',
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
 FOREIGN KEY(village_id) REFERENCES villages(id) ON DELETE RESTRICT, INDEX idx_scenic_village(village_id,status), CONSTRAINT chk_scenic_price CHECK(price>=0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS homestays (
 id INT AUTO_INCREMENT PRIMARY KEY, village_id INT NOT NULL, name VARCHAR(100) NOT NULL, description TEXT NOT NULL,
 price DECIMAL(9,2) NOT NULL, unit VARCHAR(100) NOT NULL, status ENUM('active','disabled') NOT NULL DEFAULT 'active',
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
 FOREIGN KEY(village_id) REFERENCES villages(id) ON DELETE RESTRICT, INDEX idx_homestay_village(village_id,status), CONSTRAINT chk_homestay_price CHECK(price>=0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS foods (
 id INT AUTO_INCREMENT PRIMARY KEY, village_id INT NOT NULL, name VARCHAR(100) NOT NULL, description TEXT NOT NULL,
 price DECIMAL(9,2) NOT NULL, unit VARCHAR(100) NOT NULL, status ENUM('active','disabled') NOT NULL DEFAULT 'active',
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
 FOREIGN KEY(village_id) REFERENCES villages(id) ON DELETE RESTRICT, INDEX idx_food_village(village_id,status), CONSTRAINT chk_food_price CHECK(price>=0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS environmental_data (
 id INT AUTO_INCREMENT PRIMARY KEY, village_id INT NOT NULL, record_date DATE NOT NULL,
 raw_metrics JSON NOT NULL, source_type ENUM('demo','manual','monitor') NOT NULL, source VARCHAR(300) NOT NULL,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 FOREIGN KEY(village_id) REFERENCES villages(id) ON DELETE RESTRICT, INDEX idx_raw_village_date(village_id,record_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS environmental_scores (
 id INT AUTO_INCREMENT PRIMARY KEY, village_id INT NOT NULL, raw_data_id INT NULL,
 air_score DECIMAL(6,3) NULL, water_score DECIMAL(6,3) NULL, soil_score DECIMAL(6,3) NULL,
 ecology_score DECIMAL(6,3) NULL, garbage_score DECIMAL(6,3) NULL, agriculture_score DECIMAL(6,3) NULL,
 total_score DECIMAL(6,3) NULL, level VARCHAR(20) NULL, status ENUM('complete','insufficient-data') NOT NULL,
 source_type ENUM('demo','manual','monitor') NOT NULL, source VARCHAR(300) NOT NULL, rule_version VARCHAR(64) NOT NULL,
 record_date DATE NOT NULL, updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 UNIQUE KEY uq_env_record(village_id,record_date,rule_version), INDEX idx_score_village_date(village_id,record_date,id),
 FOREIGN KEY(village_id) REFERENCES villages(id) ON DELETE RESTRICT, FOREIGN KEY(raw_data_id) REFERENCES environmental_data(id) ON DELETE RESTRICT,
 CONSTRAINT chk_env_range CHECK((air_score IS NULL OR air_score BETWEEN 0 AND 100) AND (water_score IS NULL OR water_score BETWEEN 0 AND 100) AND (soil_score IS NULL OR soil_score BETWEEN 0 AND 100) AND (ecology_score IS NULL OR ecology_score BETWEEN 0 AND 100) AND (garbage_score IS NULL OR garbage_score BETWEEN 0 AND 100) AND (agriculture_score IS NULL OR agriculture_score BETWEEN 0 AND 100) AND (total_score IS NULL OR total_score BETWEEN 0 AND 100)),
 CONSTRAINT chk_env_complete CHECK((status='complete' AND air_score IS NOT NULL AND water_score IS NOT NULL AND soil_score IS NOT NULL AND ecology_score IS NOT NULL AND garbage_score IS NOT NULL AND agriculture_score IS NOT NULL AND total_score IS NOT NULL AND level IS NOT NULL) OR (status='insufficient-data' AND total_score IS NULL AND level IS NULL AND (air_score IS NULL OR water_score IS NULL OR soil_score IS NULL OR ecology_score IS NULL OR garbage_score IS NULL OR agriculture_score IS NULL)))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS user_preferences (
 user_id INT PRIMARY KEY, budget_min DECIMAL(9,2) NULL, budget_max DECIMAL(9,2) NULL,
 budget_mode ENUM('strict','soft') NOT NULL, distance_limit_km DECIMAL(9,3) NULL,
 origin_longitude DECIMAL(10,7) NULL, origin_latitude DECIMAL(10,7) NULL,
 weight_mode ENUM('default','custom') NOT NULL, tourism_weight DECIMAL(5,3) NOT NULL, environment_weight DECIMAL(5,3) NOT NULL,
 transport_weight DECIMAL(5,3) NOT NULL, accommodation_weight DECIMAL(5,3) NOT NULL, price_weight DECIMAL(5,3) NOT NULL,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
 FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE RESTRICT,
 CONSTRAINT chk_pref_budget CHECK((budget_min IS NULL OR budget_min>=0) AND (budget_max IS NULL OR budget_max>=0) AND (budget_min IS NULL OR budget_max IS NULL OR budget_min<=budget_max)),
 CONSTRAINT chk_pref_origin CHECK((origin_longitude IS NULL AND origin_latitude IS NULL AND distance_limit_km IS NULL) OR (origin_longitude BETWEEN -180 AND 180 AND origin_latitude BETWEEN -90 AND 90 AND (distance_limit_km IS NULL OR distance_limit_km>0))),
 CONSTRAINT chk_pref_weights CHECK(tourism_weight BETWEEN 0 AND 5 AND environment_weight BETWEEN 0 AND 5 AND transport_weight BETWEEN 0 AND 5 AND accommodation_weight BETWEEN 0 AND 5 AND price_weight BETWEEN 0 AND 5 AND (weight_mode='default' OR tourism_weight+environment_weight+transport_weight+accommodation_weight+price_weight>0))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS user_preference_tags (
 user_id INT NOT NULL, tag_id INT NOT NULL, PRIMARY KEY(user_id,tag_id),
 FOREIGN KEY(user_id) REFERENCES user_preferences(user_id) ON DELETE RESTRICT, FOREIGN KEY(tag_id) REFERENCES tags(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS favorites (
 user_id INT NOT NULL, village_id INT NOT NULL, created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 PRIMARY KEY(user_id,village_id), INDEX idx_fav_user_date(user_id,created_at),
 FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE RESTRICT, FOREIGN KEY(village_id) REFERENCES villages(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS audit_logs (
 id INT AUTO_INCREMENT PRIMARY KEY, actor_id INT NOT NULL, action VARCHAR(100) NOT NULL,
 entity_type VARCHAR(50) NOT NULL, entity_id INT NOT NULL, created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 FOREIGN KEY(actor_id) REFERENCES users(id) ON DELETE RESTRICT, INDEX idx_audit_actor_date(actor_id,created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
