import assert from 'node:assert/strict';
import test from 'node:test';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import type { Pool } from 'mysql2/promise';
import { createApp } from '../src/app.js';
import { METRIC_KEYS, METRIC_RULES } from '../src/config/evaluation.js';

// 独立仿真数据库，不读取.env、不连接MySQL；任何写入都使测试立即失败。
function fixture() {
  let connections = 0;
  let rollbacks = 0;
  const actor = { id: 1, role: 'system_admin', status: 'active', authMode: 'password' };
  const execute = async (sql: string) => {
    if (/^SELECT .* FROM users WHERE id=/.test(sql)) return [[actor], []];
    if (sql.startsWith('SELECT id,address'))
      return [
        [
          {
            id: 11,
            address: '测试村完整地址',
            source_type: 'manual',
            data_provenance: { kind: 'real' },
          },
        ],
        [],
      ];
    assert.fail(`仿真验收禁止未预期SQL及写入：${sql}`);
  };
  const pool = {
    execute,
    getConnection: async () => {
      connections++;
      return {
        execute,
        beginTransaction: async () => {},
        commit: async () => assert.fail('拒绝请求不得提交事务'),
        rollback: async () => {
          rollbacks++;
        },
        release: () => {},
      };
    },
  } as unknown as Pool;
  const secret = 'in-memory-acceptance-secret-not-a-real-project-secret';
  const token = jwt.sign({}, secret, {
    subject: '1',
    algorithm: 'HS256',
    issuer: 'rural-tourism-api',
    audience: 'rural-tourism-client',
    expiresIn: '1m',
  });
  const app = createApp({ database: pool, jwtSecret: secret, logger: { info() {}, error() {} } });
  const post = () =>
    request(app)
      .post('/api/admin/villages/11/environment')
      .set('Authorization', `Bearer ${token}`)
      .timeout({ response: 1500, deadline: 2500 });
  return { post, connections: () => connections, rollbacks: () => rollbacks };
}

function input() {
  return {
    mode: 'raw',
    sourceType: 'manual',
    source: '内存验收材料',
    recordDate: '2026-01-03',
    metrics: Object.fromEntries(
      METRIC_KEYS.map((key) => [key, { value: 1 as unknown, unit: METRIC_RULES[key].unit }]),
    ),
  };
}

test('HTTP数值校验：六指标负数、越界及数字/非有限字符串返回具体400，评分事务未开启', async () => {
  const f = fixture();
  for (const key of METRIC_KEYS) {
    for (const value of [-1, METRIC_RULES[key].maximum + 1, '0', 'NaN', 'Infinity']) {
      const body = input();
      body.metrics[key]!.value = value;
      const response = await f.post().send(body).expect(400);
      assert.equal(response.body.code, 40000);
      assert.equal(response.body.data, null);
      assert.ok(response.body.message.startsWith(`metrics.${key}.value:`));
      assert.ok(response.body.message.includes(METRIC_RULES[key].label));
    }
  }
  assert.equal(f.connections(), 0);
});

test('HTTP来源与数值校验同时生效：合法0仍须证据，NULL跳过本项证据，县级/待核实证据被拒绝', async () => {
  const f = fixture();
  const zero = input();
  zero.metrics.pm25!.value = 0;
  const rejectedZero = await f.post().send(zero).expect(400);
  assert.match(rejectedZero.body.message, /PM2.5.*来源/);

  const missing = input();
  missing.metrics.pm25!.value = null;
  const rejectedNext = await f.post().send(missing).expect(400);
  assert.match(rejectedNext.body.message, /污水处理率.*来源/);

  for (const patch of [{ spatialScope: 'county' }, { verificationStatus: 'pending' }]) {
    const body = input();
    Object.assign(body.metrics.pm25!, {
      evidence: {
        publisher: '仿真机构',
        sourceUrl: 'https://example.invalid/report',
        materialRef: '',
        statisticalYear: 2025,
        observationDate: null,
        spatialScope: 'village',
        areaName: '测试村完整地址',
        villageId: 11,
        verificationStatus: 'verified',
        verifiedOn: '2026-01-02',
        ...patch,
      },
    });
    const rejected = await f.post().send(body).expect(400);
    assert.match(rejected.body.message, /村级|核实/);
    body.metrics.pm25!.value = -1;
    const invalid = await f.post().send(body).expect(400);
    assert.match(invalid.body.message, /metrics.pm25.value.*不得小于0/);
  }
  assert.equal(f.connections(), 4);
  assert.equal(f.rollbacks(), 4);
});

test('HTTP JSON解析拒绝裸NaN和正负Infinity；不将其当作NULL或0', async () => {
  const f = fixture();
  for (const value of ['NaN', 'Infinity', '-Infinity']) {
    const json = JSON.stringify(input()).replace('"value":1', `"value":${value}`);
    const response = await f.post().set('Content-Type', 'application/json').send(json).expect(400);
    assert.deepEqual(response.body, { code: 40000, message: 'Invalid JSON body', data: null });
  }
  assert.equal(f.connections(), 0);
});
