CREATE TABLE IF NOT EXISTS browsing_history (
 user_id INT NOT NULL, village_id INT NOT NULL, village_snapshot JSON NOT NULL,
 status ENUM('active','deleted') NOT NULL DEFAULT 'active', viewed_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 PRIMARY KEY(user_id,village_id), FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE RESTRICT,
 FOREIGN KEY(village_id) REFERENCES villages(id) ON DELETE RESTRICT, INDEX idx_history_user_date(user_id,status,viewed_at,village_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS trips (
 id INT AUTO_INCREMENT PRIMARY KEY, user_id INT NOT NULL, start_date DATE NOT NULL,
 days TINYINT NOT NULL, people_count TINYINT NOT NULL, budget DECIMAL(9,2) NOT NULL,
 estimated_cost DECIMAL(11,2) NOT NULL, input_snapshot JSON NOT NULL, plan_snapshot JSON NOT NULL,
 rule_version VARCHAR(64) NOT NULL, status ENUM('active','deleted') NOT NULL DEFAULT 'active',
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
 FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE RESTRICT, INDEX idx_trip_user_date(user_id,status,created_at,id),
 CONSTRAINT chk_trip_limits CHECK(days BETWEEN 1 AND 7 AND people_count BETWEEN 1 AND 20 AND budget>0 AND estimated_cost>=0 AND estimated_cost<=budget)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS trip_stops (
 trip_id INT NOT NULL, day_number TINYINT NOT NULL, village_id INT NOT NULL,
 PRIMARY KEY(trip_id,day_number), UNIQUE KEY uq_trip_village(trip_id,village_id),
 FOREIGN KEY(trip_id) REFERENCES trips(id) ON DELETE RESTRICT, FOREIGN KEY(village_id) REFERENCES villages(id) ON DELETE RESTRICT,
 CONSTRAINT chk_trip_day CHECK(day_number BETWEEN 1 AND 7)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
