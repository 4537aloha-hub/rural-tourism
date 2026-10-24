import assert from 'node:assert/strict';
import { before, after, test } from 'node:test';
import mysql, { type Pool, type RowDataPacket } from 'mysql2/promise';
import request from 'supertest';
import type { Express } from 'express';
import { createDatabase, rows, transaction } from '../../src/config/database.js';
import { parseEnv } from '../../src/config/env.js';
import { migrate } from '../../src/scripts/migrations.js';
import { seed } from '../../src/scripts/seed.js';
import { createApp } from '../../src/app.js';
import { defaultPreferences, type RecommendationResponse } from '../../src/types/tourism.js';
import { RecommendationRepository } from '../../src/repositories/recommendation.js';
import { randomUUID } from 'node:crypto';
import { EvaluationService } from '../../src/services/evaluation.js';
import { TourismRepository } from '../../src/repositories/tourism.js';
import { AdminRepository } from '../../src/repositories/admin.js';
import type { VillageForm } from '../../src/validators/admin.js';
import { AuthService } from '../../src/services/auth.js';
import { TravelRepository } from '../../src/repositories/travel.js';

const env = parseEnv(process.env);
const databaseName = process.env.DB_TEST_NAME || 'rural_tourism_stage2_test';
if (
  !/^rural_tourism_[a-zA-Z0-9_]*test[a-zA-Z0-9_]*$/.test(databaseName) ||
  databaseName === env.database.database ||
  env.mode === 'production'
)
  throw new Error('集成测试必须使用独立 rural_tourism_*test* 库，禁止生产/业务库');
let pool: Pool, app: Express;
const passwords = {
  system: process.env.SEED_SYSTEM_ADMIN_PASSWORD ?? '',
  villageA: process.env.SEED_VILLAGE_ADMIN_A_PASSWORD ?? '',
  villageB: process.env.SEED_VILLAGE_ADMIN_B_PASSWORD ?? '',
};
const headers = (token: string) => ({ Authorization: `Bearer ${token}` });
async function login(key: 'visitor-a' | 'visitor-b') {
  const response = await request(app)
    .post('/api/auth/login')
    .send({ mode: 'demo', demoKey: key })
    .expect(200);
  return response.body.data as { token: string; user: { id: number } };
}
async function admin(username: string, password: string) {
  const response = await request(app)
    .post('/api/admin/auth/login')
    .send({ username, password })
    .expect(200);
  return response.body.data as { token: string; user: { id: number } };
}
before(async () => {
  if (!env.databaseEnabled) throw new Error('请配置 DB_ENABLED=true');
  const connection = await mysql.createConnection({ ...env.database, database: undefined });
  try {
    await connection.query(
      `CREATE DATABASE IF NOT EXISTS \`${databaseName}\` CHARACTER SET utf8mb4`,
    );
  } finally {
    await connection.end();
  }
  pool = createDatabase({ ...env.database, database: databaseName });
  const existing = await rows<RowDataPacket>(
    pool,
    'SELECT TABLE_NAME AS name FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE()',
  );
  if (existing.length && !existing.some((row) => row.name === 'stage2_test_owner'))
    throw new Error('现有测试库不属于本项目，拒绝修改');
  await pool.query('CREATE TABLE IF NOT EXISTS stage2_test_owner(marker INT PRIMARY KEY)');
  await migrate(pool);
  await seed(pool, passwords);
  app = createApp({
    database: pool,
    jwtSecret: env.jwtSecret,
    demoAuthEnabled: true,
    logger: { info() {}, error() {} },
  });
});
after(async () => {
  await pool?.end();
});

async function withTravelFixture(
  work: (f: {
    api: Express;
    a: string;
    b: string;
    userA: number;
    userB: number;
    system: string;
    villageA: string;
    name: string;
  }) => Promise<void>,
) {
  const name = `s5b-${randomUUID().slice(0, 20)}`,
    api = createApp({
      database: pool,
      jwtSecret: env.jwtSecret,
      demoAuthEnabled: true,
      logger: { info() {}, error() {} },
    }),
    repo = new TourismRepository(pool),
    auth = new AuthService(repo, env.jwtSecret, true),
    ids: number[] = [];
  for (const suffix of ['a', 'b']) {
    await pool.execute(
      "INSERT INTO users(demo_key,nickname,role,auth_mode) VALUES (?,?,'tourist','demo')",
      [`${name}-${suffix}`, `${name}-${suffix}`],
    );
    ids.push((await repo.demoUser(`${name}-${suffix}`))!.id);
  }
  const a = (await auth.demo(`${name}-a`)).token,
    b = (await auth.demo(`${name}-b`)).token;
  const system = (
    await request(api)
      .post('/api/admin/auth/login')
      .send({ username: 'demo_system_admin', password: passwords.system })
      .expect(200)
  ).body.data.token as string;
  const villageA = (
    await request(api)
      .post('/api/admin/auth/login')
      .send({ username: 'demo_village_a', password: passwords.villageA })
      .expect(200)
  ).body.data.token as string;
  try {
    await work({ api, a, b, userA: ids[0]!, userB: ids[1]!, system, villageA, name });
  } finally {
    for (const userId of ids) {
      const owned = await rows<RowDataPacket>(
        pool,
        'SELECT id FROM users WHERE id=? AND nickname LIKE ?',
        [userId, `${name}-%`],
      );
      if (!owned.length) {
        console.error('fixture ownership lost; cleanup skipped');
        continue;
      }
      for (const r of await rows<RowDataPacket>(pool, 'SELECT id FROM reviews WHERE user_id=?', [
        userId,
      ]))
        await pool.execute("DELETE FROM audit_logs WHERE entity_type='review' AND entity_id=?", [
          r.id,
        ]);
      await pool.execute('DELETE FROM reviews WHERE user_id=?', [userId]);
      await pool.execute('DELETE FROM browsing_history WHERE user_id=?', [userId]);
      await pool.execute(
        'DELETE s FROM trip_stops s JOIN trips t ON t.id=s.trip_id WHERE t.user_id=?',
        [userId],
      );
      await pool.execute('DELETE FROM trips WHERE user_id=?', [userId]);
      await pool.execute(
        'DELETE r FROM recommendations r JOIN recommendation_runs run ON run.id=r.run_id WHERE run.user_id=?',
        [userId],
      );
      await pool.execute('DELETE FROM recommendation_runs WHERE user_id=?', [userId]);
      await pool.execute('DELETE FROM users WHERE id=? AND nickname LIKE ?', [userId, `${name}-%`]);
    }
    for (const a of await rows<RowDataPacket>(pool, 'SELECT id FROM activities WHERE title=?', [
      name,
    ])) {
      await pool.execute("DELETE FROM audit_logs WHERE entity_type='activity' AND entity_id=?", [
        a.id,
      ]);
      await pool.execute('DELETE FROM activities WHERE id=? AND title=?', [a.id, name]);
    }
  }
}

test('5B activity writes and review reads enforce roles, scope and active parent', () =>
  withTravelFixture(async (f) => {
    const form = {
      title: f.name,
      description: '独立测试活动',
      startDate: '2026-11-01',
      endDate: '2026-11-03',
      price: 10,
      unit: '参考元/人',
      sourceType: 'manual',
      status: 'active',
    };
    await request(f.api).post('/api/admin/villages/1/activities').send(form).expect(401);
    await request(f.api)
      .post('/api/admin/villages/1/activities')
      .set(headers(f.a))
      .send(form)
      .expect(403);
    await request(f.api)
      .post('/api/admin/villages/3/activities')
      .set(headers(f.villageA))
      .send(form)
      .expect(403);
    await request(f.api).get('/api/admin/villages/3/reviews').set(headers(f.villageA)).expect(403);
    await request(f.api)
      .post('/api/admin/villages/1/activities')
      .set(headers(f.villageA))
      .send({ ...form, endDate: '2026-10-31' })
      .expect(400);
    const created = (
      await request(f.api)
        .post('/api/admin/villages/1/activities')
        .set(headers(f.villageA))
        .send(form)
        .expect(201)
    ).body.data;
    await request(f.api).get(`/api/activities/${created.id}`).expect(200);
    await request(f.api)
      .put(`/api/admin/villages/3/activities/${created.id}`)
      .set(headers(f.system))
      .send(form)
      .expect(404);
    await request(f.api)
      .put(`/api/admin/villages/1/activities/${created.id}`)
      .set(headers(f.villageA))
      .send({ ...form, status: 'disabled' })
      .expect(200);
    await request(f.api).get(`/api/activities/${created.id}`).expect(404);
    assert.equal(
      (
        await rows<RowDataPacket>(
          pool,
          "SELECT COUNT(*) AS total FROM audit_logs WHERE entity_type='activity' AND entity_id=?",
          [created.id],
        )
      )[0]!.total,
      2,
    );
  }));
test('5B review approval, revision, rejection and withdrawal protect private drafts and resource scores', () =>
  withTravelFixture(async (f) => {
    const original = (
      await rows<RowDataPacket>(pool, 'SELECT tourism_score FROM villages WHERE id=1')
    )[0]!.tourism_score;
    await request(f.api)
      .put('/api/villages/1/reviews/mine')
      .set(headers(f.a))
      .send({ rating: 5, content: '测试亲身体验完整记录', userId: f.userB })
      .expect(400);
    const review = (
      await request(f.api)
        .put('/api/villages/1/reviews/mine')
        .set(headers(f.a))
        .send({ rating: 5, content: '测试亲身体验完整记录' })
        .expect(200)
    ).body.data;
    assert.equal(review.status, 'pending');
    assert.equal(
      (await request(f.api).get('/api/villages/1/reviews/mine').set(headers(f.b)).expect(200)).body
        .data,
      null,
    );
    const list = () => request(f.api).get('/api/villages/1/reviews').expect(200);
    assert.equal(
      (await list()).body.data.items.some((r: { id: number }) => r.id === review.id),
      false,
    );
    await request(f.api)
      .put(`/api/admin/villages/1/reviews/${review.id}`)
      .set(headers(f.a))
      .send({ status: 'approved', version: review.version })
      .expect(403);
    await request(f.api)
      .put(`/api/admin/villages/3/reviews/${review.id}`)
      .set(headers(f.villageA))
      .send({ status: 'approved', version: review.version })
      .expect(403);
    await request(f.api)
      .put(`/api/admin/villages/1/reviews/${review.id}`)
      .set(headers(f.villageA))
      .send({ status: 'approved', version: review.version })
      .expect(200);
    assert.equal(
      (await list()).body.data.items.some((r: { id: number }) => r.id === review.id),
      true,
    );
    const changed = (
      await request(f.api)
        .put('/api/villages/1/reviews/mine')
        .set(headers(f.a))
        .send({ rating: 4, content: '修改后再次等待审核' })
        .expect(200)
    ).body.data;
    await request(f.api)
      .put(`/api/admin/villages/1/reviews/${review.id}`)
      .set(headers(f.villageA))
      .send({ status: 'approved', version: review.version })
      .expect(409);
    assert.equal(
      (await request(f.api).get('/api/villages/1/reviews/mine').set(headers(f.a)).expect(200)).body
        .data.status,
      'pending',
    );
    assert.equal(
      (await list()).body.data.items.some((r: { id: number }) => r.id === review.id),
      false,
    );
    assert.equal(
      (
        await rows<RowDataPacket>(pool, 'SELECT reviewed_by FROM reviews WHERE id=?', [review.id])
      )[0]!.reviewed_by,
      null,
    );
    await request(f.api)
      .put(`/api/admin/villages/1/reviews/${review.id}`)
      .set(headers(f.villageA))
      .send({ status: 'rejected', version: changed.version })
      .expect(200);
    await request(f.api).delete('/api/villages/1/reviews/mine').set(headers(f.a)).expect(200);
    await request(f.api)
      .put(`/api/admin/villages/1/reviews/${review.id}`)
      .set(headers(f.system))
      .send({ status: 'approved', version: changed.version })
      .expect(409);
    assert.equal(
      (await rows<RowDataPacket>(pool, 'SELECT tourism_score FROM villages WHERE id=1'))[0]!
        .tourism_score,
      original,
    );
  }));
test('5B browsing history is server-owned, deduplicated, snapshot-based and clear isolates users', () =>
  withTravelFixture(async (f) => {
    await request(f.api).post('/api/history').send({ villageId: 1 }).expect(401);
    await request(f.api)
      .post('/api/history')
      .set(headers(f.a))
      .send({ villageId: 1, userId: f.userB })
      .expect(400);
    for (let i = 0; i < 2; i++)
      await request(f.api)
        .post('/api/history')
        .set(headers(f.a))
        .send({ villageId: 1 })
        .expect(200);
    await request(f.api).post('/api/history').set(headers(f.b)).send({ villageId: 3 }).expect(200);
    assert.equal(
      (await request(f.api).get('/api/history').set(headers(f.a)).expect(200)).body.data.total,
      1,
    );
    await request(f.api).get(`/api/history?userId=${f.userB}`).set(headers(f.a)).expect(400);
    await request(f.api).delete('/api/history').set(headers(f.a)).expect(200);
    assert.equal(
      (await request(f.api).get('/api/history').set(headers(f.a)).expect(200)).body.data.total,
      0,
    );
    assert.equal(
      (await request(f.api).get('/api/history').set(headers(f.b)).expect(200)).body.data.items[0]
        .villageId,
      3,
    );
    assert.equal(
      (
        await rows<RowDataPacket>(
          pool,
          'SELECT status FROM browsing_history WHERE user_id=? AND village_id=1',
          [f.userA],
        )
      )[0]!.status,
      'deleted',
    );
  }));
test('5B trips preview anonymously, recalculate on save, enforce budgets and owner isolation', () =>
  withTravelFixture(async (f) => {
    const input = {
      startDate: new Date().toISOString().slice(0, 10),
      days: 3,
      peopleCount: 2,
      totalBudget: 3000,
      preferences: defaultPreferences(),
    };
    const preview = (await request(f.api).post('/api/trips/preview').send(input).expect(200)).body
      .data;
    assert.ok(preview.plan);
    assert.ok(preview.plan.estimatedCost <= 3000);
    assert.equal(
      new Set(preview.plan.days.map((d: { village: { id: number } }) => d.village.id)).size,
      3,
    );
    await request(f.api).post('/api/trips/preview').set(headers('invalid')).send(input).expect(401);
    await request(f.api).post('/api/trips').send(input).expect(401);
    await request(f.api)
      .post('/api/trips')
      .set(headers(f.a))
      .send({ ...input, plan: preview.plan })
      .expect(400);
    await request(f.api)
      .post('/api/trips')
      .set(headers(f.a))
      .send({ ...input, totalBudget: 1 })
      .expect(422);
    const trip = (await request(f.api).post('/api/trips').set(headers(f.a)).send(input).expect(201))
      .body.data;
    assert.deepEqual(trip.plan, preview.plan);
    await request(f.api).get(`/api/trips/${trip.id}`).set(headers(f.b)).expect(404);
    await request(f.api).delete(`/api/trips/${trip.id}`).set(headers(f.b)).expect(404);
    assert.equal(
      (await request(f.api).get('/api/trips').set(headers(f.b)).expect(200)).body.data.total,
      0,
    );
    await request(f.api).delete(`/api/trips/${trip.id}`).set(headers(f.a)).expect(200);
    await request(f.api).get(`/api/trips/${trip.id}`).set(headers(f.a)).expect(404);
    assert.equal(
      (await rows<RowDataPacket>(pool, 'SELECT status FROM trips WHERE id=?', [trip.id]))[0]!
        .status,
      'deleted',
    );
  }));
test('5B disabled villages hide public activity/reviews while history and trip snapshots remain intact', () =>
  withTravelFixture(async (f) => {
    const original = (
      await rows<RowDataPacket>(
        pool,
        'SELECT status,name,average_cost,updated_at FROM villages WHERE id=1',
      )
    )[0]!;
    await request(f.api).post('/api/history').set(headers(f.a)).send({ villageId: 1 }).expect(200);
    const trip = (
      await request(f.api)
        .post('/api/trips')
        .set(headers(f.a))
        .send({
          startDate: new Date().toISOString().slice(0, 10),
          days: 1,
          peopleCount: 1,
          totalBudget: 10000,
          preferences: defaultPreferences(),
        })
        .expect(201)
    ).body.data;
    const activity = (await request(f.api).get('/api/villages/1/activities').expect(200)).body.data
      .items[0];
    try {
      await pool.execute(
        "UPDATE villages SET status='disabled',name='changed-test-snapshot',average_cost=999 WHERE id=1",
      );
      await request(f.api).get(`/api/activities/${activity.id}`).expect(404);
      await request(f.api).get('/api/villages/1/reviews').expect(404);
      await request(f.api)
        .post('/api/history')
        .set(headers(f.a))
        .send({ villageId: 1 })
        .expect(404);
      await request(f.api)
        .put('/api/villages/1/reviews/mine')
        .set(headers(f.a))
        .send({ rating: 5, content: '停用乡村不接受评价' })
        .expect(404);
      const history = (await request(f.api).get('/api/history').set(headers(f.a)).expect(200)).body
        .data.items[0];
      assert.equal(history.available, false);
      assert.equal(history.village.name, original.name);
      assert.deepEqual(
        (await request(f.api).get(`/api/trips/${trip.id}`).set(headers(f.a)).expect(200)).body.data
          .plan,
        trip.plan,
      );
    } finally {
      await pool.execute(
        'UPDATE villages SET status=?,name=?,average_cost=?,updated_at=? WHERE id=1',
        [original.status, original.name, original.average_cost, original.updated_at],
      );
    }
  }));
test('5B recommendation detail reads only the owner snapshot and does not generate a new run', () =>
  withTravelFixture(async (f) => {
    const result = (
      await request(f.api)
        .post('/api/recommendations')
        .set(headers(f.a))
        .send({ preferences: defaultPreferences() })
        .expect(200)
    ).body.data;
    const id = result.meta.runId;
    await request(f.api).get(`/api/recommendations/${id}`).set(headers(f.b)).expect(404);
    const detail = (
      await request(f.api).get(`/api/recommendations/${id}`).set(headers(f.a)).expect(200)
    ).body.data;
    assert.deepEqual(detail.items, result.items);
    assert.equal(
      (
        await rows<RowDataPacket>(
          pool,
          'SELECT COUNT(*) AS total FROM recommendation_runs WHERE user_id=?',
          [f.userA],
        )
      )[0]!.total,
      1,
    );
  }));
test('5B management writes roll back when auditing fails', () =>
  withTravelFixture(async (f) => {
    class FailingAudit extends TourismRepository {
      override async audit(): Promise<void> {
        throw new Error('audit-unavailable');
      }
    }
    const repo = new TravelRepository(new FailingAudit(pool));
    const actor = (await new TourismRepository(pool).credential('demo_system_admin'))!.user_id;
    const review = (
      await request(f.api)
        .put('/api/villages/1/reviews/mine')
        .set(headers(f.a))
        .send({ rating: 5, content: '审计失败不得公开测试评价' })
        .expect(200)
    ).body.data;
    await assert.rejects(() => repo.moderate(actor, 1, review.id, 'approved', review.version));
    const unchanged = (
      await rows<RowDataPacket>(pool, 'SELECT status,reviewed_by FROM reviews WHERE id=?', [
        review.id,
      ])
    )[0]!;
    assert.equal(unchanged.status, 'pending');
    assert.equal(unchanged.reviewed_by, null);
    await assert.rejects(() =>
      repo.saveActivity(actor, 1, {
        title: f.name,
        description: '测试回滚',
        startDate: '2026-11-01',
        endDate: '2026-11-01',
        price: 0,
        unit: '人',
        sourceType: 'manual',
        status: 'active',
      }),
    );
    assert.equal(
      (
        await rows<RowDataPacket>(pool, 'SELECT COUNT(*) AS total FROM activities WHERE title=?', [
          f.name,
        ])
      )[0]!.total,
      0,
    );
  }));
test('5B activity seed is repeatable and preserves edits including disabled state', async () => {
  const original = (
    await rows<RowDataPacket>(
      pool,
      "SELECT id,title,status,updated_at FROM activities WHERE demo_key='activity-village-1'",
    )
  )[0]!;
  try {
    await pool.execute(
      "UPDATE activities SET title='seed-preserve-test',status='disabled' WHERE id=?",
      [original.id],
    );
    await seed(pool, passwords);
    const now = (
      await rows<RowDataPacket>(pool, 'SELECT title,status FROM activities WHERE id=?', [
        original.id,
      ])
    )[0]!;
    assert.equal(now.title, 'seed-preserve-test');
    assert.equal(now.status, 'disabled');
    assert.equal(
      (
        await rows<RowDataPacket>(
          pool,
          'SELECT COUNT(*) AS total FROM activities WHERE demo_key IS NOT NULL',
        )
      )[0]!.total,
      10,
    );
  } finally {
    await pool.execute('UPDATE activities SET title=?,status=?,updated_at=? WHERE id=?', [
      original.title,
      original.status,
      original.updated_at,
      original.id,
    ]);
  }
});

// 阶段 4 用同一个独立测试库；每例仅清理唯一来源标记的临时评分，恢复原推荐字段。
async function withEvaluationFixture(
  work: (fixture: { api: Express; token: string; source: string }) => Promise<void>,
) {
  const api = createApp({
    database: pool,
    jwtSecret: env.jwtSecret,
    demoAuthEnabled: true,
    logger: { info() {}, error() {} },
  });
  const login = await request(api)
    .post('/api/admin/auth/login')
    .send({ username: 'demo_system_admin', password: passwords.system })
    .expect(200);
  const source = `stage4-it-${randomUUID()}`;
  const original = (
    await rows<RowDataPacket>(
      pool,
      'SELECT tourism_score,transport_score,accommodation_score,source_type,updated_at FROM villages WHERE id=1',
    )
  )[0]!;
  try {
    await work({ api, token: login.body.data.token, source });
  } finally {
    for (const [table, entity] of [
      ['environmental_scores', 'environment-score'],
      ['tourism_resource_scores', 'resource-score'],
    ] as const) {
      const created = await rows<RowDataPacket>(pool, `SELECT id FROM ${table} WHERE source=?`, [
        source,
      ]);
      for (const row of created) {
        await pool.execute('DELETE FROM audit_logs WHERE entity_type=? AND entity_id=?', [
          entity,
          row.id,
        ]);
        await pool.execute(`DELETE FROM ${table} WHERE id=? AND source=?`, [row.id, source]);
      }
    }
    await pool.execute('DELETE FROM environmental_data WHERE source=?', [source]);
    await pool.execute(
      'UPDATE villages SET tourism_score=?,transport_score=?,accommodation_score=?,source_type=?,updated_at=? WHERE id=1',
      [
        original.tourism_score,
        original.transport_score,
        original.accommodation_score,
        original.source_type,
        original.updated_at,
      ],
    );
  }
}
const rawFixture = () => ({
  pm25: { value: 8, unit: 'µg/m³' },
  sewageTreatmentRate: { value: 90, unit: '%' },
  soilOrganicMatter: { value: 3.4, unit: '%' },
  forestCoverageRate: { value: 94, unit: '%' },
  harmlessWasteTreatmentRate: { value: 82, unit: '%' },
  agriculturalFilmRecoveryRate: { value: 86, unit: '%' },
});
const today = () => new Date().toISOString().slice(0, 10);

// 阶段 5A 只创建带唯一名称的新乡村、资源与账号，清理顺序遵守外键。
async function withAdminFixture(
  work: (f: {
    api: Express;
    system: string;
    villageA: string;
    tourist: string;
    villageId: number;
    name: string;
  }) => Promise<void>,
) {
  const api = createApp({
    database: pool,
    jwtSecret: env.jwtSecret,
    demoAuthEnabled: true,
    logger: { info() {}, error() {} },
  });
  const signIn = async (username: string, password: string) =>
    (await request(api).post('/api/admin/auth/login').send({ username, password }).expect(200)).body
      .data.token as string;
  const system = await signIn('demo_system_admin', passwords.system),
    villageA = await signIn('demo_village_a', passwords.villageA);
  const tourist = (
    await request(api)
      .post('/api/auth/login')
      .send({ mode: 'demo', demoKey: 'visitor-a' })
      .expect(200)
  ).body.data.token as string;
  const name = `stage5a-it-${randomUUID()}`;
  const form = {
    name,
    subtitle: '阶段 5A 测试',
    address: '独立测试库',
    introduction: '',
    cover: '',
    gallery: [],
    longitude: 120,
    latitude: 30,
    averageCost: 123.45,
    season: '四季',
    openingHours: '全天',
    tagIds: [1, 2],
    status: 'active',
  };
  const villageId = (
    await request(api)
      .post('/api/admin/management/villages')
      .set(headers(system))
      .send(form)
      .expect(201)
  ).body.data.id as number;
  try {
    await work({ api, system, villageA, tourist, villageId, name });
  } finally {
    const users = await rows<RowDataPacket>(pool, 'SELECT id FROM users WHERE nickname=?', [name]);
    for (const u of users) {
      await pool.execute(
        "DELETE FROM audit_logs WHERE actor_id=? OR (entity_type='user' AND entity_id=?)",
        [u.id, u.id],
      );
      await pool.execute('DELETE FROM village_admins WHERE user_id=?', [u.id]);
      await pool.execute('DELETE FROM admin_credentials WHERE user_id=?', [u.id]);
      await pool.execute('DELETE FROM users WHERE id=? AND nickname=?', [u.id, name]);
    }
    for (const [table, kind] of [
      ['scenic_spots', 'scenic-spots'],
      ['homestays', 'homestays'],
      ['foods', 'foods'],
    ] as const) {
      const resources = await rows<RowDataPacket>(
        pool,
        `SELECT id FROM ${table} WHERE village_id=?`,
        [villageId],
      );
      for (const resource of resources)
        await pool.execute('DELETE FROM audit_logs WHERE entity_type=? AND entity_id=?', [
          kind,
          resource.id,
        ]);
      await pool.execute(`DELETE FROM ${table} WHERE village_id=?`, [villageId]);
    }
    for (const [table, entity] of [
      ['environmental_scores', 'environment-score'],
      ['tourism_resource_scores', 'resource-score'],
    ] as const) {
      const scores = await rows<RowDataPacket>(pool, `SELECT id FROM ${table} WHERE village_id=?`, [
        villageId,
      ]);
      for (const score of scores)
        await pool.execute('DELETE FROM audit_logs WHERE entity_type=? AND entity_id=?', [
          entity,
          score.id,
        ]);
      await pool.execute(`DELETE FROM ${table} WHERE village_id=?`, [villageId]);
    }
    await pool.execute('DELETE FROM environmental_data WHERE village_id=?', [villageId]);
    await pool.execute("DELETE FROM audit_logs WHERE entity_type='village' AND entity_id=?", [
      villageId,
    ]);
    await pool.execute('DELETE FROM village_admins WHERE village_id=?', [villageId]);
    await pool.execute('DELETE FROM village_tags WHERE village_id=?', [villageId]);
    await pool.execute('DELETE FROM villages WHERE id=? AND name=?', [villageId, name]);
  }
}

test('management reads, statistics and sensitive lists independently enforce roles and village scope', () =>
  withAdminFixture(async (f) => {
    for (const path of [
      '/statistics',
      '/villages',
      '/villages/1',
      '/users',
      '/audits',
      '/recommendation-rule',
    ]) {
      await request(f.api).get(`/api/admin/management${path}`).expect(401);
      await request(f.api).get(`/api/admin/management${path}`).set(headers(f.tourist)).expect(403);
    }
    const list = (
      await request(f.api)
        .get('/api/admin/management/villages')
        .set(headers(f.villageA))
        .expect(200)
    ).body.data;
    assert.deepEqual(
      list.items.map((v: { id: number }) => v.id),
      [2, 1],
    );
    await request(f.api)
      .get(`/api/admin/management/villages/${f.villageId}`)
      .set(headers(f.villageA))
      .expect(403);
    for (const path of ['/users', '/audits'])
      await request(f.api).get(`/api/admin/management${path}`).set(headers(f.villageA)).expect(403);
    const stats = (
      await request(f.api)
        .get('/api/admin/management/statistics')
        .set(headers(f.villageA))
        .expect(200)
    ).body.data;
    assert.deepEqual(
      stats.items.map((v: { id: number }) => v.id),
      [1, 2],
    );
    assert.equal(stats.summary.users, null);
    assert.equal(stats.summary.villages, 2);
    const full = (
      await request(f.api)
        .get('/api/admin/management/statistics')
        .set(headers(f.system))
        .expect(200)
    ).body.data;
    assert.equal(full.summary.villages, 11);
    assert.ok(full.summary.users >= 5);
    await request(f.api)
      .get('/api/admin/management/statistics?userId=1')
      .set(headers(f.villageA))
      .expect(400);
  }));

test('full village maintenance preserves calculation fields, hides disabled public data and keeps management history', () =>
  withAdminFixture(async (f) => {
    const path = `/api/admin/management/villages/${f.villageId}`;
    const original = (await request(f.api).get(path).set(headers(f.system)).expect(200)).body.data;
    const form: VillageForm = {
      name: original.name,
      subtitle: original.subtitle,
      address: original.address,
      introduction: original.introduction,
      cover: original.cover,
      gallery: original.gallery,
      longitude: original.longitude,
      latitude: original.latitude,
      averageCost: original.averageCost,
      season: original.season,
      openingHours: original.openingHours,
      tagIds: original.tagIds,
      status: 'disabled',
    };
    await request(f.api).put(path).set(headers(f.villageA)).send(form).expect(403);
    await request(f.api)
      .post('/api/admin/management/villages')
      .set(headers(f.villageA))
      .send(form)
      .expect(403);
    await request(f.api)
      .put(path)
      .set(headers(f.system))
      .send({ ...form, tourismScore: 100 })
      .expect(400);
    await request(f.api)
      .put(path)
      .set(headers(f.system))
      .send({ ...form, tagIds: [2147483647] })
      .expect(400);
    assert.deepEqual(
      (await request(f.api).get(path).set(headers(f.system))).body.data.tagIds,
      [1, 2],
    );
    const resourceForm = {
      name: f.name,
      description: '停用边界测试',
      price: 20,
      unit: '元',
      status: 'active',
    };
    const resourceId = (
      await request(f.api)
        .post(`${path}/foods`)
        .set(headers(f.system))
        .send(resourceForm)
        .expect(201)
    ).body.data.id;
    await request(f.api).put(path).set(headers(f.system)).send(form).expect(200);
    await request(f.api).get(`/api/villages/${f.villageId}`).expect(404);
    await request(f.api)
      .put(`/api/admin/foods/${resourceId}`)
      .set(headers(f.system))
      .send({ name: f.name, description: '不应写入', price: 99 })
      .expect(404);
    assert.equal(
      (await rows<RowDataPacket>(pool, 'SELECT price FROM foods WHERE id=?', [resourceId]))[0]!
        .price,
      20,
    );
    await request(f.api)
      .put(`${path}/foods/${resourceId}`)
      .set(headers(f.system))
      .send(resourceForm)
      .expect(400);
    const disabled = (await request(f.api).get(path).set(headers(f.system)).expect(200)).body.data;
    assert.equal(disabled.status, 'disabled');
    assert.equal(disabled.tourismScore, original.tourismScore);
    const list = (
      await request(f.api)
        .get('/api/admin/management/villages?status=disabled')
        .set(headers(f.system))
        .expect(200)
    ).body.data;
    assert.ok(list.items.some((v: { id: number }) => v.id === f.villageId));
    await request(f.api)
      .put(path)
      .set(headers(f.system))
      .send({ ...form, status: 'active' })
      .expect(200);
    await request(f.api).get(`/api/villages/${f.villageId}`).expect(200);
  }));

test('all resource types support creation, editing and reversible disabling with database parent checks', () =>
  withAdminFixture(async (f) => {
    for (const kind of ['scenic-spots', 'homestays', 'foods']) {
      const form = {
        name: f.name,
        description: '测试资源',
        price: 20.25,
        unit: '元 / 人',
        status: 'active',
      };
      const path = `/api/admin/management/villages/${f.villageId}/${kind}`;
      await request(f.api).post(path).set(headers(f.villageA)).send(form).expect(403);
      const id = (await request(f.api).post(path).set(headers(f.system)).send(form).expect(201))
        .body.data.id;
      await request(f.api)
        .put(`/api/admin/management/villages/1/${kind}/${id}`)
        .set(headers(f.villageA))
        .send(form)
        .expect(404);
      await request(f.api)
        .put(`${path}/${id}`)
        .set(headers(f.system))
        .send({ ...form, villageId: 1 })
        .expect(400);
      await request(f.api)
        .put(`${path}/${id}`)
        .set(headers(f.system))
        .send({ ...form, status: 'disabled', price: 30 })
        .expect(200);
      await request(f.api).get(`/api/${kind}/${id}`).expect(404);
      const detail = (
        await request(f.api)
          .get(`/api/admin/management/villages/${f.villageId}`)
          .set(headers(f.system))
      ).body.data;
      assert.equal(detail.resources[kind][0].status, 'disabled');
      assert.equal(detail.resources[kind][0].price, 30);
      await request(f.api).put(`${path}/${id}`).set(headers(f.system)).send(form).expect(200);
      await request(f.api).get(`/api/${kind}/${id}`).expect(200);
    }
  }));

test('administrator creation, grants, revocation and disabling apply immediately without exposing credentials', () =>
  withAdminFixture(async (f) => {
    const password = `Test-${randomUUID()}`,
      input = {
        username: `test_${randomUUID().replaceAll('-', '')}`,
        nickname: f.name,
        role: 'village_admin',
        password,
      };
    await request(f.api)
      .post('/api/admin/management/users')
      .set(headers(f.villageA))
      .send(input)
      .expect(403);
    const id = (
      await request(f.api)
        .post('/api/admin/management/users')
        .set(headers(f.system))
        .send(input)
        .expect(201)
    ).body.data.id;
    await request(f.api)
      .post('/api/admin/management/users')
      .set(headers(f.system))
      .send(input)
      .expect(409);
    const token = (
      await request(f.api)
        .post('/api/admin/auth/login')
        .send({ username: input.username, password })
        .expect(200)
    ).body.data.token;
    assert.equal(
      (await request(f.api).get('/api/admin/management/villages').set(headers(token))).body.data
        .total,
      0,
    );
    const grants = `/api/admin/villages/${f.villageId}/administrators`;
    await request(f.api).put(grants).set(headers(f.system)).send({ userId: id }).expect(200);
    await request(f.api)
      .get(`/api/admin/management/villages/${f.villageId}`)
      .set(headers(token))
      .expect(200);
    await request(f.api)
      .post(`/api/admin/management/villages/${f.villageId}/foods`)
      .set(headers(token))
      .send({
        name: f.name,
        description: '获授权管理员维护',
        price: 10,
        unit: '元',
        status: 'active',
      })
      .expect(201);
    const users = (
      await request(f.api)
        .get(`/api/admin/management/users?keyword=${f.name}`)
        .set(headers(f.system))
        .expect(200)
    ).body.data;
    assert.equal(users.items[0].villages[0].id, f.villageId);
    assert.equal('password_hash' in users.items[0], false);
    assert.equal('password' in users.items[0], false);
    assert.equal('openid' in users.items[0], false);
    await request(f.api).delete(`${grants}/${id}`).set(headers(f.system)).expect(200);
    await request(f.api)
      .get(`/api/admin/management/villages/${f.villageId}`)
      .set(headers(token))
      .expect(403);
    assert.equal(
      (await request(f.api).get('/api/admin/management/statistics').set(headers(token)).expect(200))
        .body.data.summary.villages,
      0,
    );
    await request(f.api).put(grants).set(headers(f.system)).send({ userId: id }).expect(200);
    await request(f.api)
      .put(`/api/admin/users/${id}/status`)
      .set(headers(f.system))
      .send({ status: 'disabled' })
      .expect(200);
    await request(f.api).get('/api/admin/management/statistics').set(headers(token)).expect(401);
    await request(f.api).delete(`${grants}/${id}`).set(headers(f.system)).expect(200);
    await request(f.api).put(grants).set(headers(f.system)).send({ userId: id }).expect(400);
  }));

test('full management writes roll back data and tag associations when audit fails', () =>
  withAdminFixture(async (f) => {
    class FailedAudit extends TourismRepository {
      override async audit() {
        throw new Error('audit failed');
      }
    }
    const repository = new AdminRepository(new FailedAudit(pool));
    const systemId = (
      await rows<RowDataPacket>(
        pool,
        "SELECT user_id FROM admin_credentials WHERE username='demo_system_admin'",
      )
    )[0]!.user_id;
    const form: VillageForm = {
      name: f.name,
      subtitle: 'rollback',
      address: '测试',
      introduction: '',
      cover: '',
      gallery: [],
      longitude: 120,
      latitude: 30,
      averageCost: 10,
      season: '',
      openingHours: '',
      tagIds: [3],
      status: 'disabled',
    };
    await assert.rejects(() => repository.saveVillage(systemId, f.villageId, form));
    const village = (
      await request(f.api)
        .get(`/api/admin/management/villages/${f.villageId}`)
        .set(headers(f.system))
    ).body.data;
    assert.equal(village.status, 'active');
    assert.deepEqual(village.tagIds, [1, 2]);
    assert.equal(village.averageCost, 123.45);
    await assert.rejects(() =>
      repository.saveResource(systemId, f.villageId, 'foods', null, {
        name: f.name,
        description: '',
        price: 10,
        unit: '元',
        status: 'active',
      }),
    );
    assert.equal(
      (await rows<RowDataPacket>(pool, 'SELECT id FROM foods WHERE village_id=?', [f.villageId]))
        .length,
      0,
    );
    await assert.rejects(() =>
      repository.createAdministrator(systemId, {
        username: `test_${randomUUID().replaceAll('-', '')}`,
        nickname: f.name,
        role: 'village_admin',
        password: randomUUID(),
      }),
    );
    assert.equal(
      (await rows<RowDataPacket>(pool, 'SELECT id FROM users WHERE nickname=?', [f.name])).length,
      0,
    );
  }));

test('new villages wait for resource evaluation even with complete ecology; an explicit all-zero evaluation is eligible', () =>
  withAdminFixture(async (f) => {
    const path = `/api/admin/villages/${f.villageId}`;
    await request(f.api)
      .post(`${path}/environment`)
      .set(headers(f.system))
      .send({
        mode: 'scores',
        recordDate: today(),
        sourceType: 'manual',
        source: f.name,
        scores: { air: 80, water: 80, soil: 80, ecology: 80, garbage: 80, agriculture: 80 },
      })
      .expect(201);
    const before = (
      await request(f.api)
        .post('/api/recommendations')
        .send({ preferences: defaultPreferences(), limit: 100 })
        .expect(200)
    ).body.data;
    assert.equal(before.meta.excludedInsufficientResources, 1);
    assert.ok(!before.items.some((v: { villageId: number }) => v.villageId === f.villageId));
    const stats = (
      await request(f.api)
        .get('/api/admin/management/statistics')
        .set(headers(f.system))
        .expect(200)
    ).body.data;
    assert.equal(
      stats.items.find((v: { id: number }) => v.id === f.villageId).resourceScorePending,
      true,
    );
    await request(f.api)
      .post(`${path}/resource-evaluation`)
      .set(headers(f.system))
      .send({
        recordDate: today(),
        sourceType: 'manual',
        source: f.name,
        scores: {
          landscape: 0,
          culture: 0,
          activities: 0,
          accommodation: 0,
          dining: 0,
          transport: 0,
          facilities: 0,
          visitorRating: 0,
        },
      })
      .expect(201);
    const after = (
      await request(f.api)
        .post('/api/recommendations')
        .send({ preferences: defaultPreferences(), limit: 100 })
        .expect(200)
    ).body.data;
    assert.equal(after.meta.excludedInsufficientResources, 0);
    assert.equal(
      after.items.find((v: { villageId: number }) => v.villageId === f.villageId).scoreBreakdown
        .tourism.score,
      0,
    );
  }));

test('scoped raw recording calculates normalized scores, preserves provenance and appends reproducible recalculations', () =>
  withEvaluationFixture(async ({ api, token, source }) => {
    const input = {
      mode: 'raw',
      recordDate: today(),
      sourceType: 'demo',
      source,
      metrics: rawFixture(),
    };
    const result = (
      await request(api)
        .post('/api/admin/villages/1/environment')
        .set(headers(token))
        .send(input)
        .expect(201)
    ).body.data;
    assert.equal(result.totalScore, 88.45);
    assert.equal(result.ruleVersion, 'eco-project-raw-v1');
    assert.ok(result.rawDataId);
    assert.equal(result.details.metrics.pm25.unit, 'µg/m³');
    assert.equal(result.details.metrics.soilOrganicMatter.score, 85);
    const raw = (
      await rows<RowDataPacket>(
        pool,
        'SELECT village_id,created_by,source FROM environmental_data WHERE id=?',
        [result.rawDataId],
      )
    )[0]!;
    assert.equal(raw.village_id, 1);
    assert.equal(raw.source, source);
    assert.ok(raw.created_by);
    const recalculated = (
      await request(api)
        .post(`/api/admin/villages/1/environment/${result.rawDataId}/recalculate`)
        .set(headers(token))
        .send({ ruleVersion: 'eco-project-raw-v1' })
        .expect(201)
    ).body.data;
    assert.notEqual(recalculated.id, result.id);
    assert.equal(recalculated.rawDataId, result.rawDataId);
    assert.deepEqual(recalculated.scores, result.scores);
    const history = (
      await request(api).get('/api/villages/1/environment/history?pageSize=2').expect(200)
    ).body.data;
    assert.deepEqual(
      history.items.map((item: { id: number }) => item.id),
      [recalculated.id, result.id],
    );
    assert.equal(history.total, 3);
    assert.equal(
      (await request(api).get('/api/villages/1/environment').expect(200)).body.data.id,
      recalculated.id,
    );
    await request(api).get('/api/villages/1/environment/history?pageSize=51').expect(400);
  }));

test('new environmental totals change recommendation contribution by exactly the configured weight and missing data excludes candidates', () =>
  withEvaluationFixture(async ({ api, token, source }) => {
    const complete = (value: number) => ({
      air: value,
      water: value,
      soil: value,
      ecology: value,
      garbage: value,
      agriculture: value,
    });
    const input = {
      mode: 'scores',
      recordDate: today(),
      sourceType: 'demo',
      source,
      scores: complete(50),
    };
    await request(api)
      .post('/api/admin/villages/1/environment')
      .set(headers(token))
      .send(input)
      .expect(201);
    const before = (
      await request(api)
        .post('/api/recommendations')
        .send({ preferences: defaultPreferences() })
        .expect(200)
    ).body.data.items.find((item: { villageId: number }) => item.villageId === 1);
    await request(api)
      .post('/api/admin/villages/1/environment')
      .set(headers(token))
      .send({ ...input, scores: complete(100) })
      .expect(201);
    const after = (
      await request(api)
        .post('/api/recommendations')
        .send({ preferences: defaultPreferences() })
        .expect(200)
    ).body.data.items.find((item: { villageId: number }) => item.villageId === 1);
    assert.equal(after.totalScore - before.totalScore, 10);
    assert.equal(
      after.scoreBreakdown.environment.contribution -
        before.scoreBreakdown.environment.contribution,
      10,
    );
    const missing = (
      await request(api)
        .post('/api/admin/villages/1/environment')
        .set(headers(token))
        .send({ ...input, scores: { ...complete(100), water: null } })
        .expect(201)
    ).body.data;
    assert.equal(missing.totalScore, null);
    assert.deepEqual(missing.missingItems, ['water']);
    const recommendations = (
      await request(api)
        .post('/api/recommendations')
        .send({ preferences: defaultPreferences() })
        .expect(200)
    ).body.data;
    assert.ok(!recommendations.items.some((item: { villageId: number }) => item.villageId === 1));
    assert.equal(recommendations.meta.excludedInsufficientData, 2);
  }));

test('environment writes reject tourists, unauthorized villages, forged totals, wrong units, unknown rules and cross-village raw IDs', () =>
  withEvaluationFixture(async ({ api, token, source }) => {
    const tourist = (
      await request(api)
        .post('/api/auth/login')
        .send({ mode: 'demo', demoKey: 'visitor-a' })
        .expect(200)
    ).body.data.token;
    const village = (
      await request(api)
        .post('/api/admin/auth/login')
        .send({ username: 'demo_village_a', password: passwords.villageA })
        .expect(200)
    ).body.data.token;
    const input = {
      mode: 'raw',
      recordDate: today(),
      sourceType: 'demo',
      source,
      metrics: rawFixture(),
    };
    await request(api).post('/api/admin/villages/1/environment').send(input).expect(401);
    await request(api)
      .post('/api/admin/villages/1/environment')
      .set(headers(tourist))
      .send(input)
      .expect(403);
    await request(api)
      .post('/api/admin/villages/3/environment')
      .set(headers(village))
      .send(input)
      .expect(403);
    await request(api)
      .post('/api/admin/villages/1/environment')
      .set(headers(token))
      .send({ ...input, totalScore: 100 })
      .expect(400);
    await request(api)
      .post('/api/admin/villages/1/environment')
      .set(headers(token))
      .send({ ...input, metrics: { ...rawFixture(), pm25: { value: 8, unit: 'mg/m³' } } })
      .expect(400);
    const result = (
      await request(api)
        .post('/api/admin/villages/1/environment')
        .set(headers(village))
        .send(input)
        .expect(201)
    ).body.data;
    await request(api)
      .post(`/api/admin/villages/3/environment/${result.rawDataId}/recalculate`)
      .set(headers(token))
      .send({ ruleVersion: 'eco-project-raw-v1' })
      .expect(404);
    await request(api)
      .post(`/api/admin/villages/1/environment/${result.rawDataId}/recalculate`)
      .set(headers(token))
      .send({ ruleVersion: 'unknown' })
      .expect(400);
    await assert.rejects(() =>
      pool.execute('UPDATE environmental_scores SET raw_data_id=? WHERE village_id=2', [
        result.rawDataId,
      ]),
    );
  }));

test('raw, score and audit writes rollback together when audit persistence fails', () =>
  withEvaluationFixture(async ({ source }) => {
    class FailingAuditRepository extends TourismRepository {
      override async audit() {
        throw new Error('stage4-test-audit-failure');
      }
    }
    const actor = (
      await rows<RowDataPacket>(pool, 'SELECT user_id FROM admin_credentials WHERE username=?', [
        'demo_system_admin',
      ])
    )[0]!.user_id;
    await assert.rejects(() =>
      new EvaluationService(new FailingAuditRepository(pool)).record(actor, 1, {
        mode: 'raw',
        recordDate: today(),
        sourceType: 'demo',
        source,
        metrics: rawFixture(),
      }),
    );
    for (const table of ['environmental_data', 'environmental_scores'])
      assert.equal(
        (
          await rows<RowDataPacket>(pool, `SELECT COUNT(*) AS count FROM ${table} WHERE source=?`, [
            source,
          ])
        )[0]!.count,
        0,
      );
    const before = (
      await rows<RowDataPacket>(
        pool,
        'SELECT tourism_score,accommodation_score,transport_score,source_type FROM villages WHERE id=1',
      )
    )[0];
    await assert.rejects(() =>
      new EvaluationService(new FailingAuditRepository(pool)).resource(actor, 1, {
        recordDate: today(),
        sourceType: 'demo',
        source,
        scores: {
          landscape: 100,
          culture: 100,
          activities: 100,
          accommodation: 100,
          dining: 100,
          transport: 100,
          facilities: 100,
          visitorRating: 100,
        },
      }),
    );
    assert.deepEqual(
      (
        await rows<RowDataPacket>(
          pool,
          'SELECT tourism_score,accommodation_score,transport_score,source_type FROM villages WHERE id=1',
        )
      )[0],
      before,
    );
    assert.equal(
      (
        await rows<RowDataPacket>(
          pool,
          'SELECT COUNT(*) AS count FROM tourism_resource_scores WHERE source=?',
          [source],
        )
      )[0]!.count,
      0,
    );
  }));

test('resource evaluation updates all recommendation fields atomically and older imports do not overwrite latest values', () =>
  withEvaluationFixture(async ({ api, token, source }) => {
    const scores = {
      landscape: 94,
      culture: 86,
      activities: 91,
      accommodation: 88,
      dining: 90,
      transport: 82,
      facilities: 85,
      visitorRating: 92,
    };
    const input = { recordDate: today(), sourceType: 'demo', source, scores };
    const result = (
      await request(api)
        .post('/api/admin/villages/1/resource-evaluation')
        .set(headers(token))
        .send(input)
        .expect(201)
    ).body.data;
    assert.equal(result.current.totalScore, 88.85);
    const detail = (await request(api).get('/api/villages/1').expect(200)).body.data;
    assert.equal(detail.tourismScore, 88.85);
    assert.equal(detail.accommodationScore, 88);
    assert.equal(detail.transportScore, 82);
    assert.equal(detail.resourceEvaluation.id, result.current.id);
    const recommendation = (
      await request(api)
        .post('/api/recommendations')
        .send({ preferences: defaultPreferences() })
        .expect(200)
    ).body.data.items.find((item: { villageId: number }) => item.villageId === 1);
    assert.equal(recommendation.scoreBreakdown.tourism.score, 88.85);
    await request(api)
      .post('/api/admin/villages/1/resource-evaluation')
      .set(headers(token))
      .send({ ...input, recordDate: '2020-01-01', scores: { ...scores, landscape: 0 } })
      .expect(201);
    assert.equal(
      (await request(api).get('/api/villages/1').expect(200)).body.data.tourismScore,
      88.85,
    );
    await request(api)
      .post('/api/admin/villages/1/resource-evaluation')
      .set(headers(token))
      .send({ ...input, scores: { ...scores, dining: null } })
      .expect(400);
  }));

test('recommendation API scores database candidates, validates input and supports guests without persistence', async () => {
  const countBefore = (
    await rows<RowDataPacket>(pool, 'SELECT COUNT(*) AS count FROM recommendation_runs')
  )[0]!.count;
  const family = (
    await request(app)
      .post('/api/recommendations')
      .send({ preferences: { ...defaultPreferences(), tagIds: [5, 7] }, limit: 2 })
      .expect(200)
  ).body.data as RecommendationResponse;
  const hotels = (
    await request(app)
      .post('/api/recommendations')
      .send({ preferences: { ...defaultPreferences(), tagIds: [3] } })
      .expect(200)
  ).body.data as RecommendationResponse;
  assert.equal(family.meta.runId, null);
  assert.equal(family.meta.totalCandidates, 10);
  assert.equal(family.meta.excludedInsufficientData, 1);
  assert.equal(family.meta.totalEligible, 9);
  assert.equal(family.items.length, 2);
  assert.deepEqual(
    family.villages.map((item) => item.id),
    family.items.map((item) => item.villageId),
  );
  assert.notEqual(family.items[0]!.villageId, hotels.items[0]!.villageId);
  assert.equal(family.items[0]!.scoreSources.village.sourceType, 'demo');
  assert.equal(
    (await rows<RowDataPacket>(pool, 'SELECT COUNT(*) AS count FROM recommendation_runs'))[0]!
      .count,
    countBefore,
  );
  const budget = (
    await request(app)
      .post('/api/recommendations')
      .send({ preferences: { ...defaultPreferences(), budgetMax: 300 } })
      .expect(200)
  ).body.data as RecommendationResponse;
  assert.ok(
    budget.villages.every((village) => village.averageCost !== null && village.averageCost <= 300),
  );
  for (const body of [
    { preferences: defaultPreferences(), userId: 1 },
    { preferences: { ...defaultPreferences(), tagIds: [99999] } },
    { preferences: defaultPreferences(), sort: 'distance' },
    { preferences: defaultPreferences(), limit: 101 },
  ])
    await request(app).post('/api/recommendations').send(body).expect(400);
  await request(app)
    .post('/api/recommendations')
    .set(headers('tampered'))
    .send({ preferences: defaultPreferences() })
    .expect(401);
});

test('authenticated recommendation runs persist snapshots and history cannot access another account', async () => {
  const a = await login('visitor-a'),
    b = await login('visitor-b');
  const beforeB = (await request(app).get('/api/recommendations').set(headers(b.token)).expect(200))
    .body.data.total;
  const input = {
    preferences: { ...defaultPreferences(), tagIds: [1] },
    sort: 'environment',
    limit: 2,
  };
  const response = (
    await request(app).post('/api/recommendations').set(headers(a.token)).send(input).expect(200)
  ).body.data as RecommendationResponse;
  assert.ok(response.meta.runId);
  const oldName = response.villages[0]!.name,
    villageId = response.villages[0]!.id;
  try {
    await pool.execute('UPDATE villages SET name=? WHERE id=?', [
      'stage3-snapshot-updated-name',
      villageId,
    ]);
    const history = (
      await request(app).get('/api/recommendations?pageSize=1').set(headers(a.token)).expect(200)
    ).body.data;
    assert.equal(history.items[0].id, response.meta.runId);
    assert.deepEqual(history.items[0].input, input);
    assert.deepEqual(history.items[0].items, response.items);
    assert.equal(history.items[0].villages[0].name, oldName);
    assert.equal(history.items[0].meta.runId, response.meta.runId);
    assert.equal(
      (await request(app).get('/api/recommendations').set(headers(b.token)).expect(200)).body.data
        .total,
      beforeB,
    );
    await request(app)
      .get(`/api/recommendations?userId=${a.user.id}`)
      .set(headers(b.token))
      .expect(400);
    await request(app).get('/api/recommendations').expect(401);
    await request(app).get('/api/recommendations?pageSize=51').set(headers(a.token)).expect(400);
  } finally {
    await pool.execute('UPDATE villages SET name=? WHERE id=?', [oldName, villageId]);
  }
});

test('empty recommendation runs are recorded and stored ecological scores affect recommendation contributions', async () => {
  const a = await login('visitor-a');
  const empty = (
    await request(app)
      .post('/api/recommendations')
      .set(headers(a.token))
      .send({ preferences: { ...defaultPreferences(), budgetMax: 1 } })
      .expect(200)
  ).body.data as RecommendationResponse;
  assert.equal(empty.items.length, 0);
  assert.ok(empty.meta.runId);
  const history = (
    await request(app).get('/api/recommendations?pageSize=1').set(headers(a.token)).expect(200)
  ).body.data;
  assert.deepEqual(history.items[0].items, []);
  assert.equal(history.items[0].meta.filteredBudget, 9);
  const row = (
    await rows<RowDataPacket>(
      pool,
      'SELECT id,total_score FROM environmental_scores WHERE village_id=1 ORDER BY record_date DESC,id DESC LIMIT 1',
    )
  )[0]!;
  const input = { preferences: defaultPreferences() };
  const original = (await request(app).post('/api/recommendations').send(input).expect(200)).body
    .data as RecommendationResponse;
  try {
    await pool.execute('UPDATE environmental_scores SET total_score=0 WHERE id=?', [row.id]);
    const changed = (await request(app).post('/api/recommendations').send(input).expect(200)).body
      .data as RecommendationResponse;
    assert.equal(
      changed.items.find((item) => item.villageId === 1)!.scoreBreakdown.environment.contribution,
      0,
    );
    assert.ok(
      changed.items.find((item) => item.villageId === 1)!.totalScore <
        original.items.find((item) => item.villageId === 1)!.totalScore,
    );
  } finally {
    await pool.execute('UPDATE environmental_scores SET total_score=? WHERE id=?', [
      row.total_score,
      row.id,
    ]);
  }
});

test('recommendation parent and item writes rollback together on an invalid result', async () => {
  const a = await login('visitor-a');
  const beforeCount = (
    await rows<RowDataPacket>(
      pool,
      'SELECT COUNT(*) AS count FROM recommendation_runs WHERE user_id=?',
      [a.user.id],
    )
  )[0]!.count;
  const response = (
    await request(app)
      .post('/api/recommendations')
      .send({ preferences: defaultPreferences(), limit: 1 })
      .expect(200)
  ).body.data as RecommendationResponse;
  response.items[0]!.villageId = 99999;
  response.villages[0]!.id = 99999;
  await assert.rejects(() =>
    transaction(pool, (db) =>
      new RecommendationRepository(pool).save(
        db,
        a.user.id,
        { preferences: defaultPreferences(), sort: 'recommended', limit: 1 },
        response,
      ),
    ),
  );
  assert.equal(
    (
      await rows<RowDataPacket>(
        pool,
        'SELECT COUNT(*) AS count FROM recommendation_runs WHERE user_id=?',
        [a.user.id],
      )
    )[0]!.count,
    beforeCount,
  );
});
test('a legal large page does not exhaust the connection pool queue', async () => {
  const ids: number[] = [];
  try {
    for (let id = 1000; id < 1030; id++) {
      await pool.execute(
        `INSERT INTO villages(id,name,subtitle,address,introduction,cover,gallery,longitude,latitude,average_cost,tourism_score,transport_score,accommodation_score,season,opening_hours) SELECT ?,?,subtitle,address,introduction,cover,gallery,longitude,latitude,average_cost,tourism_score,transport_score,accommodation_score,season,opening_hours FROM villages WHERE id=1`,
        [id, `stage2-queue-fixture-${id}`],
      );
      ids.push(id);
    }
    const response = await request(app)
      .get('/api/villages?pageSize=100&keyword=stage2-queue-fixture')
      .expect(200);
    assert.equal(response.body.data.items.length, 30);
    assert.deepEqual(
      response.body.data.items.map((item: { id: number }) => item.id),
      ids,
    );
  } finally {
    for (const id of ids)
      await pool.execute('DELETE FROM villages WHERE id=? AND name=?', [
        id,
        `stage2-queue-fixture-${id}`,
      ]);
  }
});
test('migrations and seed are repeatable and preserve existing data and credentials', async () => {
  const before = (
    await rows<RowDataPacket>(
      pool,
      'SELECT password_hash FROM admin_credentials WHERE username=?',
      ['demo_system_admin'],
    )
  )[0]!.password_hash;
  await migrate(pool);
  await seed(pool, passwords);
  const after = (
    await rows<RowDataPacket>(
      pool,
      'SELECT password_hash FROM admin_credentials WHERE username=?',
      ['demo_system_admin'],
    )
  )[0]!.password_hash;
  assert.equal(before, after);
  assert.equal(
    (await rows<RowDataPacket>(pool, 'SELECT COUNT(*) AS count FROM villages'))[0]!.count,
    10,
  );
  assert.equal(
    (await rows<RowDataPacket>(pool, 'SELECT COUNT(*) AS count FROM scenic_spots'))[0]!.count,
    20,
  );
});
test('health, readiness, pagination, search, tags, detail and environment use real MySQL data', async () => {
  assert.equal((await request(app).get('/api/health').expect(200)).body.data.database, 'ready');
  await request(app).get('/api/ready').expect(200);
  const page = (await request(app).get('/api/villages?page=2&pageSize=3').expect(200)).body.data;
  assert.equal(page.total, 10);
  assert.deepEqual(
    page.items.map((item: { id: number }) => item.id),
    [4, 5, 6],
  );
  assert.equal(
    (await request(app).get('/api/villages?keyword=新禾').expect(200)).body.data.items[0].id,
    10,
  );
  const filtered = (await request(app).get('/api/villages?tagId=7').expect(200)).body.data.items;
  assert.ok(filtered.every((item: { tagIds: number[] }) => item.tagIds.includes(7)));
  assert.equal((await request(app).get('/api/tags').expect(200)).body.data.length, 12);
  const detail = (await request(app).get('/api/villages/1').expect(200)).body.data;
  assert.equal(detail.scenicSpots.length, 2);
  assert.equal(detail.environment.sourceType, 'demo');
  const missing = (await request(app).get('/api/villages/10/environment').expect(200)).body.data;
  assert.equal(missing.totalScore, null);
  assert.deepEqual(missing.missingItems, ['ecology']);
  await request(app).get('/api/villages/999').expect(404);
  await request(app).get('/api/villages?page=0').expect(400);
  await request(app)
    .get('/api/villages?keyword=%27%20OR%201%3D1%20--')
    .expect(200)
    .then((response) => assert.equal(response.body.data.total, 0));
});
test('demo login cannot invent roles and private endpoints require current JWT identity', async () => {
  await request(app)
    .post('/api/auth/login')
    .send({ mode: 'demo', demoKey: 'visitor-a', role: 'system_admin' })
    .expect(400);
  await request(app).get('/api/user/preferences').expect(401);
  await request(app).get('/api/favorites').set(headers('tampered')).expect(401);
  const a = await login('visitor-a');
  const profile = await request(app).get('/api/user/profile').set(headers(a.token)).expect(200);
  assert.equal(profile.body.data.role, 'tourist');
  assert.equal(profile.body.data.id, a.user.id);
  await request(app)
    .put('/api/user/profile')
    .set(headers(a.token))
    .send({ nickname: 'x', role: 'system_admin' })
    .expect(400);
});
test('preferences persist atomically and cannot affect another user or accept invalid tags', async () => {
  const a = await login('visitor-a'),
    b = await login('visitor-b'),
    p = { ...defaultPreferences(), tagIds: [5, 7], budgetMin: 0, budgetMax: 300 };
  await request(app).put('/api/user/preferences').set(headers(a.token)).send(p).expect(200);
  const again = await login('visitor-a');
  assert.deepEqual(
    (await request(app).get('/api/user/preferences').set(headers(again.token))).body.data.tagIds,
    [5, 7],
  );
  assert.deepEqual(
    (await request(app).get('/api/user/preferences').set(headers(b.token))).body.data.tagIds,
    [],
  );
  await request(app)
    .put('/api/user/preferences')
    .set(headers(a.token))
    .send({ ...p, tagIds: [999] })
    .expect(400);
  assert.deepEqual(
    (await request(app).get('/api/user/preferences').set(headers(a.token))).body.data.tagIds,
    [5, 7],
  );
  await request(app)
    .put('/api/user/preferences')
    .set(headers(a.token))
    .send({ ...p, userId: b.user.id })
    .expect(400);
  await request(app)
    .get(`/api/user/preferences?userId=${b.user.id}`)
    .set(headers(a.token))
    .expect(400);
});
test('favorites are idempotent, isolated, removable and reloadable', async () => {
  const a = await login('visitor-a'),
    b = await login('visitor-b');
  await request(app).delete('/api/favorites/1').set(headers(a.token)).expect(200);
  await request(app)
    .post('/api/favorites')
    .set(headers(a.token))
    .send({ villageId: 1 })
    .expect(200);
  await request(app)
    .post('/api/favorites')
    .set(headers(a.token))
    .send({ villageId: 1 })
    .expect(200);
  assert.deepEqual(
    (await request(app).get('/api/favorites').set(headers(a.token))).body.data.villageIds,
    [1],
  );
  assert.deepEqual(
    (await request(app).get('/api/favorites').set(headers(b.token))).body.data.villageIds,
    [],
  );
  await request(app)
    .post('/api/favorites')
    .set(headers(a.token))
    .send({ villageId: 1, userId: b.user.id })
    .expect(400);
  await request(app)
    .post('/api/favorites')
    .set(headers(a.token))
    .send({ villageId: 999 })
    .expect(404);
  await request(app).delete('/api/favorites/1').set(headers(a.token)).expect(200);
  assert.deepEqual(
    (await request(app).get('/api/favorites').set(headers(a.token))).body.data.villageIds,
    [],
  );
});
test('tourists cannot write management data; village administrators are constrained by database grants', async () => {
  const tourist = await login('visitor-a'),
    a = await admin('demo_village_a', passwords.villageA);
  const original = (await request(app).get('/api/villages/1')).body.data;
  const data = {
    name: original.name,
    subtitle: original.subtitle,
    introduction: original.introduction,
    averageCost: original.averageCost,
  };
  await request(app).put('/api/admin/villages/1').send(data).expect(401);
  await request(app)
    .put('/api/admin/villages/1')
    .set(headers(tourist.token))
    .send(data)
    .expect(403);
  const list = (await request(app).get('/api/admin/villages').set(headers(a.token)).expect(200))
    .body.data.items;
  assert.deepEqual(
    list.map((item: { id: number }) => item.id),
    [1, 2],
  );
  await request(app).put('/api/admin/villages/3').set(headers(a.token)).send(data).expect(403);
  await request(app).put('/api/admin/villages/1').set(headers(a.token)).send(data).expect(200);
  assert.ok(
    (
      await rows<RowDataPacket>(pool, 'SELECT id FROM audit_logs WHERE actor_id=? AND action=?', [
        a.user.id,
        'village.update',
      ])
    ).length,
  );
});
test('resource scope is read from the database and spoofed parent IDs are rejected', async () => {
  const a = await admin('demo_village_a', passwords.villageA);
  const village3 = (await request(app).get('/api/villages/3')).body.data;
  const resource = village3.scenicSpots[0],
    id = resource.id;
  const data = { name: resource.name, description: resource.description, price: resource.price };
  await request(app)
    .put(`/api/admin/scenic-spots/${id}`)
    .set(headers(a.token))
    .send(data)
    .expect(403);
  await request(app)
    .put(`/api/admin/scenic-spots/${id}`)
    .set(headers(a.token))
    .send({ ...data, villageId: 1 })
    .expect(400);
});
test('grant revocation and user disable take effect on previously issued tokens', async () => {
  const system = await admin('demo_system_admin', passwords.system),
    a = await admin('demo_village_a', passwords.villageA),
    tourist = await login('visitor-a');
  const village = (await request(app).get('/api/villages/1')).body.data,
    data = {
      name: village.name,
      subtitle: village.subtitle,
      introduction: village.introduction,
      averageCost: village.averageCost,
    };
  await request(app)
    .delete(`/api/admin/villages/1/administrators/${a.user.id}`)
    .set(headers(system.token))
    .expect(200);
  try {
    await request(app).put('/api/admin/villages/1').set(headers(a.token)).send(data).expect(403);
  } finally {
    await request(app)
      .put('/api/admin/villages/1/administrators')
      .set(headers(system.token))
      .send({ userId: a.user.id })
      .expect(200);
  }
  await request(app)
    .put(`/api/admin/users/${tourist.user.id}/status`)
    .set(headers(system.token))
    .send({ status: 'disabled' })
    .expect(200);
  try {
    await request(app).get('/api/favorites').set(headers(tourist.token)).expect(401);
  } finally {
    await request(app)
      .put(`/api/admin/users/${tourist.user.id}/status`)
      .set(headers(system.token))
      .send({ status: 'active' })
      .expect(200);
  }
});
test('MySQL enforces FK, coordinate/missing-score constraints and transactions roll back', async () => {
  const user = (
    await rows<RowDataPacket>(pool, "SELECT id FROM users WHERE demo_key='visitor-a'")
  )[0]!.id;
  await assert.rejects(() =>
    pool.execute('INSERT INTO favorites(user_id,village_id) VALUES (?,?)', [user, 99999]),
  );
  await assert.rejects(() => pool.execute('UPDATE villages SET latitude=91 WHERE id=1'));
  await assert.rejects(() =>
    pool.execute(
      "UPDATE environmental_scores SET total_score=90,status='complete',level='优秀' WHERE village_id=10",
    ),
  );
  await assert.rejects(() =>
    pool.execute(
      'UPDATE user_preferences SET origin_longitude=120,origin_latitude=NULL WHERE user_id=?',
      [user],
    ),
  );
  const original = (
    await rows<RowDataPacket>(pool, 'SELECT nickname FROM users WHERE id=?', [user])
  )[0]!.nickname;
  await assert.rejects(() =>
    transaction(pool, async (db) => {
      await db.execute('UPDATE users SET nickname=? WHERE id=?', ['rollback-sentinel', user]);
      throw new Error('rollback');
    }),
  );
  assert.equal(
    (await rows<RowDataPacket>(pool, 'SELECT nickname FROM users WHERE id=?', [user]))[0]!.nickname,
    original,
  );
});
