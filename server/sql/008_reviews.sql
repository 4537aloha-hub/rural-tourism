-- 用户评价需要管理员审核后公开；不直接回填资源或生态评分。
CREATE TABLE IF NOT EXISTS reviews (
 id INT AUTO_INCREMENT PRIMARY KEY, user_id INT NOT NULL, village_id INT NOT NULL,
 rating TINYINT NOT NULL, content VARCHAR(1000) NOT NULL,
 status ENUM('pending','approved','rejected','withdrawn') NOT NULL DEFAULT 'pending',
 reviewed_by INT NULL, reviewed_at DATETIME(3) NULL,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
 FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE RESTRICT, FOREIGN KEY(village_id) REFERENCES villages(id) ON DELETE RESTRICT,
 FOREIGN KEY(reviewed_by) REFERENCES users(id) ON DELETE RESTRICT,
 UNIQUE KEY uq_review_user_village(user_id,village_id), INDEX idx_review_village(village_id,status,id),
 CONSTRAINT chk_review_rating CHECK(rating BETWEEN 1 AND 5)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
