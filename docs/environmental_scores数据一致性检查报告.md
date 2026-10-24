# environmental_scores 数据一致性检查报告

日期：2026-10-13（Asia/Shanghai）。结论：**没有发现真实数据变化；之前的摘要不一致是两种读取协议对零毫秒 DATETIME 的字符串表示不同造成的误报。** 备份与当前表的 10 条记录、20 个字段全部一致，新增、删除及字段变更均为 0。本轮没有修复、导入、恢复或写入数据库。

## 范围和输入证据

- 当前数据库：本地 127.0.0.1:3306 的 rural_tourism，只读取 environmental_scores 及其列元数据；再次查询 DATABASE() 核对目标。
- 迁移前备份：backups/rural_tourism_pre_010_20261013140628_5d879245.sql，575809 字节，SHA-256 8280a90bb619b0765a8c84e285e2844d0cfd84db8bcbd837e20ed6803e79e8ff。文件完整性复核通过。
- 迁移前摘要：backups/010-migration_20261013141835_cd71459f.baseline.json。
- 原异常记录：backups/010-final-verification_20261013.json，保留不覆盖。
- 本次证据：backups/environmental_scores_consistency_20261013144849_5c39616b.json。
- 可重复工具：server/scripts/check-environment-consistency.mjs，实际执行退出码 0。

备份只在内存中解析目标表的建表文本和逐行 INSERT 文本，**这些 SQL 文本没有发送到数据库**。数据库实际语句仅为 SELECT，没有 INSERT、UPDATE、DELETE、ALTER、迁移、备份恢复或测试数据写入。没有访问其他项目的业务表。

## 对比方法

1. 对备份校验 SHA-256，按 UTF-8 严格解码；提取 environmental_scores 的定义及完整列名数据，处理 SQL 字符串转义、NULL 和精确十进制，不导入 SQL。
2. 从 information_schema 读取列定义，按 ORDINAL_POSITION 固定 20 个字段顺序；核对备份与当前列名、顺序、类型及小数/时间精度。
3. 使用同一个连接、相同 SELECT 字段列表和 ORDER BY id ASC，分别通过 mysql2.execute（二进制协议）和 mysql2.query（文本协议）读取当前表。检测重复主键，并按整数主键与备份逐行对应。
4. 对三份数据采用完全相同的标准化：NULL 保持 JSON null；整数采用精确十进制文本；DECIMAL 按声明精度补齐小数位，不使用浮点计算或舍入；DATE 为 YYYY-MM-DD；DATETIME(3) 为 YYYY-MM-DD HH:mm:ss.SSS，补齐零毫秒，不改变数据库日期时间字面值或转换时区。
5. 文本保持 UTF-8 原文，不折叠大小写、空白或 Unicode 差异；JSON 对象键递归排序，数组顺序保留。比较字段值后再对固定字段数组计算 UTF-8 SHA-256。
6. 另外保留未经标准化的两种协议返回值，复现原始 JSON.stringify 摘要，验证历史迁移基线和误报原因。

DATETIME 是数据库时间字面值，未通过 JavaScript Date、系统区域格式或时区换算进行比较。当前小数评分字段的声明小数位为 3，比较过程中不丢失精度。主键为整数 id，排序不依赖字符串排序规则。

## 逐行结果

| 主键 id | 备份记录 | 当前记录 | 比较字段数 | 实际字段变更 |
| ------- | -------- | -------- | ---------- | ------------ |
| 1       | 存在     | 存在     | 20         | 0            |
| 2       | 存在     | 存在     | 20         | 0            |
| 3       | 存在     | 存在     | 20         | 0            |
| 4       | 存在     | 存在     | 20         | 0            |
| 5       | 存在     | 存在     | 20         | 0            |
| 6       | 存在     | 存在     | 20         | 0            |
| 7       | 存在     | 存在     | 20         | 0            |
| 8       | 存在     | 存在     | 20         | 0            |
| 9       | 存在     | 存在     | 20         | 0            |
| 10      | 存在     | 存在     | 20         | 0            |

共比较 200 个字段值：新增主键 0、删除主键 0、字段值变化 0，没有真实变化的主键/字段/前后值需要列出。评分、日期、来源、规则版本、缺失项及其他字段均与备份一致。两种协议标准化后的当前记录也一致。

## 原摘要为什么不一致

原迁移脚本按主键读取后直接执行 SHA256(JSON.stringify(rows))，基线及迁移即时检查使用 execute；后续复查改用 query，没有统一日期字符串格式。原临时检查通过终端脚本执行，没有保存独立源文件；执行方式由历史工具记录和既有报告确认，本轮工具已按相同字段顺序复现，并匹配保存的基线 SHA-256。

同一批主键 1～10 的 updated_at 都出现以下**表示差异**：

| 来源             | 原始返回字符串          |
| ---------------- | ----------------------- |
| mysql2.execute   | 2026-09-30 00:00:00     |
| mysql2.query     | 2026-09-30 00:00:00.000 |
| SQL 备份         | 2026-09-30 00:00:00.000 |
| 标准化后三份数据 | 2026-09-30 00:00:00.000 |

这不是时间改变，也不是迁移前后值变化。mysql2 3.24.5 的二进制解析实现 `readDateTimeString` 仅在返回包带微秒部分时追加小数；零毫秒值可能只产生秒级字符串。文本解析在 dateStrings=true 时直接读取服务端的日期文本，因此保留 DATETIME(3) 的 .000。
本地依据：server/node_modules/mysql2/lib/packets/packet.js 的 readDateTimeString（353～395 行）、lib/parsers/binary_parser.js 的日期分支（48～55 行）、lib/parsers/text_parser.js 的日期文本分支（58～68 行）。没有修改驱动或依赖。

实测未经标准化的摘要：

```text
迁移基线 / 当前 execute：
8e52acdf8bcdcac3f88c56f38a216ffe7d9619dc4ab82de1681b08d75c752c1b

备份 / 当前 query：
3ab0a3ad4ca828b05d1db1d8ae5a3d2b39ac229107ac1fead0545f8669aec942
```

当前 execute 摘要与原迁移基线**完全一致**；备份原始摘要与当前 query **完全一致**。原始协议之间唯一的字段差异是上述 10 个 updated_at 的 .000 后缀。

统一字段表示后，备份、当前 execute、当前 query 三者 SHA-256 都为：

```text
eb6190dea5c1c521da009e132f5389d73ae0cc912a879c4b5fcd9db4bc6eaeac
```

因此可以确认之前的告警由校验方法造成，无须恢复备份或修复业务数据。规范摘要使用固定字段数组结构，与旧的未经规范化对象摘要格式不同，不应直接跨格式比较哈希。

## 可重复验证

在项目根目录执行，无需安装新依赖：

```powershell
node server/scripts/check-environment-consistency.mjs
```

工具固定核对本地 rural_tourism，重新校验指定备份与基线，仅读取目标表；每次生成新的带时间和随机后缀的 JSON 证据到已忽略的 backups/，不会覆盖历史证据。运行时不打印数据库密码、JWT 或其他表数据。
预期退出码 0，dataConsistent=true、added/deleted/changed 均为空、三份 canonicalHashes 相同、executeMatchesOriginalBaseline=true，且 mismatchExplainedByZeroMillisecondSuffix=true。若将来发生真实变化，报告会列出主键、字段和前后值并返回非零退出码；仍不执行修复。

本结论针对本次实际读取时的 environmental_scores，与未来运行中新产生的数据变化区分；不扩大为正式微信联调或其他阶段验收已完成的结论。
