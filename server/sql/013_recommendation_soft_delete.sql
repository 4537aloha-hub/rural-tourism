-- 推荐历史软删除支持：采用 status + deleted_at 软删除，严禁硬删除。
ALTER TABLE recommendation_runs
 ADD COLUMN status ENUM('active','deleted') NOT NULL DEFAULT 'active' AFTER rule_version,
 ADD COLUMN deleted_at DATETIME(3) NULL DEFAULT NULL AFTER status,
 ADD INDEX idx_recommendation_user_status_date(user_id,status,created_at,id);
