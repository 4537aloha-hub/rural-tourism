import { parseEnv } from '../config/env.js';
import { createDatabase, rows } from '../config/database.js';
import type { RowDataPacket } from 'mysql2/promise';
import { migrate } from './migrations.js';
import { seed } from './seed.js';
const env = parseEnv(process.env);
if (!env.databaseEnabled) throw new Error('请先配置 DB_ENABLED=true 与数据库专用账号');
const pool = createDatabase(env.database);
try {
  const action = process.argv[2];
  if (action === 'check') {
    const result = await rows<RowDataPacket>(pool, 'SELECT VERSION() AS version,DATABASE() AS db');
    const tables = await rows<RowDataPacket>(
      pool,
      'SELECT TABLE_NAME AS name FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE()',
    );
    console.info({
      mysqlVersion: result[0]?.version,
      database: result[0]?.db,
      tableNames: tables.map((table) => table.name),
    });
  } else if (action === 'migrate') {
    await migrate(pool);
    console.info('数据库迁移完成（已执行版本自动跳过）');
  } else if (action === 'seed') {
    if (env.mode === 'production' || !env.demoAuthEnabled)
      throw new Error('演示种子仅在明确启用演示的开发/测试环境运行');
    const result = await seed(pool, {
      system: process.env.SEED_SYSTEM_ADMIN_PASSWORD ?? '',
      villageA: process.env.SEED_VILLAGE_ADMIN_A_PASSWORD ?? '',
      villageB: process.env.SEED_VILLAGE_ADMIN_B_PASSWORD ?? '',
    });
    console.info('演示种子完成', result);
  } else throw new Error('支持 check、migrate、seed');
} catch (error) {
  console.error(
    error instanceof Error && !('sql' in error)
      ? error.message
      : '数据库命令失败，请检查连接、权限或迁移状态（未输出凭据/SQL）',
  );
  process.exitCode = 1;
} finally {
  await pool.end();
}
