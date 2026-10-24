import assert from 'node:assert/strict';
import test from 'node:test';
import {
  inspectVillage,
  summarizeQuality,
  type QualitySnapshot,
  type QualityRow,
} from '../src/services/dataQuality.js';
import { contentHash } from '../src/services/provenance.js';
import { dataQualityQuerySchema } from '../src/validators/dataQuality.js';
import { METRIC_KEYS, METRIC_RULES } from '../src/config/evaluation.js';
import { prepareSourceReview } from '../src/services/provenanceReview.js';
import { provenanceVersion } from '../src/services/provenance.js';
import { randomUUID } from 'node:crypto';

// 纯内存夹具，不对应真实乡村观测、不连接数据库。
function snapshot(id = 11): QualitySnapshot {
  return {
    village: {
      id,
      name: `测试村${id}`,
      address: '测试村完整地址',
      source_type: 'manual',
      longitude: null,
      latitude: null,
      cover: '',
      gallery: [],
    },
    resources: [],
  };
}
function verify(row: QualityRow, patch = {}) {
  row.data_provenance = {
    kind: 'real',
    sources: [
      {
        title: '测试材料',
        publisher: '测试机构',
        url: 'https://example.invalid/report',
        materialRef: '',
        collectedOn: '2026-01-01',
      },
    ],
    verifiedOn: '2026-01-02',
    verificationNote: '内存核实夹具',
    coordinateSystem: 'gcj02',
    coordinateNote: '村委会位置测试材料',
    imageType: 'licensed',
    imageCredit: '测试作者',
    imageLicense: '测试许可，非真实图片',
    priceNote: '',
    ...patch,
    contentHash: contentHash(row),
  };
  // 7D-2后核实日期本身不能代替系统管理员审核；仅为该用例构造内存审核记录。
  if ((row.data_provenance as { verifiedOn: string | null }).verifiedOn) {
    row.data_provenance = prepareSourceReview(
      row,
      { id: 1, nickname: '仿真审核员' },
      {
        version: provenanceVersion(row),
        requestId: randomUUID(),
        decision: 'approved',
        comment: '仅测试：已核对本次仿真原始材料与资料内容',
        evidenceConfirmed: true,
      },
    ).stored;
  }
}
function environment(s: QualitySnapshot) {
  s.raw = {
    id: 101,
    source_type: 'manual',
    source: '测试指标材料',
    record_date: '2026-01-03',
    raw_metrics: Object.fromEntries(
      METRIC_KEYS.map((key) => [
        key,
        {
          value: key === 'pm25' ? 100 : 0,
          unit: METRIC_RULES[key].unit,
          evidence: {
            publisher: '仿真机构',
            sourceUrl: 'https://example.invalid/metrics',
            materialRef: '',
            statisticalYear: 2025,
            observationDate: null,
            spatialScope: 'village',
            areaName: String(s.village.address),
            villageId: s.village.id,
            verificationStatus: 'verified',
            verifiedOn: '2026-01-02',
          },
        },
      ]),
    ),
  };
  s.score = {
    id: 201,
    raw_data_id: 101,
    source_type: 'manual',
    status: 'complete',
    total_score: 0,
    air_score: 0,
    water_score: 0,
    soil_score: 0,
    ecology_score: 0,
    garbage_score: 0,
    agriculture_score: 0,
  };
}
const state = (s: QualitySnapshot, key: string) =>
  inspectVillage(s).checks.find((check) => check.key === key)!.state;

test('六村缺图、缺坐标、缺指标及数据不足动态识别，资源不存在为不适用且不修改输入', () => {
  const input = Array.from({ length: 6 }, (_, i) => snapshot(i + 11));
  const before = structuredClone(input);
  const result = summarizeQuality(input, dataQualityQuerySchema.parse({}));
  assert.equal(result.total, 6);
  assert.equal(result.summary.real.villages, 6);
  assert.equal(result.summary.demo.villages, 0);
  for (const item of result.items) {
    for (const key of ['coordinates', 'cover', 'gallery', 'provenance', 'environment-data'])
      assert.equal(item.checks.find((check) => check.key === key)!.state, 'missing');
    assert.equal(
      item.checks.find((check) => check.key === 'environment-score')!.state,
      'incomplete',
    );
    assert.equal(
      item.checks.find((check) => check.key === 'resource-source')!.state,
      'not-applicable',
    );
  }
  assert.deepEqual(input, before);
  input[0]!.village.cover = '/static/fixture.jpg';
  assert.equal(
    summarizeQuality(input, dataQualityQuerySchema.parse({})).summary.real.byStatus.missing,
    result.summary.real.byStatus.missing - 1,
  );
});

test('区分NULL、合法单轴0、不成对、疑似(0,0)、越界及异常相册', () => {
  const s = snapshot();
  s.village.longitude = 0;
  s.village.latitude = 30;
  assert.equal(state(s, 'coordinates'), 'pending-review');
  s.village.latitude = null;
  assert.equal(state(s, 'coordinates'), 'incomplete');
  s.village.latitude = 0;
  assert.equal(state(s, 'coordinates'), 'incomplete');
  s.village.longitude = 181;
  assert.equal(state(s, 'coordinates'), 'incomplete');
  s.village.gallery = null;
  assert.equal(state(s, 'gallery'), 'incomplete');
});

test('字段已填不等于核实；沿用来源内容摘要失效机制及图片许可要求', () => {
  const s = snapshot();
  Object.assign(s.village, {
    longitude: 120,
    latitude: 30,
    cover: '/static/fixture.jpg',
    gallery: ['/static/fixture.jpg'],
  });
  assert.equal(state(s, 'cover'), 'pending-review');
  verify(s.village);
  for (const key of ['provenance', 'coordinates', 'cover', 'gallery'])
    assert.equal(state(s, key), 'verified');
  s.village.address = '发生变化的地址';
  assert.equal(state(s, 'provenance'), 'pending-review');
  s.village.data_provenance = { kind: 'real' };
  assert.equal(state(s, 'provenance'), 'incomplete');
  assert.equal(state(s, 'coordinates'), 'pending-review');
  verify(s.village, { verifiedOn: null, verificationNote: '' });
  assert.equal(state(s, 'provenance'), 'pending-review');
});

test('旅游资源逐条核对来源，缺失、待核实、已核实独立识别，不假设资源有source_type', () => {
  const s = snapshot();
  s.resources = [
    { id: 21, name: '测试景点', village_id: 11, resourceKind: 'scenic-spots' },
    { id: 22, title: '测试活动', village_id: 11, resourceKind: 'activities' },
  ];
  assert.equal(state(s, 'scenic-spots:21'), 'missing');
  verify(s.resources[0]!);
  verify(s.resources[1]!, { verifiedOn: null, verificationNote: '' });
  assert.equal(state(s, 'scenic-spots:21'), 'verified');
  assert.equal(state(s, 'activities:22'), 'pending-review');
  s.resources[0]!.data_provenance = { kind: 'real' };
  assert.equal(state(s, 'scenic-spots:21'), 'incomplete');
});

test('生态质量复用来源/数值校验：合法0可核实，NULL不完整、县级待审、越界不完整', () => {
  const s = snapshot();
  environment(s);
  assert.equal(state(s, 'environment-data'), 'verified');
  assert.equal(state(s, 'environment-score'), 'verified');
  s.score!.raw_data_id = 99;
  assert.equal(state(s, 'environment-score'), 'pending-review');
  const raw = s.raw!.raw_metrics as Record<
    string,
    { value: number | null; evidence: { spatialScope: string } }
  >;
  raw.pm25!.evidence.spatialScope = 'county';
  assert.equal(state(s, 'environment-data'), 'pending-review');
  raw.pm25!.value = -1;
  assert.equal(state(s, 'environment-data'), 'incomplete');
  raw.pm25!.value = null;
  assert.equal(state(s, 'environment-data'), 'incomplete');
  s.raw!.source_type = 'demo';
  s.score!.source_type = 'demo';
  assert.equal(state(s, 'environment-data'), 'missing');
  assert.equal(state(s, 'environment-score'), 'incomplete');
});

test('真实与演示分组、同一检查项组合筛选、分页、空范围及参数验证', () => {
  const real = snapshot(),
    next = snapshot(12),
    demo = snapshot(1);
  demo.village.source_type = 'demo';
  next.village.source_type = 'demo';
  verify(next.village, { verifiedOn: null, verificationNote: '' });
  const input = [real, next, demo];
  const query = dataQualityQuerySchema.parse({ pageSize: 1, page: 2 });
  const result = summarizeQuality(input, query);
  assert.equal(result.total, 2);
  assert.equal(result.items[0]!.id, 12);
  assert.equal(result.summary.real.villages, 2);
  assert.equal(result.summary.demo.villages, 1);
  const nonOverlapping = summarizeQuality(
    input,
    dataQualityQuerySchema.parse({ problemType: 'images', checkStatus: 'pending-review' }),
  );
  assert.equal(nonOverlapping.total, 0);
  assert.equal(summarizeQuality(input, dataQualityQuerySchema.parse({ villageId: 999 })).total, 0);
  const scoped = summarizeQuality(input, dataQualityQuerySchema.parse({ villageId: 11 }));
  assert.equal(scoped.summary.real.villages, 1);
  assert.equal(scoped.summary.demo.villages, 0);
  for (const patch of [
    { page: 0 },
    { pageSize: 51 },
    { villageId: '11 OR 1=1' },
    { checkStatus: 'approved' },
    { problemType: 'other' },
    { kind: 'unknown' },
  ])
    assert.equal(dataQualityQuerySchema.safeParse(patch).success, false);
});
