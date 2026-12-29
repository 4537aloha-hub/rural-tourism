import assert from 'node:assert/strict';
import test from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import express, { type ErrorRequestHandler } from 'express';
import type { Pool } from 'mysql2/promise';
import { ZodError } from 'zod';
import { TourismRepository } from '../src/repositories/tourism.js';
import { RecommendationRepository } from '../src/repositories/recommendation.js';
import { ComparisonService } from '../src/services/comparison.js';
import { comparisonSchema } from '../src/validators/comparison.js';
import { defaultPreferences, type Village } from '../src/types/tourism.js';
import { calculateRecommendations } from '../src/algorithms/recommendation.js';
import { apiRoutes } from '../src/routes/api.js';
import type { AuthService } from '../src/services/auth.js';

// 全部SQL只运行于内存；禁止测试调用业务数据库、保存推荐或审计写入。
function fixture() {
  const memory = new DatabaseSync(':memory:');
  memory.function('JSON_UNQUOTE', (value) => value);
  memory.exec(`CREATE TABLE villages(id INTEGER PRIMARY KEY,source_type TEXT,data_provenance TEXT,
    status TEXT DEFAULT 'active',longitude REAL,latitude REAL,average_cost REAL,
    tourism_score REAL DEFAULT 80,transport_score REAL DEFAULT 80,accommodation_score REAL DEFAULT 80,
    updated_at TEXT DEFAULT '2026-10-01');
    CREATE TABLE environmental_scores(id INTEGER PRIMARY KEY,village_id INTEGER,source_type TEXT,
    record_date TEXT,updated_at TEXT DEFAULT '2026-10-01',source TEXT DEFAULT 'fixture',
    rule_version TEXT DEFAULT 'fixture',status TEXT DEFAULT 'complete',scoring_details TEXT,
    total_score REAL,air_score REAL,water_score REAL,soil_score REAL,ecology_score REAL,
    garbage_score REAL,agriculture_score REAL);
    CREATE TABLE village_tags(village_id INTEGER,tag_id INTEGER);
    CREATE TABLE tourism_resource_scores(village_id INTEGER);
    INSERT INTO villages(id,source_type,longitude,latitude,average_cost) VALUES(1,'demo',120,30,100);
    INSERT INTO villages(id,source_type,data_provenance) VALUES(11,'manual','{"kind":"real"}');
    INSERT INTO villages(id,source_type,data_provenance,longitude,latitude,average_cost)
      VALUES(12,'manual','{"kind":"real"}',120,30,100);
    INSERT INTO villages(id,source_type,status) VALUES(3,'demo','disabled');
    INSERT INTO village_tags VALUES(1,1),(11,1),(12,1);
    INSERT INTO environmental_scores(id,village_id,source_type,record_date,total_score,air_score,
      water_score,soil_score,ecology_score,garbage_score,agriculture_score) VALUES
      (1,1,'demo','2026-10-01',80,80,80,80,80,80,80),
      (2,12,'manual','2026-10-01',80,80,80,80,80,80,80),
      (3,12,'demo','2026-10-02',99,99,99,99,99,99,99),
      (4,11,'demo','2026-10-02',99,99,99,99,99,99,99);`);
  let committed = 0,
    rolledBack = 0,
    released = 0,
    readonly = 0;
  const connection = {
    execute: async (sql: string, values: (string | number)[] = []) => {
      assert.match(sql, /^SELECT /i, '对比禁止写SQL');
      return [memory.prepare(sql).all(...values), []];
    },
    query: async (sql: string) => {
      assert.equal(sql, 'SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY');
      readonly++;
    },
    beginTransaction: async () => memory.exec('BEGIN'),
    commit: async () => {
      memory.exec('COMMIT');
      committed++;
    },
    rollback: async () => {
      memory.exec('ROLLBACK');
      rolledBack++;
    },
    release: () => {
      released++;
    },
  };
  const pool = { ...connection, getConnection: async () => connection } as unknown as Pool;
  const repository = new TourismRepository(pool);
  repository.tags = async () =>
    [{ id: 1, name: '生态', symbol: '叶' }] as Awaited<ReturnType<TourismRepository['tags']>>;
  repository.village = async (id) => {
    const row = memory.prepare('SELECT * FROM villages WHERE id=?').get(id)!;
    return {
      id,
      name: `测试乡村${id}`,
      address: '内存夹具',
      sourceType: row.source_type as Village['sourceType'],
      subtitle: '',
      introduction: '',
      season: '',
      openingHours: '',
      tourismScore: 80,
      transportScore: 80,
      accommodationScore: 80,
      coordinates:
        row.longitude === null
          ? null
          : { longitude: Number(row.longitude), latitude: Number(row.latitude) },
      averageCost: row.average_cost === null ? null : Number(row.average_cost),
      environment: await repository.environment(id, pool),
      cover: '',
      gallery: [],
      tagIds: [1],
      scenicSpots: [],
      homestays: [],
      foods: [],
    } satisfies Village;
  };
  repository.audit = async () => assert.fail('对比不得写审计或历史');
  const ecoInputReader = {
    async load(id: number) {
      const village = await repository.village(id, pool);
      return {
        village: {
          id,
          name: village.name,
          address: village.address,
          sourceType: village.sourceType ?? 'manual',
          provenance: village.provenance ?? null,
        },
        evaluation: null,
        resources: [],
        resourcesTruncated: false,
      };
    },
  };
  return {
    memory,
    pool,
    repository,
    service: new ComparisonService(repository, ecoInputReader),
    stats: () => ({ committed, rolledBack, released, readonly }),
  };
}

test('2/3个乡村共用现有算法及偏好权重，保留选择顺序，不写推荐历史', async () => {
  const f = fixture();
  try {
    const preferences = { ...defaultPreferences(), tagIds: [1] };
    const baseline = calculateRecommendations(
      await new RecommendationRepository(f.pool).candidates(f.pool),
      await f.repository.tags(),
      { preferences, sort: 'recommended', limit: 100 },
    );
    for (const villageIds of [
      [12, 1],
      [12, 11, 1],
    ]) {
      const result = await f.service.compare({ villageIds, preferences });
      assert.deepEqual(
        result.items.map((entry) => entry.id),
        villageIds,
      );
      assert.deepEqual(result.preferences, preferences);
      assert.equal(result.ecoExperienceComparison.status, 'demo-data');
      assert.equal(result.ecoExperienceComparison.dimensions.length, 0);
      assert.deepEqual(result.effectiveWeights, baseline.meta.effectiveWeights);
      for (const item of result.items.filter((entry) => entry.id !== 11)) {
        assert.deepEqual(
          item.recommendation,
          baseline.items.find((entry) => entry.villageId === item.id),
        );
      }
    }
    assert.deepEqual(f.stats(), { committed: 2, rolledBack: 0, released: 2, readonly: 2 });
  } finally {
    f.memory.close();
  }
});

test('真实村庄不读取较新的演示生态；NULL费用坐标和缺失分数不补0', async () => {
  const f = fixture();
  try {
    const result = await f.service.compare({
      villageIds: [11, 12, 1],
      preferences: defaultPreferences(),
    });
    const missing = result.items[0]!;
    assert.equal(missing.village!.averageCost, null);
    assert.equal(missing.village!.coordinates, null);
    assert.equal(missing.village!.environment.totalScore, null);
    assert.equal(missing.village!.environment.status, 'insufficient-data');
    assert.equal(missing.recommendation, null);
    assert.equal(result.items[1]!.village!.environment.totalScore, 80);
    assert.equal(result.items[1]!.recommendation!.scoreBreakdown.environment.score, 80);
    assert.equal(result.items[2]!.village!.environment.sourceType, 'demo');
  } finally {
    f.memory.close();
  }
});

test('缺失/停用乡村返回明确空栏，单村异常则回滚并释放连接', async () => {
  const f = fixture();
  try {
    const result = await f.service.compare({
      villageIds: [1, 3, 999],
      preferences: defaultPreferences(),
    });
    assert.equal(result.items[0]!.available, true);
    for (const item of result.items.slice(1)) {
      assert.equal(item.available, false);
      assert.equal(item.village, null);
      assert.equal(item.recommendation, null);
    }
    f.repository.village = async () => {
      throw new Error('模拟读取失败');
    };
    await assert.rejects(
      f.service.compare({ villageIds: [1, 11], preferences: defaultPreferences() }),
      /模拟读取失败/,
    );
    assert.deepEqual(f.stats(), { committed: 1, rolledBack: 1, released: 2, readonly: 2 });
  } finally {
    f.memory.close();
  }
});

test('拒绝不足/超过数量、重复及非法编号和额外算法参数', () => {
  for (const villageIds of [
    [],
    [1],
    [1, 2, 3, 4],
    [1, 1],
    [0, 1],
    [-1, 1],
    [1.5, 2],
    [2147483648, 2],
    ['1', 2],
  ]) {
    assert.equal(
      comparisonSchema.safeParse({ villageIds, preferences: defaultPreferences() }).success,
      false,
    );
  }
  assert.equal(
    comparisonSchema.safeParse({
      villageIds: [1, 2],
      preferences: defaultPreferences(),
      weights: {},
    }).success,
    false,
  );
});

test('真实路由POST只读接口返回兼容信封，非法请求400，登录头不触发历史保存', async () => {
  const f = fixture();
  const app = express();
  app.use(express.json());
  app.use('/api', apiRoutes(f.repository, {} as AuthService, { comparisonService: f.service }));
  app.use(((error, _req, res, next) => {
    void next; // Express错误处理中间件需要保留四参数签名。
    res
      .status(error instanceof ZodError ? 400 : 500)
      .json({ code: 40000, message: String(error), data: null });
  }) as ErrorRequestHandler);
  const server = app.listen(0, '127.0.0.1');
  try {
    await new Promise<void>((resolve) => server.once('listening', resolve));
    const address = server.address();
    assert.ok(address && typeof address !== 'string');
    const url = `http://127.0.0.1:${address.port}/api/village-comparisons`;
    for (const [ids, status] of [
      [[1, 11], 200],
      [[1, 1], 400],
    ] as const) {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer simulated-user' },
        body: JSON.stringify({ villageIds: ids, preferences: defaultPreferences() }),
      });
      assert.equal(response.status, status);
      if (status === 200) {
        const body = (await response.json()) as {
          code: number;
          data: { items: { recommendation: unknown }[] };
        };
        assert.equal(body.code, 0);
        assert.equal(body.data.items.length, 2);
        assert.equal(body.data.items[1]!.recommendation, null);
        assert.equal(response.headers.get('cache-control'), 'no-store');
      }
    }
    assert.equal(f.stats().committed, 1);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    f.memory.close();
  }
});
