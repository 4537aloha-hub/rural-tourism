import { readFileSync, realpathSync, statSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve, relative, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import mysql from 'mysql2/promise';
import { parse } from 'dotenv';
import { QUALITY_TABLES, assertAuditTarget, auditDataQuality } from './lib/data-quality.mjs';

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const miniRoot = realpathSync(resolve(projectRoot, 'mini-program'));
function inspectImage(value) {
  if (!/^\/static\/[\w./-]+$/.test(value) || value.includes('..')) {
    try {
      const url = new URL(value);
      return url.protocol === 'https:' && !url.username && !url.password
        ? 'remote-unverified'
        : 'invalid';
    } catch {
      return 'invalid';
    }
  }
  try {
    const path = realpathSync(resolve(miniRoot, `.${value}`));
    const subpath = relative(miniRoot, path);
    if (subpath.startsWith('..') || isAbsolute(subpath)) return 'invalid';
    const stat = statSync(path);
    return stat.isFile() && stat.size > 0 ? 'available' : 'not-found';
  } catch {
    return 'not-found';
  }
}

let connection;
try {
  // 固定项目配置路径，只取数据库连接字段，不输出凭据。
  const fileEnv = parse(readFileSync(resolve(projectRoot, 'server/.env')));
  const env = { ...fileEnv, ...process.env };
  assertAuditTarget(env);
  connection = await mysql.createConnection({
    host: env.DB_HOST,
    port: Number(env.DB_PORT || '3306'),
    database: env.DB_NAME,
    user: env.DB_USER,
    password: env.DB_PASSWORD,
    charset: 'utf8mb4',
    timezone: 'Z',
    dateStrings: true,
    decimalNumbers: true,
    connectTimeout: 5000,
    multipleStatements: false,
  });
  await connection.query('SET SESSION TRANSACTION READ ONLY');
  await connection.beginTransaction();
  const [[target]] = await connection.query('SELECT DATABASE() AS name,VERSION() AS version');
  if (target.name !== 'rural_tourism') throw new Error('数据库目标不符');
  const [columnRows] = await connection.execute(
    'SELECT TABLE_NAME AS tableName,COLUMN_NAME AS columnName FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=? ORDER BY TABLE_NAME,ORDINAL_POSITION',
    ['rural_tourism'],
  );
  const columns = Object.fromEntries(
    QUALITY_TABLES.map((table) => [
      table,
      columnRows.filter((row) => row.tableName === table).map((row) => row.columnName),
    ]),
  );
  const data = {};
  for (const table of QUALITY_TABLES) {
    // 表名只来自固定白名单，无用户输入；不读取身份、密码、个人记录或审计日志。
    const [[count]] = await connection.query(`SELECT COUNT(*) AS total FROM \`${table}\``);
    if (Number(count.total) > 10000) throw new Error('数据量超出单次审计限制，需要分页方案');
    const order = table === 'village_tags' ? 'village_id,tag_id' : 'id';
    [data[table]] = await connection.query(`SELECT * FROM \`${table}\` ORDER BY ${order}`);
  }
  const [migrations] = await connection.query(
    'SELECT version FROM schema_migrations ORDER BY version',
  );
  await connection.rollback();
  await connection.end();
  connection = undefined;
  const report = {
    target: '127.0.0.1:3306/rural_tourism',
    mysqlVersion: target.version,
    migrations: migrations.map((row) => row.version),
    ...auditDataQuality(data, columns, inspectImage),
  };
  const directory = resolve(projectRoot, 'backups');
  mkdirSync(directory, { recursive: true });
  const output = resolve(
    directory,
    `stage7a-data-quality_${new Date().toISOString().replace(/[-:.]/g, '')}_${randomUUID().slice(0, 8)}.json`,
  );
  writeFileSync(output, `${JSON.stringify(report, null, 2)}\n`, { flag: 'wx' });
  console.info(
    JSON.stringify({
      output,
      counts: report.counts,
      severityCounts: report.severityCounts,
      schemaGapCount: report.schemaGaps.length,
    }),
  );
  // review/warning/info 不是运行失败；error 表示结构化检查发现阻断异常，仍不自动修复。
  if (report.severityCounts.error) process.exitCode = 2;
} catch {
  console.error(
    '只读质量检查未完成：请核对本地目标库、连接、表结构和审计范围；未输出凭据或 SQL 错误详情。',
  );
  process.exitCode = 1;
} finally {
  if (connection) {
    await connection.rollback().catch(() => {});
    await connection.end();
  }
}
