# 数据库增量迁移说明

本目录包含 MySQL 8.0+ 数据库结构与数据的增量迁移 SQL 脚本（`001`～`014`），执行入口为 `server/src/scripts/database.ts`。

## 常用命令

在项目根目录执行：

```bash
# 检查数据库连通性与配置
pnpm --filter @rural-tourism/server db:check

# 按版本号顺序执行未应用的增量迁移
pnpm --filter @rural-tourism/server db:migrate

# （仅本地开发）写入演示基础数据
pnpm --filter @rural-tourism/server db:seed
```

## 注意事项

- `db:migrate` 会校验已登记迁移文件的 SHA-256 校验和，请勿修改已应用的历史迁移文件。
- MySQL 对部分 DDL 不支持事务整体回滚，执行生产变更前请先完成数据库备份。
- 生产环境禁止直接运行 `db:seed`。
