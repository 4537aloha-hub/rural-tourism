-- 阶段7B：只增加可空JSON元数据；不回填、不改来源类型/价格/评分、不删除数据。
-- 每条ALTER是独立DDL；失败必须停止，核查部分完成状态后再决定后续操作。
ALTER TABLE villages ADD COLUMN data_provenance JSON NULL,
 ADD CONSTRAINT chk_village_provenance CHECK(data_provenance IS NULL OR JSON_TYPE(data_provenance)='OBJECT');
ALTER TABLE scenic_spots ADD COLUMN data_provenance JSON NULL,
 ADD CONSTRAINT chk_scenic_provenance CHECK(data_provenance IS NULL OR JSON_TYPE(data_provenance)='OBJECT');
ALTER TABLE homestays ADD COLUMN data_provenance JSON NULL,
 ADD CONSTRAINT chk_homestay_provenance CHECK(data_provenance IS NULL OR JSON_TYPE(data_provenance)='OBJECT');
ALTER TABLE foods ADD COLUMN data_provenance JSON NULL,
 ADD CONSTRAINT chk_food_provenance CHECK(data_provenance IS NULL OR JSON_TYPE(data_provenance)='OBJECT');
ALTER TABLE activities ADD COLUMN data_provenance JSON NULL,
 ADD CONSTRAINT chk_activity_provenance CHECK(data_provenance IS NULL OR JSON_TYPE(data_provenance)='OBJECT');
