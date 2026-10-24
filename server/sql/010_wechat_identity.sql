-- OpenID 区分大小写。保留既有数据及唯一索引，不重建用户表。
ALTER TABLE users MODIFY openid VARCHAR(128) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL;
