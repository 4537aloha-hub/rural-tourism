# 增量迁移说明

当前结构版本：001～012。文件清单和对象说明见 ../../docs/数据库设计.md；执行入口为 ../src/scripts/database.ts，实际迁移实现以项目代码为准。

已有业务库正常启动不需要运行迁移或 seed。10A 已只读验证业务库 001～012 记录、SHA-256 与结构；独立测试库仍只有 001～009，后续升级验证尚未完成。

仅在获得目标库变更授权并完成备份后，使用：

```powershell
Set-Location D:\FrontDemo\rural-tourism
pnpm --filter @rural-tourism/server db:check
pnpm --filter @rural-tourism/server db:migrate
```

db:check 是连通性/配置检查，不能代替完整结构验收；db:migrate 只跳过已登记且校验和一致的版本。不可修改已应用文件或手工删除迁移记录来强制重跑。

MySQL 多条 DDL 不具备普通事务整体回滚保证。011 可能部分完成，遇错立即停止，比对实际字段、CHECK 和记录；不得反复执行或通过 DROP 清理。012 仅放宽三个乡村字段的空值约束，未知数据不得用 0 补齐。

本文命令为运维说明，10B 未执行。禁止将 db:seed 或完整导入脚本作为生产初始化步骤。迁移失败恢复见 ../../docs/数据库备份与恢复指南.md。
