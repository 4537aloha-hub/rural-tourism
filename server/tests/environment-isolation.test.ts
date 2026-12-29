import assert from 'node:assert/strict';
import test from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import type { Pool } from 'mysql2/promise';
import { TourismRepository } from '../src/repositories/tourism.js';
import { RecommendationRepository } from '../src/repositories/recommendation.js';
import { environmentHistory } from '../src/repositories/evaluation.js';

// 只在内存中执行真实仓库SELECT，不连接MySQL或修改项目业务数据。
function fixture() {
  const memory = new DatabaseSync(':memory:');
  // SQLite的json_extract已解码字符串；对应MySQL的JSON_UNQUOTE(JSON_EXTRACT(...))。
  memory.function('JSON_UNQUOTE', (value) => value);
  memory.exec(`
    CREATE TABLE villages(id INTEGER PRIMARY KEY, source_type TEXT, data_provenance TEXT,
      status TEXT DEFAULT 'active',longitude REAL,latitude REAL,average_cost REAL,
      tourism_score REAL DEFAULT 80,transport_score REAL DEFAULT 80,
      accommodation_score REAL DEFAULT 80,updated_at TEXT DEFAULT '2026-10-01');
    CREATE TABLE environmental_scores(id INTEGER PRIMARY KEY,village_id INTEGER,source_type TEXT,
      record_date TEXT,updated_at TEXT DEFAULT '2026-10-01',source TEXT DEFAULT 'fixture',
      rule_version TEXT DEFAULT 'fixture',status TEXT DEFAULT 'complete',scoring_details TEXT,
      total_score REAL,air_score REAL,water_score REAL,soil_score REAL,ecology_score REAL,
      garbage_score REAL,agriculture_score REAL);
    CREATE TABLE village_tags(village_id INTEGER,tag_id INTEGER);
    CREATE TABLE tourism_resource_scores(village_id INTEGER);
    CREATE TABLE recommendation_runs(id INTEGER PRIMARY KEY,user_id INTEGER,input_snapshot TEXT,
      meta_snapshot TEXT,created_at TEXT);
    CREATE TABLE recommendations(run_id INTEGER,village_id INTEGER,rank_position INTEGER,
      result_snapshot TEXT,village_snapshot TEXT);
  `);
  const village = memory.prepare('INSERT INTO villages(id,source_type,data_provenance) VALUES(?,?,?)');
  village.run(11, 'manual', '{"kind":"real"}');
  village.run(12, 'demo', '{"kind":"real"}');
  village.run(13, 'manual', null);
  village.run(1, 'demo', null);
  village.run(2, 'manual', '{"kind":"demo"}');
  const score = memory.prepare(`INSERT INTO environmental_scores(id,village_id,source_type,
    record_date,total_score,air_score,water_score,soil_score,ecology_score,garbage_score,agriculture_score)
    VALUES(?,?,?,?,?,?,?,?,?,?,?)`);
  for (const [id, villageId, type, date, total] of [
    [101, 11, 'manual', '2026-10-01', 80],
    [102, 11, 'demo', '2026-10-02', 99],
    [103, 11, 'monitor', '2026-10-01', 85],
    [104, 12, 'demo', '2026-10-02', 99],
    [105, 13, 'demo', '2026-10-02', 99],
    [106, 1, 'demo', '2026-10-02', 90],
    [107, 2, 'demo', '2026-10-02', 90],
  ] as const) score.run(id, villageId, type, date, total, total, total, total, total, total, total);
  const pool = {
    execute: async (sql: string, values: (string | number)[] = []) => [memory.prepare(sql).all(...values), []],
  } as unknown as Pool;
  return { memory, pool };
}

test('真实乡村最新评分先排除演示，按日期和ID选择有效记录', async () => {
  const { memory, pool } = fixture();
  try {
    const result = await new TourismRepository(pool).environment(11);
    assert.equal(result.id, 103);
    assert.equal(result.sourceType, 'monitor');
    assert.equal(result.totalScore, 85);
    for (const id of [12, 13]) {
      const missing = await new TourismRepository(pool).environment(id);
      assert.equal(missing.totalScore, null);
      assert.equal(missing.status, 'insufficient-data');
      assert.equal(missing.missingItems.length, 6);
    }
  } finally { memory.close(); }
});

test('真实乡村历史数量与分页使用同一隔离条件，不删除原记录', async () => {
  const { memory, pool } = fixture();
  try {
    const first = await environmentHistory(pool, 11, { page: 1, pageSize: 1 });
    const second = await environmentHistory(pool, 11, { page: 2, pageSize: 1 });
    assert.equal(first.total, 2);
    assert.equal(second.total, 2);
    assert.deepEqual(first.items.map((item) => item.id), [103]);
    assert.deepEqual(second.items.map((item) => item.id), [101]);
    assert.deepEqual((await environmentHistory(pool, 12, { page: 1, pageSize: 10 })).items, []);
    assert.equal(memory.prepare('SELECT COUNT(*) AS total FROM environmental_scores').get()!.total, 7);
  } finally { memory.close(); }
});

test('推荐候选使用相同隔离条件，真实乡村不会获得较新的演示总分', async () => {
  const { memory, pool } = fixture();
  try {
    const candidates = await new RecommendationRepository(pool).candidates(pool);
    assert.equal(candidates.find((item) => item.id === 11)!.environment.totalScore, 85);
    for (const id of [12, 13]) {
      const environment = candidates.find((item) => item.id === id)!.environment;
      assert.equal(environment.totalScore, null);
      assert.equal(environment.status, 'insufficient-data');
      assert.equal(environment.missingItems.length, 6);
    }
  } finally { memory.close(); }
});

test('既有演示乡村和明确标记演示的乡村仍能读取演示评分及历史', async () => {
  const { memory, pool } = fixture();
  try {
    for (const id of [1, 2]) {
      const score = await new TourismRepository(pool).environment(id);
      assert.equal(score.sourceType, 'demo');
      assert.equal(score.totalScore, 90);
      assert.equal((await environmentHistory(pool, id, { page: 1, pageSize: 10 })).total, 1);
    }
    const candidates = await new RecommendationRepository(pool).candidates(pool);
    assert.equal(candidates.find((item) => item.id === 1)!.environment.totalScore, 90);
    assert.equal(candidates.find((item) => item.id === 2)!.environment.totalScore, 90);
  } finally { memory.close(); }
});

test('正式查询按来源元数据隔离乡村，明确real优先于旧demo标记且不删除行', async () => {
  const { memory, pool } = fixture();
  try {
    const production = new TourismRepository(pool, false);
    Object.assign(production, { mapVillage: async (row: { id: number }) => ({ id: row.id }) });
    const listed = await production.list({ page: 1, pageSize: 20, keyword: '' });
    assert.deepEqual(listed.items.map((item) => item.id), [11, 12, 13]);

    const candidates = await new RecommendationRepository(pool, false).candidates(pool);
    assert.deepEqual(candidates.map((item) => item.id), [11, 12, 13]);
    assert.equal(memory.prepare('SELECT COUNT(*) AS total FROM villages').get()!.total, 5);
  } finally { memory.close(); }
});

test('正式详情拒绝显式demo乡村，但开发选项仍保留原有模拟记录访问', async () => {
  const { memory, pool } = fixture();
  try {
    await assert.rejects(new TourismRepository(pool, false).village(1), { status: 404 });
    const demo = new TourismRepository(pool, true);
    Object.assign(demo, { mapVillage: async (row: { id: number }) => ({ id: row.id }) });
    const visible = await demo.village(1);
    assert.equal(visible.id, 1);
  } finally { memory.close(); }
});

test('正式推荐历史和详情过滤演示快照但保留数据库记录', async () => {
  const { memory, pool } = fixture();
  try {
    memory.exec(`
      INSERT INTO recommendation_runs VALUES
        (1,7,'{}','{}','2026-11-01 00:00:00.000'),
        (2,7,'{}','{}','2026-11-02 00:00:00.000');
      INSERT INTO recommendations VALUES
        (1,1,1,'{"villageId":1}','{"id":1,"name":"演示乡村"}'),
        (2,1,1,'{"villageId":1}','{"id":1,"name":"演示乡村"}'),
        (2,11,2,'{"villageId":11}','{"id":11,"name":"真实乡村"}');
    `);
    const strict = new RecommendationRepository(pool, false);
    const history = await strict.history(7, { page: 1, pageSize: 10 });
    assert.equal(history.total, 1);
    assert.equal(history.items.length, 1);
    assert.deepEqual(history.items[0]?.items, [{ villageId: 11 }]);
    assert.deepEqual(history.items[0]?.villages, [{ id: 11, name: '真实乡村' }]);
    assert.deepEqual((await strict.detail(7, 1)).items, []);
    assert.equal(memory.prepare('SELECT COUNT(*) AS total FROM recommendations').get()!.total, 3);
  } finally { memory.close(); }
});
