// 本地 9D 只读验收：不运行迁移/seed，不调用写入型业务接口，不保存 Token。
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { parse } from 'dotenv';
import mysql from 'mysql2/promise';

const env = parse(readFileSync(new URL('../.env', import.meta.url)));
assert.equal(env.DB_HOST, '127.0.0.1');
assert.equal(Number(env.DB_PORT || 3306), 3306);
assert.equal(env.DB_NAME, 'rural_tourism');
assert.notEqual(env.NODE_ENV, 'production');
const base = 'http://127.0.0.1:3000/api';
// 10A复用相同只读检查，独立保存证据，不覆盖9D历史JSON。
const evidenceName = process.argv.includes('--stage-10a')
  ? '阶段10A联调记录.json'
  : '阶段9D联调记录.json';
const report = {
  executedAt: new Date().toISOString(),
  base,
  target: '127.0.0.1:3306/rural_tourism',
  checks: [],
  performance: [],
  database: {},
};
const preferences = {
  tagIds: [],
  budgetMin: null,
  budgetMax: null,
  budgetMode: 'strict',
  distanceLimitKm: null,
  origin: null,
  weightMode: 'default',
  focusWeights: { tourism: 5, environment: 4, transport: 2, accommodation: 1, price: 2 },
};
let db;
const quote = (name) => `\`${name.replaceAll('`', '``')}\``;
async function rows(sql, values = []) {
  const [result] = await db.query({ sql, values, timeout: 4000 });
  return result;
}
async function snapshot() {
  await db.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY');
  await db.beginTransaction();
  try {
    const tables = await rows(
      "SELECT TABLE_NAME AS name FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_TYPE='BASE TABLE' ORDER BY TABLE_NAME",
    );
    const result = {};
    for (const { name } of tables) {
      const [{ total }] = await rows(`SELECT COUNT(*) AS total FROM ${quote(name)}`);
      const keys = await rows(
        "SELECT COLUMN_NAME AS name FROM information_schema.KEY_COLUMN_USAGE WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? AND CONSTRAINT_NAME='PRIMARY' ORDER BY ORDINAL_POSITION",
        [name],
      );
      let digest = null;
      // 有界读取；大表仅比较数量，不宣称逐行验证。
      if (Number(total) <= 5000 && keys.length) {
        const records = await rows(
          `SELECT * FROM ${quote(name)} ORDER BY ${keys.map(({ name: key }) => quote(key)).join(',')}`,
        );
        digest = createHash('sha256').update(JSON.stringify(records)).digest('hex');
      }
      result[name] = { count: Number(total), sha256: digest };
    }
    await db.commit();
    return result;
  } catch (error) {
    await db.rollback();
    throw error;
  }
}
async function call(
  path,
  { method = 'GET', body, token, status = 200, verify = () => {}, summary = () => ({}) } = {},
) {
  assert.ok(
    method === 'GET' || ['/auth/login', '/recommendations', '/village-comparisons'].includes(path),
  );
  assert.ok(!(method === 'POST' && path === '/recommendations' && token));
  const start = performance.now();
  const response = await fetch(`${base}${path}`, {
    method,
    signal: AbortSignal.timeout(4000),
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  const elapsedMs = Number((performance.now() - start).toFixed(2));
  const json = JSON.parse(text);
  const check = {
    method,
    path,
    http: response.status,
    code: json.code,
    elapsedMs,
    bytes: Buffer.byteLength(text),
    passed: false,
    fields: {},
  };
  report.checks.push(check);
  assert.equal(response.status, status, `${method} ${path}: HTTP ${response.status}`);
  assert.equal(json.code, status === 200 ? 0 : status * 100, `${method} ${path}: business code`);
  verify(json.data);
  check.fields = summary(json.data);
  check.passed = true;
  return json.data;
}
const emptyEnvironment = (value) => {
  assert.equal(value.status, 'insufficient-data');
  assert.equal(value.totalScore, null);
  assert.notEqual(value.sourceType, 'demo');
  assert.ok(Object.values(value.scores).every((score) => score === null));
};
try {
  // ready 不可访问即退出，不启动复杂环境或反复重试。
  await call('/ready', { verify: (v) => assert.equal(v.database, 'ready'), summary: (v) => v });
  db = await mysql.createConnection({
    host: env.DB_HOST,
    port: 3306,
    database: env.DB_NAME,
    user: env.DB_USER,
    password: env.DB_PASSWORD,
    connectTimeout: 4000,
    dateStrings: true,
    supportBigNumbers: true,
    bigNumberStrings: true,
    charset: 'utf8mb4',
  });
  report.database.before = await snapshot();
  report.database.villages = await rows(
    'SELECT v.id,v.name,v.address,v.longitude,v.latitude,v.average_cost,v.source_type,(SELECT COUNT(*) FROM environmental_data d WHERE d.village_id=v.id) AS metricRecords,(SELECT COUNT(*) FROM environmental_scores s WHERE s.village_id=v.id) AS scoreRecords FROM villages v WHERE v.id BETWEEN 11 AND 16 ORDER BY v.id',
  );
  assert.equal(report.database.villages.length, 6);
  await call('/health', { verify: (v) => assert.equal(v.database, 'ready'), summary: (v) => v });
  const listed = [];
  for (const page of [1, 2]) {
    const data = await call(`/villages?page=${page}&pageSize=12`, {
      summary: (v) => ({
        count: v.items.length,
        total: v.total,
        ids: v.items.map((item) => item.id),
      }),
    });
    listed.push(...data.items);
    if (page === 2) {
      assert.equal(listed.length, data.total);
      assert.equal(new Set(listed.map((v) => v.id)).size, listed.length);
    }
  }
  for (const id of [11, 12, 13, 14, 15, 16]) {
    await call(`/villages/${id}`, {
      verify: (v) => {
        assert.equal(v.id, id);
        emptyEnvironment(v.environment);
      },
      summary: (v) => ({
        id: v.id,
        name: v.name,
        coordinates: v.coordinates,
        averageCost: v.averageCost,
        sourceType: v.sourceType,
        status: v.environment.status,
        totalScore: v.environment.totalScore,
      }),
    });
    await call(`/villages/${id}/environment`, {
      verify: emptyEnvironment,
      summary: (v) => ({
        status: v.status,
        totalScore: v.totalScore,
        sourceType: v.sourceType,
        missingItems: v.missingItems,
      }),
    });
    await call(`/villages/${id}/environment/history?page=1&pageSize=10`, {
      verify: (v) => {
        assert.equal(v.total, 0);
        assert.deepEqual(v.items, []);
      },
      summary: (v) => ({ total: v.total, count: v.items.length }),
    });
  }
  await call('/environment/rules', {
    verify: (v) => assert.ok(v.raw.version && v.scores.version),
    summary: (v) => ({ rawVersion: v.raw.version, scoreVersion: v.scores.version }),
  });
  await call('/villages/1/environment', {
    verify: (v) => {
      assert.equal(v.sourceType, 'demo');
      assert.equal(v.status, 'complete');
      assert.ok(Number.isFinite(v.totalScore));
    },
    summary: (v) => ({
      sourceType: v.sourceType,
      status: v.status,
      totalScore: v.totalScore,
      ruleVersion: v.ruleVersion,
    }),
  });
  await call('/villages/1/environment/history?page=1&pageSize=10', {
    verify: (v) => {
      assert.ok(v.total > 0);
      assert.ok(v.items.some((s) => s.sourceType === 'demo'));
    },
    summary: (v) => ({ total: v.total, count: v.items.length }),
  });
  await call('/recommendations', {
    method: 'POST',
    body: { preferences, sort: 'recommended', limit: 100 },
    verify: (v) => {
      assert.equal(v.meta.runId, null);
      assert.ok(v.items.length > 0);
      assert.ok(v.items.every((item) => item.villageId < 11 || item.villageId > 16));
      assert.ok(
        v.items.every(
          (item) =>
            item.reasons.length > 0 &&
            item.scoreBreakdown.environment &&
            item.scoreSources.environment,
        ),
      );
    },
    summary: (v) => ({
      count: v.items.length,
      ids: v.items.map((item) => item.villageId),
      runId: v.meta.runId,
      ruleVersion: v.meta.ruleVersion,
      excludedInsufficientData: v.meta.excludedInsufficientData,
      effectiveWeights: v.meta.effectiveWeights,
    }),
  });
  for (const villageIds of [
    [11, 12],
    [1, 11, 12],
  ]) {
    await call('/village-comparisons', {
      method: 'POST',
      body: { villageIds, preferences },
      verify: (v) => {
        assert.deepEqual(
          v.items.map((item) => item.id),
          villageIds,
        );
        for (const item of v.items.filter((item) => item.id >= 11)) {
          emptyEnvironment(item.village.environment);
          assert.equal(item.recommendation, null);
        }
      },
      summary: (v) => ({
        ids: v.items.map((item) => item.id),
        ruleVersion: v.ruleVersion,
        missingScores: v.items
          .filter((item) => item.recommendation === null)
          .map((item) => item.id),
      }),
    });
  }
  await call('/villages?page=0&pageSize=12', { status: 400 });
  await call('/village-comparisons', {
    method: 'POST',
    body: { villageIds: [11, 11], preferences },
    status: 400,
  });
  await call('/favorites', { status: 401 });
  await call('/user/profile', { token: 'invalid-token', status: 401 });
  const users = [];
  for (const demoKey of ['visitor-a', 'visitor-b']) {
    const login = await call('/auth/login', {
      method: 'POST',
      body: { mode: 'demo', demoKey },
      verify: (v) => assert.ok(v.token && v.user.role === 'tourist'),
      summary: (v) => ({ userId: v.user.id, role: v.user.role, authMode: v.user.authMode }),
    });
    users.push(login.user.id);
    await call('/user/profile', {
      token: login.token,
      verify: (v) => assert.equal(v.id, login.user.id),
      summary: (v) => ({ userId: v.id, role: v.role }),
    });
    for (const path of [
      '/user/preferences',
      '/favorites',
      '/history',
      '/recommendations',
      '/trips',
    ]) {
      await call(path, {
        token: login.token,
        summary: (v) => ({
          count: Array.isArray(v) ? v.length : (v.items?.length ?? null),
          total: v.total ?? null,
        }),
      });
    }
    await call('/admin/management/data-quality', { token: login.token, status: 403 });
  }
  assert.notEqual(users[0], users[1]);
  // 同一运行环境、同一数据库的不同pageSize，不冒充优化前后的真机测量。
  for (const path of [
    '/villages?page=1&pageSize=6',
    '/villages?page=1&pageSize=12',
    '/villages?page=1&pageSize=20',
    '/villages?page=1&pageSize=100',
    '/villages/11',
  ]) {
    const samples = [];
    for (let index = 0; index < 3; index++) {
      await call(path);
      const latest = report.checks.at(-1);
      samples.push({ elapsedMs: latest.elapsedMs, bytes: latest.bytes });
    }
    report.performance.push({
      path,
      environment: 'Node fetch / localhost HTTP，非页面及真机时序，无冷启动保证',
      samples,
      medianMs: samples.map((v) => v.elapsedMs).sort((a, b) => a - b)[1],
    });
  }
  report.database.after = await snapshot();
  report.database.unchanged =
    JSON.stringify(report.database.before) === JSON.stringify(report.database.after);
  assert.equal(
    report.database.unchanged,
    true,
    '验收期间记录有变化，可能存在其他客户端并发写入；仅报告，不修复',
  );
} catch (error) {
  // 不打印连接配置、Token 或私有响应；保留首个失败，停止操作。
  report.failure = {
    name: error.name,
    code: error.code ?? null,
    message: String(error.message).replace(/Bearer\s+\S+/g, 'Bearer [redacted]'),
  };
  process.exitCode = 1;
} finally {
  if (db) await db.end();
  writeFileSync(
    new URL(`../../docs/${evidenceName}`, import.meta.url),
    `${JSON.stringify(report, null, 2)}\n`,
  );
  console.log(
    JSON.stringify({
      checks: report.checks.length,
      passed: report.checks.filter((v) => v.passed).length,
      databaseUnchanged: report.database.unchanged ?? null,
      failure: report.failure ?? null,
      evidence: `docs/${evidenceName}`,
    }),
  );
}
