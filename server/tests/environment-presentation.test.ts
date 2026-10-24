import assert from 'node:assert/strict';
import test from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import type { Pool } from 'mysql2/promise';
import {
  attachEnvironmentEvidence,
  environmentHistory,
  mapEnvironmentRow,
} from '../src/repositories/evaluation.js';
import { TourismRepository } from '../src/repositories/tourism.js';
import type { MetricEvidence } from '../src/types/evaluation.js';
const evidence = (
  verificationStatus: MetricEvidence['verificationStatus'] = 'verified',
): MetricEvidence => ({
  publisher: '内存测试机构',
  sourceUrl: 'https://example.invalid/report',
  materialRef: 'test-1',
  statisticalYear: 2025,
  observationDate: null,
  spatialScope: 'village',
  areaName: '测试村',
  villageId: 11,
  verificationStatus,
  verifiedOn: verificationStatus === 'verified' ? '2026-01-01' : null,
});
function fixture() {
  const memory = new DatabaseSync(':memory:');
  memory.function('JSON_UNQUOTE', (value) => value);
  memory.exec(`CREATE TABLE villages(id INTEGER PRIMARY KEY,source_type TEXT,data_provenance TEXT);
    CREATE TABLE environmental_data(id INTEGER PRIMARY KEY,village_id INTEGER,raw_metrics TEXT,source_type TEXT,input_rule_version TEXT);
    CREATE TABLE environmental_scores(id INTEGER PRIMARY KEY,village_id INTEGER,raw_data_id INTEGER,input_mode TEXT,
      source_type TEXT,record_date TEXT,updated_at TEXT DEFAULT '2026-01-02',source TEXT DEFAULT '内存夹具',
      rule_version TEXT DEFAULT 'test-raw-v1',status TEXT DEFAULT 'complete',scoring_details TEXT,level TEXT,
      total_score REAL DEFAULT 80,air_score REAL DEFAULT 80,water_score REAL DEFAULT 80,
      soil_score REAL DEFAULT 80,ecology_score REAL DEFAULT 80,garbage_score REAL DEFAULT 80,agriculture_score REAL DEFAULT 80);
    INSERT INTO villages VALUES(11,'manual','{"kind":"real"}'),(12,'manual','{"kind":"real"}');
    INSERT INTO environmental_scores(id,village_id,raw_data_id,input_mode,source_type,record_date) VALUES
      (1,11,101,'raw','manual','2026-01-02'),(2,11,102,'raw','manual','2026-01-03'),
      (3,11,NULL,'legacy','demo','2026-01-04');`);
  const insert = memory.prepare('INSERT INTO environmental_data VALUES(?,?,?,?,?)');
  insert.run(
    101,
    11,
    JSON.stringify({
      pm25: { value: 20, unit: 'µg/m³', evidence: evidence() },
      internalNote: '不得公开',
    }),
    'manual',
    'test-raw-v1',
  );
  insert.run(
    102,
    11,
    JSON.stringify({ pm25: { value: null, unit: 'µg/m³', evidence: evidence('pending') } }),
    'manual',
    'test-raw-v1',
  );
  insert.run(103, 12, JSON.stringify({ pm25: { evidence: evidence() } }), 'manual', 'test-raw-v1');
  const executed: string[] = [];
  const pool = {
    execute: async (sql: string, values: (number | string)[] = []) => {
      assert.match(sql, /^SELECT /i);
      executed.push(sql);
      return [memory.prepare(sql).all(...values), []];
    },
  } as unknown as Pool;
  return { memory, pool, executed };
}

test('公开逐指标来源保留真实时间及核实状态，仅输出兼容可选字段，无原始JSON额外内容', async () => {
  const f = fixture();
  try {
    const current = await new TourismRepository(f.pool).environment(11);
    assert.equal(current.id, 2);
    assert.equal(current.totalScore, 80);
    assert.deepEqual(current.metricEvidence?.pm25, evidence('pending'));
    assert.equal('internalNote' in current, false);
    const history = await environmentHistory(f.pool, 11, { page: 1, pageSize: 10 });
    assert.deepEqual(
      history.items.map((record) => record.id),
      [2, 1],
    );
    assert.equal(history.total, 2);
    assert.deepEqual(history.items[1]!.metricEvidence?.pm25, evidence());
    assert.equal(history.items[1]!.recordDate, '2026-01-02');
    assert.equal(history.items[1]!.metricEvidence?.pm25?.statisticalYear, 2025);
    assert.equal(
      f.executed.filter((sql) => sql.includes('FROM environmental_data')).length,
      2,
      '每次最新/历史至多一次来源批查询',
    );
    const second = await environmentHistory(f.pool, 11, { page: 2, pageSize: 1 });
    assert.equal(second.items[0]!.id, 1);
    assert.ok(second.items[0]!.metricEvidence?.pm25);
  } finally {
    f.memory.close();
  }
});

test('无原始资料、跨乡村、类型或版本不匹配不拼接来源；旧分数保持兼容', async () => {
  const f = fixture();
  try {
    const record = await new TourismRepository(f.pool).environment(11);
    for (const changed of [
      { ...record, rawDataId: 999 },
      { ...record, rawDataId: 103 },
      { ...record, sourceType: 'monitor' as const },
      { ...record, ruleVersion: 'new-version' },
    ]) {
      delete changed.metricEvidence;
      const result = await attachEnvironmentEvidence(f.pool, 11, [changed]);
      assert.equal(result[0]!.metricEvidence, undefined);
      assert.equal(result[0]!.totalScore, 80);
    }
    const previousCount = f.executed.length;
    const legacy = mapEnvironmentRow();
    await attachEnvironmentEvidence(f.pool, 11, [legacy]);
    assert.equal(f.executed.length, previousCount);
    assert.equal(legacy.totalScore, null);
    assert.equal(legacy.status, 'insufficient-data');
  } finally {
    f.memory.close();
  }
});

test('损坏JSON或非法来源不能冒充有效来源，不影响已有评分读取', async () => {
  const f = fixture();
  try {
    const record = await new TourismRepository(f.pool).environment(11);
    for (const raw of [
      '{broken',
      JSON.stringify({ pm25: { evidence: { ...evidence(), sourceUrl: 'javascript:bad' } } }),
      JSON.stringify({ pm25: { evidence: { ...evidence(), secret: '额外字段' } } }),
    ]) {
      // 只修改内存夹具，不连接业务数据库。
      f.memory.prepare('UPDATE environmental_data SET raw_metrics=? WHERE id=102').run(raw);
      const copy = { ...record };
      delete copy.metricEvidence;
      const result = await attachEnvironmentEvidence(f.pool, 11, [copy]);
      assert.equal(result[0]!.metricEvidence?.pm25, undefined);
      assert.equal(result[0]!.totalScore, 80);
    }
  } finally {
    f.memory.close();
  }
});
