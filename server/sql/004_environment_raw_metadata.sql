-- 单条原子 ALTER，给原始数据补充归属、录入者和输入规则版本。
ALTER TABLE environmental_data
 ADD COLUMN created_by INT NULL,
 ADD COLUMN input_rule_version VARCHAR(64) NULL,
 ADD UNIQUE KEY uq_raw_id_village(id,village_id),
 ADD CONSTRAINT fk_raw_actor FOREIGN KEY(created_by) REFERENCES users(id) ON DELETE RESTRICT;
