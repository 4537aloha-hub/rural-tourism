// 10A数据库只读审计：不导入迁移执行器、不创建测试库、不运行seed。
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { parse } from 'dotenv';
import mysql from 'mysql2/promise';
import { assertRequiredSchema } from '../src/config/schema.ts';

const env = parse(readFileSync(new URL('../.env', import.meta.url)));
assert.equal(env.DB_HOST, '127.0.0.1');
assert.equal(Number(env.DB_PORT || 3306), 3306);
assert.equal(env.DB_NAME, 'rural_tourism');
assert.notEqual(env.NODE_ENV, 'production');
const report = {
  executedAt: new Date().toISOString(),
  target: '127.0.0.1:3306/rural_tourism',
  migrations: [],
  checks: [],
  schema: {},
  isolatedDatabase: null,
};
let db;
const query = async (sql, values = []) => (await db.query({ sql, values, timeout: 4000 }))[0];
function check(name, valid) {
  report.checks.push({ name, passed: !!valid });
  assert.ok(valid, name);
}
// 只解析本项目受控DDL的列定义，不执行SQL；逗号只在括号/字符串之外分隔。
function definitions(body) {
  const result = [];
  let depth = 0,
    quoted = false,
    start = 0;
  for (let i = 0; i < body.length; i++) {
    if (body[i] === "'" && body[i - 1] !== '\\') quoted = !quoted;
    if (!quoted) {
      if (body[i] === '(') depth++;
      if (body[i] === ')') depth--;
      if (body[i] === ',' && depth === 0) {
        result.push(body.slice(start, i).trim());
        start = i + 1;
      }
    }
  }
  result.push(body.slice(start).trim());
  return result;
}
const normalize = (value) => value.toLowerCase().replace(/\s/g, '');
try {
  db = await mysql.createConnection({
    host: env.DB_HOST,
    port: 3306,
    database: env.DB_NAME,
    user: env.DB_USER,
    password: env.DB_PASSWORD,
    connectTimeout: 4000,
    dateStrings: true,
  });
  await db.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY');
  await db.beginTransaction();
  const files = readdirSync(new URL('../sql/', import.meta.url))
    .filter((file) => /^\d+.*\.sql$/.test(file))
    .sort();
  const records = await query(
    'SELECT version,checksum,applied_at FROM schema_migrations ORDER BY version',
  );
  check(
    '迁移文件及记录001～012各12份，无多余版本',
    files.length === 12 &&
      records.length === files.length &&
      records.every((r) => files.includes(r.version)),
  );
  const expected = new Map();
  const expectedChecks = new Map();
  const expectedIndexes = new Map();
  const constraints = (table, definition) => {
    const droppedCheck = /^DROP CHECK (\w+)/i.exec(definition);
    if (droppedCheck) expectedChecks.delete(`${table}.${droppedCheck[1]}`);
    const droppedIndex = /^DROP INDEX (\w+)/i.exec(definition);
    if (droppedIndex) expectedIndexes.delete(`${table}.${droppedIndex[1]}`);
    const constraint = /^(?:ADD )?CONSTRAINT (\w+) (CHECK|FOREIGN KEY)/i.exec(definition);
    if (constraint) expectedChecks.set(`${table}.${constraint[1]}`, constraint[2].toUpperCase());
    const index = /^(?:ADD )?(?:UNIQUE KEY|INDEX|KEY) (\w+)\s*\(([^)]+)\)/i.exec(definition);
    if (index)
      expectedIndexes.set(`${table}.${index[1]}`, {
        columns: index[2].split(',').map((v) => v.trim()),
        unique: /UNIQUE KEY/i.test(definition),
      });
  };
  function column(table, definition) {
    const match =
      /^(?:ADD COLUMN |MODIFY COLUMN |MODIFY )?(\w+)\s+((?:VARCHAR|DECIMAL|DATETIME|ENUM)\([^)]*\)|INT|TEXT|JSON|DATE|TINYINT|BIGINT)(?=\s|$)/i.exec(
        definition,
      );
    if (!match) return;
    expected.set(`${table}.${match[1]}`, {
      type: normalize(match[2]),
      nullable: !/\bNOT NULL\b|\bPRIMARY KEY\b/i.test(definition),
    });
  }
  for (const file of files) {
    const text = readFileSync(new URL(`../sql/${file}`, import.meta.url), 'utf8');
    const checksum = createHash('sha256').update(text).digest('hex');
    const record = records.find((r) => r.version === file);
    check(`${file} 校验和匹配`, record?.checksum === checksum);
    report.migrations.push({ version: file, checksum, appliedAt: record.applied_at });
    const sql = text.replace(/--[^\r\n]*/g, '');
    for (const match of sql.matchAll(
      /CREATE TABLE IF NOT EXISTS (\w+)\s*\(([\s\S]*?)\)\s*ENGINE=/gi,
    )) {
      for (const definition of definitions(match[2])) {
        column(match[1], definition);
        constraints(match[1], definition);
      }
    }
    for (const match of sql.matchAll(/ALTER TABLE (\w+)\s+([\s\S]*?);/gi)) {
      for (const definition of definitions(match[2])) {
        column(match[1], definition);
        constraints(match[1], definition);
      }
    }
  }
  const tables = await query(
    "SELECT TABLE_NAME AS name,ENGINE AS engine FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_TYPE='BASE TABLE' ORDER BY TABLE_NAME",
  );
  const columns = await query(
    'SELECT TABLE_NAME AS tableName,COLUMN_NAME AS name,COLUMN_TYPE AS type,IS_NULLABLE AS nullable,COLLATION_NAME AS collation FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() ORDER BY TABLE_NAME,ORDINAL_POSITION',
  );
  const checks = await query(
    'SELECT t.TABLE_NAME AS tableName,t.CONSTRAINT_NAME AS name,t.CONSTRAINT_TYPE AS type,t.ENFORCED AS enforced,c.CHECK_CLAUSE AS clause FROM information_schema.TABLE_CONSTRAINTS t LEFT JOIN information_schema.CHECK_CONSTRAINTS c ON c.CONSTRAINT_SCHEMA=t.CONSTRAINT_SCHEMA AND c.CONSTRAINT_NAME=t.CONSTRAINT_NAME WHERE t.CONSTRAINT_SCHEMA=DATABASE() ORDER BY t.TABLE_NAME,t.CONSTRAINT_NAME',
  );
  const indexes = await query(
    'SELECT TABLE_NAME AS tableName,INDEX_NAME AS name,NON_UNIQUE AS nonUnique,COLUMN_NAME AS columnName,SEQ_IN_INDEX AS position FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() ORDER BY TABLE_NAME,INDEX_NAME,SEQ_IN_INDEX',
  );
  report.schema = { tables, columns, constraints: checks, indexes };
  const expectedTables = new Set([...expected.keys()].map((key) => key.split('.')[0]));
  expectedTables.add('schema_migrations');
  check(
    '24张预期业务/迁移表完整且使用InnoDB',
    expectedTables.size === 24 &&
      tables.length === 24 &&
      tables.every((table) => expectedTables.has(table.name) && table.engine === 'InnoDB'),
  );
  for (const [key, definition] of expected) {
    const [table, name] = key.split('.');
    const actual = columns.find((c) => c.tableName === table && c.name === name);
    check(
      `${key} 类型及NULL与顺序应用DDL一致`,
      !!actual &&
        normalize(actual.type) === definition.type &&
        (actual.nullable === 'YES') === definition.nullable,
    );
  }
  for (const [key, type] of expectedChecks) {
    const [table, name] = key.split('.');
    check(
      `${key} 约束存在并启用`,
      checks.some(
        (c) =>
          c.tableName === table &&
          c.name === name &&
          c.type === type &&
          (type !== 'CHECK' || c.enforced === 'YES'),
      ),
    );
  }
  for (const [key, value] of expectedIndexes) {
    const [table, name] = key.split('.');
    const actual = indexes.filter((i) => i.tableName === table && i.name === name);
    check(
      `${key} 索引列及唯一性一致`,
      JSON.stringify(actual.map((i) => i.columnName)) === JSON.stringify(value.columns) &&
        actual.every((i) => Number(i.nonUnique) === (value.unique ? 0 : 1)),
    );
  }
  check(
    '010 OpenID为utf8mb4_bin且保留单列唯一索引',
    columns.some(
      (c) => c.tableName === 'users' && c.name === 'openid' && c.collation === 'utf8mb4_bin',
    ) &&
      indexes.some(
        (i) => i.tableName === 'users' && i.columnName === 'openid' && Number(i.nonUnique) === 0,
      ),
  );
  const paired =
    checks.find((c) => c.tableName === 'villages' && c.name === 'chk_coordinates')?.clause ?? '';
  const normalized = normalize(paired).replace(/[()`]/g, '');
  check(
    '012坐标约束包含双NULL/双非NULL及范围条件',
    [
      'longitudeisnull',
      'latitudeisnull',
      'longitudeisnotnull',
      'latitudeisnotnull',
      'longitudebetween-180and180',
      'latitudebetween-90and90',
    ].every((v) => normalized.includes(v)),
  );
  await assertRequiredSchema(db);
  check('新ready结构检查在真实MySQL通过', true);
  // 只读检查独立验收库是否已初始化；不在本轮创建、迁移或seed。
  const isolated = env.DB_TEST_NAME || 'rural_tourism_stage2_test';
  check(
    '独立库名隔离保护',
    /^rural_tourism_[a-zA-Z0-9_]*test[a-zA-Z0-9_]*$/.test(isolated) && isolated !== env.DB_NAME,
  );
  const independent = await query(
    'SELECT TABLE_NAME AS name FROM information_schema.TABLES WHERE TABLE_SCHEMA=? ORDER BY TABLE_NAME',
    [isolated],
  );
  report.isolatedDatabase = {
    name: isolated,
    tables: independent.map((t) => t.name),
    ownershipMarkerPresent: independent.some((t) => t.name === 'stage2_test_owner'),
    writesExecuted: false,
  };
  await db.commit();
} catch (error) {
  if (db) await db.rollback().catch(() => {});
  report.failure = {
    name: error.name,
    code: error.code ?? null,
    message:
      error instanceof assert.AssertionError
        ? error.message
        : '只读结构检查失败（未输出连接凭据或SQL）',
  };
  process.exitCode = 1;
} finally {
  if (db) await db.end();
  writeFileSync(
    new URL('../../docs/阶段10A数据库检查.json', import.meta.url),
    `${JSON.stringify(report, null, 2)}\n`,
  );
  console.log(
    JSON.stringify({
      checks: report.checks.length,
      passed: report.checks.filter((c) => c.passed).length,
      failure: report.failure ?? null,
      isolatedDatabase: report.isolatedDatabase,
      evidence: 'docs/阶段10A数据库检查.json',
    }),
  );
}
