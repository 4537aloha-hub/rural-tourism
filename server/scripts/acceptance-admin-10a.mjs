// 仅本地只读管理API及独立测试库行锁检查；没有DDL、seed或业务写入。
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { parse } from 'dotenv';
import mysql from 'mysql2/promise';

const env = parse(readFileSync(new URL('../.env', import.meta.url)));
assert.equal(env.DB_HOST, '127.0.0.1');
assert.equal(Number(env.DB_PORT || 3306), 3306);
assert.equal(env.DB_NAME, 'rural_tourism');
assert.notEqual(env.NODE_ENV, 'production');
const report = {
  executedAt: new Date().toISOString(),
  checks: [],
  isolation: {},
  countsUnchanged: false,
};
let db;
const options = {
  host: env.DB_HOST,
  port: 3306,
  user: env.DB_USER,
  password: env.DB_PASSWORD,
  connectTimeout: 4000,
};
async function call(
  path,
  { token, body, status = 200, verify = () => {}, summary = () => ({}) } = {},
  base = 'http://127.0.0.1:3000/api',
) {
  assert.ok(body === undefined || path === '/admin/auth/login');
  const response = await fetch(base + path, {
    signal: AbortSignal.timeout(4000),
    method: body ? 'POST' : 'GET',
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await response.json();
  const result = { path, base, http: response.status, code: json.code, passed: false, fields: {} };
  report.checks.push(result);
  assert.equal(response.status, status, path);
  assert.equal(json.code, status === 200 ? 0 : status * 100, path);
  verify(json.data);
  result.fields = summary(json.data);
  result.passed = true;
  return json.data;
}
async function counts() {
  const [tables] = await db.query(
    "SELECT TABLE_NAME AS name FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_TYPE='BASE TABLE' ORDER BY TABLE_NAME",
  );
  const values = {};
  for (const { name } of tables) {
    const [[row]] = await db.query(
      `SELECT COUNT(*) AS total FROM \`${name.replaceAll('`', '``')}\``,
    );
    values[name] = Number(row.total);
  }
  return values;
}
try {
  db = await mysql.createConnection({ ...options, database: env.DB_NAME });
  report.before = await counts();
  for (const [username, passwordKey, role] of [
    ['demo_system_admin', 'SEED_SYSTEM_ADMIN_PASSWORD', 'system_admin'],
    ['demo_village_a', 'SEED_VILLAGE_ADMIN_A_PASSWORD', 'village_admin'],
    ['demo_village_b', 'SEED_VILLAGE_ADMIN_B_PASSWORD', 'village_admin'],
  ]) {
    assert.ok(env[passwordKey], '本机未配置管理员测试凭据；停止，不重置账号');
    const login = await call('/admin/auth/login', {
      body: { username, password: env[passwordKey] },
      verify: (v) => assert.equal(v.user.role, role),
      summary: (v) => ({ userId: v.user.id, role: v.user.role }),
    });
    const token = login.token;
    await call('/user/profile', {
      token,
      verify: (v) => assert.equal(v.id, login.user.id),
      summary: (v) => ({ userId: v.id, role: v.role }),
    });
    const [grants] = await db.execute(
      'SELECT village_id FROM village_admins WHERE user_id=? ORDER BY village_id',
      [login.user.id],
    );
    const ids = grants.map((row) => row.village_id);
    const villages = await call('/admin/management/villages?page=1&pageSize=100', {
      token,
      verify: (v) => {
        if (role === 'village_admin') assert.ok(v.items.every((item) => ids.includes(item.id)));
      },
      summary: (v) => ({ total: v.total, ids: v.items.map((item) => item.id) }),
    });
    await call('/admin/management/statistics', { token });
    await call('/admin/management/data-quality?kind=real&page=1&pageSize=10', {
      token,
      summary: (v) => ({ total: v.total, real: v.summary.real, demo: v.summary.demo }),
    });
    if (villages.items.length) {
      const id = villages.items[0].id;
      await call(`/admin/management/villages/${id}`, { token });
      await call(`/admin/management/villages/${id}/source-reviews`, {
        token,
        verify: (v) => assert.equal(v.canReview, role === 'system_admin'),
        summary: (v) => ({ targets: v.targets.length, canReview: v.canReview }),
      });
    }
    for (const path of ['/admin/management/users', '/admin/management/audits'])
      await call(path, { token, status: role === 'system_admin' ? 200 : 403 });
    if (role === 'village_admin') {
      const [[outside]] = await db.query(
        'SELECT id FROM villages WHERE id NOT IN (SELECT village_id FROM village_admins WHERE user_id=?) ORDER BY id LIMIT 1',
        [login.user.id],
      );
      if (outside) await call(`/admin/management/villages/${outside.id}`, { token, status: 403 });
    }
  }
  await call(
    '/ready',
    { verify: (v) => assert.equal(v.database, 'ready'), summary: (v) => v },
    'http://192.168.244.119:3000/api',
  );
  await call(
    '/health',
    { verify: (v) => assert.equal(v.database, 'ready'), summary: (v) => v },
    'http://192.168.244.119:3000/api',
  );
  report.after = await counts();
  report.countsUnchanged = JSON.stringify(report.before) === JSON.stringify(report.after);
  assert.equal(report.countsUnchanged, true);

  const testName = env.DB_TEST_NAME || 'rural_tourism_stage2_test';
  assert.ok(
    /^rural_tourism_[a-zA-Z0-9_]*test[a-zA-Z0-9_]*$/.test(testName) && testName !== env.DB_NAME,
  );
  const [ownership] = await db.execute(
    "SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA=? AND TABLE_NAME='stage2_test_owner'",
    [testName],
  );
  assert.equal(ownership.length, 1);
  const a = await mysql.createConnection({ ...options, database: testName });
  let b;
  try {
    b = await mysql.createConnection({ ...options, database: testName });
    const [versions] = await a.query('SELECT version FROM schema_migrations ORDER BY version');
    report.isolation = {
      target: testName,
      versions: versions.map((v) => v.version),
      writesExecuted: false,
      businessRegression: 'blocked: isolated schema only 001–009; do not migrate automatically',
      rowLockChecks: [],
    };
    await a.beginTransaction();
    await b.beginTransaction();
    const [[record]] = await a.query({
      sql: 'SELECT id FROM villages ORDER BY id LIMIT 1 FOR UPDATE',
      timeout: 4000,
    });
    assert.ok(record);
    report.isolation.rowLockChecks.push({
      name: '事务A取得已有演示行的排他锁（不写入）',
      passed: true,
    });
    await assert.rejects(
      b.execute({ sql: 'SELECT id FROM villages WHERE id=? FOR UPDATE NOWAIT', timeout: 4000 }, [
        record.id,
      ]),
      (error) => error.code === 'ER_LOCK_NOWAIT',
    );
    report.isolation.rowLockChecks.push({
      name: '事务B的NOWAIT被真实InnoDB行锁拒绝',
      passed: true,
    });
    await a.rollback();
    const [available] = await b.execute(
      { sql: 'SELECT id FROM villages WHERE id=? FOR UPDATE NOWAIT', timeout: 4000 },
      [record.id],
    );
    assert.equal(available.length, 1);
    report.isolation.rowLockChecks.push({ name: '事务A回滚释放锁，事务B可重新读取', passed: true });
  } finally {
    await a.rollback().catch(() => {});
    await a.end();
    if (b) {
      await b.rollback().catch(() => {});
      await b.end();
    }
  }
} catch (error) {
  report.failure = {
    code: error.code ?? null,
    message:
      error instanceof assert.AssertionError ? error.message : '本地只读验收失败；未输出凭据/Token',
  };
  process.exitCode = 1;
} finally {
  if (db) await db.end();
  writeFileSync(
    new URL('../../docs/阶段10A后台与并发检查.json', import.meta.url),
    `${JSON.stringify(report, null, 2)}\n`,
  );
  console.log(
    JSON.stringify({
      checks: report.checks.length,
      passed: report.checks.filter((r) => r.passed).length,
      countsUnchanged: report.countsUnchanged,
      isolation: report.isolation,
      failure: report.failure ?? null,
    }),
  );
}
