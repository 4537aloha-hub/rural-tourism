import { createApp } from '../app.js';
import { createDatabase, rows } from '../config/database.js';
import { parseEnv } from '../config/env.js';
import type { RowDataPacket } from 'mysql2/promise';

// 只连接已由集成测试初始化、带归属标记的独立库；不自动建库、迁移或播种。
const env = parseEnv(process.env),
  databaseName = process.env.DB_TEST_NAME || 'rural_tourism_stage2_test';
if (
  env.mode === 'production' ||
  !env.databaseEnabled ||
  databaseName === env.database.database ||
  !/^rural_tourism_[a-zA-Z0-9_]*test[a-zA-Z0-9_]*$/.test(databaseName)
)
  throw new Error('人工验收必须使用独立 rural_tourism_*test* 库');
const database = createDatabase({ ...env.database, database: databaseName });
try {
  await rows<RowDataPacket>(database, 'SELECT marker FROM stage2_test_owner');
} catch {
  await database.end();
  throw new Error('独立测试库尚未初始化或缺少本项目归属标记');
}
const server = createApp({
  database,
  jwtSecret: env.jwtSecret,
  demoAuthEnabled: true,
  corsOrigins: [
    'http://127.0.0.1:5174',
    'http://localhost:5174',
    'http://127.0.0.1:5176',
    'http://localhost:5176',
  ],
}).listen(3001, '127.0.0.1', () =>
  console.info(`人工验收 API: http://127.0.0.1:3001/api/ready · 独立库 ${databaseName}`),
);
server.on('error', async (error) => {
  console.error('人工验收 API 启动失败:', error.message);
  await database.end();
  process.exitCode = 1;
});
for (const signal of ['SIGINT', 'SIGTERM'] as const)
  process.once(signal, () =>
    server.close(async () => {
      await database.end();
      process.exitCode = 0;
    }),
  );
