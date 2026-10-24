import assert from 'node:assert/strict';
import test from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import type { Pool } from 'mysql2/promise';
import { createApp } from '../src/app.js';

// 内存SQLite运行实际仓库SELECT，任何非SELECT SQL都失败；不读取.env、不访问MySQL。
function fixture() {
  const memory = new DatabaseSync(':memory:');
  memory.function('JSON_UNQUOTE', (value) => value);
  memory.exec(`
    CREATE TABLE users(id INTEGER PRIMARY KEY,role TEXT,status TEXT DEFAULT 'active',auth_mode TEXT DEFAULT 'password',nickname TEXT DEFAULT '测试管理员',avatar TEXT DEFAULT '',demo_key TEXT);
    INSERT INTO users(id,role) VALUES(1,'system_admin'),(2,'village_admin'),(3,'tourist'),(4,'village_admin');
    CREATE TABLE village_admins(user_id INTEGER,village_id INTEGER);
    INSERT INTO village_admins VALUES(2,11);
    CREATE TABLE villages(id INTEGER PRIMARY KEY,name TEXT,address TEXT,source_type TEXT,data_provenance TEXT,longitude REAL,latitude REAL,cover TEXT DEFAULT '',gallery TEXT DEFAULT '[]');
    INSERT INTO villages(id,name,address,source_type,data_provenance) VALUES(11,'测试甲村','测试地址','manual','{"kind":"real"}'),(12,'测试乙村','测试地址','demo','{"kind":"real"}'),(1,'演示村','演示地址','demo',NULL);
    CREATE TABLE environmental_data(id INTEGER PRIMARY KEY,village_id INTEGER,record_date TEXT,source_type TEXT,raw_metrics TEXT);
    CREATE TABLE environmental_scores(id INTEGER PRIMARY KEY,village_id INTEGER,record_date TEXT,source_type TEXT,status TEXT,total_score REAL);
    INSERT INTO environmental_data VALUES(91,11,'2026-10-01','demo','{}');
    INSERT INTO environmental_scores VALUES(91,11,'2026-10-01','demo','complete',99);
  `);
  for (const table of ['scenic_spots', 'homestays', 'foods', 'activities'])
    memory.exec(
      `CREATE TABLE ${table}(id INTEGER PRIMARY KEY,village_id INTEGER,name TEXT,data_provenance TEXT)`,
    );
  memory.exec("INSERT INTO activities VALUES(8,12,'测试活动',NULL)");
  let selectCount = 0;
  const execute = async (sql: string, values: (string | number)[] = []) => {
    assert.match(sql, /^SELECT /);
    selectCount++;
    return [memory.prepare(sql.replace(/ FOR (?:SHARE|UPDATE)/g, '')).all(...values), []];
  };
  const db = {
    execute,
    beginTransaction: async () => {},
    commit: async () => {},
    rollback: async () => {},
    release() {},
  };
  const pool = { execute, getConnection: async () => db } as unknown as Pool;
  const secret = 'in-memory-data-quality-secret-not-real-credentials';
  const app = createApp({ database: pool, jwtSecret: secret, logger: { info() {}, error() {} } });
  const get = (id?: number, query = '') => {
    const pending = request(app)
      .get(`/api/admin/management/data-quality${query}`)
      .timeout({ response: 2000, deadline: 3000 });
    return id === undefined
      ? pending
      : pending.set(
          'Authorization',
          `Bearer ${jwt.sign({}, secret, { subject: String(id), issuer: 'rural-tourism-api', audience: 'rural-tourism-client', expiresIn: '1m' })}`,
        );
  };
  return { memory, get, selectCount: () => selectCount };
}

test('只读质量API沿用认证，未登录401、游客403，管理员授权范围严格隔离', async () => {
  const f = fixture();
  try {
    await f.get().expect(401);
    await f.get(3).expect(403);
    const own = (await f.get(2).expect(200)).body.data;
    assert.deepEqual(
      own.items.map((item: { id: number }) => item.id),
      [11],
    );
    assert.deepEqual(
      own.villages.map((item: { id: number }) => item.id),
      [11],
    );
    assert.equal(own.summary.real.villages, 1);
    assert.equal(own.summary.demo.villages, 0);
    assert.equal((await f.get(2, '?villageId=12').expect(200)).body.data.total, 0);
    assert.equal((await f.get(4).expect(200)).body.data.total, 0);
  } finally {
    f.memory.close();
  }
});

test('质量API从实际SELECT动态汇总、过滤演示记录，并支持组合筛选及分页', async () => {
  const f = fixture();
  try {
    const body = (await f.get(1).expect(200)).body;
    assert.equal(body.code, 0);
    assert.equal(body.data.total, 2);
    assert.equal(body.data.summary.demo.villages, 1);
    const real = body.data.items.find((item: { id: number }) => item.id === 11);
    assert.equal(
      real.checks.find((check: { key: string }) => check.key === 'environment-data').state,
      'missing',
    );
    assert.equal(
      real.checks.find((check: { key: string }) => check.key === 'environment-score').state,
      'incomplete',
    );
    const filtered = (
      await f.get(1, '?problemType=images&checkStatus=missing&pageSize=1&page=2').expect(200)
    ).body.data;
    assert.equal(filtered.total, 2);
    assert.equal(filtered.items[0].id, 12);
    assert.equal(filtered.items[0].checks.length, 2);
    const resources = (
      await f.get(1, '?problemType=resource-source&checkStatus=missing').expect(200)
    ).body.data;
    assert.equal(resources.total, 1);
    assert.equal(resources.items[0].id, 12);
    assert.equal((await f.get(1, '?kind=demo').expect(200)).body.data.items[0].id, 1);
    assert.ok(f.selectCount() > 0);
    assert.equal(f.memory.prepare('SELECT COUNT(*) AS n FROM villages').get()!.n, 3);
    assert.equal(f.memory.prepare('SELECT COUNT(*) AS n FROM environmental_scores').get()!.n, 1);
  } finally {
    f.memory.close();
  }
});

test('只读质量API拒绝非法分页、问题类型、状态及注入参数', async () => {
  const f = fixture();
  try {
    for (const query of [
      '?page=0',
      '?pageSize=999',
      '?villageId=11%20OR%201=1',
      '?problemType=unknown',
      '?checkStatus=approved',
      '?unknown=x',
    ])
      await f.get(1, query).expect(400);
  } finally {
    f.memory.close();
  }
});
