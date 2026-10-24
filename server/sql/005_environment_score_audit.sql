-- 保留旧评分；同一天的重算追加新记录，原始数据必须属于相同乡村。
ALTER TABLE environmental_scores
 DROP INDEX uq_env_record,
 ADD INDEX idx_env_record_rule(village_id,record_date,rule_version),
 ADD COLUMN input_mode ENUM('legacy','raw','scores') NOT NULL DEFAULT 'legacy',
 ADD COLUMN scoring_details JSON NULL,
 ADD COLUMN created_by INT NULL,
 ADD CONSTRAINT fk_score_actor FOREIGN KEY(created_by) REFERENCES users(id) ON DELETE RESTRICT,
 ADD CONSTRAINT fk_score_raw_village FOREIGN KEY(raw_data_id,village_id) REFERENCES environmental_data(id,village_id) ON DELETE RESTRICT,
 ADD CONSTRAINT chk_score_input CHECK(input_mode='legacy' OR (input_mode='raw' AND raw_data_id IS NOT NULL AND scoring_details IS NOT NULL AND created_by IS NOT NULL) OR (input_mode='scores' AND raw_data_id IS NULL AND scoring_details IS NOT NULL AND created_by IS NOT NULL));
