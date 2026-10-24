-- SQL CHECK 对 NULL 表达式按 UNKNOWN 接受；显式拒绝只有一半坐标的记录。
ALTER TABLE user_preferences DROP CHECK chk_pref_origin, ADD CONSTRAINT chk_pref_origin CHECK (
 (origin_longitude IS NULL AND origin_latitude IS NULL AND distance_limit_km IS NULL)
 OR (origin_longitude IS NOT NULL AND origin_latitude IS NOT NULL
 AND origin_longitude BETWEEN -180 AND 180 AND origin_latitude BETWEEN -90 AND 90
 AND (distance_limit_km IS NULL OR distance_limit_km > 0))
);
