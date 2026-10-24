CREATE TABLE IF NOT EXISTS tourism_resource_scores (
 id INT AUTO_INCREMENT PRIMARY KEY, village_id INT NOT NULL,
 landscape_score DECIMAL(6,3) NOT NULL, culture_score DECIMAL(6,3) NOT NULL, activities_score DECIMAL(6,3) NOT NULL,
 accommodation_score DECIMAL(6,3) NOT NULL, dining_score DECIMAL(6,3) NOT NULL, transport_score DECIMAL(6,3) NOT NULL,
 facilities_score DECIMAL(6,3) NOT NULL, visitor_rating_score DECIMAL(6,3) NOT NULL,
 total_score DECIMAL(5,2) NOT NULL, weights JSON NOT NULL, rule_version VARCHAR(64) NOT NULL,
 source_type ENUM('demo','manual') NOT NULL, source VARCHAR(300) NOT NULL, record_date DATE NOT NULL,
 created_by INT NOT NULL, created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 FOREIGN KEY(village_id) REFERENCES villages(id) ON DELETE RESTRICT,
 FOREIGN KEY(created_by) REFERENCES users(id) ON DELETE RESTRICT,
 INDEX idx_resource_score_village_date(village_id,record_date,id),
 CONSTRAINT chk_resource_evaluation CHECK(landscape_score BETWEEN 0 AND 100 AND culture_score BETWEEN 0 AND 100 AND activities_score BETWEEN 0 AND 100 AND accommodation_score BETWEEN 0 AND 100 AND dining_score BETWEEN 0 AND 100 AND transport_score BETWEEN 0 AND 100 AND facilities_score BETWEEN 0 AND 100 AND visitor_rating_score BETWEEN 0 AND 100 AND total_score BETWEEN 0 AND 100)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
