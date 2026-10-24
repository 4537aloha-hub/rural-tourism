import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import type { Pool } from 'mysql2/promise';
import { createApp } from '../src/app.js';
import {
  contentHash,
  provenanceVersion,
  provenanceReviewState,
  publicProvenance,
} from '../src/services/provenance.js';
import { prepareSourceReview } from '../src/services/provenanceReview.js';
import { reviewInputSchema } from '../src/validators/provenanceReview.js';

// 所有来源、身份、URL和写入均为内存夹具；不读取.env、不接触真实MySQL。
const source = () => ({
  kind: 'real',
  sources: [
    {
      title: '仿真材料',
      publisher: '仿真机构',
      url: 'https://example.invalid/source',
      materialRef: '',
      collectedOn: '2026-01-01',
    },
  ],
  verifiedOn: null,
  verificationNote: '',
  coordinateSystem: 'unknown',
  coordinateNote: '',
  imageType: 'unknown',
  imageCredit: '',
  imageLicense: '',
  priceNote: '',
});
const body = (version: string, decision: 'approved' | 'rejected' = 'approved') => ({
  version,
  requestId: randomUUID(),
  decision,
  comment: '仅测试：审核员已人工核对仿真原始来源及对应资料',
  evidenceConfirmed: decision === 'approved',
});

function fixture(auditFailure = false) {
  const memory = new DatabaseSync(':memory:');
  memory.function('JSON_UNQUOTE', (value) => value);
  memory.exec(`
    CREATE TABLE users(id INTEGER PRIMARY KEY,role TEXT,status TEXT DEFAULT 'active',auth_mode TEXT DEFAULT 'password',nickname TEXT DEFAULT '仿真管理员',avatar TEXT DEFAULT '',demo_key TEXT);
    INSERT INTO users(id,role) VALUES(1,'system_admin'),(2,'village_admin'),(3,'tourist');
    CREATE TABLE village_admins(user_id INTEGER,village_id INTEGER);
    INSERT INTO village_admins VALUES(2,11);
    CREATE TABLE villages(id INTEGER PRIMARY KEY,name TEXT DEFAULT '仿真村',address TEXT DEFAULT '仿真村完整地址',source_type TEXT DEFAULT 'manual',status TEXT DEFAULT 'active',data_provenance TEXT,longitude REAL,latitude REAL,cover TEXT DEFAULT '',gallery TEXT DEFAULT '[]');
    INSERT INTO villages(id) VALUES(11),(12);
    CREATE TABLE tourism_resource_scores(village_id INTEGER);
    CREATE TABLE environmental_data(id INTEGER PRIMARY KEY,village_id INTEGER,record_date TEXT,source_type TEXT,raw_metrics TEXT);
    CREATE TABLE environmental_scores(id INTEGER PRIMARY KEY,village_id INTEGER,record_date TEXT,source_type TEXT);
    CREATE TABLE audit_logs(id INTEGER PRIMARY KEY,actor_id INTEGER,action TEXT,entity_type TEXT,entity_id INTEGER);
    CREATE TABLE schema_migrations(version TEXT);
    INSERT INTO schema_migrations VALUES('011_data_provenance.sql');
  `);
  for (const table of ['scenic_spots', 'homestays', 'foods', 'activities'])
    memory.exec(
      `CREATE TABLE ${table}(id INTEGER PRIMARY KEY,village_id INTEGER,name TEXT DEFAULT '仿真资源',data_provenance TEXT)`,
    );
  memory.exec('INSERT INTO foods(id,village_id) VALUES(21,11),(22,12)');
  const initial = memory.prepare('SELECT * FROM villages WHERE id=11').get()!;
  memory
    .prepare('UPDATE villages SET data_provenance=? WHERE id=11')
    .run(JSON.stringify({ ...source(), contentHash: contentHash(initial) }));
  const execute = async (sql: string, values: (string | number)[] = []) => {
    if (sql.includes('information_schema.COLUMNS'))
      return [[...Array(5)].map(() => ({ TABLE_NAME: 'fixture' })), []];
    if (auditFailure && sql.startsWith('INSERT INTO audit_logs')) throw new Error('仿真审计失败');
    const statement = memory.prepare(sql.replace(/ FOR (?:SHARE|UPDATE)/g, ''));
    return /^SELECT/.test(sql)
      ? [statement.all(...values), []]
      : [{ affectedRows: statement.run(...values).changes }, []];
  };
  const connection = {
    execute,
    beginTransaction: async () => {
      memory.exec('BEGIN');
    },
    commit: async () => {
      memory.exec('COMMIT');
    },
    rollback: async () => {
      memory.exec('ROLLBACK');
    },
    release() {},
  };
  const pool = { execute, getConnection: async () => connection } as unknown as Pool;
  const secret = 'in-memory-provenance-review-secret-not-real-credentials';
  const app = createApp({ database: pool, jwtSecret: secret, logger: { info() {}, error() {} } });
  const headers = (id: number) => ({
    Authorization: `Bearer ${jwt.sign({}, secret, { subject: String(id), issuer: 'rural-tourism-api', audience: 'rural-tourism-client', expiresIn: '1m' })}`,
  });
  const row = () => memory.prepare('SELECT * FROM villages WHERE id=11').get()!;
  const version = () => provenanceVersion(row());
  const review = (
    value: Record<string, unknown> = body(version()),
    actor = 1,
    path = '/villages/11/source-reviews/village/11',
  ) =>
    request(app)
      .post(`/api/admin/management${path}`)
      .set(headers(actor))
      .send(value)
      .timeout({ response: 2500, deadline: 3500 });
  const get = (actor = 1, village = 11) =>
    request(app)
      .get(`/api/admin/management/villages/${village}/source-reviews`)
      .set(headers(actor))
      .timeout({ response: 2500, deadline: 3500 });
  return { memory, app, headers, row, version, review, get };
}

test('审核权限：未登录401、游客403、乡村管理员只读且限定授权范围，写入仅系统管理员', async () => {
  const f = fixture();
  try {
    await request(f.app).get('/api/admin/management/villages/11/source-reviews').expect(401);
    await f.get(3).expect(403);
    const read = (await f.get(2).expect(200)).body.data;
    assert.equal(read.canReview, false);
    await f.get(2, 12).expect(403);
    await f.review(undefined, 2).expect(403);
    assert.equal((await f.get().expect(200)).body.data.canReview, true);
    assert.equal(f.memory.prepare('SELECT COUNT(*) n FROM audit_logs').get()!.n, 0);
  } finally {
    f.memory.close();
  }
});

test('待审核→通过→驳回→重新通过，保存审核人、时间、意见和独立快照，质量接口同步刷新', async () => {
  const f = fixture();
  try {
    assert.equal((await f.get()).body.data.targets[0].status, 'pending');
    for (const decision of ['approved', 'rejected', 'approved'] as const) {
      await f.review(body(f.version(), decision)).expect(200);
      assert.equal((await f.get()).body.data.targets[0].status, decision);
      assert.equal(
        publicProvenance(f.row())!.verificationStatus,
        decision === 'approved' ? 'recorded' : 'unverified',
      );
    }
    const target = (await f.get()).body.data.targets[0];
    assert.equal(target.history.length, 3);
    assert.deepEqual(
      target.history.map((entry: { decision: string }) => entry.decision),
      ['approved', 'rejected', 'approved'],
    );
    for (const entry of target.history) {
      assert.equal(entry.reviewerId, 1);
      assert.equal(entry.reviewerName, '仿真管理员');
      assert.ok(Number.isFinite(Date.parse(entry.reviewedAt)));
      assert.equal(entry.sourceSnapshot.sources[0].publisher, '仿真机构');
      assert.equal(entry.contentSnapshot.name, '仿真村');
    }
    const quality = await request(f.app)
      .get('/api/admin/management/data-quality?villageId=11')
      .set(f.headers(1))
      .expect(200);
    assert.equal(quality.body.data.items[0].reviewStatus, 'approved');
    assert.equal(
      quality.body.data.items[0].checks.find((check: { key: string }) => check.key === 'provenance')
        .state,
      'verified',
    );
    assert.equal(f.memory.prepare('SELECT COUNT(*) n FROM audit_logs').get()!.n, 3);
  } finally {
    f.memory.close();
  }
});

test('重复请求幂等；同结论新请求、过期版本及复用请求ID改内容均409且不重复写历史', async () => {
  const f = fixture();
  try {
    const value = body(f.version());
    await f.review(value).expect(200);
    assert.equal((await f.review(value).expect(200)).body.data.replayed, true);
    await f.review(body(f.version())).expect(409);
    await f.review({ ...value, comment: '改变原请求意见，必须阻止复用相同请求ID' }).expect(409);
    await f.review(body(value.version, 'rejected')).expect(409);
    assert.equal(provenanceReviewState(f.row()).history.length, 1);
    assert.equal(f.memory.prepare('SELECT COUNT(*) n FROM audit_logs').get()!.n, 1);
  } finally {
    f.memory.close();
  }
});

test('原始证据缺失、演示数据、无确认、短意见、伪造身份/历史及非法目标不能通过', async () => {
  const f = fixture();
  try {
    for (const patch of [
      { evidenceConfirmed: false },
      { comment: '短' },
      { reviewerId: 99 },
      { reviewedAt: '2026-01-01' },
      { reviewHistory: [] },
      { decision: 'pending' },
      { requestId: 'invalid' },
    ])
      await f.review({ ...body(f.version()), ...patch }).expect(400);
    await f.review(undefined, 1, '/villages/11/source-reviews/village/12').expect(404);
    await f.review(undefined, 1, '/villages/11/source-reviews/foods/22').expect(404);
    await f.review(undefined, 1, '/villages/11/source-reviews/unknown/11').expect(400);
    f.memory.exec('UPDATE villages SET data_provenance=NULL WHERE id=11');
    await f.review().expect(400);
    await f.review(body(f.version(), 'rejected')).expect(200);
    assert.equal(provenanceReviewState(f.row()).status, 'rejected');
  } finally {
    f.memory.close();
  }
  assert.equal(
    reviewInputSchema.safeParse({ ...body('0'.repeat(64)), evidenceConfirmed: false }).success,
    false,
  );
  const row = { id: 1, source_type: 'demo', data_provenance: source() };
  assert.throws(
    () => prepareSourceReview(row, { id: 1, nickname: '仿真' }, body(provenanceVersion(row))),
    /演示/,
  );
});

test('资料编辑失效及来源保存保留审核历史，填写核实日期不能绕过正式审核', async () => {
  const f = fixture();
  try {
    await f.review().expect(200);
    f.memory.exec("UPDATE villages SET name='改变后的仿真村' WHERE id=11");
    assert.equal(provenanceReviewState(f.row()).status, 'pending');
    assert.equal(publicProvenance(f.row())!.verifiedOn, null);
    const revision = f.version();
    await request(f.app)
      .put('/api/admin/management/villages/11/provenance')
      .set(f.headers(2))
      .send({
        version: revision,
        provenance: {
          ...source(),
          verifiedOn: '2026-01-02',
          verificationNote: '来源维护不能自行设为审核通过',
        },
      })
      .expect(200);
    const state = provenanceReviewState(f.row());
    assert.equal(state.status, 'pending');
    assert.equal(state.history.length, 1);
    assert.equal(state.history[0]!.contentSnapshot.name, '仿真村');
    assert.equal(publicProvenance(f.row())!.verificationStatus, 'unverified');
    await f.review().expect(200);
    assert.equal(provenanceReviewState(f.row()).history.length, 2);
    assert.equal(publicProvenance(f.row())!.verificationStatus, 'recorded');
  } finally {
    f.memory.close();
  }
});

test('审计写入失败时真实事务回滚，来源与审核历史均不残留', async () => {
  const f = fixture(true);
  try {
    const before = f.row().data_provenance;
    await f.review().expect(500);
    assert.equal(f.row().data_provenance, before);
    assert.equal(f.memory.prepare('SELECT COUNT(*) n FROM audit_logs').get()!.n, 0);
  } finally {
    f.memory.close();
  }
});

test('资源来源审核独立于乡村，编辑后需重审且不会审核通过其他乡村', async () => {
  const f = fixture();
  try {
    const resource = () => f.memory.prepare('SELECT * FROM foods WHERE id=21').get()!;
    await request(f.app)
      .put('/api/admin/management/villages/11/foods/21/provenance')
      .set(f.headers(2))
      .send({ version: provenanceVersion(resource()), provenance: source() })
      .expect(200);
    const version = provenanceVersion(resource());
    await f.review(body(version), 1, '/villages/11/source-reviews/foods/21').expect(200);
    const target = (await f.get().expect(200)).body.data.targets.find(
      (item: { kind: string }) => item.kind === 'foods',
    );
    assert.equal(target.status, 'approved');
    assert.equal(target.history.length, 1);
    assert.equal(provenanceReviewState(f.row()).status, 'pending');
    assert.equal((await f.get(1, 12).expect(200)).body.data.targets[0].status, 'pending');
    const quality = (
      await request(f.app)
        .get('/api/admin/management/data-quality?villageId=11')
        .set(f.headers(1))
        .expect(200)
    ).body.data;
    const check = quality.items[0].checks.find((item: { key: string }) => item.key === 'foods:21');
    assert.equal(check.reviewStatus, 'approved');
    assert.equal(check.state, 'verified');
  } finally {
    f.memory.close();
  }
});

test('损坏的审核历史不能被普通来源编辑覆盖；快照不可被后续对象修改污染', () => {
  const row = {
    id: 11,
    source_type: 'manual',
    data_provenance: { ...source(), reviewHistory: [{ forged: true }] },
  };
  assert.throws(() => provenanceReviewState(row), /历史结构异常/);
  const clean = { ...row, data_provenance: source() };
  const prepared = prepareSourceReview(
    clean,
    { id: 1, nickname: '仿真审核员' },
    body(provenanceVersion(clean)),
  );
  // JSON写入是独立快照，反序列化后不共享原对象。
  const saved = JSON.parse(JSON.stringify(prepared.stored));
  clean.data_provenance.sources[0]!.title = '后续变更';
  assert.equal(saved.reviewHistory[0].sourceSnapshot.sources[0].title, '仿真材料');
  const capped = {
    ...clean,
    data_provenance: {
      ...source(),
      reviewHistory: Array.from({ length: 200 }, () => saved.reviewHistory[0]),
    },
  };
  assert.throws(
    () =>
      prepareSourceReview(
        capped,
        { id: 1, nickname: '仿真' },
        body(provenanceVersion(capped), 'rejected'),
      ),
    /上限/,
  );
});
