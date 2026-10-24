-- 待用户确认后执行。只放宽乡村资料的三个字段；不更新、回填或删除业务数据。
-- 单条 ALTER 将坐标配对约束与可空字段一起生效，避免出现只有半组坐标。
ALTER TABLE villages
 MODIFY COLUMN longitude DECIMAL(10,7) NULL DEFAULT NULL,
 MODIFY COLUMN latitude DECIMAL(10,7) NULL DEFAULT NULL,
 MODIFY COLUMN average_cost DECIMAL(9,2) NULL DEFAULT NULL,
 DROP CHECK chk_coordinates,
 ADD CONSTRAINT chk_coordinates CHECK (
  (longitude IS NULL AND latitude IS NULL)
  OR (longitude IS NOT NULL AND latitude IS NOT NULL
   AND longitude BETWEEN -180 AND 180 AND latitude BETWEEN -90 AND 90)
 );
