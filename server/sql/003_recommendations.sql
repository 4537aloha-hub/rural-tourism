-- 增量推荐快照；不改动已执行迁移，不覆盖用户资料。
CREATE TABLE IF NOT EXISTS recommendation_runs (
 id INT AUTO_INCREMENT PRIMARY KEY, user_id INT NOT NULL,
 input_snapshot JSON NOT NULL, meta_snapshot JSON NOT NULL,
 rule_version VARCHAR(64) NOT NULL,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE RESTRICT,
 INDEX idx_recommendation_user_date(user_id,created_at,id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS recommendations (
 id INT AUTO_INCREMENT PRIMARY KEY, run_id INT NOT NULL, village_id INT NOT NULL,
 rank_position INT NOT NULL, total_score DECIMAL(5,2) NOT NULL,
 result_snapshot JSON NOT NULL, village_snapshot JSON NOT NULL,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 FOREIGN KEY(run_id) REFERENCES recommendation_runs(id) ON DELETE RESTRICT,
 FOREIGN KEY(village_id) REFERENCES villages(id) ON DELETE RESTRICT,
 UNIQUE KEY uq_recommendation_rank(run_id,rank_position),
 UNIQUE KEY uq_recommendation_village(run_id,village_id),
 INDEX idx_recommendation_village(village_id),
 CONSTRAINT chk_recommendation_score CHECK(total_score BETWEEN 0 AND 100),
 CONSTRAINT chk_recommendation_rank CHECK(rank_position BETWEEN 1 AND 100)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
