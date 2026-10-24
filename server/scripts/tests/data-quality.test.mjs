import assert from 'node:assert/strict';
import test from 'node:test';
import { assertAuditTarget, auditDataQuality } from '../lib/data-quality.mjs';

const now = new Date('2026-10-13T12:00:00Z');
const village = {
  id: 1,
  name: '示例',
  address: '示例地址',
  introduction: '介绍',
  season: '四季',
  opening_hours: '白天',
  status: 'active',
  source_type: 'demo',
  average_cost: 0,
  longitude: 120,
  latitude: 30,
  cover: '/static/cover.jpg',
  gallery: ['/static/cover.jpg'],
  created_at: '2026-10-01 00:00:00.000',
  updated_at: '2026-10-01 00:00:00',
};
const scores = {
  id: 1,
  village_id: 1,
  source_type: 'demo',
  source: '示例评分',
  rule_version: 'demo-v1',
  record_date: '2026-10-01',
  status: 'complete',
  level: '差',
  total_score: 0,
  air_score: 0,
  water_score: 0,
  soil_score: 0,
  ecology_score: 0,
  garbage_score: 0,
  agriculture_score: 0,
};
const run = (data, image = () => 'available') => auditDataQuality(data, {}, image, now);

test('零价格和零分合法，检查不修改输入，时间精度不同不报错', () => {
  const data = {
    villages: [structuredClone(village)],
    environmental_scores: [structuredClone(scores)],
  };
  const before = structuredClone(data);
  assert.equal(run(data).severityCounts.error, 0);
  assert.equal(run(data).severityCounts.warning, 0);
  assert.deepEqual(data, before);
});
test('缺失生态指标保留为信息项，伪造完整性则报错', () => {
  const record = {
    ...scores,
    water_score: null,
    status: 'insufficient-data',
    total_score: null,
    level: null,
  };
  const report = run({ villages: [village], environmental_scores: [record] });
  assert.equal(report.severityCounts.error, 0);
  assert.ok(report.issues.some((i) => i.code === 'MISSING_ENVIRONMENT_DIMENSIONS'));
  assert.ok(
    run({
      villages: [village],
      environmental_scores: [{ ...record, total_score: 80 }],
    }).issues.some((i) => i.code === 'INCONSISTENT_COMPLETENESS'),
  );
});
test('空字符串不当作合法零坐标，(0,0) 需核实，越界坐标报错', () => {
  assert.ok(
    run({ villages: [{ ...village, longitude: '' }] }).issues.some(
      (i) => i.code === 'INVALID_COORDINATES',
    ),
  );
  assert.ok(
    run({ villages: [{ ...village, longitude: 0, latitude: 0 }] }).issues.some(
      (i) => i.code === 'SUSPICIOUS_ORIGIN',
    ),
  );
  assert.ok(
    run({ villages: [{ ...village, latitude: 91 }] }).issues.some(
      (i) => i.code === 'INVALID_COORDINATES',
    ),
  );
});
test('疑似重名限定资源类别与所属乡村，不自动合并', () => {
  const resource = {
    id: 1,
    village_id: 1,
    name: '客栈',
    description: '介绍',
    price: 0,
    unit: '元/间',
    status: 'active',
  };
  const report = run({
    villages: [village, { ...village, id: 2, name: '另一村' }],
    homestays: [
      resource,
      { ...resource, id: 2, name: ' 客栈 ' },
      { ...resource, id: 3, village_id: 2 },
    ],
    foods: [resource],
  });
  assert.equal(report.issues.filter((i) => i.code === 'POSSIBLE_DUPLICATE').length, 1);
  assert.equal(report.issues.find((i) => i.code === 'POSSIBLE_DUPLICATE').id, 2);
});
test('图片未确认与缺失区分，JSON 图集解析不丢失检查', () => {
  const report = run(
    { villages: [{ ...village, gallery: JSON.stringify(['https://example.com/a.jpg']) }] },
    (value) => (value.startsWith('https:') ? 'remote-unverified' : 'not-found'),
  );
  assert.ok(report.issues.some((i) => i.code === 'LOCAL_IMAGE_UNAVAILABLE'));
  assert.ok(
    report.issues.some((i) => i.code === 'REMOTE_IMAGE_UNVERIFIED' && i.severity === 'review'),
  );
});
test('未来评价日期与非法活动日期报错，结束活动不自动停用', () => {
  const activity = {
    id: 1,
    village_id: 1,
    title: '活动',
    description: '介绍',
    price: 0,
    unit: '元',
    status: 'active',
    source_type: 'demo',
    start_date: '2026-10-01',
    end_date: '2026-10-02',
  };
  const report = run({
    villages: [village],
    activities: [activity],
    environmental_scores: [{ ...scores, record_date: '2026-10-14' }],
  });
  assert.ok(report.issues.some((i) => i.code === 'ACTIVITY_ENDED' && i.severity === 'review'));
  assert.ok(report.issues.some((i) => i.code === 'INVALID_EVALUATION_DATE'));
  assert.ok(
    run({
      villages: [village],
      activities: [{ ...activity, start_date: '2026-02-30' }],
    }).issues.some((i) => i.code === 'INVALID_ACTIVITY_DATES'),
  );
  assert.equal(activity.status, 'active');
});
test('结构缺项与记录异常分开，人工来源不推定已经核实', () => {
  const report = run({ villages: [{ ...village, source_type: 'manual' }] });
  assert.ok(report.schemaGaps.some((i) => i.table === 'villages' && i.field === 'review_status'));
  assert.ok(report.issues.some((i) => i.code === 'PROVENANCE_REQUIRES_REVIEW'));
  assert.equal(report.severityCounts.error, 0);
});
test('拒绝生产、其他库及其他服务器，不接受环境变量扩大范围', () => {
  const env = {
    DB_HOST: '127.0.0.1',
    DB_NAME: 'rural_tourism',
    DB_ENABLED: 'true',
    DB_PORT: '3306',
  };
  assert.doesNotThrow(() => assertAuditTarget(env));
  for (const override of [
    { NODE_ENV: 'production' },
    { DB_NAME: 'other' },
    { DB_HOST: '192.168.1.2' },
    { DB_PORT: '3307' },
    { DB_ENABLED: 'false' },
  ])
    assert.throws(() => assertAuditTarget({ ...env, ...override }));
});
