import assert from 'node:assert/strict';
import test from 'node:test';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import type { Pool } from 'mysql2/promise';
import { createApp } from '../src/app.js';
import { calculateEnvironmentScores } from '../src/algorithms/environmentScore.js';
import { calculateRecommendations } from '../src/algorithms/recommendation.js';
import { defaultPreferences } from '../src/types/tourism.js';
import { recommendEcoExperiences } from '../src/domain/eco-experience/recommend.js';
import type {
  EcoEvaluationInput,
  EcoExperienceInput,
  EcoResourceInput,
} from '../src/domain/eco-experience/types.js';
import type { PublicProvenance } from '../src/validators/provenance.js';

const now = new Date('2026-11-01T00:00:00.000Z');
const date = now.toISOString().slice(0, 10);
const names = ['air', 'water', 'soil', 'ecology', 'garbage', 'agriculture'] as const;

function evaluation(patch: Partial<EcoEvaluationInput> = {}): EcoEvaluationInput {
  return {
    id: 31,
    scores: { air: 60, water: 60, soil: 60, ecology: 60, garbage: 60, agriculture: 60 },
    totalScore: 60,
    status: 'complete',
    missingItems: [],
    sourceType: 'demo',
    source: '演示评价',
    recordDate: date,
    updatedAt: `${date}T00:00:00.000Z`,
    ruleVersion: 'eco-demo-v1',
    inputMode: 'legacy',
    ...patch,
  };
}

function realEvaluation(patch: Partial<EcoEvaluationInput> = {}): EcoEvaluationInput {
  const metrics = {
    air: 'pm25',
    water: 'sewageTreatmentRate',
    soil: 'soilOrganicMatter',
    ecology: 'forestCoverageRate',
    garbage: 'harmlessWasteTreatmentRate',
    agriculture: 'agriculturalFilmRecoveryRate',
  } as const;
  return evaluation({
    sourceType: 'manual',
    source: '村级生态台账',
    ruleVersion: 'eco-project-raw-v1',
    inputMode: 'raw',
    metricEvidence: Object.fromEntries(
      names.map((dimension) => [
        metrics[dimension],
        {
          publisher: '测试公开数据机构',
          sourceUrl: 'https://example.test/eco-record',
          materialRef: '报告-2026-01',
          statisticalYear: 2025,
          observationDate: '2025-12-01',
          spatialScope: 'village' as const,
          areaName: '测试村完整地址',
          villageId: 11,
          verificationStatus: 'verified' as const,
          verifiedOn: '2026-01-02',
        },
      ]),
    ),
    ...patch,
  });
}

const approvedProvenance: PublicProvenance = {
  kind: 'real',
  sources: [
    {
      title: '景点公开介绍',
      publisher: '测试文旅部门',
      url: 'https://example.test/scenic-spot',
      materialRef: '景点-11',
      collectedOn: date,
    },
  ],
  verifiedOn: date,
  verificationNote: '来源和景点信息已核对',
  coordinateSystem: 'unknown',
  coordinateNote: '',
  imageType: 'unknown',
  imageCredit: '',
  imageLicense: '',
  priceNote: '',
  verificationStatus: 'recorded',
  reviewStatus: 'approved',
};

function resource(patch: Partial<EcoResourceInput> = {}): EcoResourceInput {
  return {
    id: 101,
    resourceType: 'scenic-spots',
    name: '湖畔观景步道',
    description: '沿湖岸步行观景。',
    status: 'active',
    provenance: null,
    provenancePresent: false,
    ...patch,
  };
}

function input(patch: Partial<EcoExperienceInput> = {}): EcoExperienceInput {
  return {
    village: {
      id: 11,
      name: '测试村',
      address: '测试村完整地址',
      sourceType: 'demo',
      provenance: null,
    },
    evaluation: evaluation({
      scores: { air: 60, water: 92, soil: 60, ecology: 60, garbage: 60, agriculture: 60 },
      totalScore: 65,
    }),
    resources: [resource()],
    resourcesTruncated: false,
    ...patch,
  };
}

function realVillageInput(patch: Partial<EcoExperienceInput> = {}): EcoExperienceInput {
  return input({
    village: {
      id: 11,
      name: '测试村',
      address: '测试村完整地址',
      sourceType: 'manual',
      provenance: approvedProvenance,
    },
    evaluation: realEvaluation({
      scores: { air: 60, water: 92, soil: 60, ecology: 60, garbage: 60, agriculture: 60 },
      totalScore: 65,
    }),
    resources: [resource({ provenance: approvedProvenance, provenancePresent: true })],
    ...patch,
  });
}

test('single突出维度只匹配已登记的对应滨水景点', () => {
  const result = recommendEcoExperiences(input(), { now });
  assert.equal(result.evaluationStatus, 'demo');
  assert.deepEqual(
    result.strengths.map((item) => item.dimension),
    ['water'],
  );
  assert.equal(result.recommendations.length, 1);
  assert.equal(result.recommendations[0]!.experienceType.id, 'water-viewing');
  assert.equal(result.recommendations[0]!.resourceName, '湖畔观景步道');
  assert.equal(result.recommendations[0]!.evidenceStatus, 'demo');
  assert.match(result.recommendations[0]!.recommendationReason, /不表示水体适合游泳/);
});

test('多个生态维度突出时仅关联规则列出的维度和真实存在资源', () => {
  const source = input({
    evaluation: evaluation({
      scores: { air: 60, water: 92, soil: 60, ecology: 91, garbage: 60, agriculture: 60 },
      totalScore: 70,
    }),
    resources: [
      resource({ id: 101, name: '湖畔观景步道', description: '沿岸欣赏湖景。' }),
      resource({ id: 102, name: '森林步道', description: '林间漫步路线。' }),
    ],
  });
  const result = recommendEcoExperiences(source, { now });
  assert.deepEqual(
    result.strengths.map(({ dimension }) => dimension),
    ['water', 'ecology'],
  );
  assert.ok(result.recommendations.some((item) => item.experienceType.id === 'water-viewing'));
  assert.ok(result.recommendations.some((item) => item.experienceType.id === 'forest-walking'));
});

test('综合分高不能凭空推导生态优势体验，也不能生成不存在的资源', () => {
  const result = recommendEcoExperiences(
    input({
      evaluation: evaluation({
        scores: { air: 90, water: 90, soil: 90, ecology: 90, garbage: 90, agriculture: 90 },
        totalScore: 95,
      }),
      resources: [
        resource({ resourceType: 'homestays', name: '湖畔民宿', description: '住宿服务。' }),
        resource({ id: 102, resourceType: 'foods', name: '湖畔餐馆', description: '地方菜品。' }),
      ],
    }),
    { now },
  );
  assert.deepEqual(result.strengths, []);
  assert.deepEqual(result.recommendations, []);
});

test('没有生态评价时明确标记缺失且不生成体验', () => {
  const result = recommendEcoExperiences(input({ evaluation: null }), { now });
  assert.equal(result.evaluationStatus, 'missing-evaluation');
  assert.equal(result.evaluation.evidenceStatus, 'demo');
  assert.deepEqual(result.strengths, []);
  assert.deepEqual(result.recommendations, []);
});

test('真实乡村只有村级完整真实来源可识别优势；真实数据不足返回不足状态', () => {
  const verified = recommendEcoExperiences(realVillageInput(), { now });
  assert.equal(verified.evaluationStatus, 'ready');
  assert.equal(verified.isDemo, false);
  assert.equal(verified.recommendations[0]!.evidenceStatus, 'verified');
  assert.deepEqual(verified.recommendations[0]!.dataSource.sources, [
    { title: '景点公开介绍', publisher: '测试文旅部门', collectedOn: date },
  ]);
  assert.equal('url' in verified.recommendations[0]!.dataSource.sources[0]!, false);

  const incomplete = realEvaluation({
    scores: { air: 60, water: 92, soil: null, ecology: 60, garbage: 60, agriculture: 60 },
    totalScore: null,
    status: 'insufficient-data',
    missingItems: ['soil'],
  });
  const result = recommendEcoExperiences(realVillageInput({ evaluation: incomplete }), { now });
  assert.equal(result.evaluationStatus, 'insufficient-data');
  assert.deepEqual(result.strengths, []);
  assert.deepEqual(result.recommendations, []);

  const unverifiableVillage = realVillageInput({
    village: {
      id: 11,
      name: '测试村',
      address: '测试村完整地址',
      sourceType: 'manual',
      provenance: null,
    },
  });
  assert.equal(
    recommendEcoExperiences(unverifiableVillage, { now }).evaluationStatus,
    'unverified-source',
  );
});

test('演示评价和演示资源保留演示标识，不当作真实监测结果', () => {
  const result = recommendEcoExperiences(input(), { now });
  assert.equal(result.isDemo, true);
  assert.equal(result.evaluation.evidenceStatus, 'demo');
  assert.equal(result.recommendations[0]!.dataSource.status, 'demo');
  assert.deepEqual(result.recommendations[0]!.dataSource.sources, []);
});

test('NULL分项和状态完整性不符时绝不把缺失项作为零分或优势', () => {
  const partial = evaluation({
    scores: { air: 30, water: 95, soil: null, ecology: 20, garbage: 20, agriculture: 20 },
    totalScore: null,
    status: 'insufficient-data',
    missingItems: ['soil'],
  });
  const result = recommendEcoExperiences(input({ evaluation: partial }), { now });
  assert.equal(result.evaluationStatus, 'insufficient-data');
  assert.deepEqual(result.strengths, []);
});

test('优势识别校验评价日期和规则版本，不重算或覆盖现有评价等级', () => {
  const stale = recommendEcoExperiences(
    input({
      evaluation: evaluation({ recordDate: '2020-01-01', updatedAt: '2020-01-01T00:00:00.000Z' }),
    }),
    { now },
  );
  assert.equal(stale.evaluationStatus, 'stale');
  const unsupported = recommendEcoExperiences(
    input({ evaluation: evaluation({ ruleVersion: 'eco-demo-v2' }) }),
    { now },
  );
  assert.equal(unsupported.evaluationStatus, 'unsupported-version');
});

test('下架或不可用资源不进入推荐', () => {
  const result = recommendEcoExperiences(input({ resources: [resource({ status: 'disabled' })] }), {
    now,
  });
  assert.deepEqual(result.recommendations, []);
  assert.equal(result.resourceEvidenceSummary.unavailable, 1);
});

test('真实乡村来源未审核或缺失的资源不进入推荐，并单独统计来源状态', () => {
  const result = recommendEcoExperiences(
    realVillageInput({ resources: [resource({ provenance: null, provenancePresent: false })] }),
    { now },
  );
  assert.equal(result.evaluationStatus, 'ready');
  assert.deepEqual(result.recommendations, []);
  assert.equal(result.resourceEvidenceSummary.missingSource, 1);
});

test('同一资源同时命中多个体验类型时只出现一次', () => {
  const result = recommendEcoExperiences(
    input({
      evaluation: evaluation({
        scores: { air: 60, water: 92, soil: 60, ecology: 91, garbage: 60, agriculture: 60 },
      }),
      resources: [resource({ name: '湿地观景自然观察台', description: '湖畔摄影点。' })],
    }),
    { now },
  );
  const resourceIds = result.recommendations.map(
    (item) => `${item.resourceType}:${item.resourceId}`,
  );
  assert.equal(new Set(resourceIds).size, resourceIds.length);
  assert.equal(result.recommendations.length, 1);
});

test('相同输入和时间产生完全稳定的排序与解释', () => {
  const source = input({
    resources: [
      resource({ id: 103, name: '湖畔观景点' }),
      resource({ id: 101, name: '湖畔观景步道' }),
      resource({ id: 102, name: '溪畔观景平台' }),
    ],
  });
  assert.deepEqual(
    recommendEcoExperiences(source, { now }),
    recommendEcoExperiences(source, { now }),
  );
});

test('安全或准入受限的农事活动缺少额外核验字段时不会仅凭农业生态高分推荐', () => {
  const result = recommendEcoExperiences(
    input({
      evaluation: evaluation({
        scores: { air: 60, water: 60, soil: 60, ecology: 60, garbage: 60, agriculture: 95 },
      }),
      resources: [
        resource({
          id: 201,
          resourceType: 'activities',
          name: '农事体验活动',
          description: '采摘与农耕体验',
          sourceType: 'demo',
          startDate: date,
          endDate: date,
        }),
      ],
    }),
    { now },
  );
  assert.ok(result.strengths.some((strength) => strength.dimension === 'agriculture'));
  assert.deepEqual(result.recommendations, []);
});

test('旧生态评分等级计算和个性化推荐的既有规则接口保持原样', () => {
  const oldEvaluation = calculateEnvironmentScores({
    air: 90,
    water: 90,
    soil: 90,
    ecology: 90,
    garbage: 90,
    agriculture: 90,
  });
  assert.equal(oldEvaluation.level, '优秀');
  const oldRecommendation = calculateRecommendations([], [], {
    preferences: defaultPreferences(),
    sort: 'recommended',
    limit: 20,
  });
  assert.deepEqual(oldRecommendation.items, []);
  assert.equal(oldRecommendation.meta.ruleVersion, 'recommendation-v1');
});

function apiFixture(villageExists = true, ecoDemoEnabled = true) {
  const today = new Date().toISOString().slice(0, 10);
  const villageRow = {
    id: 11,
    name: '测试演示村',
    subtitle: '',
    address: '测试地址',
    introduction: '',
    cover: '',
    gallery: [],
    longitude: 120,
    latitude: 30,
    average_cost: 100,
    tourism_score: 80,
    transport_score: 80,
    accommodation_score: 80,
    season: '',
    opening_hours: '',
    source_type: 'demo',
    status: 'active',
    data_provenance: null,
    evaluation_id: 31,
    raw_data_id: null,
    air_score: 60,
    water_score: 92,
    soil_score: 60,
    ecology_score: 60,
    garbage_score: 60,
    agriculture_score: 60,
    total_score: 65,
    level: '较差',
    score_status: 'complete',
    score_source_type: 'demo',
    score_source: '演示评分',
    rule_version: 'eco-demo-v1',
    record_date: today,
    score_updated_at: `${today} 00:00:00.000`,
    input_mode: 'legacy',
    scoring_details: null,
  };
  const activity = {
    id: 501,
    village_id: 11,
    title: '农事体验活动',
    description: '采摘与农耕体验',
    start_date: today,
    end_date: today,
    source_type: 'demo',
    status: 'active',
    data_provenance: null,
  };
  const scenic = {
    id: 101,
    village_id: 11,
    name: '湖畔观景步道',
    description: '沿湖岸步行观景。',
    status: 'active',
    data_provenance: null,
  };
  const scenicPhotography = {
    id: 102,
    village_id: 11,
    name: '湖畔观景台',
    description: '已登记的湖景观察点。',
    status: 'active',
    data_provenance: null,
  };
  const candidateRow = {
    id: 11,
    longitude: 120,
    latitude: 30,
    average_cost: 100,
    tourism_score: 80,
    transport_score: 80,
    accommodation_score: 80,
    source_type: 'demo',
    updated_at: `${today} 00:00:00.000`,
    total_score: 65,
    scoring_details: null,
    environment_status: 'complete',
    environment_source_type: 'demo',
    source: '演示评分',
    environment_updated_at: `${today} 00:00:00.000`,
    rule_version: 'eco-demo-v1',
    air_score: 60,
    water_score: 92,
    soil_score: 60,
    ecology_score: 60,
    garbage_score: 60,
    agriculture_score: 60,
    has_resource_evaluation: 0,
  };
  const execute = async (sql: string) => {
    if (
      sql.includes('FROM villages v LEFT JOIN environmental_scores e') &&
      !sql.includes('SELECT v.id,v.longitude')
    )
      return [villageExists ? [villageRow] : [], []];
    if (sql.startsWith('SELECT * FROM villages WHERE id=?'))
      return [villageExists ? [villageRow] : [], []];
    if (sql.includes('FROM environmental_data WHERE village_id=?')) return [[], []];
    if (sql.includes('FROM scenic_spots WHERE village_id=?'))
      return [[scenic, scenicPhotography], []];
    if (
      sql.includes('FROM homestays WHERE village_id=?') ||
      sql.includes('FROM foods WHERE village_id=?')
    )
      return [[], []];
    if (sql.includes('FROM activities WHERE village_id=?')) return [[activity], []];
    if (sql.includes('FROM village_tags')) return [[{ village_id: 11, tag_id: 2 }], []];
    if (sql.includes('FROM tourism_resource_scores WHERE village_id=?')) return [[], []];
    if (sql.includes('FROM environmental_scores e JOIN villages v')) {
      return [
        [
          {
            id: 31,
            raw_data_id: null,
            air_score: 60,
            water_score: 92,
            soil_score: 60,
            ecology_score: 60,
            garbage_score: 60,
            agriculture_score: 60,
            total_score: 65,
            level: '较差',
            status: 'complete',
            source_type: 'demo',
            source: '演示评分',
            rule_version: 'eco-demo-v1',
            record_date: today,
            updated_at: `${today} 00:00:00.000`,
            input_mode: 'legacy',
            scoring_details: null,
          },
        ],
        [],
      ];
    }
    if (
      sql.includes('FROM scenic_spots WHERE village_id=?') ||
      sql.includes('FROM homestays WHERE village_id=?') ||
      sql.includes('FROM foods WHERE village_id=?')
    )
      return [[scenic, scenicPhotography], []];
    if (
      sql.includes('FROM villages v LEFT JOIN environmental_scores e') &&
      sql.includes('v.id,v.longitude')
    )
      return [villageExists ? [candidateRow] : [], []];
    if (sql.includes('FROM village_tags vt')) return [[{ village_id: 11, tag_id: 2 }], []];
    if (sql.startsWith('SELECT id,name,symbol FROM tags'))
      return [[{ id: 2, name: '摄影', symbol: '影' }], []];
    assert.fail(`unexpected SQL in read-only API fixture: ${sql}`);
  };
  const connection = {
    execute,
    query: async () => [[], []],
    beginTransaction: async () => {},
    commit: async () => {},
    rollback: async () => {},
    release: () => {},
  };
  const pool = {
    execute,
    getConnection: async () => connection,
  } as unknown as Pool;
  const secret = 'eco-experience-api-test-secret-not-a-real-project-secret';
  const app = createApp({
    database: pool,
    jwtSecret: secret,
    demoDataEnabled: true,
    ecoExperienceDemoEnabled: ecoDemoEnabled,
    logger: { info() {}, error() {} },
  });
  const token = jwt.sign({}, secret, {
    subject: '1',
    algorithm: 'HS256',
    issuer: 'rural-tourism-api',
    audience: 'rural-tourism-client',
    expiresIn: '1m',
  });
  return { app, token };
}

test('GET生态体验接口验证 villageId 和 limit，并对不存在乡村使用统一404响应', async () => {
  const f = apiFixture(false);
  await request(f.app).get('/api/villages/not-an-id/eco-experiences').expect(400);
  await request(f.app).get('/api/villages/11/eco-experiences?limit=51').expect(400);
  const missing = await request(f.app).get('/api/villages/11/eco-experiences').expect(404);
  assert.deepEqual(missing.body, { code: 40400, message: '资源不存在', data: null });
});

test('GET生态主题游览只对已匹配资源分组，验证编号并对不存在乡村返回统一404', async () => {
  const missingFixture = apiFixture(false);
  await request(missingFixture.app).get('/api/villages/not-an-id/eco-theme-tours').expect(400);
  const missing = await request(missingFixture.app)
    .get('/api/villages/11/eco-theme-tours')
    .expect(404);
  assert.deepEqual(missing.body, { code: 40400, message: '资源不存在', data: null });

  const fixture = apiFixture();
  const response = await request(fixture.app).get('/api/villages/11/eco-theme-tours').expect(200);
  const data = response.body.data;
  assert.equal(data.villageId, 11);
  assert.equal(data.isDemo, true);
  assert.ok(data.themes.length > 0);
  assert.ok(
    data.themes.every(
      (theme: { stations: Array<{ evidenceStatus: string; coordinates: unknown }> }) =>
        theme.stations.every(
          (station) => station.evidenceStatus === 'demo' && station.coordinates === null,
        ),
    ),
  );
  assert.equal(data.route.available, false);
  assert.match(data.route.limitation, /不提供地图路线、距离或耗时/);
});

test('新增接口返回受控DTO，旧生态展示及个性化推荐接口仍保持现有响应形状', async () => {
  const f = apiFixture();
  const eco = await request(f.app).get('/api/villages/11/eco-experiences?limit=5').expect(200);
  assert.equal(eco.body.data.villageId, 11);
  assert.equal(eco.body.data.recommendations[0].resourceName, '湖畔观景步道');
  assert.equal('data_provenance' in eco.body.data.recommendations[0], false);

  const rules = await request(f.app).get('/api/environment/rules').expect(200);
  assert.equal(rules.body.data.raw.version, 'eco-project-raw-v1');
  const oldEco = await request(f.app).get('/api/villages/11/environment').expect(200);
  assert.equal(oldEco.body.data.scores.water, 92);
  assert.equal(oldEco.body.data.ruleVersion, 'eco-demo-v1');
  const oldRecommendation = await request(f.app)
    .post('/api/recommendations')
    .send({ preferences: defaultPreferences(), sort: 'recommended', limit: 20 })
    .expect(200);
  assert.deepEqual(Object.keys(oldRecommendation.body.data).sort(), ['items', 'meta', 'villages']);
});

test('演示生态推荐默认关闭时不向游客接口或个性化排序泄漏演示匹配', async () => {
  const f = apiFixture(true, false);
  const eco = await request(f.app).get('/api/villages/11/eco-experiences').expect(200);
  assert.equal(eco.body.data.isDemo, true);
  assert.equal(eco.body.data.demoModeEnabled, false);
  assert.deepEqual(eco.body.data.strengths, []);
  assert.deepEqual(eco.body.data.recommendations, []);

  const tours = await request(f.app).get('/api/villages/11/eco-theme-tours').expect(200);
  assert.equal(tours.body.data.demoModeEnabled, false);
  assert.deepEqual(tours.body.data.themes, []);

  const ranked = await request(f.app)
    .post('/api/recommendations')
    .send({ preferences: { ...defaultPreferences(), tagIds: [2] }, sort: 'recommended', limit: 20 })
    .expect(200);
  assert.equal(ranked.body.data.meta.ecoPreferenceRerank.applied, false);
  assert.equal(ranked.body.data.items[0].ecoExperienceMatch, undefined);
});

test('真实推荐服务只在推荐排序下附加12A信号，原始综合分保持不变', async () => {
  const f = apiFixture();
  const preferences = { ...defaultPreferences(), tagIds: [2] };
  const before = await request(f.app)
    .post('/api/recommendations')
    .send({ preferences, sort: 'environment', limit: 20 })
    .expect(200);
  const after = await request(f.app)
    .post('/api/recommendations')
    .send({ preferences, sort: 'recommended', limit: 20 })
    .expect(200);
  const original = before.body.data.items[0];
  const matched = after.body.data.items[0];
  assert.equal(after.body.data.meta.ecoPreferenceRerank.applied, true);
  assert.equal(matched.ecoExperienceMatch.matchedInterests[0], '摄影');
  assert.equal(matched.ecoExperienceMatch.evidenceStatus, 'demo');
  assert.match(matched.ecoExperienceMatch.reason, /演示体验匹配/);
  assert.equal(matched.totalScore, original.totalScore);
  assert.deepEqual(matched.scoreBreakdown, original.scoreBreakdown);
});
